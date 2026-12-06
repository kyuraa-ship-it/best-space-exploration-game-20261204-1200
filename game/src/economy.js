// Station economy: selling ore, buying fuel, repairs and upgrades.
// Every function returns a result object ({ok, ...}) instead of throwing,
// so the UI can show the refusal reason and the harness can assert on it.

import { ECONOMY, UPGRADES } from './config.js';
import { refreshDerivedStats } from './ship.js';

// Ore pays the frontier multiplier of the station buying it: hauling a
// full hold to a deep-frontier station earns up to 2.6x the Solace
// price, at the cost of the fuel and days to get there. The multiplier
// defaults to 1 (home waters) so headless callers stay honest.
export function sellOre(ship, priceMultiplier = 1) {
  if (ship.cargo <= 0) return { ok: false, reason: 'Cargo hold is empty.' };
  const earned = Math.round(ship.cargo * ECONOMY.orePrice * priceMultiplier * 10) / 10;
  const sold = ship.cargo;
  ship.cargo = 0;
  ship.credits += earned;
  return { ok: true, sold, earned, priceMultiplier };
}

export function buyFuel(ship, amount) {
  const room = Math.floor(ship.stats.maxFuel - ship.fuel);
  const want = Math.max(0, Math.min(amount ?? room, room));
  if (want <= 0) return { ok: false, reason: 'Tanks are already full.' };
  const cost = want * ECONOMY.fuelPrice;
  if (ship.credits < cost) {
    const affordable = Math.floor(ship.credits / ECONOMY.fuelPrice);
    if (affordable <= 0) return { ok: false, reason: 'Not enough credits for fuel.' };
    ship.fuel += affordable;
    ship.credits -= affordable * ECONOMY.fuelPrice;
    return { ok: true, bought: affordable, cost: affordable * ECONOMY.fuelPrice, partial: true };
  }
  ship.fuel += want;
  ship.credits -= cost;
  return { ok: true, bought: want, cost };
}

export function repairHull(ship) {
  const missing = Math.ceil(ship.stats.maxHull - ship.hull);
  if (missing <= 0) return { ok: false, reason: 'Hull is already sound.' };
  const cost = missing * ECONOMY.repairPrice;
  if (ship.credits < cost) {
    const affordable = Math.floor(ship.credits / ECONOMY.repairPrice);
    if (affordable <= 0) return { ok: false, reason: 'Not enough credits for repairs.' };
    ship.hull += affordable;
    ship.credits -= affordable * ECONOMY.repairPrice;
    return { ok: true, repaired: affordable, cost: affordable * ECONOMY.repairPrice, partial: true };
  }
  ship.hull = ship.stats.maxHull;
  ship.credits -= cost;
  return { ok: true, repaired: missing, cost };
}

export function upgradeById(id) {
  return UPGRADES.find((u) => u.id === id);
}

export function canBuyUpgrade(ship, upgrade) {
  if (ship.ownedUpgrades.includes(upgrade.id)) return { ok: false, reason: 'Already installed.' };
  if (upgrade.requires && !ship.ownedUpgrades.includes(upgrade.requires)) {
    return { ok: false, reason: `Requires ${upgradeById(upgrade.requires).name}.` };
  }
  if (ship.credits < upgrade.price) return { ok: false, reason: 'Not enough credits.' };
  return { ok: true };
}

export function buyUpgrade(ship, id) {
  const upgrade = upgradeById(id);
  if (!upgrade) return { ok: false, reason: 'Unknown upgrade.' };
  const verdict = canBuyUpgrade(ship, upgrade);
  if (!verdict.ok) return verdict;
  ship.credits -= upgrade.price;
  ship.ownedUpgrades.push(upgrade.id);
  refreshDerivedStats(ship);
  return { ok: true, upgrade };
}

export function availableUpgrades(ship) {
  return UPGRADES.map((upgrade) => ({
    ...upgrade,
    owned: ship.ownedUpgrades.includes(upgrade.id),
    verdict: canBuyUpgrade(ship, upgrade),
  }));
}
