// Expedition state and actions: the rules of a Farlight Drift run in one
// DOM-free module. main.js feeds it input and renders what it reports; the
// self-play harness drives the same actions headlessly.

import { DEFAULT_SEED, EXPEDITION_DAYS, CHART_FRAGMENTS_TO_WIN, ECONOMY, HAZARDS, MINE, SCAN, SCORE } from './config.js';
import { makeRng, rngInt } from './random.js';
import { generateGalaxy, systemById, systemDistance, stationSystems } from './galaxy.js';
import { createShip, jumpFuelCost, canJump, damageHull, formatDamage, addCargo, cargoFull } from './ship.js';
import { createLog, addLogEntry, logDiscovery, logWarning, logTrade, discoveryCount } from './log.js';
import { traitSummary } from './scan.js';
import { rollArrivalEvent } from './events.js';
import { frontierMultiplier, chartBounty, courseSummary } from './course.js';

export function createExpedition(seed = DEFAULT_SEED) {
  const galaxy = generateGalaxy(seed);
  const ship = createShip();
  const log = createLog();
  addLogEntry(log, 1, 'note', `ISS Farlight departs Solace Station. Recover ${CHART_FRAGMENTS_TO_WIN} Meridian Chart fragments and return by day ${EXPEDITION_DAYS}.`);
  return {
    seed,
    rng: makeRng(seed ^ 0x51ab),
    galaxy,
    ship,
    log,
    day: 1,
    systemId: galaxy.homeId,
    view: 'system', // 'system' | 'galaxy'
    docked: true,
    selectedPlanetId: null,
    pendingEvent: null,
    banner: null, // {title, text, kind} shown briefly by the UI
    over: false,
    outcome: null, // 'won' | 'destroyed' | 'stranded' | 'recalled'
    mining: null, // {planetId, progress} while holding position over a deposit
    chartHintSystemId: null, // system a ruin star-map pointed at, if any
    scanCooldown: 0,
    nebulaDrain: 0, // hull points lost to nebula corrosion since the last log line
  };
}

export function currentSystem(exp) {
  return systemById(exp.galaxy, exp.systemId);
}

export function selectedPlanet(exp) {
  return currentSystem(exp).planets.find((p) => p.id === exp.selectedPlanetId) ?? null;
}

function setBanner(exp, kind, title, text) {
  exp.banner = { kind, title, text };
}

function advanceDays(exp, days) {
  exp.day += days;
}

export function jumpOptions(exp) {
  const here = currentSystem(exp);
  return exp.galaxy.systems
    .filter((s) => s.id !== here.id)
    .map((s) => {
      const distance = systemDistance(here, s);
      return {
        system: s,
        distance,
        fuelCost: jumpFuelCost(exp.ship, distance),
        reachable: canJump(exp.ship, distance),
      };
    })
    .sort((a, b) => a.distance - b.distance);
}

export function jumpToSystem(exp, systemId) {
  const here = currentSystem(exp);
  const target = systemById(exp.galaxy, systemId);
  if (!target || target.id === here.id) return { ok: false, reason: 'Already there.' };
  const distance = systemDistance(here, target);
  if (!canJump(exp.ship, distance)) {
    return {
      ok: false,
      reason: distance > exp.ship.stats.jumpRange
        ? 'Beyond jump range — upgrade the drive or hop via nearer systems.'
        : 'Not enough fuel for that jump.',
    };
  }
  exp.ship.fuel -= jumpFuelCost(exp.ship, distance);
  advanceDays(exp, 1);
  exp.systemId = target.id;
  exp.docked = false;
  exp.mining = null;
  exp.ship.x = -420;
  exp.ship.y = 240;
  exp.ship.vx = 40;
  exp.ship.vy = -12;
  exp.ship.angle = -0.3;
  const firstVisit = !target.visited;
  target.visited = true;
  addLogEntry(exp.log, exp.day, 'note', `Jumped to ${target.name}${target.nebula ? ' (nebula)' : ''}${target.station ? ' — station in system' : ''}.`);
  if (firstVisit) {
    exp.ship.discoveries += 1;
    logDiscovery(exp.log, exp.day, target.name, 'system charted');
  }
  const maxDistance = Math.max(...exp.galaxy.systems.map((s) => s.distanceFromHome));
  exp.pendingEvent = rollArrivalEvent(exp.rng, target, target.distanceFromHome / maxDistance);
  checkExpeditionEnd(exp);
  return { ok: true, event: exp.pendingEvent };
}

// Called when a scan pulse crosses a planet: mark it scanned, log what the
// scan found, and count genuine first discoveries.
export function revealPlanet(exp, planet) {
  if (planet.scanned) return null;
  planet.scanned = true;
  const summary = traitSummary(planet, exp.ship.stats.deepScan);
  logDiscovery(exp.log, exp.day, planet.name, `scan: ${summary}`);
  exp.ship.discoveries += 1;
  // The survey office buys fresh charts, and frontier charts pay: the
  // first scan that charts a system far from Solace earns a bounty
  // scaled by the frontier multiplier, so even a barren deep-frontier
  // system was worth the fuel to reach.
  const firstChartHere = currentSystem(exp).planets.filter((p) => p.scanned).length === 1;
  const bounty = firstChartHere ? chartBounty(exp.galaxy, currentSystem(exp)) : 0;
  if (bounty > 0) {
    exp.ship.credits += bounty;
    logTrade(exp.log, exp.day, `Chart bounty +${bounty} cr — ${currentSystem(exp).name} charted (frontier ×${frontierMultiplier(exp.galaxy, currentSystem(exp)).toFixed(1)}).`);
  }
  if (planet.traits.anomaly === 'fragment') {
    setBanner(exp, 'fragment', 'Chart fragment signature', `${planet.name} holds a Meridian Chart fragment. Get close and investigate.`);
  }
  if (planet.traits.hazard) {
    const hit = HAZARDS.hazardPlanetHull;
    const hullBefore = exp.ship.hull;
    damageHull(exp.ship, hit);
    // Log the damage actually taken: Ablative Shielding halves it, and
    // the hull floor can shave the last points off a killing blow.
    const taken = hullBefore - exp.ship.hull;
    logWarning(exp.log, exp.day, `Radiation belts around ${planet.name} scoured the hull (−${formatDamage(taken)}).`);
  }
  checkExpeditionEnd(exp);
  return summary;
}

export function startScan(exp) {
  if (exp.scanCooldown > 0) return { ok: false, reason: 'Scanner recharging.' };
  if (exp.ship.fuel < SCAN.fuelCost) return { ok: false, reason: 'Not enough fuel to scan.' };
  exp.ship.fuel -= SCAN.fuelCost;
  exp.scanCooldown = SCAN.cooldownSeconds;
  return { ok: true };
}

// Mining runs in real time while the ship holds position over a deposit;
// the harness calls mineTick with big steps to the same effect.
export function mineTick(exp, planet, dt) {
  if (!planet || planet.traits.deposits <= 0 || planet.depositsLeft <= 0) {
    return { ok: false, reason: 'No workable deposits here.' };
  }
  if (cargoFull(exp.ship)) return { ok: false, reason: 'Cargo hold is full — sell at a station.' };
  const rate = MINE.orePerSecond * planet.traits.deposits;
  const wanted = rate * dt;
  const taken = addCargo(exp.ship, Math.min(wanted, planet.depositsLeft));
  planet.depositsLeft -= taken;
  if (planet.depositsLeft <= 0 && !planet.minedOut) {
    planet.minedOut = true;
    logDiscovery(exp.log, exp.day, planet.name, 'deposits mined out');
  }
  return { ok: true, taken, cargo: exp.ship.cargo };
}

// Investigate a scanned planet up close: ruins yield artifacts, derelicts
// yield salvage, anomalies yield a fragment — or bite.
export function investigatePlanet(exp, planet) {
  if (!planet.scanned) return { ok: false, reason: 'Scan the planet first.' };
  if (planet.looted) return { ok: false, reason: 'Nothing left to find here.' };
  const t = planet.traits;
  const findings = [];
  if (t.anomaly === 'fragment') {
    exp.ship.fragments += 1;
    findings.push(`Meridian Chart fragment recovered (${exp.ship.fragments}/${CHART_FRAGMENTS_TO_WIN})`);
    setBanner(exp, 'fragment', 'Chart fragment recovered', `${planet.name} gives up its fragment. ${exp.ship.fragments} of ${CHART_FRAGMENTS_TO_WIN} aboard.`);
  } else if (t.anomaly === 'trap') {
    const hit = rngInt(exp.rng, 6, 12);
    const hullBefore = exp.ship.hull;
    damageHull(exp.ship, hit);
    const taken = formatDamage(hullBefore - exp.ship.hull);
    findings.push(`the anomaly flared — hull −${taken}`);
    logWarning(exp.log, exp.day, `Anomaly flare at ${planet.name}: hull −${taken}.`);
  }
  // Finds pay the frontier multiplier of the system they were made in:
  // the same ruin is worth more than twice as much at the map's edge,
  // which is what makes the long course out there a priced decision.
  const premium = frontierMultiplier(exp.galaxy, currentSystem(exp));
  if (t.ruins) {
    const value = Math.round(rngInt(exp.rng, ECONOMY.artifactValue[0], ECONOMY.artifactValue[1]) * premium);
    exp.ship.credits += value;
    findings.push(`ruin artifact sold to the survey office (+${value} credits)`);
    // A ruin keeps a star-map: it points at the nearest system still
    // hiding a fragment, so this discovery changes the next move.
    const here = currentSystem(exp);
    const fragmentHosts = exp.galaxy.systems
      .filter((s) => s.planets.some((p) => p.traits.anomaly === 'fragment' && !p.looted))
      .sort((a, b) => systemDistance(here, a) - systemDistance(here, b));
    if (fragmentHosts.length) {
      exp.chartHintSystemId = fragmentHosts[0].id;
      findings.push(`ruin star-map points toward ${fragmentHosts[0].name}`);
    }
  }
  if (t.derelict) {
    const value = Math.round(rngInt(exp.rng, ECONOMY.salvageValue[0], ECONOMY.salvageValue[1]) * premium);
    exp.ship.credits += value;
    findings.push(`derelict salvage (+${value} credits)`);
  }
  if (!findings.length) return { ok: false, reason: 'Nothing here but rock and silence.' };
  planet.looted = true;
  exp.ship.discoveries += 1;
  logDiscovery(exp.log, exp.day, planet.name, findings.join('; '));
  // A real find takes a day of careful work; a flare trap is fled at once.
  if (t.anomaly === 'fragment' || t.ruins || t.derelict) advanceDays(exp, 1);
  checkExpeditionEnd(exp);
  return { ok: true, findings };
}

export function dock(exp) {
  const system = currentSystem(exp);
  if (!system.station) return { ok: false, reason: 'No station in this system.' };
  exp.docked = true;
  exp.ship.vx = 0;
  exp.ship.vy = 0;
  addLogEntry(exp.log, exp.day, 'note', `Docked at ${system.name} station.`);
  if (system.id === exp.galaxy.homeId && exp.ship.fragments >= CHART_FRAGMENTS_TO_WIN) {
    finishExpedition(exp, 'won');
  }
  return { ok: true };
}

export function undock(exp) {
  exp.docked = false;
  return { ok: true };
}

export function logTradeResult(exp, text) {
  logTrade(exp.log, exp.day, text);
}

// Stranded: no station reachable on remaining fuel, even hopping.
export function isStranded(exp) {
  const stations = stationSystems(exp.galaxy);
  const here = currentSystem(exp);
  if (here.station) return false;
  return !stations.some((s) => canJump(exp.ship, systemDistance(here, s)));
}

export function computeScore(exp) {
  const daysLeft = Math.max(0, EXPEDITION_DAYS - exp.day);
  // Credits can carry a fractional frontier price; the score the
  // player reads is always a whole number.
  return Math.round(
    exp.ship.fragments * SCORE.perFragment +
    discoveryCount(exp.log) * SCORE.perDiscovery +
    exp.ship.credits +
    (exp.outcome === 'won' ? daysLeft * SCORE.perDayLeft : 0),
  );
}

function finishExpedition(exp, outcome) {
  exp.over = true;
  exp.outcome = outcome;
  const lines = {
    won: 'The Meridian Charts are whole again. Solace Station lights the docking bay in your honour.',
    destroyed: 'The Farlight breaks up in the dark. The charts stay lost.',
    stranded: 'Tanks dry, no station in reach. The beacon fades with the batteries.',
    recalled: `Day ${EXPEDITION_DAYS}: the survey office recalls the expedition. The fragments found still earn their keep.`,
  };
  setBanner(exp, outcome === 'won' ? 'won' : 'lost', outcome === 'won' ? 'Expedition complete' : 'Expedition over', lines[outcome]);
  addLogEntry(exp.log, exp.day, 'note', `Expedition ended: ${outcome}. Final score ${computeScore(exp)}.`);
}

export function checkExpeditionEnd(exp) {
  if (exp.over) return exp.outcome;
  if (exp.ship.hull <= 0) finishExpedition(exp, 'destroyed');
  else if (exp.day > EXPEDITION_DAYS) finishExpedition(exp, 'recalled');
  else if (isStranded(exp) && exp.ship.fuel <= 0.01) finishExpedition(exp, 'stranded');
  return exp.outcome;
}

export function daysRemaining(exp) {
  return Math.max(0, EXPEDITION_DAYS - exp.day + 1);
}

// The one next step the expedition is asking for, in plain words: what
// the current state makes worth doing next. Pure state reading — the UI
// shows it verbatim and the harness can assert on it.
export function nextObjective(exp) {
  if (exp.over) return 'Expedition over — start a new survey.';
  const system = currentSystem(exp);
  const home = systemById(exp.galaxy, exp.galaxy.homeId);
  if (exp.ship.fragments >= CHART_FRAGMENTS_TO_WIN) {
    if (system.id === home.id) return 'All fragments aboard — dock at Solace Station.';
    return `All fragments aboard — plot home: ${courseSummary(exp.galaxy, exp.ship, system.id, home.id)}`;
  }
  const fragmentHere = system.planets.find((p) => p.scanned && !p.looted && p.traits.anomaly === 'fragment');
  if (fragmentHere) return `Investigate ${fragmentHere.name} — a Meridian Chart fragment is there.`;
  const anomalyHere = system.planets.find((p) => p.scanned && !p.looted && p.traits.anomaly);
  if (anomalyHere) return `Investigate ${anomalyHere.name} — anomaly unresolved (fragment or flare).`;
  const uncharted = system.planets.filter((p) => !p.scanned).length;
  if (uncharted > 0) return `Scan this system (S) — ${uncharted} world${uncharted === 1 ? '' : 's'} uncharted.`;
  const findHere = system.planets.find((p) => p.scanned && !p.looted && (p.traits.ruins || p.traits.derelict));
  if (findHere) return `Investigate ${findHere.name} — ${findHere.traits.ruins ? 'ruins' : 'a derelict hulk'} await.`;
  const oreHere = system.planets.find((p) => p.scanned && p.traits.deposits > 0 && !p.minedOut);
  if (oreHere && exp.ship.cargo < exp.ship.stats.cargoCapacity) return `Mine ${oreHere.name}, then sell at a station.`;
  // A ruin star-map outranks wandering: follow it while it still points
  // at a fragment nobody has recovered.
  const hint = exp.chartHintSystemId ? systemById(exp.galaxy, exp.chartHintSystemId) : null;
  if (hint && hint.id !== system.id && hint.planets.some((p) => p.traits.anomaly === 'fragment' && !p.looted)) {
    return `Follow the ruin star-map: ${courseSummary(exp.galaxy, exp.ship, system.id, hint.id)}`;
  }
  const outward = exp.galaxy.systems
    .filter((s) => s.id !== system.id && s.planets.some((p) => !p.scanned))
    .sort((a, b) => systemDistance(system, a) - systemDistance(system, b))[0];
  if (outward) return `Jump to ${outward.name} (${jumpFuelCost(exp.ship, systemDistance(system, outward))} fuel) — uncharted worlds.`;
  return 'Every charted world is worked — push outward.';
}
