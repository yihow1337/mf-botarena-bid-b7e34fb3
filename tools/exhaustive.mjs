// Exhaustive verification of the BotArena entry (not part of the graded program).
//
//   node tools/exhaustive.mjs
//
// A moment is five small numbers, so the whole input domain of one line is finite:
// 30 orders x 5 sizes x 21 ceilings x 25 capacities x 2 seats = 157,500 moments.
// This runs the real program over every one of them (in chunks of 6,000, the largest N
// the rules allow) and checks each answer against the bounty's rule:
//   pass, or a whole number b with 3*size < b <= ceiling and size <= capacity,
// and that it passes exactly where no valid bid exists. It also checks that the program
// bids wherever a valid bid exists, which is stronger than the rules ask for, and that
// every chunk's answer repeats byte for byte on a second run.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHUNK = 6000;

const moments = [];
for (let order = 1; order <= 30; order++)
  for (let size = 1; size <= 5; size++)
    for (let ceiling = 8; ceiling <= 28; ceiling++)
      for (let capacity = 0; capacity <= 24; capacity++)
        for (let seat = 1; seat <= 2; seat++) moments.push([order, size, ceiling, capacity, seat]);

console.log(`${moments.length} moments = the whole input domain of one line`);

const dir = mkdtempSync(join(tmpdir(), 'botarena-ex-'));
const inDir = join(dir, 'input');
const outDir = join(dir, 'output');

let bad = 0;
let bids = 0;
let passes = 0;
let slowest = 0;
const seenBid = new Set();

for (let start = 0; start < moments.length; start += CHUNK) {
  const chunk = moments.slice(start, start + CHUNK);
  const id = `chunk${start}`;
  rmSync(inDir, { recursive: true, force: true });
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(inDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(inDir, `${id}.in`), `${chunk.length}\n${chunk.map((m) => m.join(' ')).join('\n')}\n`);

  const bytes = [];
  for (let r = 0; r < 2; r++) {
    rmSync(join(outDir, `${id}.out`), { force: true });
    const t0 = process.hrtime.bigint();
    const p = spawnSync(process.execPath, [join(root, 'main.ts')], {
      env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'buffer',
    });
    slowest = Math.max(slowest, Number(process.hrtime.bigint() - t0) / 1e6);
    if (p.status !== 0) {
      console.log(`FAIL ${id}: exit ${p.status}: ${String(p.stderr).slice(0, 300)}`);
      process.exit(1);
    }
    bytes.push(readFileSync(join(outDir, `${id}.out`)));
  }
  if (!bytes[0].equals(bytes[1])) {
    console.log(`FAIL ${id}: two runs wrote different bytes`);
    process.exit(1);
  }

  const lines = bytes[0].toString('utf8').split('\n');
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length !== chunk.length) {
    console.log(`FAIL ${id}: ${lines.length} lines for ${chunk.length} moments`);
    process.exit(1);
  }

  for (let i = 0; i < chunk.length; i++) {
    const [order, size, ceiling, capacity, seat] = chunk[i];
    const cost = 3 * size;
    const valid = size <= capacity && ceiling > cost;
    const line = lines[i];
    const show = `order=${order} size=${size} ceiling=${ceiling} capacity=${capacity} seat=${seat}`;
    if (line === 'pass') {
      passes++;
      if (valid && bad++ < 10) console.log(`FAIL passed where a valid bid exists: ${show}`);
      continue;
    }
    bids++;
    if (!/^[1-9][0-9]{0,8}$/.test(line)) {
      if (bad++ < 10) console.log(`FAIL not pass and not a plain whole number ${JSON.stringify(line)}: ${show}`);
      continue;
    }
    const bid = Number(line);
    if (!valid) {
      if (bad++ < 10) console.log(`FAIL bid ${bid} where no valid bid exists: ${show}`);
      continue;
    }
    if (bid <= cost || bid > ceiling) {
      if (bad++ < 10) console.log(`FAIL bid ${bid} outside [${cost + 1}, ${ceiling}]: ${show}`);
      continue;
    }
    seenBid.add(`${size} ${ceiling} ${capacity}`);
  }
}

rmSync(dir, { recursive: true, force: true });

const expectedValid = moments.filter(([, s, c, k]) => s <= k && c > 3 * s).length;
console.log(`bids ${bids}, passes ${passes}, moments with a valid bid ${expectedValid}`);
console.log(`distinct (size, ceiling, capacity) answered with a bid: ${seenBid.size} of 2001 that allow one`);
console.log(`slowest run ${slowest.toFixed(0)} ms (cap 3000 ms)`);
if (bad > 0 || bids !== expectedValid || passes !== moments.length - expectedValid) {
  console.log(`\nEXHAUSTIVE CHECK FAILED (${bad} bad answers)`);
  process.exit(1);
}
console.log('\nEXHAUSTIVE CHECK PASSED: every one of the 157,500 possible moments is answered validly');
