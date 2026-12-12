// Token-launch radar — entry point (token-radar-01). Node 22, standard
// library only, no network, deterministic: the same snapshot always yields
// the same bytes, because the grader runs this program twice and compares.
//
//   node main.ts --input <snapshot.json|dir> [--output <dir>]
//
// Reads the sealed DefiLlama snapshot, scores every pre-token protocol with
// the model in lib/model.ts (implied value for the ranking; a second
// propensity/expected-value layer for the Farm / Watch / Track verdicts),
// then writes into the output directory:
//   board.json    the ranked board the gate checks
//   data.js       the same board plus model detail, for the dashboard
//   dashboard/    a copy of this repository's static dashboard
//   screenshots/  a copy of this repository's screenshots
//   dossier.json  the judge's summary, written last with the vendored
//                 make.fun library (the grader rebuilds it and compares)
// MAKEFUN_OUTPUT_DIR stands in for /output outside the grader's container.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

function flagValue(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && process.argv[at + 1] !== undefined) return process.argv[at + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? undefined : eq.slice(name.length + 3);
}

const inputPath = flagValue('input') ?? '/input';
const snapshotFile = inputPath.endsWith('.json') ? inputPath : join(inputPath, 'snapshot.json');
if (!existsSync(snapshotFile)) {
  process.stderr.write(`radar: no snapshot at ${snapshotFile} (pass --input or mount /input)\n`);
  process.exit(2);
}
const outDir = flagValue('output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const snapshot = parseSnapshot(readFileSync(snapshotFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const problem = boardIssue(board, snapshot);
if (problem !== null) {
  process.stderr.write(`radar: refusing to write a board the gate would reject: ${problem}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

function copyFlat(from: string, to: string): string[] {
  const names: string[] = [];
  if (!existsSync(from)) return names;
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    names.push(name);
  }
  return names;
}

copyFlat(join(root, 'dashboard'), join(outDir, 'dashboard'));
const images = copyFlat(join(root, 'screenshots'), join(outDir, 'screenshots'));
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
if (images.length < 3 || images.length > 4) {
  process.stderr.write(`radar: screenshots/ holds ${images.length} images, the gate wants 3 or 4\n`);
  process.exit(1);
}
for (const name of images) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`radar: bad screenshot name ${name}\n`);
    process.exit(1);
  }
}

// Caps from the competition's gate: the text cap shapes the dossier bytes,
// the rest refuse outright. The dossier must be written last and untouched.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: 65_536,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `radar: ${snapshot.protocols.length} protocols in, ${radar.candidate_size} passed the screen, ` +
    `${board.length} rows on the board; held-out median error ${radar.median_error_pct}%\n`,
);
