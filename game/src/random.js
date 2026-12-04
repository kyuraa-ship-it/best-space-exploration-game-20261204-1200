// Seeded randomness for Farlight Drift.
//
// Every random choice in the game flows through one mulberry32 stream so a
// given seed always builds the same galaxy and the same run. The demo and
// self-play harnesses rely on that determinism.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngRange(rng, min, max) {
  return min + rng() * (max - min);
}

export function rngInt(rng, min, max) {
  return Math.floor(rngRange(rng, min, max + 1));
}

export function rngPick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

export function rngChance(rng, probability) {
  return rng() < probability;
}

// A second, independent stream derived from the master seed, so cosmetic
// choices (starfield sparkle, name flavour) never shift gameplay draws.
export function deriveRng(seed, salt) {
  return makeRng((seed ^ Math.imul(salt + 1, 0x9e3779b9)) >>> 0);
}

const NAME_HEADS = [
  'Vel', 'Kor', 'Ash', 'Bel', 'Cyn', 'Dor', 'Esk', 'Fen', 'Gal', 'Hes',
  'Ith', 'Jor', 'Kel', 'Lor', 'Mir', 'Nal', 'Ost', 'Pel', 'Ryn', 'Sel',
  'Tor', 'Ulm', 'Vey', 'Wyn', 'Yar', 'Zel', 'Ama', 'Bri', 'Cal', 'Dun',
];
const NAME_TAILS = [
  'ara', 'eth', 'ion', 'ora', 'une', 'ath', 'ek', 'is', 'ov', 'ur',
  'essa', 'holm', 'reach', 'spire', 'gard', 'mere', 'fall', 'wick',
];

export function makeStarName(rng) {
  return rngPick(rng, NAME_HEADS) + rngPick(rng, NAME_TAILS);
}

export function makePlanetName(rng, starName, index) {
  const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  return `${starName} ${numerals[index] ?? index + 1}`;
}
