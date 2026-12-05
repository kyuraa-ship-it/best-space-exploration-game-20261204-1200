// The survey ship: thrust-and-drift physics in system view, plus the
// resource bookkeeping (fuel, hull, cargo, credits) every other module
// reads. Pure state and stepping — no DOM — so the self-play harness can
// fly the same ship the player flies.

import { SHIP, UPGRADES } from './config.js';

export function createShip() {
  const ship = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    thrusting: false,
    fuel: SHIP.startFuel,
    hull: SHIP.startHull,
    credits: SHIP.startCredits,
    cargo: 0, // ore units aboard
    fragments: 0, // Meridian Chart fragments recovered
    ownedUpgrades: [],
    discoveries: 0,
  };
  refreshDerivedStats(ship);
  return ship;
}

// Derived stats are recomputed from owned upgrades so buying one is the
// only mutation; everything downstream reads ship.stats.
export function refreshDerivedStats(ship) {
  const stats = {
    maxFuel: SHIP.maxFuel,
    maxHull: SHIP.maxHull,
    cargoCapacity: SHIP.cargoCapacity,
    jumpRange: SHIP.baseJumpRange,
    jumpRangeMul: 1,
    jumpFuelMul: 1,
    scanRangeMul: 1,
    deepScan: false,
    hazardMul: 1,
  };
  for (const upgrade of UPGRADES) {
    if (ship.ownedUpgrades.includes(upgrade.id)) upgrade.apply(stats);
  }
  stats.jumpRange = SHIP.baseJumpRange * stats.jumpRangeMul;
  ship.stats = stats;
  ship.fuel = Math.min(ship.fuel, stats.maxFuel);
  return stats;
}

// One physics step. `input` carries the desired heading (radians, or null
// to hold course) and whether the drive is burning. The ship turns toward
// the heading at a capped rate, accelerates along its nose, and keeps its
// velocity: drift you can see and must plan around.
export function stepShipPhysics(ship, input, dt) {
  if (input.heading !== null && input.heading !== undefined) {
    let delta = input.heading - ship.angle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const maxTurn = SHIP.turnRate * dt;
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, delta));
  }
  ship.thrusting = Boolean(input.thrust) && ship.fuel > 0;
  if (ship.thrusting) {
    ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
    ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
    ship.fuel = Math.max(0, ship.fuel - SHIP.thrustFuelPerSecond * dt);
  }
  const dragFactor = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  return ship;
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

export function jumpFuelCost(ship, distance) {
  return Math.ceil(distance * SHIP.jumpFuelPerUnit * ship.stats.jumpFuelMul);
}

export function canJump(ship, distance) {
  return distance <= ship.stats.jumpRange && ship.fuel >= jumpFuelCost(ship, distance);
}

export function damageHull(ship, amount) {
  ship.hull = Math.max(0, ship.hull - amount * ship.stats.hazardMul);
  return ship.hull;
}

// Damage actually taken can be fractional once shielding halves it
// (7 -> 3.5); logs print whole points when whole, one decimal otherwise.
export function formatDamage(amount) {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(1);
}

export function addCargo(ship, ore) {
  const room = ship.stats.cargoCapacity - ship.cargo;
  const taken = Math.max(0, Math.min(room, ore));
  ship.cargo += taken;
  return taken;
}

export function cargoFull(ship) {
  return ship.cargo >= ship.stats.cargoCapacity;
}
