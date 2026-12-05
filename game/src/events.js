// Expedition events: the moments that interrupt a quiet survey — a
// derelict calling for help, a solar storm, raiders in the far systems.
// Each event is a choice with a price on both sides, resolved here so the
// UI only has to present it.

import { ECONOMY, HAZARDS } from './config.js';
import { rngInt, rngChance } from './random.js';
import { damageHull, formatDamage } from './ship.js';

// Rolled on arrival in a system. Far systems are rougher: ambush odds grow
// with distance, storms favour nebulae, derelicts drift everywhere.
export function rollArrivalEvent(rng, system, distanceRatio) {
  if (rngChance(rng, 0.05 + distanceRatio * 0.16)) {
    return {
      kind: 'ambush',
      title: 'Raider intercept',
      body: `A raider skiff burns out of ${system.name}'s shadow, demanding your cargo.`,
      choices: [
        { id: 'flee', label: 'Burn hard and flee (fuel)' },
        { id: 'fight', label: 'Hold course and take the hit (hull)' },
        { id: 'pay', label: 'Dump cargo and slip away' },
      ],
    };
  }
  if (system.nebula && rngChance(rng, 0.3)) {
    return {
      kind: 'storm',
      title: 'Nebula storm front',
      body: `Charged dust boils across ${system.name}. Riding it out costs hull; waiting costs days.`,
      choices: [
        { id: 'ride', label: 'Ride the storm (hull)' },
        { id: 'wait', label: 'Shelter and wait (2 days)' },
      ],
    };
  }
  if (rngChance(rng, 0.14)) {
    return {
      kind: 'rescue',
      title: 'Distress call',
      body: `A crippled hauler near ${system.name} begs for a tow to the nearest station.`,
      choices: [
        { id: 'tow', label: 'Tow them in (fuel + 1 day, paid)' },
        { id: 'decline', label: 'Log the position and move on' },
      ],
    };
  }
  return null;
}

export function resolveEvent(expedition, event, choiceId) {
  const { ship, rng } = expedition;
  const out = { text: '', days: 0 };
  if (event.kind === 'ambush') {
    if (choiceId === 'flee') {
      const fuel = Math.min(ship.fuel, rngInt(rng, 8, 16));
      ship.fuel -= fuel;
      out.text = `You outran the raider, burning ${fuel} fuel in the escape.`;
    } else if (choiceId === 'fight') {
      const hit = rngInt(rng, HAZARDS.ambushHull[0], HAZARDS.ambushHull[1]);
      const hullBefore = ship.hull;
      damageHull(ship, hit);
      out.text = `The raider raked your hull for ${formatDamage(hullBefore - ship.hull)} before breaking off.`;
    } else {
      const dumped = ship.cargo;
      ship.cargo = 0;
      out.text = dumped > 0
        ? `You dumped ${dumped} ore and slipped away while they scooped it up.`
        : 'Your hold was empty; the raider left in disgust.';
    }
  } else if (event.kind === 'storm') {
    if (choiceId === 'ride') {
      const hit = rngInt(rng, HAZARDS.stormHull[0], HAZARDS.stormHull[1]);
      const hullBefore = ship.hull;
      damageHull(ship, hit);
      out.text = `The storm scoured the hull for ${formatDamage(hullBefore - ship.hull)} damage.`;
    } else {
      out.days = 2;
      out.text = 'You sheltered in a planet shadow until the storm spent itself.';
    }
  } else if (event.kind === 'rescue') {
    if (choiceId === 'tow') {
      const reward = rngInt(rng, ECONOMY.rescueReward[0], ECONOMY.rescueReward[1]);
      ship.fuel = Math.max(0, ship.fuel - 6);
      ship.credits += reward;
      out.days = 1;
      out.text = `The hauler's crew paid ${reward} credits for the tow.`;
    } else {
      out.text = 'You logged their position for the patrol cutters.';
    }
  }
  return out;
}
