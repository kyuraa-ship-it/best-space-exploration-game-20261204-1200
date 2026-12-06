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
import { frontierMultiplier, plotCourse } from './course.js';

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
  exp.ship.vx = Math.cos(exp.ship.angle) * 115;
  exp.ship.vy = Math.sin(exp.ship.angle) * 115;
  exp.ship.thrusting = true;
  exp.selectedPlanetId = planet.id;
}

// demo=1 — the cover: a survey already paying off in the deep
// frontier. The ship has scanned the system (chart bounties in the
// log), recovered a chart fragment, loaded ore, and is burning along
// its plotted course toward the next world with a scan pulse in flight.
export function setupCoverDemo(exp, extras) {
  // The farthest fragment host: frontier bounties, richer worlds, and
  // a fragment recovered — the voyage at its most complete.
  const fragmentHosts = exp.galaxy.systems.filter((s) => s.planets.some((p) => p.traits.anomaly === 'fragment'));
  const target = fragmentHosts.length
    ? fragmentHosts.sort((a, b) => b.distanceFromHome - a.distanceFromHome)[0]
    : richestSystem(exp);
  exp.ship.fuel = 100;
  travelToward(exp, target.id, 10);
  const system = currentSystem(exp);
  for (const planet of system.planets) revealPlanet(exp, planet);
  const fragmentPlanet = system.planets.find((p) => p.traits.anomaly === 'fragment')
    ?? system.planets.find((p) => p.traits.anomaly);
  if (fragmentPlanet) investigatePlanet(exp, fragmentPlanet);
  const mineTarget = [...system.planets].sort((a, b) => b.traits.deposits - a.traits.deposits)[0];
  if (mineTarget && mineTarget.traits.deposits > 0) {
    for (let i = 0; i < 4; i += 1) mineTick(exp, mineTarget, 2);
  }
  exp.ship.fuel = 58;
  const hero = system.planets.find((p) => p.type === 'ringed' && p.id !== fragmentPlanet?.id)
    ?? system.planets.find((p) => p.traits.deposits > 0)
    ?? fragmentPlanet ?? system.planets[0];
  poseShipToward(exp, hero, 0.44);
  extras.pulse = { x: exp.ship.x, y: exp.ship.y, radius: 130, maxRadius: 420, revealed: system.planets.map((p) => p.id), done: false };
  return extras;
}

// demo=2 — the galaxy map with a multi-hop course plotted to a deep
// frontier fragment host: rings, hops, fuel and days all on the chart.
export function setupGalaxyDemo(exp, extras) {
  const target = richestSystem(exp);
  travelToward(exp, target.id, 2);
  exp.view = 'galaxy';
  const here = currentSystem(exp);
  // Plot the longest course whose destination stays on the open chart
  // (not under the planner panel), so the whole voyage — hops, rings
  // and endpoint — reads in one frame.
  const onChart = (s) => {
    const sx = s.x * (1280 / 1700) + 40;
    const sy = s.y * (720 / 1080) + 30;
    return sx > 300 && sx < 920 && sy > 110 && sy < 650;
  };
  let best = null;
  for (const s of exp.galaxy.systems) {
    if (s.id === here.id || !onChart(s)) continue;
    const course = plotCourse(exp.galaxy, exp.ship, here.id, s.id);
    if (!course.reachable) continue;
    const fragmentBonus = s.planets.some((p) => p.traits.anomaly === 'fragment') ? 2 : 0;
    const score = course.hops.length + fragmentBonus;
    if (!best || score > best.score) best = { id: s.id, score };
  }
  extras.selectedSystemId = best?.id ?? null;
  return extras;
}

// demo=3 — docked at a frontier station, selling ore at the frontier
// price and eyeing upgrades, the ship tied to the docking ring.
export function setupStationDemo(exp, extras) {
  const target = richestSystem(exp);
  exp.ship.fuel = 100;
  travelToward(exp, target.id, 10);
  const system = currentSystem(exp);
  for (const planet of system.planets) revealPlanet(exp, planet);
  exp.ship.cargo = 26;
  exp.ship.credits += 340;
  // The farthest station: the sale in the log shows the frontier price.
  const station = exp.galaxy.systems
    .filter((s) => s.station)
    .sort((a, b) => b.distanceFromHome - a.distanceFromHome)[0] ?? system;
  exp.ship.fuel = 100;
  travelToward(exp, station.id, 10);
  // Chart the station's own worlds first, so the log and the objective
  // tell the same story as the trade panel.
  for (const planet of currentSystem(exp).planets) revealPlanet(exp, planet);
  dock(exp);
  const premium = frontierMultiplier(exp.galaxy, currentSystem(exp));
  const sale = sellOre(exp.ship, premium);
  if (sale.ok) logTradeResult(exp, `Sold ${sale.sold} ore for ${sale.earned} credits${premium > 1.05 ? ` (frontier ×${premium.toFixed(1)})` : ''}.`);
  // Pose docked: ship below the station ring on its umbilical, nose to
  // the hub, with the richest local world selected for its readout.
  exp.ship.x = 120;
  exp.ship.y = -8;
  exp.ship.vx = 0;
  exp.ship.vy = 0;
  exp.ship.angle = -Math.PI / 2;
  exp.ship.thrusting = false;
  const hero = [...currentSystem(exp).planets].sort((a, b) => b.traits.deposits - a.traits.deposits)[0];
  if (hero) exp.selectedPlanetId = hero.id;
  exp.ship.hull = 72;
  exp.ship.fuel = 34;
  exp.banner = null; // demos pose quiet moments; the fragment banner has had its seconds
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
  poseShipToward(exp, hero, 0.44);
  extras.pulse = { x: exp.ship.x, y: exp.ship.y, radius: 165, maxRadius: 420, revealed: [hero.id], done: false };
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
