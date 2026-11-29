// Builds the spike data directory (deploy/spike/data/v1) from a local pipeline output (out/v1).
//
// Needs Node 22.18 or newer: it imports ../src/spike/syntheticSet.ts through Node's built-in
// TypeScript type stripping.
//
// Rules:
//   - Reads only from --from, writes only into --out. It refuses an --out equal to or inside
//     --from or <repo>/out/v1, because the pipeline swaps that directory atomically.
//   - meta.json, families.json, categories.json and every --sets file are copied byte for byte.
//   - sets/<synthetic>.json is generated from the --pool sets (deterministic for one --seed).
//   - sets/index.json is the real index plus one appended entry for the synthetic set.
//   - Exits 1 naming the file on any error, or when the synthetic set does not have exactly
//     --count distinct (partNum, colorId) keys.
//
// The default --from is the local pipeline output; it is gitignored, so run the pipeline first
// or pass --from explicitly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSyntheticSet } from '../src/spike/syntheticSet.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function fail(message) {
  console.error(`build-spike-data: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = {
    from: path.join(repoRoot, 'out/v1'),
    out: path.join(repoRoot, 'deploy/spike/data/v1'),
    sets: '31388-1',
    pool: 'BIGBOX-1,71799-1,72153-1,71741-1',
    synthetic: 'SYNTH1500-1',
    count: '1500',
    seed: '20261128',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--') || !(arg.slice(2) in opts)) fail(`unknown argument ${arg}`);
    const value = argv[++i];
    if (value === undefined) fail(`${arg} needs a value`);
    opts[arg.slice(2)] = value;
  }
  return opts;
}

const isInside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fail(`${file}: ${e.message}`);
  }
}

const opts = parseArgs(process.argv.slice(2));
const from = path.resolve(opts.from);
const out = path.resolve(opts.out);
const count = Number(opts.count);
const seed = Number(opts.seed);
if (!Number.isInteger(count) || count < 1) fail(`--count ${opts.count} is not a positive integer`);
if (!Number.isInteger(seed)) fail(`--seed ${opts.seed} is not an integer`);
if (isInside(out, from) || isInside(out, path.join(repoRoot, 'out/v1'))) {
  fail(`refusing to write into ${out}: it is the pipeline output (${from}) or inside it`);
}
if (!fs.existsSync(path.join(from, 'meta.json'))) {
  fail(`${path.join(from, 'meta.json')} not found; run the pipeline or pass --from`);
}

const written = [];
function write(rel, data) {
  const file = path.join(out, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  written.push([rel, data.length]);
}

try {
  for (const name of ['meta.json', 'families.json', 'categories.json']) {
    write(name, fs.readFileSync(path.join(from, name)));
  }
  const setNums = opts.sets.split(',').filter(Boolean);
  for (const setNum of setNums) {
    write(`sets/${setNum}.json`, fs.readFileSync(path.join(from, 'sets', `${setNum}.json`)));
  }

  const pool = opts.pool
    .split(',')
    .filter(Boolean)
    .flatMap((setNum) => readJson(path.join(from, 'sets', `${setNum}.json`)).parts);
  const meta = readJson(path.join(from, 'meta.json'));
  const dataVersion = String(meta.dataVersion ?? meta.data_version ?? '');
  const year = Number(dataVersion.slice(0, 4));
  if (!Number.isInteger(year)) fail(`${path.join(from, 'meta.json')}: no dataVersion with a year`);

  const name = 'Synthetic worst case, 1,500 rows';
  const synthetic = buildSyntheticSet(pool, {
    count,
    seed,
    setNum: opts.synthetic,
    name,
    year,
    dataVersion,
  });
  const keys = new Set(synthetic.parts.map((p) => `${p.partNum}:${p.colorId}`));
  if (synthetic.parts.length !== count || keys.size !== count) {
    fail(`sets/${opts.synthetic}.json has ${keys.size} distinct keys, ${count} needed`);
  }
  write(`sets/${opts.synthetic}.json`, Buffer.from(JSON.stringify(synthetic)));

  const index = readJson(path.join(from, 'sets', 'index.json'));
  if (!Array.isArray(index)) fail(`${path.join(from, 'sets', 'index.json')} is not an array`);
  index.push({
    setNum: opts.synthetic,
    name,
    year,
    numParts: synthetic.parts.reduce((sum, p) => sum + p.quantity, 0),
    imgUrl: null,
  });
  write('sets/index.json', Buffer.from(JSON.stringify(index)));
} catch (e) {
  fail(e.message);
}

for (const [rel, size] of written) console.log(`${rel}  ${size} bytes`);
console.log(`wrote ${written.length} files into ${out}`);
