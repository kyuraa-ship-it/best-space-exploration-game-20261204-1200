# best-space-exploration-game-20261204-1200

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/kyuraa-ship-it/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/kyuraa-ship-it/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Farlight Drift** — a space exploration game. Pilot the survey ship ISS Farlight across a seeded galaxy of 26 star systems: thrust and drift between planets, fire scan pulses to reveal ore deposits, ruins, derelicts and anomalies, mine and trade at stations, buy drive/scanner/cargo upgrades, and recover the five Meridian Chart fragments hidden in the far systems — then bring them home to Solace Station before day 75. Plot multi-hop courses on the galaxy chart before you burn fuel: the planner prices every voyage in jumps, fuel, days and nebula crossings, and the deep frontier pays up to ×2.6 for charts, ore and salvage, so going further is a priced gamble. Ruin star-maps point at the next fragment; nebulae are rich and corrosive; an anomaly may hide a fragment or a flare, and only a Deep Scanner tells them apart. Every find lands in the expedition log, and an objective tracker always names the next step the survey is asking for.

## Run it

```sh
python3 -m http.server 8080 --directory game
```

Then open http://localhost:8080 in a desktop browser. Controls: W or hold mouse to thrust toward the pointer, A/D to turn, S to scan, E to investigate or mine, M for the galaxy map and jumps, click to select a planet or system.

The make.fun hand-in program is `main.ts` (Node 22, standard library only): it copies `game/` and `screenshots/` to the output directory and writes `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=g0wb6g14&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
