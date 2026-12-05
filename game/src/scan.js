// Scanning: the survey ship's main verb. A pulse ring expands from the
// ship; every planet it crosses answers with its hidden traits. Without
// the Deep Scanner an anomaly reads only as "anomaly" — fragment or trap
// stays a gamble until you are close enough to look.

import { SCAN } from './config.js';

export function scanRange(ship) {
  return SCAN.baseRange * ship.stats.scanRangeMul;
}

export function createScanPulse(ship) {
  return {
    x: ship.x,
    y: ship.y,
    radius: 0,
    maxRadius: scanRange(ship),
    revealed: [], // planet ids this pulse has answered for
    done: false,
  };
}

// Advance the pulse; returns the planets newly revealed this step so the
// caller can log them, chime, and flash their readouts.
export function stepScanPulse(pulse, planets, dt) {
  pulse.radius += SCAN.pulseSpeed * dt;
  const newly = [];
  for (const planet of planets) {
    if (pulse.revealed.includes(planet.id)) continue;
    const pos = planetPosition(planet);
    const dist = Math.hypot(pos.x - pulse.x, pos.y - pulse.y);
    if (dist <= pulse.radius) {
      pulse.revealed.push(planet.id);
      newly.push(planet);
    }
  }
  if (pulse.radius >= pulse.maxRadius) pulse.done = true;
  return newly;
}

export function planetPosition(planet) {
  return {
    x: Math.cos(planet.angle) * planet.orbitRadius,
    y: Math.sin(planet.angle) * planet.orbitRadius,
  };
}

export function stepOrbits(planets, dt) {
  for (const planet of planets) planet.angle += planet.orbitSpeed * dt;
}

// What a scan tells the player about one planet. `deep` (Deep Scanner)
// resolves anomalies into fragment vs trap; a plain scan only flags them.
const DEPOSIT_WORDS = ['none', 'sparse', 'modest', 'rich', 'rich', 'rich'];

export function describeTraits(planet, deep) {
  const t = planet.traits;
  const lines = [];
  // Plain words, not block glyphs: the readout must read cleanly in any
  // font a desktop browser ships, with no missing-glyph boxes.
  if (t.deposits > 0) lines.push(`Ore deposits: ${DEPOSIT_WORDS[t.deposits] ?? 'rich'} (${t.deposits}/5)`);
  else lines.push('Ore deposits: none');
  if (t.ruins) lines.push('Ruins detected — artifact likely');
  if (t.derelict) lines.push('Derelict hulk in orbit — salvage possible');
  if (t.anomaly === 'fragment') lines.push(deep ? 'Anomaly: Meridian Chart fragment!' : 'Anomaly: unresolved signature');
  if (t.anomaly === 'trap') lines.push(deep ? 'Anomaly: unstable flare — dangerous' : 'Anomaly: unresolved signature');
  if (t.hazard) lines.push('Hazard: radiation belts');
  return lines;
}

export function traitSummary(planet, deep) {
  const t = planet.traits;
  const tags = [];
  if (t.deposits > 0) tags.push(`ore ×${t.deposits}`);
  if (t.ruins) tags.push('ruins');
  if (t.derelict) tags.push('derelict');
  if (t.anomaly === 'fragment') tags.push(deep ? 'CHART FRAGMENT' : 'anomaly?');
  if (t.anomaly === 'trap') tags.push(deep ? 'flare trap' : 'anomaly?');
  if (t.hazard) tags.push('hazard');
  return tags.length ? tags.join(' · ') : 'barren';
}
