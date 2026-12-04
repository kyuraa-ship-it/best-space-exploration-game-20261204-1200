// Tuning constants for Farlight Drift: one place for every number that
// shapes a run, so balance changes never hide inside logic files.

export const DEFAULT_SEED = 20261204;

export const EXPEDITION_DAYS = 75; // return home with the charts by day 75
export const CHART_FRAGMENTS_TO_WIN = 5;

export const GALAXY = {
  systems: 26,
  width: 1600, // galaxy-map units
  height: 1000,
  minSeparation: 150,
  stationChance: 0.34, // share of systems with a dockable station
  nebulaChance: 0.22, // share of systems inside a nebula (rich, corrosive)
  laneNeighbours: 3, // lanes drawn to each system's nearest neighbours
};

export const SHIP = {
  startFuel: 100,
  maxFuel: 100,
  startHull: 100,
  maxHull: 100,
  startCredits: 120,
  cargoCapacity: 40, // ore units
  thrust: 260, // px/s^2 at full burn
  turnRate: 3.4, // rad/s toward the pointer or held turn key
  drag: 0.12, // gentle space drag so drift stays controllable
  thrustFuelPerSecond: 0.55,
  jumpFuelPerUnit: 0.055, // fuel per galaxy-map unit, before engine discount
  baseJumpRange: 330, // galaxy-map units per jump
};

export const SCAN = {
  baseRange: 420, // px in system view
  pulseSpeed: 620, // px/s the scan ring expands
  fuelCost: 1.5,
  cooldownSeconds: 1.2,
};

export const MINE = {
  range: 150, // px from a planet centre to mine it
  orePerSecond: 3,
  daysPerFullLoad: 1, // a full cargo hold of mining takes a day
};

export const ECONOMY = {
  orePrice: 6, // credits per ore unit at a station
  fuelPrice: 2, // credits per fuel unit
  repairPrice: 3, // credits per hull point
  artifactValue: [80, 220], // credits for a ruin artifact, by richness
  salvageValue: [40, 140],
  rescueReward: [60, 160],
};

export const UPGRADES = [
  {
    id: 'engine2', name: 'Ion Drive Mk II', price: 260,
    blurb: 'Jump range +45%, jump fuel -25%.',
    apply: (s) => { s.jumpRangeMul *= 1.45; s.jumpFuelMul *= 0.75; },
  },
  {
    id: 'engine3', name: 'Ion Drive Mk III', price: 520, requires: 'engine2',
    blurb: 'Jump range +40% again, jump fuel -20% again.',
    apply: (s) => { s.jumpRangeMul *= 1.4; s.jumpFuelMul *= 0.8; },
  },
  {
    id: 'scanner2', name: 'Deep Scanner', price: 220,
    blurb: 'Scan range +60%; anomalies read true (fragment or trap).',
    apply: (s) => { s.scanRangeMul *= 1.6; s.deepScan = true; },
  },
  {
    id: 'cargo2', name: 'Cargo Pod', price: 180,
    blurb: 'Cargo capacity +35 ore.',
    apply: (s) => { s.cargoCapacity += 35; },
  },
  {
    id: 'shield2', name: 'Ablative Shielding', price: 240,
    blurb: 'Nebula and hazard damage halved.',
    apply: (s) => { s.hazardMul *= 0.5; },
  },
  {
    id: 'tank2', name: 'Aux Fuel Tank', price: 200,
    blurb: 'Fuel capacity +50.',
    apply: (s) => { s.maxFuel += 50; },
  },
];

export const HAZARDS = {
  nebulaHullPerSecond: 0.55, // hull drain while flying a nebula system
  hazardPlanetHull: 7, // hull lost landing a scan on a hazard world
  stormHull: [5, 13],
  ambushHull: [8, 18],
};

export const SCORE = {
  perFragment: 1000,
  perDiscovery: 50,
  perDayLeft: 10,
};
