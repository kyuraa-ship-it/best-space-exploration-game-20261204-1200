// Farlight Drift — boot and game loop.
//
// Wires the expedition rules (expedition.js) to the renderer, the DOM
// interface, input and sound. The loop steps orbits, ship physics, the
// scan pulse and mining, then draws; every rule outcome (a discovery, a
// trade, an event) is announced through the banner, the log and a chime.

import { DEFAULT_SEED, HAZARDS, MINE } from './config.js';
import {
  createExpedition, currentSystem, jumpOptions, jumpToSystem, revealPlanet,
  startScan, mineTick, investigatePlanet, dock, undock, logTradeResult,
  checkExpeditionEnd,
} from './expedition.js';
import { stepShipPhysics, damageHull } from './ship.js';
import { createScanPulse, stepScanPulse, stepOrbits, planetPosition } from './scan.js';
import { sellOre, buyFuel, repairHull, buyUpgrade } from './economy.js';
import { resolveEvent } from './events.js';
import { addLogEntry, logWarning } from './log.js';
import { createRenderer, VIEW_W, VIEW_H, SYSTEM_VIEW_SCALE } from './render.js';
import { createUi } from './ui.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { setupDemo } from './demo.js';
import { plotCourse, frontierMultiplier } from './course.js';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || DEFAULT_SEED;
const demoId = params.get('demo');

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

let exp = createExpedition(seed);
const renderer = createRenderer(canvas, seed);
const audio = createAudio();
const extras = { time: 0, dt: 0, pulse: null, miningBeam: null, selectedSystemId: null };
let started = Boolean(demoId);
let miningHeld = false;
let lastBannerShown = null;
let endSoundPlayed = false;

if (demoId) {
  setupDemo(exp, demoId, extras);
  if (extras.flashPlanetId) renderer.flashPlanet(extras.flashPlanetId, 0.4);
  // Snap the camera to its lean target so the staged framing (and a
  // scan pulse still in flight) is what a screenshot catches.
  renderer.camera.x = exp.ship.x * 0.72 - (exp.docked ? 260 : 0);
  renderer.camera.y = exp.ship.y * 0.72 + (exp.docked ? 60 : 0);
  started = true;
}

function announceBanner() {
  if (exp.banner && exp.banner !== lastBannerShown) {
    lastBannerShown = exp.banner;
    ui.showBanner(exp.banner.kind, exp.banner.title, exp.banner.text, extras.time);
    if (exp.banner.kind === 'fragment') audio.fragment();
    else if (exp.banner.kind === 'won') audio.win();
    else if (exp.banner.kind === 'lost') audio.lose();
  }
}

function nearestPlanet(maxDistance) {
  const system = currentSystem(exp);
  let best = null;
  let bestDist = Infinity;
  for (const planet of system.planets) {
    const pos = planetPosition(planet);
    const dist = Math.hypot(pos.x - exp.ship.x, pos.y - exp.ship.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = planet;
    }
  }
  return bestDist <= maxDistance ? { planet: best, distance: bestDist } : null;
}

function tryScan() {
  if (!started || exp.over || exp.docked || exp.view !== 'system') return;
  const result = startScan(exp);
  if (!result.ok) {
    ui.showBanner('note', 'Scanner', result.reason, extras.time);
    return;
  }
  extras.pulse = createScanPulse(exp.ship);
  audio.scan();
}

function tryInvestigate() {
  if (!started || exp.over || exp.docked) return;
  const near = nearestPlanet(190);
  if (!near) {
    ui.showBanner('note', 'Investigate', 'Fly closer to a planet first.', extras.time);
    return;
  }
  exp.selectedPlanetId = near.planet.id;
  const result = investigatePlanet(exp, near.planet);
  if (result.ok) {
    audio.discovery();
    const pos = planetPosition(near.planet);
    renderer.spawnParticles(pos.x, pos.y, 22, 'rgba(160,250,255,0.9)', 90);
  } else {
    ui.showBanner('note', near.planet.name, result.reason, extras.time);
  }
}

function tryDock() {
  if (!started || exp.over) return;
  const system = currentSystem(exp);
  if (!system.station) {
    ui.showBanner('note', 'Dock', 'No station in this system.', extras.time);
    return;
  }
  const result = dock(exp);
  if (result.ok) audio.dock();
}

const ui = createUi(document.getElementById('ui'), {
  onLaunch() {
    started = true;
    audio.unlock();
    audio.click();
  },
  onRestart() {
    exp = createExpedition(seed);
    extras.pulse = null;
    extras.selectedSystemId = null;
    lastBannerShown = null;
    endSoundPlayed = false;
    started = true;
    audio.click();
  },
  onScan: tryScan,
  onInvestigate: tryInvestigate,
  onMineToggle() {
    miningHeld = !miningHeld;
    audio.click();
  },
  onDock: tryDock,
  onUndock() {
    undock(exp);
    audio.click();
  },
  onToggleMap() {
    if (!started || exp.docked) return;
    exp.view = exp.view === 'galaxy' ? 'system' : 'galaxy';
    audio.click();
  },
  onSelectSystem(systemId) {
    extras.selectedSystemId = systemId;
    audio.click();
  },
  onJump() {
    if (!extras.selectedSystemId) return;
    // A plotted course jumps its first hop; a direct neighbour is a
    // one-hop course, so both cases share this path.
    const course = plotCourse(exp.galaxy, exp.ship, exp.systemId, extras.selectedSystemId);
    if (!course.reachable || !course.hops.length) {
      ui.showBanner('note', 'Jump refused', 'No course at this drive range — upgrade the Ion Drive.', extras.time);
      return;
    }
    const destination = exp.galaxy.systems.find((s) => s.id === extras.selectedSystemId);
    const result = jumpToSystem(exp, course.hops[0]);
    if (result.ok) {
      exp.view = 'system';
      extras.pulse = null;
      audio.jump();
      if (course.hops.length > 1) {
        ui.showBanner('note', 'Course hop', `Hop 1 of ${course.hops.length} toward ${destination.name} complete. Reopen the galaxy map to continue the course.`, extras.time);
      }
      if (exp.pendingEvent) ui.showEvent(exp.pendingEvent);
    } else {
      ui.showBanner('note', 'Jump refused', result.reason, extras.time);
    }
  },
  onSellOre() {
    const premium = frontierMultiplier(exp.galaxy, currentSystem(exp));
    const result = sellOre(exp.ship, premium);
    if (result.ok) {
      logTradeResult(exp, `Sold ${result.sold} ore for ${result.earned} credits${premium > 1.05 ? ` (frontier ×${premium.toFixed(1)})` : ''}.`);
      audio.click();
    } else ui.showBanner('note', 'Trade', result.reason, extras.time);
  },
  onBuyFuel() {
    const result = buyFuel(exp.ship);
    if (result.ok) {
      logTradeResult(exp, `Bought ${result.bought} fuel for ${result.cost} credits.`);
      audio.click();
    } else ui.showBanner('note', 'Trade', result.reason, extras.time);
  },
  onRepair() {
    const result = repairHull(exp.ship);
    if (result.ok) {
      logTradeResult(exp, `Repaired ${result.repaired} hull for ${result.cost} credits.`);
      audio.click();
    } else ui.showBanner('note', 'Trade', result.reason, extras.time);
  },
  onBuyUpgrade(id) {
    const result = buyUpgrade(exp.ship, id);
    if (result.ok) {
      logTradeResult(exp, `Installed ${result.upgrade.name} (${result.upgrade.price} credits).`);
      audio.discovery();
    } else ui.showBanner('note', 'Upgrade', result.reason, extras.time);
  },
  onEventChoice(choiceId) {
    if (!exp.pendingEvent) return;
    const outcome = resolveEvent(exp, exp.pendingEvent, choiceId);
    exp.day += outcome.days;
    addLogEntry(exp.log, exp.day, 'warning', outcome.text);
    ui.showBanner('note', exp.pendingEvent.title, outcome.text, extras.time);
    exp.pendingEvent = null;
    ui.hideEvent();
    checkExpeditionEnd(exp);
  },
});

const input = createInput(canvas, {
  onScan: tryScan,
  onInteract() {
    const system = currentSystem(exp);
    if (system.station && !exp.docked) {
      const nearStation = Math.hypot(exp.ship.x - 120, exp.ship.y + 90) < 190;
      if (nearStation) {
        tryDock();
        return;
      }
    }
    tryInvestigate();
  },
  onToggleMap() {
    if (!started || exp.docked) return;
    exp.view = exp.view === 'galaxy' ? 'system' : 'galaxy';
  },
  onEscape() {
    if (exp.view === 'galaxy') exp.view = 'system';
  },
  onCanvasClick(x, y) {
    if (!started) return;
    audio.unlock();
    if (exp.view === 'galaxy') {
      const scaleX = VIEW_W / 1700;
      const scaleY = VIEW_H / 1080;
      let best = null;
      let bestDist = 42;
      for (const system of exp.galaxy.systems) {
        const sx = system.x * scaleX + 40;
        const sy = system.y * scaleY + 30;
        const dist = Math.hypot(sx - x, sy - y);
        if (dist < bestDist) {
          bestDist = dist;
          best = system;
        }
      }
      if (best) extras.selectedSystemId = best.id;
      return;
    }
    const worldX = (x - VIEW_W / 2) / SYSTEM_VIEW_SCALE + renderer.camera.x;
    const worldY = (y - VIEW_H / 2) / SYSTEM_VIEW_SCALE + renderer.camera.y;
    const system = currentSystem(exp);
    let best = null;
    let bestDist = 70;
    for (const planet of system.planets) {
      const pos = planetPosition(planet);
      const dist = Math.hypot(pos.x - worldX, pos.y - worldY);
      if (dist < bestDist) {
        bestDist = dist;
        best = planet;
      }
    }
    if (best) exp.selectedPlanetId = best.id;
  },
});

function stepGame(dt) {
  const system = currentSystem(exp);
  stepOrbits(system.planets, dt);
  exp.scanCooldown = Math.max(0, exp.scanCooldown - dt);
  if (exp.over || !started || exp.docked || exp.pendingEvent) return;

  if (exp.view === 'system') {
    const shipScreenX = (exp.ship.x - renderer.camera.x) * SYSTEM_VIEW_SCALE + VIEW_W / 2;
    const shipScreenY = (exp.ship.y - renderer.camera.y) * SYSTEM_VIEW_SCALE + VIEW_H / 2;
    const intent = input.flightIntent(shipScreenX, shipScreenY);
    stepShipPhysics(exp.ship, intent, dt);
    audio.setThrust(exp.ship.thrusting);
    if (system.nebula) {
      // Nebula corrosion is continuous, so the log speaks in instalments:
      // every 6 hull points actually lost earn one warning line naming
      // the damage taken (shielding already applied).
      const hullBefore = exp.ship.hull;
      damageHull(exp.ship, HAZARDS.nebulaHullPerSecond * dt);
      exp.nebulaDrain += hullBefore - exp.ship.hull;
      if (exp.nebulaDrain >= 6) {
        logWarning(exp.log, exp.day, `Nebula corrosion scoured the hull (−${exp.nebulaDrain.toFixed(1)}).`);
        exp.nebulaDrain = 0;
      }
    } else {
      exp.nebulaDrain = 0;
    }
    // Mining: hold E (or the Mine toggle) near a deposit world.
    extras.miningBeam = null;
    if (intent.mining || miningHeld) {
      const near = nearestPlanet(MINE.range + 60);
      if (near && near.planet.scanned && near.planet.traits.deposits > 0) {
        const result = mineTick(exp, near.planet, dt);
        if (result.ok) extras.miningBeam = near.planet;
      }
    }
  }

  if (extras.pulse && !extras.pulse.done) {
    const newly = stepScanPulse(extras.pulse, system.planets, dt);
    for (const planet of newly) {
      revealPlanet(exp, planet);
      renderer.flashPlanet(planet.id, extras.time);
      audio.reveal();
    }
    if (extras.pulse.done) extras.pulse = null;
  }

  checkExpeditionEnd(exp);
  if (exp.over && !endSoundPlayed) {
    endSoundPlayed = true;
    if (exp.outcome === 'won') audio.win();
    else audio.lose();
  }
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  extras.dt = dt;
  extras.time += dt;
  stepGame(dt);
  announceBanner();
  renderer.draw(exp, extras);
  ui.update(exp, {
    time: extras.time,
    jumpOpts: jumpOptions(exp),
    selectedSystemId: extras.selectedSystemId,
    started,
  });
  requestAnimationFrame(frame);
}

if (exp.pendingEvent) ui.showEvent(exp.pendingEvent);
announceBanner();
requestAnimationFrame(frame);

// Exposed for headless checks: the live expedition and a manual stepper.
window.__farlight = {
  get expedition() { return exp; },
  stepGame,
  extras,
  frontierMultiplier: (systemId) => frontierMultiplier(exp.galaxy, exp.galaxy.systems.find((s) => s.id === systemId)),
  plotCourse: (toId) => plotCourse(exp.galaxy, exp.ship, exp.systemId, toId),
};
