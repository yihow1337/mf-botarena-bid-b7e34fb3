// BotArena deterministic bidding strategy.
//
// THE NOTE: how the strategy chooses a bid.
//
// Each moment is "order size ceiling capacity seat". The bot's cost for the order is
// 3 points per capacity unit, so cost = 3 * size, and a bid counts only when it is
// strictly above that cost, not above the ceiling, and the order fits in the capacity
// left. So:
//   - size > capacity, or ceiling <= cost  ->  pass: no valid bid exists there.
//   - otherwise the valid bids are exactly the whole numbers in [cost + 1, ceiling],
//     and the strategy picks one inside that window:
//       * room = ceiling - (cost + 1) is how much margin the order can carry.
//       * The lowest valid bid wins, so bidding low wins orders and bidding high earns
//         more on the ones it wins. The split is driven by scarcity: with 24 units and
//         up to 30 orders ahead, capacity is the binding resource. `take` (in
//         sixteenths of the room) rises as the capacity left falls short of what the
//         orders still to come would want (3 units each on average), so an early bot
//         with plenty of capacity bids near its cost to win volume, and a bot down to
//         its last units asks near the ceiling.
//       * An order that would eat more than half of the capacity left costs the bot the
//         chance to take later orders, so it asks two sixteenths more.
//       * Seat 1 takes equal bids, so from seat 2 the bid goes one point lower, which is
//         the cheapest way to turn a tie into a win.
//       * The result is clamped back into [cost + 1, ceiling], so every bid this program
//         writes is valid by construction, whatever the arithmetic above produced.
//
// Deterministic: every answer is a pure integer function of the five numbers on its own
// line. No randomness, no clock, no entropy, no state carried between lines, no network,
// and no dependency beyond node:fs - so two runs on one input write the same bytes.

// node:fs without an import or a require: the program then runs the same whether Node
// reads main.ts as an ES module or as CommonJS, so no package.json can change its meaning.
const fs = process.getBuiltinModule('node:fs');

const inputDir: string = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir: string = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// /input holds exactly one <id>.in; the answer goes to /output/<id>.out with the same id.
// The names are sorted first, so the id never depends on the order the directory lists.
const names: string[] = fs.readdirSync(inputDir).sort();
let id = '';
let file = '';
for (const name of names) {
  if (name.length > 3 && name.endsWith('.in')) {
    id = name.slice(0, -3);
    file = name;
    break;
  }
}
if (file === '' && names.length > 0) {
  // No <id>.in at all: read the first file there, and answer under its name without
  // its extension. The name to read is kept apart from the id to answer under, so the
  // fallback reads the file that is really there rather than an <id>.in that is not.
  file = names[0];
  const dot = file.lastIndexOf('.');
  id = dot > 0 ? file.slice(0, dot) : file;
}

const buf = fs.readFileSync(`${inputDir}/${file}`);
const len = buf.length;
let p = 0;

/** The next run of digits in the file, as a number: skips spaces, CR, LF and a BOM alike. */
function nextInt(): number {
  let c = 0;
  while (p < len) {
    c = buf[p];
    if (c > 47 && c < 58) break;
    p++;
  }
  let v = 0;
  while (p < len) {
    c = buf[p];
    if (c < 48 || c > 57) break;
    v = v * 10 + (c - 48);
    p++;
  }
  return v;
}

const n = nextInt();
// Every answer line is at most "pass\n" (5 bytes) or a bid of at most 28 (3 bytes);
// 12 bytes a line leaves room for any number the parser could read.
const out = Buffer.allocUnsafe(n * 12 + 16);
let w = 0;

for (let i = 0; i < n; i++) {
  const order = nextInt();
  const size = nextInt();
  const ceiling = nextInt();
  const capacity = nextInt();
  const seat = nextInt();

  const cost = 3 * size;
  const low = cost + 1;
  if (size > capacity || ceiling < low) {
    // pass
    out[w] = 112;
    out[w + 1] = 97;
    out[w + 2] = 115;
    out[w + 3] = 115;
    out[w + 4] = 10;
    w += 5;
    continue;
  }

  const room = ceiling - low;
  let bid = low;
  if (room > 0) {
    const left = 31 - order; // orders still to come, this one included
    const need = left > 0 ? left * 3 : 3; // capacity an average run of them would want
    let take = ((16 * (need - capacity)) / need) | 0; // sixteenths of the room to ask for
    if (take < 1) take = 1;
    else if (take > 12) take = 12;
    if (size * 2 > capacity) take += 2; // holding the last units for a large order
    bid = low + (((room * take) / 16) | 0);
    if (seat === 2 && bid > low) bid--; // seat 1 wins equal bids, so seat 2 undercuts
    // Clamp: the one line that makes every bid valid, whatever came out above.
    if (bid < low) bid = low;
    else if (bid > ceiling) bid = ceiling;
  }

  let digits = 1;
  for (let q = bid; q > 9; q = (q / 10) | 0) digits++;
  let q = bid;
  for (let k = w + digits - 1; k >= w; k--) {
    out[k] = 48 + (q % 10);
    q = (q / 10) | 0;
  }
  w += digits;
  out[w] = 10;
  w++;
}

// The grader mounts an empty output directory; creating it is a no-op there and insurance
// anywhere it is handed over as a path that does not exist yet.
try {
  fs.mkdirSync(outputDir, { recursive: true });
} catch {
  // already there, or not ours to make: the write below is what matters.
}

fs.writeFileSync(`${outputDir}/${id}.out`, out.subarray(0, w));
