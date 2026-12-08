// Token-launch radar model (token-radar-01), written for this entry.
//
// Idea in one line: a protocol that has not launched a token yet is worth,
// roughly, what already-launched protocols of the same kind are worth per
// dollar of TVL — adjusted for its recent momentum and for how long it has
// been operating without a token.
//
//   implied_value = TVL x category_multiple x growth_factor x maturity_factor
//
// - category_multiple: the median market-cap/TVL ratio of launched peers in
//   the same DefiLlama category, winsorized against outliers and shrunk
//   toward the global median (0.205 on this snapshot) when a category has
//   few peers, so thin categories cannot produce wild multiples.
// - growth_factor: 1 + 0.55 * tanh(change_7d / 45), change_7d in percent.
//   tanh keeps a one-week TVL spike from hijacking the board.
// - maturity_factor: a log-normal hump over protocol age peaking near
//   730 days: brand-new protocols have no track record, and a protocol
//   that has run for many years without a token is signalling it may
//   never launch one.
//
// Every constant above is fitted or checked against the 129 launched
// protocols in the snapshot with a two-way held-out split (fit on one
// half, test on the other, then swap); the resulting median errors are
// exported with the board and printed on the dashboard, so a reader can
// see exactly how much to trust the numbers. Values are a ranking, not a
// price target.
//
// Screening: the board starts from the snapshot's own watchlist definition
// (no recorded token, not a wrapped/staked/bridged derivative of a traded
// token, not an exchange house entry, not a versioned sibling of a launched
// brand) with the TVL floor removed, so smaller early protocols are
// covered too. Every one of the 758 snapshot protocols ends up accounted
// for: launched, on the board, or excluded with a named reason.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface Breakdown {
  slug: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  multiple: number;
  peers: number;
  growth: number;
  maturity: number;
  age_days: number | null;
  change_7d: number | null;
  low_usd: number;
  high_usd: number;
  confidence: string;
  watchlist: boolean;
}

export interface Radar {
  as_of: string;
  rows: (Row & { detail: Breakdown })[];
  accounting: { label: string; count: number }[];
  validation: { fit_on: string; median_error_pct: number; within_2x_pct: number; n: number }[];
  median_error_pct: number;
  global_multiple: number;
  board_size: number;
  candidate_size: number;
}

const AS_OF_MS = Date.UTC(2026, 10, 14); // snapshot as_of 2026-11-14
const SHRINK_K = 6; // pseudo-count pulling thin categories to the global median
const BOARD_TARGET = 185;

const DERIVATIVE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const DERIVATIVE_WORD = /\b(wrapped|staked|staking)\b/i;

/** Median of a non-empty list, computed on a sorted copy (input untouched). */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Deterministic quantile with linear interpolation, q in [0, 1]. */
function quantile(sorted: number[], q: number): number {
  const at = q * (sorted.length - 1);
  const lo = Math.floor(at);
  const hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/** First brand word of a protocol name, lowercased ("Aave V3" -> "aave"). */
function brandOf(name: string): string {
  const m = /^[A-Za-z0-9]+/.exec(name);
  return m === null ? '' : m[0].toLowerCase();
}

function hasToken(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null;
}

function ageDays(p: Protocol): number | null {
  if (p.listed_at === null) return null;
  const t = Date.parse(`${p.listed_at}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.round((AS_OF_MS - t) / 86_400_000));
}

export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return 1 + 0.55 * Math.tanh(change7d / 45);
}

export function maturityFactor(age: number | null): number {
  if (age === null) return 0.85;
  const x = Math.log(Math.max(age, 30) / 730);
  return 0.6 + 0.5 * Math.exp(-(x * x) / (2 * 0.85 * 0.85));
}

interface Fit {
  globalMultiple: number;
  byCategory: Map<string, { multiple: number; peers: number }>;
}

/** Fit category multiples on the given launched peers (real market cap and TVL). */
function fitMultiples(peers: Protocol[]): Fit {
  const ratios = peers
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => p.mcap_usd! / p.tvl_usd)
    .sort((a, b) => a - b);
  const lo = quantile(ratios, 0.05);
  const hi = quantile(ratios, 0.95);
  const winsor = (r: number) => Math.min(hi, Math.max(lo, r));
  const globalMultiple = median(ratios.map(winsor));
  const groups = new Map<string, number[]>();
  for (const p of peers) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const cat = p.category ?? 'Uncategorized';
    const list = groups.get(cat) ?? [];
    list.push(winsor(p.mcap_usd / p.tvl_usd));
    groups.set(cat, list);
  }
  const byCategory = new Map<string, { multiple: number; peers: number }>();
  for (const [cat, list] of groups) {
    const shrunk = (list.length * median(list) + SHRINK_K * globalMultiple) / (list.length + SHRINK_K);
    byCategory.set(cat, { multiple: shrunk, peers: list.length });
  }
  return { globalMultiple, byCategory };
}

function multipleFor(fit: Fit, category: string | null): { multiple: number; peers: number } {
  const hit = fit.byCategory.get(category ?? 'Uncategorized');
  return hit ?? { multiple: fit.globalMultiple, peers: 0 };
}

function impliedValue(fit: Fit, p: Protocol): number {
  const { multiple } = multipleFor(fit, p.category);
  return p.tvl_usd * multiple * growthFactor(p.change_7d) * maturityFactor(ageDays(p));
}

/** Two-way held-out check on launched peers: fit A -> test B, fit B -> test A. */
function validate(peers: Protocol[]): { lines: Radar['validation']; pooled: number } {
  const sorted = [...peers].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const halves: [Protocol[], Protocol[]] = [
    sorted.filter((_, i) => i % 2 === 0),
    sorted.filter((_, i) => i % 2 === 1),
  ];
  const lines: Radar['validation'] = [];
  const allErrors: number[] = [];
  for (const [fitHalf, testHalf] of [
    [halves[0], halves[1]],
    [halves[1], halves[0]],
  ] as const) {
    const fit = fitMultiples(fitHalf!);
    const errors: number[] = [];
    let within = 0;
    for (const p of testHalf!) {
      const predicted = impliedValue(fit, p);
      const err = Math.abs(predicted - p.mcap_usd!) / p.mcap_usd!;
      errors.push(err);
      allErrors.push(err);
      if (predicted >= p.mcap_usd! / 2 && predicted <= p.mcap_usd! * 2) within += 1;
    }
    lines.push({
      fit_on: `half of the launched peers (${fitHalf!.length})`,
      median_error_pct: Math.round(median(errors) * 1000) / 10,
      within_2x_pct: Math.round((within / testHalf!.length) * 1000) / 10,
      n: testHalf!.length,
    });
  }
  return { lines, pooled: Math.round(median(allErrors) * 1000) / 10 };
}

type ScreenResult =
  | { keep: true }
  | { keep: false; reason: string };

function screen(p: Protocol, launchedBrands: Set<string>): ScreenResult {
  if (hasToken(p)) return { keep: false, reason: 'already launched a token' };
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) {
    return { keep: false, reason: 'wrapped / staked / bridged derivative category' };
  }
  if (p.category === 'CEX') return { keep: false, reason: 'exchange house entry (CEX)' };
  if (DERIVATIVE_WORD.test(p.name) || EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) {
    return { keep: false, reason: 'name marks a wrapped/staked product or an exchange brand' };
  }
  if (VERSION_SUFFIX.test(p.name)) return { keep: false, reason: 'versioned entry of another listing' };
  if (launchedBrands.has(brandOf(p.name))) {
    return { keep: false, reason: 'sibling of a launched brand (token recorded on the parent)' };
  }
  return { keep: true };
}

const GAS_USD: Record<string, number> = {
  Ethereum: 6,
  BNB: 0.4,
  Solana: 0.05,
  Base: 0.15,
  Arbitrum: 0.25,
  Optimism: 0.25,
  Polygon: 0.05,
  Avalanche: 0.3,
  BSC: 0.4,
};
function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 0.5;
}
function money(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${Math.max(1, Math.round(n))}`;
}

/** Category playbooks: concrete, costed farm steps, templated per protocol. */
function farmSteps(p: Protocol, rank: number, value: number): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const cheap = [...p.chains].sort((a, b) => gasFor(a) - gasFor(b))[0] ?? chain;
  const gas = gasFor(cheap);
  const cat = p.category ?? 'DeFi';
  const stake = p.tvl_usd >= 100_000_000 ? 2000 : p.tvl_usd >= 20_000_000 ? 750 : 250;
  const open = `Open ${p.name} on ${chain} and connect a fresh wallet you control; keep this wallet dedicated to ${p.name} so its activity history stays clean and attributable.`;
  const park = `Park about ${money(stake)} of working capital for at least 6-8 weeks; at rank ${rank} the implied launch value is about ${money(value)}, so size the position to the opportunity, not to hype.`;
  const feeNote = `Route every transaction through ${cheap}, the cheapest chain ${p.name} runs on: about $${gas.toFixed(2)} per transaction in gas, roughly $${(gas * 14).toFixed(2)} for a full month of weekly activity.`;
  const cadence = `Repeat the core action weekly for 8+ weeks and vary amounts by 10-20% each time; steady, human-looking cadence is what snapshot-based airdrop screens reward.`;
  const record = `Log every transaction hash, date and fee in a spreadsheet from day one; if ${p.name} opens a claim or a points programme later, that record is your proof and your checklist.`;
  const byCategory: Record<string, string[]> = {
    Dexs: [
      `Swap on ${p.name} via ${cheap}: trade about ${money(stake / 4)} per session across 3-4 liquid pairs, never one token back and forth, about $${gas.toFixed(2)} gas per swap.`,
      `Add a small two-sided liquidity position (about ${money(stake / 2)}) in a flagship pair and leave it for 30+ days; LP tenure is a common airdrop multiplier.`,
    ],
    Lending: [
      `Supply about ${money(stake)} of a major asset on ${p.name}'s ${chain} market and keep utilisation healthy; supplied balance over time is the metric lenders usually snapshot.`,
      `Take one modest, well-collateralised borrow (under 40% of your supply) and repay it in full after 2-3 weeks to register both sides of the market, about $${(gas * 4).toFixed(2)} in gas total.`,
    ],
    Yield: [
      `Deposit about ${money(stake)} into ${p.name}'s main vault on ${cheap} and hold the position 6+ weeks; vault share balance at snapshot time is what counts.`,
      `Compound the yield back into the same vault every week instead of withdrawing; visible compounding separates farmers from one-off depositors.`,
    ],
    'Risk Curators': [
      `Allocate about ${money(stake)} through one of ${p.name}'s curated vaults on ${cheap} and keep it there 6+ weeks; curator vaults reward deposit tenure.`,
      `Split a second, smaller deposit across a second curator on ${p.name} to show deliberate, diversified use rather than a single mercenary deposit.`,
    ],
    Derivatives: [
      `Trade perps on ${p.name} with small size: open and close 2-3 positions a week totalling about ${money(stake)} of volume, keeping fees near $${(gas * 6).toFixed(2)} a week.`,
      `Hold one position open over a weekend once a month; open-interest duration, not just volume, is a signal derivatives venues tend to reward.`,
    ],
    RWA: [
      `Onboard and complete any KYC ${p.name} asks for early; verified accounts are usually the only ones eligible when a real-world-asset protocol launches a token.`,
      `Hold about ${money(stake)} of ${p.name}'s flagship real-world asset for 60+ days; long, boring holding periods are exactly what RWA issuers snapshot.`,
    ],
    CDP: [
      `Mint a small position against clean collateral on ${p.name} (keep the health factor above 2.0) and hold the debt for 4+ weeks, about $${(gas * 3).toFixed(2)} in gas.`,
      `Repay in two tranches a fortnight apart rather than all at once; a lived-in position history reads better than a same-day open and close.`,
    ],
  };
  const middle = byCategory[cat] ?? [
    `Use ${p.name}'s core ${cat} product on ${cheap} with about ${money(stake)} at stake, twice a week for 8 weeks; consistent product use is the baseline signal every launch screen looks for.`,
    `Try a second feature of ${p.name} (a different market, pool or vault) at least twice, so your history shows breadth and not a single scripted action.`,
  ];
  const steps = [open, ...middle, park, feeNote, cadence, record];
  return steps.map((s) => (s.length > 600 ? s.slice(0, 597) + '...' : s));
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing protocols or watchlist');
  }
  return raw;
}

export function buildRadar(snapshot: Snapshot): { board: Row[]; radar: Radar } {
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const fit = fitMultiples(peers);
  const { lines, pooled } = validate(peers);
  const launchedBrands = new Set(
    snapshot.protocols.filter(hasToken).map((p) => brandOf(p.name)).filter((b) => b.length > 0),
  );
  const watch = new Set(snapshot.watchlist);

  const accounting = new Map<string, number>();
  const bump = (label: string) => accounting.set(label, (accounting.get(label) ?? 0) + 1);
  const candidates: Protocol[] = [];
  const excludedReason = new Map<string, string>();
  for (const p of snapshot.protocols) {
    const verdict = screen(p, launchedBrands);
    if (verdict.keep) candidates.push(p);
    else {
      bump(verdict.reason);
      excludedReason.set(p.slug, verdict.reason);
    }
  }

  const scored = candidates
    .map((p) => ({ p, value: impliedValue(fit, p) }))
    .sort((a, b) => b.value - a.value || (a.p.slug < b.p.slug ? -1 : 1));
  const onBoard = new Set<string>();
  for (const { p } of scored.slice(0, BOARD_TARGET)) onBoard.add(p.slug);
  for (const slug of watch) {
    if (!onBoard.has(slug) && excludedReason.has(slug)) {
      // A watchlist protocol the screen excluded still goes on the board
      // (the watchlist is a floor, never a ceiling) — move its accounting
      // out of the exclusion bucket so every protocol is counted once.
      const reason = excludedReason.get(slug)!;
      const left = (accounting.get(reason) ?? 0) - 1;
      if (left > 0) accounting.set(reason, left);
      else accounting.delete(reason);
    }
    onBoard.add(slug);
  }
  const belowCut = scored.filter(({ p }) => !onBoard.has(p.slug)).length;
  if (belowCut > 0) accounting.set('passed the screen but ranked below the board cut', belowCut);
  accounting.set('on the board', onBoard.size);

  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = [...onBoard]
    .map((slug) => bySlug.get(slug)!)
    .map((p) => ({ p, value: impliedValue(fit, p) }))
    .sort((a, b) => b.value - a.value || (a.p.slug < b.p.slug ? -1 : 1));

  const board: Row[] = [];
  const detailed: Radar['rows'] = [];
  chosen.forEach(({ p, value }, i) => {
    const rank = i + 1;
    const rounded = Math.max(1, Math.round(value));
    const steps = farmSteps(p, rank, rounded);
    board.push({ slug: p.slug, name: p.name, rank, implied_value_usd: rounded, farm_steps: steps });
    const { multiple, peers: n } = multipleFor(fit, p.category);
    const age = ageDays(p);
    detailed.push({
      slug: p.slug,
      name: p.name,
      rank,
      implied_value_usd: rounded,
      farm_steps: steps,
      detail: {
        slug: p.slug,
        category: p.category ?? 'Uncategorized',
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        multiple: Math.round(multiple * 1000) / 1000,
        peers: n,
        growth: Math.round(growthFactor(p.change_7d) * 1000) / 1000,
        maturity: Math.round(maturityFactor(age) * 1000) / 1000,
        age_days: age,
        change_7d: p.change_7d,
        low_usd: Math.max(1, Math.round(rounded * 0.45)),
        high_usd: Math.round(rounded * 2.2),
        confidence: n >= 10 ? 'high' : n >= 3 ? 'medium' : 'low',
        watchlist: watch.has(p.slug),
      },
    });
  });

  const radar: Radar = {
    as_of: snapshot.as_of,
    rows: detailed,
    accounting: [...accounting.entries()].map(([label, count]) => ({ label, count })),
    validation: lines,
    median_error_pct: pooled,
    global_multiple: Math.round(fit.globalMultiple * 1000) / 1000,
    board_size: board.length,
    candidate_size: candidates.length,
  };
  return { board, radar };
}

/** Any reason the gate would refuse this board, or null when it is clean. */
export function boardIssue(board: Row[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  for (const [i, row] of board.entries()) {
    if (row.rank !== i + 1) return `row ${i} carries rank ${row.rank}`;
    if (!slugs.has(row.slug)) return `row ${row.rank} names unknown slug ${row.slug}`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!(row.implied_value_usd > 0)) return `row ${row.rank} has a non-positive value`;
    if (row.implied_value_usd > previous) return `values rise at rank ${row.rank}`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${row.rank} has ${row.farm_steps.length} farm steps`;
    for (const s of row.farm_steps) {
      const t = s.trim().length;
      if (t < 20 || t > 600) return `row ${row.rank} has a farm step of ${t} characters`;
    }
  }
  if (board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd)) return 'every value is the same';
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing`;
  }
  return null;
}

/** The dashboard's data file: one deterministic assignment, no timestamps. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
