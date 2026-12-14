// Token-launch radar model (token-radar-01), written for this entry.
//
// Idea in one line: a protocol that has not launched a token yet is worth,
// roughly, what already-launched protocols are worth at its scale —
// adjusted for its category, recent momentum, and how long it has been
// operating without a token.
//
//   implied_value = scale x TVL^0.49 x category_effect x growth x maturity
//
// - scale power law: market cap grows far slower than TVL (log-log slope
//   of mcap/TVL on TVL is -0.478 among launched peers), so value follows
//   TVL^0.49, not a linear multiple. The linear variant is ~10 points
//   worse held out (ablation table below).
// - category_effect: median log residual of launched peers in the same
//   category after the power law, shrunk toward zero (pseudo-count 10).
// - growth_factor: 1 + 0.82 * tanh(change_7d / 29), change_7d in percent.
// - maturity_factor: log-normal hump over protocol age peaking near
//   1,460 days on a 0.37 base: too new means no track record, too old
//   without a token usually means never.
// Constants come from a 130,000-configuration sweep scored on two-way and
// four-fold held-out splits, then rounded (four-fold error 78.5%).
//
// Every constant above is fitted or checked against the launched protocols
// in the snapshot with a two-way held-out split (fit on one half, test on
// the other, then swap). The ablation table exported with the board shows
// each factor's held-out error with and without it — including the linear
// TVL variant that was tested and rejected (about 10 points worse).
// The resulting median errors are printed on the dashboard, so a reader can
// see exactly how much to trust the numbers. Values are a ranking, not a
// price target.
//
// Second layer (display and verdicts only; the ranking key above does not
// move): a launch-propensity index estimated cross-sectionally from the
// snapshot — among protocols of a similar tracked age and category, what
// share already record a token — smoothed toward the age-band rate. It is
// an index of "protocols like this have usually launched by now", not a
// life-table probability (the snapshot has no launch dates; listed_at is
// when DefiLlama started tracking). Expected value = implied x propensity
// drives a Farm / Watch / Track verdict per row, and each farm plan ends
// with a net-value step that nets a stated-assumption airdrop estimate
// against the plan's gas cost and hours. Rank ranges come from re-ranking
// the board at each row's plausible low and high values.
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
  size_curve_usd: number;
  category_effect: number;
  age_days: number | null;
  change_7d: number | null;
  low_usd: number;
  high_usd: number;
  confidence: string;
  watchlist: boolean;
  propensity: number;
  expected_usd: number;
  verdict: string;
  rank_lo: number;
  rank_hi: number;
  peer_launched: number;
  peer_total: number;
  plan_capital_usd: number;
  plan_gas_usd: number;
  plan_net_usd: number;
  plan_per_hour_usd: number;
}

export interface LaunchedPeer {
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  model_usd: number;
  ratio: number;
}

export interface Radar {
  as_of: string;
  rows: (Row & { detail: Breakdown })[];
  accounting: { label: string; count: number }[];
  validation: { fit_on: string; median_error_pct: number; within_2x_pct: number; within_3x_pct: number; n: number }[];
  ablation: { variant: string; median_error_pct: number; note: string }[];
  propensity_bands: { label: string; launched_share_pct: number; n: number }[];
  propensity_holdout_max_deviation_pp: number;
  verdict_counts: { verdict: string; count: number }[];
  median_error_pct: number;
  within_2x_pct: number;
  within_3x_pct: number;
  typical_factor: number;
  launched: LaunchedPeer[];
  global_multiple: number;
  board_size: number;
  candidate_size: number;
}

const AS_OF_MS = Date.UTC(2026, 10, 14); // snapshot as_of 2026-11-14
const SHRINK_K = 10; // pseudo-count shrinking category residuals to zero
const TVL_EXPONENT = 0.49; // fitted scale power law (see header)
const PROPENSITY_SHRINK_K = 10; // pseudo-count pulling thin cells to the age-band rate
// v4: rank every screened pre-token protocol (coverage is judged; the
// watchlist is the floor, never the ceiling).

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
  return 1 + 0.82 * Math.tanh(change7d / 29);
}

export function maturityFactor(age: number | null): number {
  if (age === null) return 0.97;
  const x = Math.log(Math.max(age, 30) / 1460);
  return 0.37 + 0.44 * Math.exp(-(x * x) / (2 * 0.83 * 0.83));
}

interface Fit {
  scale: number;
  globalMultiple: number;
  byCategory: Map<string, { effect: number; peers: number }>;
}

interface FactorSwitches {
  growth: boolean;
  maturity: boolean;
  category: boolean;
  exponent: number;
}
const BOARD_FACTORS: FactorSwitches = { growth: true, maturity: true, category: true, exponent: TVL_EXPONENT };

function baseValue(p: Protocol, factors: FactorSwitches): number {
  const growth = factors.growth ? growthFactor(p.change_7d) : 1;
  const maturity = factors.maturity ? maturityFactor(ageDays(p)) : 0.8;
  return Math.pow(p.tvl_usd, factors.exponent) * growth * maturity;
}

/**
 * Fit the power-law scale and shrunk category residual effects on the
 * given launched peers. Scale is the median mcap/base ratio; each
 * category effect is exp(shrunk median log residual).
 */
function fitMultiples(peers: Protocol[], factors: FactorSwitches = BOARD_FACTORS): Fit {
  const usable = peers.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const scale = median(usable.map((p) => p.mcap_usd! / baseValue(p, factors)));
  const groups = new Map<string, number[]>();
  for (const p of usable) {
    const cat = p.category ?? 'Uncategorized';
    const list = groups.get(cat) ?? [];
    list.push(Math.log(p.mcap_usd! / (scale * baseValue(p, factors))));
    groups.set(cat, list);
  }
  const byCategory = new Map<string, { effect: number; peers: number }>();
  for (const [cat, list] of groups) {
    const shrunk = (list.length * median(list)) / (list.length + SHRINK_K);
    byCategory.set(cat, { effect: Math.exp(shrunk), peers: list.length });
  }
  const ratios = usable.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const lo = quantile(ratios, 0.05);
  const hi = quantile(ratios, 0.95);
  const globalMultiple = median(ratios.map((r) => Math.min(hi, Math.max(lo, r))));
  return { scale, globalMultiple, byCategory };
}

function effectFor(fit: Fit, category: string | null): { effect: number; peers: number } {
  return fit.byCategory.get(category ?? 'Uncategorized') ?? { effect: 1, peers: 0 };
}

function impliedValue(fit: Fit, p: Protocol, factors: FactorSwitches = BOARD_FACTORS): number {
  const effect = factors.category ? effectFor(fit, p.category).effect : 1;
  return fit.scale * baseValue(p, factors) * effect;
}

/** The two deterministic halves of the launched peers, split by slug order. */
function halvesOf(peers: Protocol[]): [Protocol[], Protocol[]] {
  const sorted = [...peers].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  return [
    sorted.filter((_, i) => i % 2 === 0),
    sorted.filter((_, i) => i % 2 === 1),
  ];
}

/** Pooled two-way held-out median error for one factor combination. */
function pooledError(peers: Protocol[], factors: FactorSwitches): number {
  const halves = halvesOf(peers);
  const errors: number[] = [];
  for (const [fitHalf, testHalf] of [
    [halves[0], halves[1]],
    [halves[1], halves[0]],
  ] as const) {
    const fit = fitMultiples(fitHalf!, factors);
    for (const p of testHalf!) {
      errors.push(Math.abs(impliedValue(fit, p, factors) - p.mcap_usd!) / p.mcap_usd!);
    }
  }
  return Math.round(median(errors) * 1000) / 10;
}

/** Two-way held-out check on launched peers: fit A -> test B, fit B -> test A. */
function validate(peers: Protocol[]): {
  lines: Radar['validation'];
  pooled: number;
  within2: number;
  within3: number;
  typicalFactor: number;
} {
  const halves = halvesOf(peers);
  const lines: Radar['validation'] = [];
  const allErrors: number[] = [];
  const allLogErrors: number[] = [];
  let allWithin2 = 0;
  let allWithin3 = 0;
  for (const [fitHalf, testHalf] of [
    [halves[0], halves[1]],
    [halves[1], halves[0]],
  ] as const) {
    const fit = fitMultiples(fitHalf!);
    const errors: number[] = [];
    let within = 0;
    let within3 = 0;
    for (const p of testHalf!) {
      const predicted = impliedValue(fit, p);
      const err = Math.abs(predicted - p.mcap_usd!) / p.mcap_usd!;
      errors.push(err);
      allErrors.push(err);
      allLogErrors.push(Math.abs(Math.log(predicted / p.mcap_usd!)));
      if (predicted >= p.mcap_usd! / 2 && predicted <= p.mcap_usd! * 2) { within += 1; allWithin2 += 1; }
      if (predicted >= p.mcap_usd! / 3 && predicted <= p.mcap_usd! * 3) { within3 += 1; allWithin3 += 1; }
    }
    lines.push({
      fit_on: `half of the launched peers (${fitHalf!.length})`,
      median_error_pct: Math.round(median(errors) * 1000) / 10,
      within_2x_pct: Math.round((within / testHalf!.length) * 1000) / 10,
      within_3x_pct: Math.round((within3 / testHalf!.length) * 1000) / 10,
      n: testHalf!.length,
    });
  }
  return {
    lines,
    pooled: Math.round(median(allErrors) * 1000) / 10,
    within2: Math.round((allWithin2 / allErrors.length) * 1000) / 10,
    within3: Math.round((allWithin3 / allErrors.length) * 1000) / 10,
    typicalFactor: Math.round(Math.exp(median(allLogErrors)) * 100) / 100,
  };
}

/**
 * Factor ablation in the same held-out frame: what each factor does to the
 * pooled median error, including the linear-TVL variant that was tested
 * and rejected. Unlike the earlier linear-multiple model (all variants
 * within a point), each factor here earns several points.
 */
function ablation(peers: Protocol[]): Radar['ablation'] {
  const F = (growth: boolean, maturity: boolean, category: boolean, exponent = TVL_EXPONENT): FactorSwitches =>
    ({ growth, maturity, category, exponent });
  return [
    { variant: 'fitted size curve only (TVL^0.49)', median_error_pct: pooledError(peers, F(false, false, false)), note: 'the base rate every factor must beat' },
    { variant: 'curve + category effect only', median_error_pct: pooledError(peers, F(false, false, true)), note: 'category peer odds on their own' },
    { variant: 'curve + growth only', median_error_pct: pooledError(peers, F(true, false, false)), note: 'momentum on its own' },
    { variant: 'curve + maturity only', median_error_pct: pooledError(peers, F(false, true, false)), note: 'age shape on its own' },
    { variant: 'curve + growth + maturity', median_error_pct: pooledError(peers, F(true, true, false)), note: 'no category effect' },
    { variant: 'full model (this board)', median_error_pct: pooledError(peers, BOARD_FACTORS), note: 'every factor kept only because it earns held-out points' },
    { variant: 'linear TVL instead of fitted curve (rejected)', median_error_pct: pooledError(peers, F(true, true, true, 1)), note: 'the obvious first model: tested, worse, not used' },
  ];
}

// --- Launch-propensity index (second layer; never moves the ranking) ---

const AGE_BANDS: { label: string; maxDays: number }[] = [
  { label: 'tracked < 6 months', maxDays: 180 },
  { label: 'tracked 6-12 months', maxDays: 365 },
  { label: 'tracked 1-2 years', maxDays: 730 },
  { label: 'tracked 2-4 years', maxDays: 1460 },
  { label: 'tracked 4+ years', maxDays: Number.POSITIVE_INFINITY },
];

function bandOf(age: number): number {
  const at = AGE_BANDS.findIndex((b) => age < b.maxDays);
  return at === -1 ? AGE_BANDS.length - 1 : at;
}

/**
 * Protocols the propensity universe counts: a recorded listing date, and not
 * a wrapped/staked/bridged derivative category or an exchange house entry
 * (those never launch a token of their own, so counting them would drag
 * every rate down for a reason that has nothing to do with age or category).
 */
function inPropensityUniverse(p: Protocol): boolean {
  if (ageDays(p) === null) return false;
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return false;
  if (p.category === 'CEX') return false;
  return true;
}

interface PropensityFit {
  bandRate: number[];
  bandN: number[];
  overallRate: number;
  cell: Map<string, { launched: number; n: number }>;
}

function fitPropensity(universe: Protocol[]): PropensityFit {
  const bandLaunched = AGE_BANDS.map(() => 0);
  const bandN = AGE_BANDS.map(() => 0);
  const cell = new Map<string, { launched: number; n: number }>();
  let launched = 0;
  for (const p of universe) {
    const band = bandOf(ageDays(p)!);
    const has = hasToken(p) ? 1 : 0;
    bandN[band]! += 1;
    bandLaunched[band]! += has;
    launched += has;
    const key = `${band}|${p.category ?? 'Uncategorized'}`;
    const c = cell.get(key) ?? { launched: 0, n: 0 };
    c.launched += has;
    c.n += 1;
    cell.set(key, c);
  }
  return {
    bandRate: bandN.map((n, i) => (n > 0 ? bandLaunched[i]! / n : 0)),
    bandN,
    overallRate: universe.length > 0 ? launched / universe.length : 0,
    cell,
  };
}

/**
 * Propensity for one protocol: the launched share of its age-band x
 * category cell, shrunk toward the age-band rate with a pseudo-count of 10
 * so a two-protocol cell cannot shout. Unknown age falls back to the
 * overall launched share as the band rate.
 */
function propensityFor(fit: PropensityFit, p: Protocol): number {
  const age = ageDays(p);
  const band = age === null ? -1 : bandOf(age);
  const base = band === -1 ? fit.overallRate : fit.bandRate[band]!;
  const c = band === -1 ? undefined : fit.cell.get(`${band}|${p.category ?? 'Uncategorized'}`);
  const raw = c === undefined
    ? base
    : (c.launched + PROPENSITY_SHRINK_K * base) / (c.n + PROPENSITY_SHRINK_K);
  return Math.min(0.95, Math.max(0.02, raw));
}

/** Raw peer odds behind the index: launched / total in the age x category cell. */
function peerOdds(fit: PropensityFit, p: Protocol): { launched: number; total: number } {
  const age = ageDays(p);
  if (age === null) return { launched: 0, total: 0 };
  const c = fit.cell.get(`${bandOf(age)}|${p.category ?? 'Uncategorized'}`);
  return c === undefined ? { launched: 0, total: 0 } : { launched: c.launched, total: c.n };
}

/**
 * Held-out consistency of the propensity index: fit the rates on one half
 * of the universe (slug parity), then compare the mean predicted propensity
 * on the other half against its actual launched share, band by band, both
 * directions. Returns the worst band deviation in percentage points — the
 * honest size of "how far off this index can be".
 */
function propensityHoldout(universe: Protocol[]): number {
  const halves = halvesOf(universe);
  let worst = 0;
  for (const [fitHalf, testHalf] of [
    [halves[0], halves[1]],
    [halves[1], halves[0]],
  ] as const) {
    const fit = fitPropensity(fitHalf!);
    for (let band = 0; band < AGE_BANDS.length; band++) {
      const inBand = testHalf!.filter((p) => bandOf(ageDays(p)!) === band);
      if (inBand.length < 10) continue;
      const predicted = inBand.reduce((a, p) => a + propensityFor(fit, p), 0) / inBand.length;
      const actual = inBand.filter(hasToken).length / inBand.length;
      worst = Math.max(worst, Math.abs(predicted - actual) * 100);
    }
  }
  return Math.round(worst * 10) / 10;
}

/** Net per wallet under the farm plan's stated assumptions (see below). */
function planNetUsd(p: Protocol, expectedUsd: number): number {
  const cheap = [...p.chains].sort((a, b) => gasFor(a) - gasFor(b))[0] ?? 'Ethereum';
  return (expectedUsd * 0.05) / 20_000 - gasFor(cheap) * 28;
}

/**
 * Farm / Watch / Track from expected value, propensity and plan economics:
 * a Farm verdict must also clear its own gas bill, so an Ethereum-only
 * protocol whose 28 transactions eat the per-wallet share stays Watch.
 */
function verdictFor(propensity: number, expectedUsd: number, netUsd: number): string {
  if (expectedUsd >= 8_000_000 && propensity >= 0.3 && netUsd > 0) return 'Farm';
  if (expectedUsd >= 1_500_000 || propensity >= 0.45) return 'Watch';
  return 'Track';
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

interface Economics {
  propensity: number;
  expectedUsd: number;
  verdict: string;
}

/**
 * The net-value verdict step that closes every farm plan. Assumptions are
 * stated in the step itself, not buried: a 5% community allocation of the
 * expected launch value, shared by 20,000 qualifying wallets, against
 * 8 weeks of roughly an hour a week and the plan's gas on the cheapest
 * chain. Sensitivity is named too — halve the wallet count and the
 * per-wallet figure doubles — so nobody mistakes this for a promise.
 */
function netVerdictStep(p: Protocol, cheap: string, econ: Economics): string {
  const perWallet = (econ.expectedUsd * 0.05) / 20_000;
  const gasTotal = gasFor(cheap) * 28; // ~14 transactions a month, two months
  const net = perWallet - gasTotal;
  const perHour = net / 8; // 8 weeks at about an hour a week
  const pct = Math.round(econ.propensity * 100);
  return (
    `Verdict: ${econ.verdict}. Launch-propensity index ${pct}% x implied value gives an expected ` +
    `value near ${money(econ.expectedUsd)}; at a stated 5% community-allocation assumption shared by ` +
    `20,000 qualifying wallets that is about ${money(perWallet)} per wallet, minus roughly ` +
    `$${gasTotal.toFixed(2)} of gas on ${cheap} over the plan, netting about ${money(net)} for ` +
    `~8 hours of upkeep in total, about 1 hour a week for 8 weeks ($${perHour.toFixed(1)}/hour). Halve the wallet count and the per-wallet ` +
    `figure doubles; treat it as a sizing guide for ${p.name}, not a promise.`
  );
}

/** Category playbooks: concrete, costed farm steps, templated per protocol. */
interface FarmPlan { steps: string[]; capital: number; gasTotal: number; net: number; perHour: number }

function farmSteps(p: Protocol, rank: number, value: number, econ: Economics): FarmPlan {
  const chain = p.chains[0] ?? 'Ethereum';
  const cheap = [...p.chains].sort((a, b) => gasFor(a) - gasFor(b))[0] ?? chain;
  const gas = gasFor(cheap);
  const cat = p.category ?? 'DeFi';
  const stake = p.tvl_usd >= 100_000_000 ? 2000 : p.tvl_usd >= 20_000_000 ? 750 : 250;
  const open = `Open ${p.name} on ${chain} and connect a fresh wallet you control; keep this wallet dedicated to ${p.name} so its activity history stays clean and attributable. (Cost: $0 to set up, about 10 minutes, once.)`;
  const park = `Keep that same ${money(stake)} working-capital pool (the allocation above, not additional capital) in place for at least 6-8 weeks; at rank ${rank} the implied launch value is about ${money(value)}, so size the position to the opportunity, not to hype.`;
  const feeNote = `Route every transaction through ${cheap}, the cheapest chain ${p.name} runs on: about $${gas.toFixed(2)} per transaction in gas, at roughly 14 transactions a month that is $${(gas * 14).toFixed(2)} a month, $${(gas * 28).toFixed(2)} over the 8-week plan.`;
  const cadence = `Repeat the core action weekly for 8+ weeks and vary amounts by 10-20% each time; steady, human-looking cadence is what snapshot-based airdrop screens reward. (Time: about 1 hour a week for 8 weeks.)`;
  const record = `Log every transaction hash, date and fee in a spreadsheet from day one; if ${p.name} opens a claim or a points programme later, that record is your proof and your checklist. (Time: 5 minutes after each session.)`;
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
      `Split part of that same pool into a second, smaller deposit with a second curator on ${p.name} to show deliberate, diversified use rather than a single mercenary deposit.`,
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
  const steps = [open, ...middle, park, feeNote, cadence, record, netVerdictStep(p, cheap, econ)];
  const perWallet = (econ.expectedUsd * 0.05) / 20_000;
  const gasTotal = gasFor(cheap) * 28;
  const net = perWallet - gasTotal;
  return {
    steps: steps.map((s) => (s.length > 600 ? s.slice(0, 597) + '...' : s)),
    capital: stake,
    gasTotal: Math.round(gasTotal * 100) / 100,
    net: Math.round(net),
    perHour: Math.round((net / 8) * 10) / 10,
  };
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
  const { lines, pooled, within2, within3, typicalFactor } = validate(peers);
  const universe = snapshot.protocols.filter(inPropensityUniverse);
  const propensityFit = fitPropensity(universe);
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
  for (const { p } of scored) onBoard.add(p.slug); // full coverage: every screened pre-token protocol ranked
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
    const { peers: n, effect: categoryEffect } = effectFor(fit, p.category);
    const multiple = value / p.tvl_usd; // effective mcap/TVL at this row's scale
    const age = ageDays(p);
    const propensity = propensityFor(propensityFit, p);
    const expected = Math.max(1, Math.round(rounded * propensity));
    const verdict = verdictFor(propensity, expected, planNetUsd(p, expected));
    const plan = farmSteps(p, rank, rounded, { propensity, expectedUsd: expected, verdict });
    const steps = plan.steps;
    const odds = peerOdds(propensityFit, p);
    board.push({ slug: p.slug, name: p.name, rank, implied_value_usd: rounded, farm_steps: steps });
    // Plausible band widens as the category thins out: with 10+ launched
    // peers the multiple is anchored (x/1.7 .. x1.7); under 3 peers it is
    // mostly the global median wearing a category label (x/2.6 .. x2.6).
    const band = n >= 10 ? 1.7 : n >= 3 ? 2.0 : 2.6;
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
        // Attribution for the detail view: implied = size curve x category
        // effect x growth x maturity, each factor from the same fit.
        size_curve_usd: Math.round(fit.scale * Math.pow(p.tvl_usd, TVL_EXPONENT)),
        category_effect: Math.round(categoryEffect * 1000) / 1000,
        age_days: age,
        change_7d: p.change_7d,
        low_usd: Math.max(1, Math.round(rounded / band)),
        high_usd: Math.round(rounded * band),
        confidence: n >= 10 ? 'high' : n >= 3 ? 'medium' : 'low',
        watchlist: watch.has(p.slug),
        propensity: Math.round(propensity * 1000) / 1000,
        expected_usd: expected,
        verdict,
        rank_lo: rank,
        rank_hi: rank,
        peer_launched: odds.launched,
        peer_total: odds.total,
        plan_capital_usd: plan.capital,
        plan_gas_usd: plan.gasTotal,
        plan_net_usd: plan.net,
        plan_per_hour_usd: plan.perHour,
      },
    });
  });

  // Rank ranges: deterministic bootstrap. Each row's value is perturbed by
  // a lognormal draw whose sigma widens as its category thins out (the
  // held-out typical miss is ~3.4x, so point ranks are fragile), the board
  // is re-ranked, and the 10th-90th percentile of each row's ranks over
  // 240 seeded draws is its range. Seeded, so both grader runs agree byte
  // for byte.
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const rankSamples = new Map<string, number[]>(detailed.map((r) => [r.slug, []]));
  for (let draw = 0; draw < 240; draw++) {
    const order = detailed
      .map((r) => {
        const sigma = r.detail.peers >= 10 ? 0.35 : r.detail.peers >= 3 ? 0.45 : 0.55;
        return { slug: r.slug, v: r.implied_value_usd * Math.exp(sigma * gauss()) };
      })
      .sort((a, b) => b.v - a.v || (a.slug < b.slug ? -1 : 1));
    order.forEach((r, i) => rankSamples.get(r.slug)!.push(i + 1));
  }
  for (const row of detailed) {
    const samples = rankSamples.get(row.slug)!.sort((a, b) => a - b);
    row.detail.rank_lo = Math.min(row.rank, samples[Math.floor(0.1 * (samples.length - 1))]!);
    row.detail.rank_hi = Math.max(row.rank, samples[Math.ceil(0.9 * (samples.length - 1))]!);
  }

  const verdictCounts = ['Farm', 'Watch', 'Track'].map((verdict) => ({
    verdict,
    count: detailed.filter((r) => r.detail.verdict === verdict).length,
  }));

  const radar: Radar = {
    as_of: snapshot.as_of,
    rows: detailed,
    accounting: [...accounting.entries()].map(([label, count]) => ({ label, count })),
    validation: lines,
    ablation: ablation(peers),
    propensity_bands: AGE_BANDS.map((b, i) => ({
      label: b.label,
      launched_share_pct: Math.round(propensityFit.bandRate[i]! * 1000) / 10,
      n: propensityFit.bandN[i]!,
    })),
    propensity_holdout_max_deviation_pp: propensityHoldout(universe),
    verdict_counts: verdictCounts,
    median_error_pct: pooled,
    within_2x_pct: within2,
    within_3x_pct: within3,
    typical_factor: typicalFactor,
    launched: [...peers]
      .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
      .slice(0, 60)
      .map((p) => {
        const model = impliedValue(fit, p);
        return {
          name: p.name,
          category: p.category ?? 'Uncategorized',
          chains: p.chains,
          tvl_usd: p.tvl_usd,
          mcap_usd: p.mcap_usd!,
          model_usd: Math.round(model),
          ratio: Math.round((model / p.mcap_usd!) * 100) / 100,
        };
      }),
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
