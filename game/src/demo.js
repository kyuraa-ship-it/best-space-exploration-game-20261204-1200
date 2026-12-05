// Demo states for screenshots and headless checks.
//
// Each demo drives the real expedition actions (jumps, scans, trades) to
// reach a legitimate mid-game moment, then poses the ship so a screenshot
// shows the game at its most complete: ship on the map, planets worth
// reaching, resource figures, and a log of what was found.

import { jumpToSystem, revealPlanet, investigatePlanet, mineTick, dock, logTradeResult, currentSystem } from './expedition.js';
import { systemDistance } from './galaxy.js';
import { planetPosition } from './scan.js';
import { sellOre } from './economy.js';

function richestSystem(exp) {
  let best = null;
  let bestScore = -1;
  for (const system of exp.galaxy.systems) {
    if (system.id === exp.galaxy.homeId) continue;
    const score = system.planets.reduce((sum, p) => {
      return sum + p.traits.deposits * 2 + (p.traits.ruins ? 2 : 0) + (p.traits.anomaly ? 3 : 0) + (p.type === 'ringed' ? 2 : 0);
    }, 0) + (system.nebula ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = system;
    }
  }
  return best;
}

// Hop toward a target system through reachable neighbours, the way a
// player would, until we arrive or run out of hops.
function travelToward(exp, targetId, maxHops = 6) {
  for (let hop = 0; hop < maxHops && exp.systemId !== targetId; hop += 1) {
    const here = currentSystem(exp);
    const target = exp.galaxy.systems.find((s) => s.id === targetId);
    const candidates = exp.galaxy.systems
      .filter((s) => s.id !== here.id)
      .sort((a, b) => systemDistance(a, target) - systemDistance(b, target));
    let moved = false;
    for (const candidate of candidates) {
      const result = jumpToSystem(exp, candidate.id);
      if (result.ok) {
        moved = true;
        break;
      }
    }
    if (!moved) break;
    exp.pendingEvent = null; // demos pose quiet moments
  }
}

// Pose the ship on the run from the star out to the hero planet, nose
// toward it and burning: star, hero and neighbouring worlds share the
// frame instead of one planet alone in the dark.
function poseShipToward(exp, planet, fraction) {
  const pos = planetPosition(planet);
  exp.ship.x = pos.x * fraction;
  exp.ship.y = pos.y * fraction;
  const dx = pos.x - exp.ship.x;
  const dy = pos.y - exp.ship.y;
  exp.ship.angle = Math.atan2(dy, dx);
  exp.ship.vx = Math.cos(exp.ship.angle) * 70;
  exp.ship.vy = Math.sin(exp.ship.angle) * 70;
  exp.ship.thrusting = true;
  exp.selectedPlanetId = planet.id;
}

// demo=1 — the cover: a survey already paying off. The ship has scanned
// the system, recovered a chart fragment, loaded ore, and is burning
// toward the next world with a fresh scan pulse in flight.
export function setupCoverDemo(exp, extras) {
  // Prefer a fragment-host system so the cover shows a fragment recovered.
  const fragmentHosts = exp.galaxy.systems.filter((s) => s.planets.some((p) => p.traits.anomaly === 'fragment'));
  const target = fragmentHosts.length
    ? fragmentHosts.sort((a, b) => b.planets.length - a.planets.length)[0]
    : richestSystem(exp);
  travelToward(exp, target.id);
  const system = currentSystem(exp);
  for (const planet of system.planets) revealPlanet(exp, planet);
  const fragmentPlanet = system.planets.find((p) => p.traits.anomaly === 'fragment')
    ?? system.planets.find((p) => p.traits.anomaly);
  if (fragmentPlanet) investigatePlanet(exp, fragmentPlanet);
  const mineTarget = [...system.planets].sort((a, b) => b.traits.deposits - a.traits.deposits)[0];
  if (mineTarget && mineTarget.traits.deposits > 0) {
    for (let i = 0; i < 4; i += 1) mineTick(exp, mineTarget, 2);
  }
  const hero = system.planets.find((p) => p.type === 'ringed') ?? fragmentPlanet ?? system.planets[0];
  poseShipToward(exp, hero, 0.52);
  extras.pulse = { x: exp.ship.x, y: exp.ship.y, radius: 40, maxRadius: 420, revealed: system.planets.map((p) => p.id), done: false };
  return extras;
}

// demo=2 — the galaxy map with a jump plotted.
export function setupGalaxyDemo(exp, extras) {
  const target = richestSystem(exp);
  travelToward(exp, target.id, 2);
  exp.view = 'galaxy';
  const here = currentSystem(exp);
  const options = exp.galaxy.systems
    .filter((s) => s.id !== here.id)
    .sort((a, b) => systemDistance(here, a) - systemDistance(here, b));
  extras.selectedSystemId = options[0]?.id ?? null;
  return extras;
}

// demo=3 — docked, trading ore and eyeing upgrades.
export function setupStationDemo(exp, extras) {
  const target = richestSystem(exp);
  travelToward(exp, target.id);
  const system = currentSystem(exp);
  for (const planet of system.planets) revealPlanet(exp, planet);
  exp.ship.cargo = 26;
  exp.ship.credits += 340;
  exp.ship.hull = 72;
  exp.ship.fuel = 41;
  const station = exp.galaxy.systems.find((s) => s.station && s.id !== exp.systemId) ?? system;
  travelToward(exp, station.id);
  dock(exp);
  const sale = sellOre(exp.ship);
  if (sale.ok) logTradeResult(exp, `Sold ${sale.sold} ore for ${sale.earned} credits.`);
  return extras;
}

// demo=4 — the moment a scan answers on an anomaly world.
export function setupScanDemo(exp, extras) {
  const fragmentHost = exp.galaxy.systems.find((s) => s.planets.some((p) => p.traits.anomaly === 'fragment'));
  travelToward(exp, fragmentHost.id);
  const system = currentSystem(exp);
  const hero = system.planets.find((p) => p.traits.anomaly === 'fragment');
  revealPlanet(exp, hero);
  for (const planet of system.planets) {
    if (planet.id !== hero.id) revealPlanet(exp, planet);
  }
  poseShipToward(exp, hero, 0.58);
  extras.pulse = { x: exp.ship.x, y: exp.ship.y, radius: 60, maxRadius: 420, revealed: [hero.id], done: false };
  extras.flashPlanetId = hero.id;
  return extras;
}

export function setupDemo(exp, demoId, extras) {
  if (demoId === '1') return setupCoverDemo(exp, extras);
  if (demoId === '2') return setupGalaxyDemo(exp, extras);
  if (demoId === '3') return setupStationDemo(exp, extras);
  if (demoId === '4') return setupScanDemo(exp, extras);
  return extras;
}
