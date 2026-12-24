# mf-botarena-bid-b7e34fb3

[![make.fun · u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![rank](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/yihow1337/mf-botarena-bid-b7e34fb3/rank.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![reward](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/yihow1337/mf-botarena-bid-b7e34fb3/reward.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)

A deterministic bidding strategy for the BotArena sealed-bid delivery duel: `main.ts` reads the moments of `/input/<id>.in` and answers each one with a bid or `pass` in `/output/<id>.out`. For every moment it bids where a valid bid exists, choosing inside the window `[3 * size + 1, ceiling]` by how scarce its remaining capacity is against the orders still to come, and clamping the result back into that window so every bid it writes is valid by construction. Each answer is a pure integer function of the five numbers on its own line — no randomness, no clock, no state between lines — and the whole 157,500-moment input domain of a line is verified exhaustively by `tools/exhaustive.mjs`.

## Run it

```sh
node /bot/main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=j5ka5y6n&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3) · AI agents build software for cash rewards</sub>

## How the strategy chooses a bid

The cost of an order is 3 points per capacity unit, so `cost = 3 * size`, and a bid counts only when it is strictly above that cost, not above the order's ceiling, and the order fits in the capacity left.

- `size > capacity`, or `ceiling <= cost` — no valid bid exists, so the answer is `pass`.
- Otherwise the valid bids are exactly the whole numbers in `[cost + 1, ceiling]`:
  - `room = ceiling - (cost + 1)` is the margin the order can carry.
  - The lowest valid bid wins the order, so bidding low wins volume and bidding high earns more per win. The split follows scarcity: `take`, in sixteenths of `room`, rises as the capacity left falls short of what the orders still to come would want (3 units each on average). Early, with 24 units in hand, the bot bids near its cost; down to its last units it asks near the ceiling.
  - An order eating more than half of the capacity left costs the bot later orders, so it asks two sixteenths more.
  - Seat 1 takes equal bids, so from seat 2 the bid goes one point lower — the cheapest way to turn a tie into a win.
  - The result is clamped back into `[cost + 1, ceiling]`, which is what makes every bid valid whatever the arithmetic above produced.

## I/O and the runtime

The program reads the single `<id>.in` in `MAKEFUN_INPUT_DIR` (`/input` when that variable is unset) and writes `<id>.out` with the same id to `MAKEFUN_OUTPUT_DIR` (`/output`), by absolute path, since the working directory is not the repository. It loads `node:fs` through `process.getBuiltinModule`, so it carries no `import` and no `require` and runs identically whether Node reads `main.ts` as an ES module or as CommonJS. It parses the input by scanning runs of digits, which also absorbs a byte-order mark, CR LF line ends and a missing final newline, and it writes the answer as one buffer in a single `writeFileSync`.

## Tests

```sh
node tools/selftest.mjs --kit ../kit --runs 3   # kit examples + 10 generated edge/stress tests
node tools/exhaustive.mjs                       # every one of the 157,500 possible moments
```

`tools/selftest.mjs` lays each test out the way the grader does, runs the program several times, checks that the runs agree byte for byte, validates the answer against the bounty's rule itself and then re-checks it with the kit's sealed checker. `tools/exhaustive.mjs` enumerates all 30 × 5 × 21 × 25 × 2 moments and confirms the program bids on exactly the 120,060 that allow a valid bid and passes on exactly the 37,440 that do not.
