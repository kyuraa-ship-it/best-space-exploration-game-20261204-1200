// Galaxy generation for Farlight Drift.
//
// Builds the star map once per expedition: systems scattered with a minimum
// separation, each holding planets whose hidden traits (deposits, ruins,
// anomalies, derelicts, hazards) are what scanning exists to reveal. The five
// Meridian Chart fragments sit on anomaly worlds in the far systems, so the
// map itself rewards pushing outward.

import { GALAXY, CHART_FRAGMENTS_TO_WIN } from './config.js';
import { makeRng, deriveRng, rngRange, rngInt, rngPick, rngChance, makeStarName, makePlanetName } from './random.js';

export const PLANET_TYPES = ['rocky', 'ocean', 'gas', 'ice', 'lava', 'ringed'];

const STAR_HUES = [42, 28, 205, 190, 12, 55, 225];

function scatterSystems(rng) {
  const systems = [];
  let guard = 0;
  while (systems.length < GALAXY.systems && guard < 4000) {
    guard += 1;
    const x = rngRange(rng, 90, GALAXY.width - 90);
    const y = rngRange(rng, 80, GALAXY.height - 80);
    const clear = systems.every((s) => Math.hypot(s.x - x, s.y - y) >= GALAXY.minSeparation);
    if (clear) systems.push({ x, y });
  }
  return systems;
}

function rollTraits(rng, distanceRatio, inNebula) {
  // Richer worlds further out: deposits and ruins scale with distance,
  // and nebulae sweeten deposits while hiding more hazards.
  const richness = 0.35 + distanceRatio * 0.9 + (inNebula ? 0.35 : 0);
  const deposits = rngChance(rng, Math.min(0.85, richness))
    ? rngInt(rng, 1, Math.max(1, Math.round(richness * 3)))
    : 0;
  return {
    deposits, // 0..3 ore richness, 0 = barren
    ruins: rngChance(rng, 0.16 + distanceRatio * 0.22),
    anomaly: rngChance(rng, 0.13 + distanceRatio * 0.2) ? 'unknown' : null,
    derelict: rngChance(rng, 0.1 + distanceRatio * 0.12),
    hazard: rngChance(rng, 0.1 + distanceRatio * 0.18 + (inNebula ? 0.12 : 0)),
  };
}

function buildPlanets(rng, system, distanceRatio) {
  const count = rngInt(rng, 2, 5);
  const planets = [];
  for (let i = 0; i < count; i += 1) {
    const type = rngPick(rng, PLANET_TYPES);
    const traits = rollTraits(rng, distanceRatio, system.nebula);
    planets.push({
      id: `${system.id}-p${i}`,
      name: makePlanetName(rng, system.name, i),
      type,
      orbitRadius: 130 + i * 95 + rngRange(rng, -18, 18),
      angle: rngRange(rng, 0, Math.PI * 2),
      orbitSpeed: rngRange(rng, 0.008, 0.03) * (rngChance(rng, 0.5) ? 1 : -1),
      size: type === 'gas' || type === 'ringed' ? rngRange(rng, 30, 44) : rngRange(rng, 16, 27),
      hue: rngInt(rng, 0, 359),
      seed: rngInt(rng, 1, 1e9),
      traits,
      depositsLeft: traits.deposits * 14,
      scanned: false,
      minedOut: false,
      looted: false,
    });
  }
  return planets;
}

function placeChartFragments(rng, systems, home) {
  // Fragments hide in anomalies of the far systems, spread apart so no
  // single neighbourhood holds two.
  const far = systems
    .filter((s) => s.id !== home.id)
    .sort((a, b) => b.distanceFromHome - a.distanceFromHome);
  const hosts = [];
  for (const system of far) {
    if (hosts.length >= CHART_FRAGMENTS_TO_WIN) break;
    const spaced = hosts.every((h) => Math.hypot(h.x - system.x, h.y - system.y) > 260);
    if (!spaced) continue;
    const planet = system.planets.find((p) => p.traits.anomaly) ?? system.planets[0];
    planet.traits.anomaly = 'fragment';
    hosts.push(system);
  }
  // Any anomaly that is not a fragment is a trap: a flare that bites the hull.
  for (const system of systems) {
    for (const planet of system.planets) {
      if (planet.traits.anomaly === 'unknown') planet.traits.anomaly = 'trap';
    }
  }
}

function buildLanes(systems) {
  const lanes = [];
  const seen = new Set();
  for (const system of systems) {
    const neighbours = systems
      .filter((s) => s.id !== system.id)
      .sort((a, b) => systemDistance(system, a) - systemDistance(system, b))
      .slice(0, GALAXY.laneNeighbours);
    for (const other of neighbours) {
      const key = [system.id, other.id].sort().join(':');
      if (!seen.has(key)) {
        seen.add(key);
        lanes.push([system.id, other.id]);
      }
    }
  }
  return lanes;
}

export function systemDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function generateGalaxy(seed) {
  const rng = makeRng(seed);
  const flavour = deriveRng(seed, 7);
  const points = scatterSystems(rng);
  const usedNames = new Set();
  const systems = points.map((point, i) => {
    let name = makeStarName(flavour);
    while (usedNames.has(name)) name = makeStarName(flavour);
    usedNames.add(name);
    return {
      id: `sys-${i}`,
      name,
      x: point.x,
      y: point.y,
      starHue: rngPick(flavour, STAR_HUES),
      starSize: rngRange(flavour, 7, 12),
      nebula: false,
      station: false,
      planets: [],
      distanceFromHome: 0,
      visited: false,
    };
  });

  // Home is the system nearest the map's heart; Solace Station orbits there.
  const home = systems.reduce((best, s) => {
    const d = Math.hypot(s.x - GALAXY.width / 2, s.y - GALAXY.height / 2);
    return d < best.d ? { s, d } : best;
  }, { s: systems[0], d: Infinity }).s;
  home.name = 'Solace';
  home.station = true;
  home.visited = true;

  const maxDistance = Math.max(...systems.map((s) => systemDistance(home, s)));
  for (const system of systems) {
    system.distanceFromHome = systemDistance(home, system);
    const ratio = system.distanceFromHome / maxDistance;
    if (system.id !== home.id) {
      system.nebula = rngChance(rng, GALAXY.nebulaChance);
      system.station = rngChance(rng, GALAXY.stationChance);
    }
    system.planets = buildPlanets(rng, system, ratio);
  }
  // Home worlds are gentle: no hazards, a little ore to learn mining on.
  for (const planet of home.planets) {
    planet.traits.hazard = false;
    planet.traits.anomaly = null;
    if (planet.traits.deposits === 0) planet.traits.deposits = 1;
    planet.depositsLeft = planet.traits.deposits * 14;
  }

  placeChartFragments(rng, systems, home);
  return { systems, lanes: buildLanes(systems), homeId: home.id };
}

export function systemById(galaxy, id) {
  return galaxy.systems.find((s) => s.id === id);
}

export function stationSystems(galaxy) {
  return galaxy.systems.filter((s) => s.station);
}
