// Course plotting and the frontier gradient for Farlight Drift.
//
// The galaxy is not flat: the further a system sits from Solace, the
// richer its charts, artifacts and ore prices — and the more jumps,
// fuel and days it takes to get there. plotCourse turns that gradient
// into a decision the player can see before burning a single unit of
// fuel: the cheapest multi-hop route, its total fuel and days, and how
// many nebula crossings it risks. Pure functions over galaxy + ship
// state, so the UI, the renderer and the self-play harness all read
// the same course.

import { systemDistance, systemById } from './galaxy.js';
import { jumpFuelCost } from './ship.js';

// How much richer a system pays than Solace: 1.0 at home, rising to
// 2.6 at the map's edge. Ore, salvage, artifacts and chart bounties
// all scale by this, so pushing outward is a priced gamble, not just
// a longer drive.
export function frontierMultiplier(galaxy, system) {
  const farthest = Math.max(...galaxy.systems.map((s) => s.distanceFromHome));
  if (!farthest) return 1;
  return 1 + 1.6 * (system.distanceFromHome / farthest);
}

// The named depth band a system sits in, for map labels and readouts.
export function depthLabel(galaxy, system) {
  const farthest = Math.max(...galaxy.systems.map((s) => s.distanceFromHome));
  const ratio = farthest ? system.distanceFromHome / farthest : 0;
  if (system.id === galaxy.homeId) return 'home waters';
  if (ratio < 0.34) return 'inner chart';
  if (ratio < 0.67) return 'mid reach';
  return 'deep frontier';
}

// Cheapest course from one system to another: Dijkstra over the
// systems reachable in one jump at the ship's current drive range,
// minimising total fuel. Returns the hop list (system ids, starting
// after `fromId`, ending at `toId`), the fuel and days the whole
// course costs, and how many of its arrivals land in a nebula.
// reachable is false when no chain of jumps spans the gap — the
// player needs a drive upgrade before the course exists at all.
export function plotCourse(galaxy, ship, fromId, toId) {
  if (fromId === toId) {
    return { hops: [], totalFuel: 0, days: 0, nebulaHops: 0, reachable: true };
  }
  const range = ship.stats.jumpRange;
  const cost = new Map([[fromId, 0]]);
  const prev = new Map();
  const open = [systemById(galaxy, fromId)];
  while (open.length) {
    open.sort((a, b) => cost.get(a.id) - cost.get(b.id));
    const node = open.shift();
    if (node.id === toId) break;
    for (const other of galaxy.systems) {
      if (other.id === node.id) continue;
      const distance = systemDistance(node, other);
      if (distance > range) continue;
      const next = cost.get(node.id) + jumpFuelCost(ship, distance);
      if (next < (cost.get(other.id) ?? Infinity)) {
        cost.set(other.id, next);
        prev.set(other.id, node.id);
        open.push(other);
      }
    }
  }
  if (!prev.has(toId)) {
    return { hops: [], totalFuel: 0, days: 0, nebulaHops: 0, reachable: false };
  }
  const hops = [];
  let step = toId;
  while (step !== fromId) {
    hops.unshift(step);
    step = prev.get(step);
  }
  const nebulaHops = hops.filter((id) => systemById(galaxy, id).nebula).length;
  return {
    hops,
    totalFuel: cost.get(toId),
    days: hops.length, // every jump takes a day
    nebulaHops,
    reachable: true,
  };
}

// One line the jump planner and the galaxy map both show verbatim:
// what the course to a system will cost before the player commits.
export function courseSummary(galaxy, ship, fromId, toId) {
  const target = systemById(galaxy, toId);
  const course = plotCourse(galaxy, ship, fromId, toId);
  if (!course.reachable) {
    return `No course to ${target.name} at this drive range — upgrade the Ion Drive or hop nearer first.`;
  }
  if (course.hops.length === 0) return `Already at ${target.name}.`;
  const via = course.hops.slice(0, -1).map((id) => systemById(galaxy, id).name);
  const viaText = via.length ? ` via ${via.join(', ')}` : ' direct';
  const nebulaText = course.nebulaHops ? ` · ${course.nebulaHops} nebula crossing${course.nebulaHops === 1 ? '' : 's'}` : '';
  const premium = frontierMultiplier(galaxy, target);
  const premiumText = premium > 1.05 ? ` · frontier ×${premium.toFixed(1)}` : '';
  return `Course to ${target.name}:${viaText} · ${course.hops.length} jump${course.hops.length === 1 ? '' : 's'} · ${course.totalFuel} fuel · ${course.days} day${course.days === 1 ? '' : 's'}${nebulaText}${premiumText}`;
}

// The chart bounty a first scan pays: the survey office buys fresh
// charts, and a chart of the deep frontier is worth more than one of
// home waters. Zero near home, so early scans stay pure information.
export function chartBounty(galaxy, system) {
  const premium = frontierMultiplier(galaxy, system);
  if (premium < 1.2) return 0;
  return Math.round(14 * premium);
}
