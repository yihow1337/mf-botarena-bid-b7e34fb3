// Local test harness for the BotArena bidding entry (not part of the graded program).
//
//   node tools/selftest.mjs [--kit <kit dir>] [--runs 2]
//
// For every kit example and for a set of generated stress/edge tests it:
//   1. lays the test out the way the grader does (one <id>.in in an input dir, an empty output dir),
//   2. runs `node main.ts` with MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR set, timing the whole run,
//   3. validates the answer itself (byte-exact rules from the bounty), and
//   4. runs the kit's sealed checker when the kit is available,
//   5. repeats every run and compares the bytes, which is the determinism check.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf(name);
  return i === -1 ? dflt : argv[i + 1];
};
const kit = resolve(argOf('--kit', resolve(root, '..', 'kit')));
const runs = Number(argOf('--runs', '2'));
const checker = join(kit, 'examples', 'reference', 'checker', 'pack', 'main.ts');
const hasChecker = existsSync(checker);

const COST = 3;
const MAX_BYTES = 262144;

/** Validate an answer exactly as the bounty's checker reads it. Returns null when valid. */
function validate(inputText, bytes, requireBid) {
  if (bytes.length > MAX_BYTES) return `answer over ${MAX_BYTES} bytes (${bytes.length})`;
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return 'answer is not valid UTF-8';
  }
  const inLines = inputText.split('\n');
  const n = Number(inLines[0]);
  const moments = [];
  for (let i = 1; i <= n; i++) moments.push(inLines[i].split(' ').map(Number));

  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[\t\v\f ]+$/, ''));
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length !== n) return `${lines.length} answer lines for ${n} moments`;

  let bids = 0;
  for (let i = 0; i < n; i++) {
    const line = lines[i];
    if (line === 'pass') continue;
    bids++;
    if (!/^[1-9][0-9]{0,8}$/.test(line)) return `line ${i + 1} is neither pass nor a plain whole number: ${JSON.stringify(line)}`;
    const bid = Number(line);
    const [, s, c, k] = moments[i];
    if (bid <= COST * s) return `line ${i + 1}: bid ${bid} is not above the cost ${COST * s}`;
    if (bid > c) return `line ${i + 1}: bid ${bid} is above the ceiling ${c}`;
    if (s > k) return `line ${i + 1}: bid without the capacity (size ${s}, capacity ${k})`;
  }
  const combos = new Set(moments.map(([, s, c, k]) => `${s} ${c} ${k}`)).size;
  if (bids === 0 && combos === 5 * 21 * 25) return 'no bid on a test that shows every size, ceiling and capacity';
  if (bids === 0 && requireBid) return 'no bid at all on a test where a valid bid exists';
  return null;
}

function runCase(id, inputText, requireBid) {
  const dir = mkdtempSync(join(tmpdir(), 'botarena-'));
  const inDir = join(dir, 'input');
  const outDir = join(dir, 'output');
  mkdirSync(inDir);
  mkdirSync(outDir);
  writeFileSync(join(inDir, `${id}.in`), inputText);

  const results = [];
  let worstMs = 0;
  for (let r = 0; r < runs; r++) {
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir);
    const t0 = process.hrtime.bigint();
    const p = spawnSync(process.execPath, [join(root, 'main.ts')], {
      env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'buffer',
    });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    worstMs = Math.max(worstMs, ms);
    if (p.status !== 0) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, why: `exit ${p.status}${p.signal ? ` signal ${p.signal}` : ''}: ${String(p.stderr).slice(0, 400)}`, ms: worstMs };
    }
    const produced = readdirSync(outDir);
    if (produced.length !== 1 || produced[0] !== `${id}.out`) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, why: `wrote ${JSON.stringify(produced)}, expected ["${id}.out"]`, ms: worstMs };
    }
    results.push(readFileSync(join(outDir, `${id}.out`)));
  }

  for (let r = 1; r < results.length; r++) {
    if (!results[0].equals(results[r])) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, why: 'two runs wrote different bytes (not deterministic)', ms: worstMs };
    }
  }

  const why = validate(inputText, results[0], requireBid);
  if (why !== null) {
    rmSync(dir, { recursive: true, force: true });
    return { ok: false, why, ms: worstMs };
  }

  let checked = '';
  if (hasChecker) {
    const inPath = join(inDir, `${id}.in`);
    const outPath = join(outDir, `${id}.out`);
    writeFileSync(outPath, results[0]);
    const c = spawnSync(process.execPath, [checker, inPath, inPath, outPath], { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' });
    if (c.status !== 0) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, why: `kit checker rejected: ${(c.stderr || '').trim()}`, ms: worstMs };
    }
    checked = ' checker:ok';
  }

  const bytes = results[0].length;
  rmSync(dir, { recursive: true, force: true });
  return { ok: true, ms: worstMs, bytes, checked };
}

// ---- generated tests -------------------------------------------------------

/** Deterministic 32-bit PRNG (mulberry32) so every generated test is reproducible. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pack = (rows) => `${rows.length}\n${rows.map((r) => r.join(' ')).join('\n')}\n`;
/** The lowest order number at which `spent` units can already be gone (5 per earlier order). */
const orderFor = (spent, r) => {
  const lo = Math.min(30, 1 + Math.ceil(spent / 5));
  return lo + Math.floor(r() * (31 - lo));
};

const generated = [];

{ // every combination of size, ceiling and capacity, shuffled: a bid is required here
  const r = rng(1);
  const rows = [];
  for (let s = 1; s <= 5; s++) for (let c = 8; c <= 28; c++) for (let k = 0; k <= 24; k++) rows.push([orderFor(24 - k, r), s, c, k, 1 + Math.floor(r() * 2)]);
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  generated.push(['gen-sweep', pack(rows), true]);
}

{ // boundaries: ceilings around the cost, capacities around the size, both seats, orders 1 and 30
  const rows = [];
  for (let s = 1; s <= 5; s++) {
    const cost = 3 * s;
    for (const c of [cost - 1, cost, cost + 1, cost + 2, 8, 28]) {
      if (c < 8 || c > 28) continue;
      for (const k of [0, s - 1, s, s + 1, 24]) {
        if (k < 0 || k > 24) continue;
        for (const seat of [1, 2]) for (const o of [1, 30]) rows.push([o === 1 ? 1 : 30, s, c, o === 1 ? 24 : k, seat]);
        for (const seat of [1, 2]) rows.push([Math.min(30, 1 + Math.ceil((24 - k) / 5)), s, c, k, seat]);
      }
    }
  }
  generated.push(['gen-boundaries', pack(rows), true]);
}

{ // no valid bid anywhere: every answer must be pass
  const r = rng(2);
  const rows = [];
  for (let i = 0; i < 400; i++) { // ceiling not above the cost
    const s = 3 + Math.floor(r() * 3);
    const c = 8 + Math.floor(r() * (3 * s - 8 + 1));
    const k = s + Math.floor(r() * (25 - s));
    rows.push([orderFor(24 - k, r), s, c, k, 1 + Math.floor(r() * 2)]);
  }
  for (let i = 0; i < 400; i++) { // capacity short of the size
    const s = 2 + Math.floor(r() * 4);
    const k = Math.floor(r() * s);
    const c = Math.max(3 * s + 1, 8) + Math.floor(r() * Math.max(1, 28 - Math.max(3 * s + 1, 8) + 1));
    rows.push([orderFor(24 - k, r), s, Math.min(28, c), k, 1 + Math.floor(r() * 2)]);
  }
  for (let i = 0; i < 400; i++) { // both reasons
    const s = 3 + Math.floor(r() * 3);
    const c = 8 + Math.floor(r() * (3 * s - 8 + 1));
    const k = Math.floor(r() * s);
    rows.push([orderFor(24 - k, r), s, c, k, 1 + Math.floor(r() * 2)]);
  }
  generated.push(['gen-novalid', pack(rows), false]);
}

{ // one moment with exactly one valid bid: ceiling one above the cost, capacity equal to the size
  generated.push(['gen-one', '1\n17 4 13 4 2\n', true]);
}

{ // smallest possible input
  generated.push(['gen-min', '1\n1 1 8 24 1\n', true]);
}

{ // first orders: every size and ceiling at order 1 with all 24 units, both seats
  const rows = [];
  for (let s = 1; s <= 5; s++) for (let c = 8; c <= 28; c++) for (const seat of [1, 2]) rows.push([1, s, c, 24, seat]);
  generated.push(['gen-first', pack(rows), true]);
}

{ // last orders: orders 26..30 with 0..8 units left
  const r = rng(3);
  const rows = [];
  for (let i = 0; i < 800; i++) {
    const o = 26 + Math.floor(r() * 5);
    rows.push([o, 1 + Math.floor(r() * 5), 8 + Math.floor(r() * 21), Math.floor(r() * 9), 1 + Math.floor(r() * 2)]);
  }
  generated.push(['gen-last', pack(rows), false]);
}

{ // duel records: 100 duels of 60 moments each, the maximum N of 6,000
  const r = rng(4);
  const rows = [];
  for (let d = 0; d < 100; d++) {
    const orders = [];
    for (let o = 1; o <= 30; o++) orders.push([1 + Math.floor(r() * 5), 8 + Math.floor(r() * 21)]);
    for (const seat of [1, 2]) {
      let cap = 24;
      for (let o = 1; o <= 30; o++) {
        const [s, c] = orders[o - 1];
        rows.push([o, s, c, cap, seat]);
        if (s <= cap && c > 3 * s && r() < 0.5) cap -= s;
      }
    }
  }
  generated.push(['gen-duels', pack(rows), true]);
}

{ // worst case for the writer: 6,000 moments that all take a bid, every line the widest
  const rows = [];
  for (let i = 0; i < 6000; i++) rows.push([1 + (i % 30), 1 + (i % 5), 28, 24, 1 + (i % 2)]);
  generated.push(['gen-max-bids', pack(rows), true]);
}

{ // a CRLF-free single line without a trailing newline is not legal input, but a huge all-pass test is
  const rows = [];
  for (let i = 0; i < 6000; i++) rows.push([1 + (i % 30), 5, 8, 0, 1 + (i % 2)]);
  generated.push(['gen-max-pass', pack(rows), false]);
}

// ---- run -------------------------------------------------------------------

const cases = [];
const exampleDir = join(kit, 'examples', 'input');
if (existsSync(exampleDir)) {
  for (const f of readdirSync(exampleDir).sort()) {
    if (!f.endsWith('.in')) continue;
    cases.push([f.slice(0, -3), readFileSync(join(exampleDir, f), 'utf8'), true]);
  }
}
for (const g of generated) cases.push(g);

let failed = 0;
let slowest = 0;
for (const [id, text, requireBid] of cases) {
  const n = Number(text.split('\n')[0]);
  const res = runCase(id, text, requireBid);
  slowest = Math.max(slowest, res.ms);
  if (res.ok) {
    console.log(`PASS ${id.padEnd(16)} n=${String(n).padStart(4)} ${res.bytes} bytes  worst ${res.ms.toFixed(0)} ms (${runs} runs, same bytes)${res.checked}`);
  } else {
    failed++;
    console.log(`FAIL ${id.padEnd(16)} n=${String(n).padStart(4)} ${res.why}`);
  }
}
console.log(`\n${cases.length - failed}/${cases.length} cases passed; slowest run ${slowest.toFixed(0)} ms (cap 3000 ms)${hasChecker ? '' : '; kit checker not found, used the built-in validator only'}`);
process.exit(failed === 0 ? 0 : 1);
