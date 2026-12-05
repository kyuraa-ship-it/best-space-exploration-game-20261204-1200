// Canvas rendering for Farlight Drift: the starfield, planets that read
// as places, a ship whose thrust and drift you can see, the scan pulse
// answering, and the galaxy map. Pure drawing — game rules live in
// expedition.js; this file only turns state into pixels.

import { deriveRng, rngRange } from './random.js';
import { planetPosition, scanRange } from './scan.js';
import { currentSystem, jumpOptions } from './expedition.js';
import { systemDistance } from './galaxy.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

// System view draws the world slightly zoomed out so the star, the ship
// and several planets share one frame: a survey you can read at a glance.
export const SYSTEM_VIEW_SCALE = 0.84;

const planetDetailCache = new Map();

function planetDetails(planet) {
  let detail = planetDetailCache.get(planet.id);
  if (detail) return detail;
  const rng = deriveRng(planet.seed, 3);
  detail = {
    craters: Array.from({ length: 7 }, () => ({
      x: rngRange(rng, -0.65, 0.65), y: rngRange(rng, -0.65, 0.65), r: rngRange(rng, 0.08, 0.22),
    })),
    bands: Array.from({ length: 5 }, () => ({ y: rngRange(rng, -0.8, 0.8), h: rngRange(rng, 0.1, 0.3), light: rngRange(rng, -14, 14) })),
    cracks: Array.from({ length: 6 }, () => ({
      x: rngRange(rng, -0.6, 0.6), y: rngRange(rng, -0.6, 0.6), a: rngRange(rng, 0, Math.PI), l: rngRange(rng, 0.2, 0.5),
    })),
    swirls: Array.from({ length: 5 }, () => ({
      x: rngRange(rng, -0.6, 0.6), y: rngRange(rng, -0.5, 0.5), r: rngRange(rng, 0.15, 0.4),
    })),
  };
  planetDetailCache.set(planet.id, detail);
  return detail;
}

function makeStarfield(seed) {
  const rng = deriveRng(seed, 11);
  const layers = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const stars = [];
    for (let i = 0; i < 130; i += 1) {
      stars.push({
        x: rngRange(rng, -1400, 1400),
        y: rngRange(rng, -900, 900),
        r: rngRange(rng, 0.6, 1.9),
        tw: rngRange(rng, 0, Math.PI * 2),
      });
    }
    layers.push({ stars, parallax: 0.12 + layer * 0.14, alpha: 0.45 + layer * 0.22 });
  }
  return layers;
}

export function createRenderer(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const starfield = makeStarfield(seed);
  const camera = { x: 0, y: 0 };
  const particles = [];
  const revealFlashes = new Map(); // planetId -> start time

  function spawnParticles(x, y, count, colour, speed = 60) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.9, age: 0, colour });
    }
  }

  function flashPlanet(planetId, time) {
    revealFlashes.set(planetId, time);
  }

  function drawStarfield(camX, camY, time) {
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (const layer of starfield) {
      ctx.fillStyle = `rgba(210,225,255,${layer.alpha})`;
      for (const star of layer.stars) {
        const sx = ((star.x - camX * layer.parallax) % 1600 + 1600) % 1600 - 160;
        const sy = ((star.y - camY * layer.parallax) % 1000 + 1000) % 1000 - 140;
        const twinkle = 0.75 + 0.25 * Math.sin(time * 2 + star.tw);
        ctx.globalAlpha = twinkle;
        ctx.beginPath();
        ctx.arc(sx, sy, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawNebula(system, time) {
    if (!system.nebula) return;
    const blobs = [
      [VIEW_W * 0.25, VIEW_H * 0.3, 380, 'rgba(120,60,180,0.20)'],
      [VIEW_W * 0.7, VIEW_H * 0.65, 460, 'rgba(40,120,170,0.16)'],
      [VIEW_W * 0.55, VIEW_H * 0.2, 300, 'rgba(190,80,120,0.12)'],
    ];
    for (const [x, y, r, colour] of blobs) {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, colour);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawStar(system, sx, sy, time) {
    const pulse = 1 + 0.04 * Math.sin(time * 1.7);
    const r = system.starSize * 2.2 * pulse;
    const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 4.2);
    grad.addColorStop(0, `hsla(${system.starHue}, 95%, 82%, 0.95)`);
    grad.addColorStop(0.25, `hsla(${system.starHue}, 90%, 62%, 0.55)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `hsl(${system.starHue}, 95%, 88%)`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStation(sx, sy, time) {
    const x = sx + 120 * SYSTEM_VIEW_SCALE;
    const y = sy - 90 * SYSTEM_VIEW_SCALE;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(160,220,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(time * 0.15);
    ctx.strokeRect(-26, -3, 12, 6);
    ctx.strokeRect(14, -3, 12, 6);
    ctx.restore();
    ctx.fillStyle = 'rgba(190,230,255,0.95)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STATION', x, y - 26);
  }

  function drawPlanetBody(planet, x, y, time) {
    const detail = planetDetails(planet);
    const r = planet.size * SYSTEM_VIEW_SCALE;
    const hue = planet.hue;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    if (planet.type === 'gas' || planet.type === 'ringed') {
      ctx.fillStyle = `hsl(${hue}, 45%, 55%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      for (const band of detail.bands) {
        ctx.fillStyle = `hsl(${hue}, 50%, ${55 + band.light}%)`;
        ctx.fillRect(-r, band.y * r, r * 2, band.h * r);
      }
      ctx.fillStyle = `hsla(${(hue + 40) % 360}, 70%, 60%, 0.7)`;
      ctx.beginPath();
      ctx.ellipse(r * 0.25, r * 0.15, r * 0.34, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (planet.type === 'ocean') {
      ctx.fillStyle = `hsl(${hue}, 65%, 42%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = `hsla(${hue}, 40%, 72%, 0.55)`;
      for (const swirl of detail.swirls) {
        ctx.beginPath();
        ctx.ellipse(swirl.x * r, swirl.y * r, swirl.r * r, swirl.r * r * 0.45, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(240,250,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.92, r * 0.5, r * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (planet.type === 'lava') {
      ctx.fillStyle = `hsl(${hue}, 18%, 22%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeStyle = 'hsl(24, 95%, 58%)';
      ctx.lineWidth = 1.6;
      for (const crack of detail.cracks) {
        ctx.beginPath();
        ctx.moveTo(crack.x * r, crack.y * r);
        ctx.lineTo((crack.x + Math.cos(crack.a) * crack.l) * r, (crack.y + Math.sin(crack.a) * crack.l) * r);
        ctx.stroke();
      }
    } else if (planet.type === 'ice') {
      ctx.fillStyle = `hsl(${hue}, 35%, 78%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeStyle = `hsla(${hue}, 30%, 55%, 0.7)`;
      ctx.lineWidth = 1;
      for (const crack of detail.cracks) {
        ctx.beginPath();
        ctx.moveTo(crack.x * r, crack.y * r);
        ctx.lineTo((crack.x + Math.cos(crack.a) * crack.l) * r, (crack.y + Math.sin(crack.a) * crack.l) * r);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = `hsl(${hue}, 32%, 46%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = `hsla(${hue}, 30%, 30%, 0.65)`;
      for (const crater of detail.craters) {
        ctx.beginPath();
        ctx.arc(crater.x * r, crater.y * r, crater.r * r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Terminator: light falls from the star at the system centre.
    const shade = ctx.createLinearGradient(-r, 0, r, 0);
    shade.addColorStop(0, 'rgba(255,255,240,0.16)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,10,0.5)');
    ctx.fillStyle = shade;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();

    if (planet.type === 'ringed') {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = `hsla(${hue}, 45%, 78%, 0.75)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.75, r * 0.5, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `hsla(${hue}, 45%, 88%, 0.4)`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.05, r * 0.6, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawTraitIcons(planet, x, y, deep, time) {
    if (!planet.scanned) {
      ctx.fillStyle = 'rgba(200,215,240,0.85)';
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', x, y - planet.size * SYSTEM_VIEW_SCALE - 8);
      return;
    }
    const t = planet.traits;
    const icons = [];
    if (t.deposits > 0 && !planet.minedOut) icons.push(['◆', '#ffd76a']);
    if (t.ruins && !planet.looted) icons.push(['▲', '#c9a7ff']);
    if (t.derelict && !planet.looted) icons.push(['✚', '#8fe3c0']);
    if (t.anomaly && !planet.looted) {
      const known = deep && t.anomaly === 'fragment';
      icons.push(['✦', known ? '#7df0ff' : '#ffb37d']);
    }
    if (t.hazard) icons.push(['☠', '#ff7d7d']);
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    icons.forEach(([glyph, colour], i) => {
      ctx.fillStyle = colour;
      const bob = Math.sin(time * 2.4 + i) * 1.6;
      ctx.fillText(glyph, x + (i - (icons.length - 1) / 2) * 18, y - planet.size * SYSTEM_VIEW_SCALE - 10 + bob);
    });
  }

  function drawShip(ship, sx, sy, time, dt) {
    // Engine trail particles sell the drift.
    if (ship.thrusting && Math.random() < 0.85) {
      const back = ship.angle + Math.PI;
      particles.push({
        x: ship.x + Math.cos(back) * 14, y: ship.y + Math.sin(back) * 14,
        vx: Math.cos(back) * 90 + ship.vx * 0.4, vy: Math.sin(back) * 90 + ship.vy * 0.4,
        life: 0.55, age: 0, colour: 'rgba(125,220,255,0.8)',
      });
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);
    ctx.scale(1.35, 1.35); // a silhouette you can pick out across the system
    if (ship.thrusting) {
      const flicker = 20 + Math.random() * 14;
      const flame = ctx.createLinearGradient(-12, 0, -12 - flicker, 0);
      flame.addColorStop(0, 'rgba(190,240,255,0.95)');
      flame.addColorStop(0.4, 'rgba(90,180,255,0.75)');
      flame.addColorStop(1, 'rgba(40,80,255,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-11, -4.5);
      ctx.lineTo(-12 - flicker, 0);
      ctx.lineTo(-11, 4.5);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a survey arrow with swept fins and a lit canopy.
    ctx.fillStyle = '#dfe9f5';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-13, -13);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-13, 13);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7fb2d9';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-4, -3.4);
    ctx.lineTo(-4, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(6, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ship.thrusting ? '#bfefff' : '#5d7d99';
    ctx.fillRect(-12.5, -2.4, 3, 4.8);
    ctx.restore();
    void time;
    void dt;
  }

  function drawParticles(dt, camX, camY) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc((p.x - camX) * SYSTEM_VIEW_SCALE + VIEW_W / 2, (p.y - camY) * SYSTEM_VIEW_SCALE + VIEW_H / 2, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSystemView(exp, extras) {
    const { time, dt, pulse, miningBeam } = extras;
    const system = currentSystem(exp);
    const ship = exp.ship;
    // Camera leans between the ship and the star so both stay in frame.
    const targetX = ship.x * 0.72;
    const targetY = ship.y * 0.72;
    camera.x += (targetX - camera.x) * Math.min(1, dt * 3.2);
    camera.y += (targetY - camera.y) * Math.min(1, dt * 3.2);
    const toScreen = (x, y) => [(x - camera.x) * SYSTEM_VIEW_SCALE + VIEW_W / 2, (y - camera.y) * SYSTEM_VIEW_SCALE + VIEW_H / 2];

    drawStarfield(camera.x, camera.y, time);
    drawNebula(system, time);

    const [starX, starY] = toScreen(0, 0);
    ctx.strokeStyle = 'rgba(150,180,220,0.16)';
    ctx.lineWidth = 1;
    for (const planet of system.planets) {
      ctx.beginPath();
      ctx.arc(starX, starY, planet.orbitRadius * SYSTEM_VIEW_SCALE, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawStar(system, starX, starY, time);
    if (system.station) drawStation(starX, starY, time);

    // Scan range hint + pulse.
    const [shipX, shipY] = toScreen(ship.x, ship.y);
    ctx.strokeStyle = 'rgba(125,220,255,0.10)';
    ctx.beginPath();
    ctx.arc(shipX, shipY, scanRange(ship) * SYSTEM_VIEW_SCALE, 0, Math.PI * 2);
    ctx.stroke();
    if (pulse && !pulse.done) {
      const [px, py] = toScreen(pulse.x, pulse.y);
      ctx.strokeStyle = 'rgba(125,240,255,0.85)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(px, py, pulse.radius * SYSTEM_VIEW_SCALE, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(125,240,255,0.3)';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0, pulse.radius * SYSTEM_VIEW_SCALE - 14), 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const planet of system.planets) {
      const pos = planetPosition(planet);
      const [x, y] = toScreen(pos.x, pos.y);
      if (!planet.scanned) ctx.globalAlpha = 0.62;
      drawPlanetBody(planet, x, y, time);
      ctx.globalAlpha = 1;
      const flashAt = revealFlashes.get(planet.id);
      if (flashAt !== undefined && time - flashAt < 0.9) {
        const k = (time - flashAt) / 0.9;
        ctx.strokeStyle = `rgba(160,250,255,${0.9 * (1 - k)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, planet.size * SYSTEM_VIEW_SCALE + 6 + k * 26, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawTraitIcons(planet, x, y, ship.stats.deepScan, time);
      if (planet.scanned || exp.selectedPlanetId === planet.id) {
        ctx.fillStyle = 'rgba(220,235,255,0.95)';
        ctx.font = '13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(planet.name, x, y + planet.size * SYSTEM_VIEW_SCALE + 17);
      }
      if (exp.selectedPlanetId === planet.id) {
        ctx.strokeStyle = 'rgba(255,215,106,0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, planet.size * SYSTEM_VIEW_SCALE + 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (miningBeam) {
      const pos = planetPosition(miningBeam);
      const [x, y] = toScreen(pos.x, pos.y);
      ctx.strokeStyle = 'rgba(255,215,106,0.8)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(shipX, shipY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (Math.random() < 0.5) spawnParticles(pos.x, pos.y, 1, 'rgba(255,215,106,0.9)', 40);
    }

    drawShip(ship, shipX, shipY, time, dt);
    drawParticles(dt, camera.x, camera.y);

    ctx.fillStyle = 'rgba(220,235,255,0.95)';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${system.name} system${system.nebula ? ' · nebula' : ''}`, 18, VIEW_H - 16);
  }

  function drawGalaxyView(exp, extras) {
    const { time, selectedSystemId } = extras;
    const galaxy = exp.galaxy;
    const here = currentSystem(exp);
    const scaleX = VIEW_W / 1700;
    const scaleY = VIEW_H / 1080;
    const toScreen = (s) => [s.x * scaleX + 40, s.y * scaleY + 30];

    drawStarfield(0, 0, time);
    const options = new Map(jumpOptions(exp).map((o) => [o.system.id, o]));

    ctx.lineWidth = 1;
    for (const [aId, bId] of galaxy.lanes) {
      const a = galaxy.systems.find((s) => s.id === aId);
      const b = galaxy.systems.find((s) => s.id === bId);
      const [ax, ay] = toScreen(a);
      const [bx, by] = toScreen(b);
      ctx.strokeStyle = 'rgba(130,170,220,0.18)';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Jump range ring around the current system.
    const [hx, hy] = toScreen(here);
    ctx.strokeStyle = 'rgba(125,220,255,0.35)';
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.ellipse(hx, hy, exp.ship.stats.jumpRange * scaleX, exp.ship.stats.jumpRange * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (selectedSystemId) {
      const target = galaxy.systems.find((s) => s.id === selectedSystemId);
      const [tx, ty] = toScreen(target);
      ctx.strokeStyle = 'rgba(255,215,106,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    for (const system of galaxy.systems) {
      const [x, y] = toScreen(system);
      const option = options.get(system.id);
      const isHere = system.id === here.id;
      if (system.nebula) {
        const grad = ctx.createRadialGradient(x, y, 0, x, y, 46);
        grad.addColorStop(0, 'rgba(150,80,200,0.28)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, 46, 0, Math.PI * 2);
        ctx.fill();
      }
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 16);
      glow.addColorStop(0, `hsla(${system.starHue}, 90%, 75%, 0.8)`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isHere ? '#ffffff' : `hsl(${system.starHue}, 85%, 72%)`;
      ctx.beginPath();
      ctx.arc(x, y, isHere ? 5.5 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      if (isHere) {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(x, y, 10 + Math.sin(time * 3) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.font = '12.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = system.visited ? 'rgba(225,238,255,0.95)' : 'rgba(175,195,220,0.85)';
      ctx.fillText(system.name, x, y - 13);
      const tags = [];
      if (system.station) tags.push('⚓');
      if (system.visited) tags.push('✓');
      if (option && option.reachable && !isHere) tags.push(`${option.fuelCost} fuel`);
      if (tags.length) {
        ctx.fillStyle = 'rgba(180,210,240,0.85)';
        ctx.font = '10px system-ui, sans-serif';
        ctx.fillText(tags.join(' '), x, y + 20);
      }
    }

    ctx.fillStyle = 'rgba(220,235,255,0.95)';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Meridian survey chart — dashed ring is jump range', 18, VIEW_H - 16);
  }

  function draw(exp, extras) {
    if (exp.view === 'galaxy') drawGalaxyView(exp, extras);
    else drawSystemView(exp, extras);
  }

  return { draw, spawnParticles, flashPlanet, camera };
}

export { systemDistance };
