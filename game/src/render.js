// Canvas rendering for Farlight Drift: the starfield, planets that read
// as places, a ship whose thrust and drift you can see, the scan pulse
// answering, and the galaxy map. Pure drawing — game rules live in
// expedition.js; this file only turns state into pixels.

import { deriveRng, rngRange } from './random.js';
import { planetPosition, scanRange } from './scan.js';
import { currentSystem, jumpOptions } from './expedition.js';
import { systemDistance } from './galaxy.js';
import { plotCourse, frontierMultiplier, depthLabel } from './course.js';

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
    // Continents and moons make a world a place, not a coloured ball:
    // landmasses on rocky/ocean worlds, small moons in slow orbit.
    continents: Array.from({ length: 4 }, () => ({
      x: rngRange(rng, -0.55, 0.55), y: rngRange(rng, -0.5, 0.5),
      rx: rngRange(rng, 0.18, 0.42), ry: rngRange(rng, 0.12, 0.3), rot: rngRange(rng, 0, Math.PI),
    })),
    moons: Array.from({ length: planet.type === 'gas' || planet.type === 'ringed' ? 2 : 1 }, (_, i) => ({
      orbit: rngRange(rng, 1.7, 2.3) + i * 0.5,
      size: rngRange(rng, 0.14, 0.22),
      phase: rngRange(rng, 0, Math.PI * 2),
      speed: rngRange(rng, 0.12, 0.3),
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

  // Every system sits in faint interstellar wisps tinted by its star,
  // so the frame has depth even between planets; a true nebula system
  // turns the same wisps thick and violet — rich, and corrosive.
  function drawNebulaWisps(system, time) {
    const rng = deriveRng(system.starHue * 131 + system.name.length * 17, 23);
    const strength = system.nebula ? 1 : 0.32;
    for (let i = 0; i < 5; i += 1) {
      const x = rngRange(rng, 80, VIEW_W - 80);
      const y = rngRange(rng, 60, VIEW_H - 60);
      const r = rngRange(rng, 190, 420);
      const hue = system.nebula ? 265 + i * 14 : system.starHue + i * 22;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `hsla(${hue}, 65%, 45%, ${0.16 * strength})`);
      grad.addColorStop(0.6, `hsla(${hue}, 60%, 35%, ${0.07 * strength})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    void time;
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

  // A station you can recognise: a docking ring with solar wings,
  // blinking running lights and a lit hub — a place, not an icon.
  function drawStationStructure(sx, sy, time, docked) {
    const x = sx + 120 * SYSTEM_VIEW_SCALE;
    const y = sy - 90 * SYSTEM_VIEW_SCALE;
    ctx.save();
    ctx.translate(x, y);
    // Solar wings.
    ctx.fillStyle = 'rgba(70,130,200,0.85)';
    ctx.fillRect(-58, -5, 30, 10);
    ctx.fillRect(28, -5, 30, 10);
    ctx.strokeStyle = 'rgba(160,220,255,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-58, -5, 30, 10);
    ctx.strokeRect(28, -5, 30, 10);
    // Docking ring + spokes.
    ctx.strokeStyle = 'rgba(190,230,255,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const a = time * 0.12 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
      ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    // Running lights blink in sequence around the ring.
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      const on = Math.sin(time * 2.4 + i * 1.1) > 0;
      ctx.fillStyle = on ? 'rgba(125,240,255,1)' : 'rgba(125,240,255,0.25)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 24, Math.sin(a) * 24, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = 'rgba(210,240,255,0.98)';
    ctx.fillText('STATION', x, y - 38);
    void docked;
    ctx.restore();
    return { x, y };
  }

  // A planet as a place: shaded sphere with continents, weather and
  // an atmosphere rim, moons in orbit, and rings that pass behind the
  // world and in front of it. The light falls from the star, so the
  // terminator points home.
  function drawPlanetWithMoons(planet, x, y, time, starX, starY) {
    const detail = planetDetails(planet);
    const r = planet.size * SYSTEM_VIEW_SCALE * 1.22;
    const hue = planet.hue;

    // Back half of the rings, behind the world.
    if (planet.type === 'ringed') drawRingHalf(x, y, r, hue, true);

    // Atmosphere rim glow.
    const rim = ctx.createRadialGradient(x, y, r * 0.92, x, y, r * 1.22);
    rim.addColorStop(0, `hsla(${hue}, 80%, 70%, 0.30)`);
    rim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.22, 0, Math.PI * 2);
    ctx.fill();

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
      // A great storm oval, the landmark a surveyor names the world by.
      ctx.fillStyle = `hsla(${(hue + 40) % 360}, 75%, 62%, 0.85)`;
      ctx.beginPath();
      ctx.ellipse(r * 0.25, r * 0.15, r * 0.36, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `hsla(${(hue + 40) % 360}, 80%, 78%, 0.7)`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(r * 0.25, r * 0.15, r * 0.44, r * 0.23, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (planet.type === 'ocean') {
      ctx.fillStyle = `hsl(${hue}, 65%, 42%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = `hsla(${(hue + 70) % 360}, 35%, 48%, 0.9)`;
      for (const land of detail.continents) {
        ctx.beginPath();
        ctx.ellipse(land.x * r, land.y * r, land.rx * r, land.ry * r, land.rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `hsla(${hue}, 40%, 76%, 0.5)`;
      for (const swirl of detail.swirls) {
        ctx.beginPath();
        ctx.ellipse(swirl.x * r, swirl.y * r, swirl.r * r, swirl.r * r * 0.42, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(240,250,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.92, r * 0.5, r * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (planet.type === 'lava') {
      ctx.fillStyle = `hsl(${hue}, 18%, 22%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = 'hsla(20, 90%, 45%, 0.55)';
      for (const land of detail.continents) {
        ctx.beginPath();
        ctx.ellipse(land.x * r, land.y * r, land.rx * r * 0.7, land.ry * r * 0.7, land.rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'hsl(24, 95%, 60%)';
      ctx.lineWidth = 2;
      for (const crack of detail.cracks) {
        ctx.beginPath();
        ctx.moveTo(crack.x * r, crack.y * r);
        ctx.lineTo((crack.x + Math.cos(crack.a) * crack.l) * r, (crack.y + Math.sin(crack.a) * crack.l) * r);
        ctx.stroke();
      }
    } else if (planet.type === 'ice') {
      ctx.fillStyle = `hsl(${hue}, 35%, 80%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = `hsla(${hue}, 45%, 62%, 0.55)`;
      for (const land of detail.continents) {
        ctx.beginPath();
        ctx.ellipse(land.x * r, land.y * r, land.rx * r, land.ry * r, land.rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = `hsla(${hue}, 35%, 52%, 0.8)`;
      ctx.lineWidth = 1.2;
      for (const crack of detail.cracks) {
        ctx.beginPath();
        ctx.moveTo(crack.x * r, crack.y * r);
        ctx.lineTo((crack.x + Math.cos(crack.a) * crack.l) * r, (crack.y + Math.sin(crack.a) * crack.l) * r);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = `hsl(${hue}, 32%, 48%)`;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = `hsla(${(hue + 30) % 360}, 30%, 36%, 0.85)`;
      for (const land of detail.continents) {
        ctx.beginPath();
        ctx.ellipse(land.x * r, land.y * r, land.rx * r, land.ry * r, land.rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `hsla(${hue}, 30%, 28%, 0.7)`;
      for (const crater of detail.craters) {
        ctx.beginPath();
        ctx.arc(crater.x * r, crater.y * r, crater.r * r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Terminator toward the star: the lit limb faces home.
    const toStar = Math.atan2(starY - y, starX - x);
    const shade = ctx.createLinearGradient(
      Math.cos(toStar) * r, Math.sin(toStar) * r,
      -Math.cos(toStar) * r, -Math.sin(toStar) * r,
    );
    shade.addColorStop(0, 'rgba(255,255,240,0.22)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,12,0.62)');
    ctx.fillStyle = shade;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    // Specular sheen on the lit limb.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath();
    ctx.ellipse(Math.cos(toStar) * r * 0.45, Math.sin(toStar) * r * 0.45, r * 0.4, r * 0.22, toStar, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (planet.type === 'ringed') drawRingHalf(x, y, r, hue, false);

    // Moons: small shaded spheres on their own slow orbits.
    for (const moon of detail.moons) {
      const a = moon.phase + time * moon.speed;
      const mx = x + Math.cos(a) * r * moon.orbit;
      const my = y + Math.sin(a) * r * moon.orbit * 0.62;
      const mr = Math.max(3, r * moon.size);
      const moonShade = ctx.createLinearGradient(mx - mr, my, mx + mr, my);
      moonShade.addColorStop(0, `hsl(${hue}, 18%, 72%)`);
      moonShade.addColorStop(1, `hsl(${hue}, 15%, 30%)`);
      ctx.fillStyle = moonShade;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRingHalf(x, y, r, hue, back) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    ctx.strokeStyle = `hsla(${hue}, 45%, 80%, ${back ? 0.5 : 0.85})`;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.8, r * 0.52, 0, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
    ctx.stroke();
    ctx.strokeStyle = `hsla(${hue}, 45%, 90%, ${back ? 0.28 : 0.45})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.12, r * 0.62, 0, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  function drawTraitIcons(planet, x, y, deep, time) {
    if (!planet.scanned) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 5;
      ctx.fillStyle = 'rgba(220,235,255,0.95)';
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', x, y - planet.size * SYSTEM_VIEW_SCALE * 1.22 - 10);
      ctx.restore();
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
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 5;
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    icons.forEach(([glyph, colour], i) => {
      ctx.fillStyle = colour;
      const bob = Math.sin(time * 2.4 + i) * 1.6;
      ctx.fillText(glyph, x + (i - (icons.length - 1) / 2) * 22, y - planet.size * SYSTEM_VIEW_SCALE * 1.22 - 12 + bob);
    });
    ctx.restore();
  }

  // The ship at survey scale: a silhouette you know across the system,
  // a drive flame when burning, and a drift ribbon trailing opposite
  // the velocity vector so motion reads even in a still frame.
  function drawShipWithDriftTrail(ship, sx, sy, time, dt) {
    // Engine trail particles sell the drift.
    if (ship.thrusting && Math.random() < 0.85) {
      const back = ship.angle + Math.PI;
      particles.push({
        x: ship.x + Math.cos(back) * 14, y: ship.y + Math.sin(back) * 14,
        vx: Math.cos(back) * 90 + ship.vx * 0.4, vy: Math.sin(back) * 90 + ship.vy * 0.4,
        life: 0.55, age: 0, colour: 'rgba(125,220,255,0.8)',
      });
    }
    // Drift ribbon: a fading wake opposite the velocity, length set by
    // speed — thrust and drift you can see without the ship moving.
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 8) {
      const wake = Math.min(150, speed * 1.5);
      const wx = sx - (ship.vx / speed) * wake;
      const wy = sy - (ship.vy / speed) * wake;
      const grad = ctx.createLinearGradient(sx, sy, wx, wy);
      grad.addColorStop(0, ship.thrusting ? 'rgba(170,240,255,0.8)' : 'rgba(160,200,240,0.4)');
      grad.addColorStop(1, 'rgba(120,180,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(
        sx - (ship.vx / speed) * wake * 0.5 - (ship.vy / speed) * 7,
        sy - (ship.vy / speed) * wake * 0.5 + (ship.vx / speed) * 7,
        wx, wy,
      );
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);
    ctx.scale(1.9, 1.9); // a silhouette you can pick out across the system
    if (ship.thrusting) {
      const flicker = 26 + Math.random() * 16;
      const flame = ctx.createLinearGradient(-12, 0, -12 - flicker, 0);
      flame.addColorStop(0, 'rgba(210,245,255,0.98)');
      flame.addColorStop(0.35, 'rgba(110,195,255,0.85)');
      flame.addColorStop(0.7, 'rgba(70,120,255,0.45)');
      flame.addColorStop(1, 'rgba(40,80,255,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-11, -5);
      ctx.lineTo(-12 - flicker, 0);
      ctx.lineTo(-11, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(-13, 0, 3.4, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hull: a survey arrow with swept fins, a lit canopy and a gold
    // survey stripe — the ISS Farlight, recognisable at a glance.
    ctx.fillStyle = '#e8f0fa';
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(-5, -6.5);
    ctx.lineTo(-14, -14);
    ctx.lineTo(-10.5, 0);
    ctx.lineTo(-14, 14);
    ctx.lineTo(-5, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,130,180,0.8)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#6fa8d8';
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(-3, -3.6);
    ctx.lineTo(-3, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(8, -4.4);
    ctx.lineTo(-8, -8.6);
    ctx.moveTo(8, 4.4);
    ctx.lineTo(-8, 8.6);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(7, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    // Navigation lights: port red, starboard green, blinking.
    const blink = Math.sin(time * 4) > 0 ? 1 : 0.3;
    ctx.fillStyle = `rgba(255,110,110,${blink})`;
    ctx.beginPath();
    ctx.arc(-12.5, -12.5, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(110,255,170,${blink})`;
    ctx.beginPath();
    ctx.arc(-12.5, 12.5, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ship.thrusting ? '#d8f6ff' : '#5d7d99';
    ctx.fillRect(-13, -2.6, 3.2, 5.2);
    ctx.restore();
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

  // The plotted course in system view: a dashed gold line from the
  // ship to its selected world, chevrons showing the burn direction
  // and a label naming the target and the distance still to fly.
  function drawCourseLine(exp, toScreen, shipX, shipY) {
    const system = currentSystem(exp);
    const target = system.planets.find((p) => p.id === exp.selectedPlanetId);
    if (!target || exp.docked) return;
    const pos = planetPosition(target);
    const [tx, ty] = toScreen(pos.x, pos.y);
    const dist = Math.hypot(pos.x - exp.ship.x, pos.y - exp.ship.y);
    ctx.strokeStyle = 'rgba(255,215,106,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.moveTo(shipX, shipY);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    // Chevrons along the course.
    const angle = Math.atan2(ty - shipY, tx - shipX);
    ctx.strokeStyle = 'rgba(255,225,150,0.9)';
    ctx.lineWidth = 2.2;
    for (const t of [0.3, 0.5, 0.7]) {
      const cx = shipX + (tx - shipX) * t;
      const cy = shipY + (ty - shipY) * t;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(angle - 0.5) * 9, cy - Math.sin(angle - 0.5) * 9);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - Math.cos(angle + 0.5) * 9, cy - Math.sin(angle + 0.5) * 9);
      ctx.stroke();
    }
    const label = `COURSE ▸ ${target.name} · ${Math.round(dist)}u`;
    ctx.font = '700 13px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 18;
    // Sit the chip beside the course line, not on it: offset along the
    // perpendicular, further out when the target is close.
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);
    const side = perpY > 0 ? 1 : -1;
    const along = dist < 220 ? 0.35 : 0.5;
    const out = dist < 220 ? 54 : 34;
    const anchorX = shipX + (tx - shipX) * along + perpX * out * side;
    const anchorY = shipY + (ty - shipY) * along + perpY * out * side;
    const lx = Math.max(286, Math.min(VIEW_W - 336 - w, anchorX - w / 2));
    const ly = Math.max(120, Math.min(VIEW_H - 70, anchorY - 12));
    ctx.fillStyle = 'rgba(30,24,8,0.88)';
    ctx.strokeStyle = 'rgba(255,215,106,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(lx, ly, w, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.textAlign = 'center';
    ctx.fillText(label, lx + w / 2, ly + 16);
  }

  function drawSystemView(exp, extras) {
    const { time, dt, pulse, miningBeam } = extras;
    const system = currentSystem(exp);
    const ship = exp.ship;
    // Camera leans between the ship and the star so both stay in frame.
    // Docked, it shifts so the station and its ship sit in the open
    // water right of the trade panel instead of behind it.
    const targetX = ship.x * 0.72 - (exp.docked ? 260 : 0);
    const targetY = ship.y * 0.72 + (exp.docked ? 60 : 0);
    camera.x += (targetX - camera.x) * Math.min(1, dt * 3.2);
    camera.y += (targetY - camera.y) * Math.min(1, dt * 3.2);
    const toScreen = (x, y) => [(x - camera.x) * SYSTEM_VIEW_SCALE + VIEW_W / 2, (y - camera.y) * SYSTEM_VIEW_SCALE + VIEW_H / 2];

    drawStarfield(camera.x, camera.y, time);
    drawNebulaWisps(system, time);

    const [starX, starY] = toScreen(0, 0);
    ctx.strokeStyle = 'rgba(150,180,220,0.16)';
    ctx.lineWidth = 1;
    for (const planet of system.planets) {
      ctx.beginPath();
      ctx.arc(starX, starY, planet.orbitRadius * SYSTEM_VIEW_SCALE, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawStar(system, starX, starY, time);
    const stationPos = system.station ? drawStationStructure(starX, starY, time, exp.docked) : null;

    // Scan range hint + pulse.
    const [shipX, shipY] = toScreen(ship.x, ship.y);
    ctx.strokeStyle = 'rgba(125,220,255,0.10)';
    ctx.beginPath();
    ctx.arc(shipX, shipY, scanRange(ship) * SYSTEM_VIEW_SCALE, 0, Math.PI * 2);
    ctx.stroke();
    if (pulse && !pulse.done) {
      const [px, py] = toScreen(pulse.x, pulse.y);
      const pr = pulse.radius * SYSTEM_VIEW_SCALE;
      // The pulse answers: a bright leading ring, a fading wake ring,
      // and bearing ticks that sweep as it expands.
      ctx.strokeStyle = 'rgba(160,250,255,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(125,240,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0, pr - 16), 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(160,250,255,0.8)';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 12; i += 1) {
        const a = (i * Math.PI) / 6 + time * 0.7;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(a) * (pr - 7), py + Math.sin(a) * (pr - 7));
        ctx.lineTo(px + Math.cos(a) * (pr + 7), py + Math.sin(a) * (pr + 7));
        ctx.stroke();
      }
    }

    drawCourseLine(exp, toScreen, shipX, shipY);

    for (const planet of system.planets) {
      const pos = planetPosition(planet);
      const [x, y] = toScreen(pos.x, pos.y);
      if (!planet.scanned) ctx.globalAlpha = 0.62;
      drawPlanetWithMoons(planet, x, y, time, starX, starY);
      ctx.globalAlpha = 1;
      const flashAt = revealFlashes.get(planet.id);
      if (flashAt !== undefined && time - flashAt < 0.9) {
        const k = (time - flashAt) / 0.9;
        ctx.strokeStyle = `rgba(160,250,255,${0.9 * (1 - k)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, planet.size * SYSTEM_VIEW_SCALE * 1.22 + 6 + k * 26, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawTraitIcons(planet, x, y, ship.stats.deepScan, time);
      if (planet.scanned || exp.selectedPlanetId === planet.id) {
        ctx.save();
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowBlur = 6;
        ctx.fillStyle = 'rgba(235,245,255,0.98)';
        ctx.fillText(planet.name, x, y + planet.size * SYSTEM_VIEW_SCALE * 1.22 + 20);
        ctx.restore();
      }
      if (exp.selectedPlanetId === planet.id) {
        ctx.strokeStyle = 'rgba(255,215,106,0.9)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, planet.size * SYSTEM_VIEW_SCALE * 1.22 + 10, 0, Math.PI * 2);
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

    // Docked: an umbilical ties the ship to the station ring.
    if (exp.docked && stationPos) {
      ctx.strokeStyle = 'rgba(190,230,255,0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(shipX, shipY);
      ctx.lineTo(stationPos.x, stationPos.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    drawShipWithDriftTrail(ship, shipX, shipY, time, dt);
    drawParticles(dt, camera.x, camera.y);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = 'rgba(235,245,255,0.97)';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const premium = frontierMultiplier(exp.galaxy, system);
    ctx.fillText(`${system.name} system · ${depthLabel(exp.galaxy, system)}${premium > 1.05 ? ` · frontier ×${premium.toFixed(1)}` : ''}${system.nebula ? ' · nebula' : ''}`, VIEW_W / 2, VIEW_H - 14);
    ctx.restore();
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

    // Frontier rings around Solace: the map itself shows that going
    // further pays more — inner chart, mid reach, deep frontier.
    const home = galaxy.systems.find((s) => s.id === galaxy.homeId);
    const [homeX, homeY] = toScreen(home);
    const farthest = Math.max(...galaxy.systems.map((s) => s.distanceFromHome));
    const ringBands = [
      [0.34, 'rgba(90,200,190,0.20)', 'INNER CHART'],
      [0.67, 'rgba(255,205,110,0.20)', 'MID REACH · ×1.5+'],
      [1.0, 'rgba(255,140,110,0.22)', 'DEEP FRONTIER · ×2.1+'],
    ];
    for (const [ratio, colour] of ringBands) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.ellipse(homeX, homeY, farthest * ratio * scaleX, farthest * ratio * scaleY, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Legend along the bottom edge, where no panel can cover it.
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.95)';
    ctx.shadowBlur = 5;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    let legendX = 18;
    for (const [, colour, label] of ringBands) {
      ctx.fillStyle = colour.replace('0.20', '1').replace('0.22', '1');
      ctx.fillText(`–– ${label}`, legendX, VIEW_H - 40);
      legendX += ctx.measureText(`–– ${label}`).width + 26;
    }
    ctx.restore();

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

    // The plotted course: every hop of the cheapest route, drawn as
    // one gold voyage with a summary chip — the route decision made
    // visible before a single unit of fuel burns.
    let courseChip = null;
    if (selectedSystemId) {
      const target = galaxy.systems.find((s) => s.id === selectedSystemId);
      const course = plotCourse(galaxy, exp.ship, here.id, selectedSystemId);
      if (course.reachable && course.hops.length) {
        const points = [[hx, hy], ...course.hops.map((id) => toScreen(galaxy.systems.find((s) => s.id === id)))];
        ctx.strokeStyle = 'rgba(255,215,106,0.25)';
        ctx.lineWidth = 7;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,225,150,0.95)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.stroke();
        ctx.setLineDash([]);
        for (const [px, py] of points.slice(1, -1)) {
          ctx.fillStyle = '#ffe9a8';
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        const [tx, ty] = points[points.length - 1];
        ctx.strokeStyle = 'rgba(255,215,106,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty, 13 + Math.sin(time * 3) * 2, 0, Math.PI * 2);
        ctx.stroke();
        courseChip = `COURSE ▸ ${target.name} · ${course.hops.length} jumps · ${course.totalFuel} fuel · ${course.days} days${course.nebulaHops ? ` · ${course.nebulaHops} nebula` : ''} · frontier ×${frontierMultiplier(galaxy, target).toFixed(1)}`;
      } else if (!course.reachable) {
        courseChip = `NO COURSE to ${target.name} at this drive range`;
      }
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
      ctx.arc(x, y, isHere ? 7 : 5.6, 0, Math.PI * 2);
      ctx.fill();
      // A depth ring tints each system by its frontier band.
      const premium = frontierMultiplier(galaxy, system);
      if (premium > 1.5) {
        ctx.strokeStyle = premium > 2.1 ? 'rgba(255,150,110,0.8)' : 'rgba(255,205,110,0.7)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, 9.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (isHere) {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, 12 + Math.sin(time * 3) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = 5;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = system.visited ? 'rgba(235,245,255,0.98)' : 'rgba(200,218,240,0.92)';
      ctx.fillText(system.name, x, y - 15);
      const tags = [];
      if (system.station) tags.push('⚓');
      if (system.visited) tags.push('✓');
      if (premium > 1.5) tags.push(`×${premium.toFixed(1)}`);
      if (option && option.reachable && !isHere) tags.push(`${option.fuelCost} fuel`);
      if (tags.length) {
        ctx.fillStyle = 'rgba(200,225,250,0.95)';
        ctx.font = '700 11.5px system-ui, sans-serif';
        ctx.fillText(tags.join(' '), x, y + 23);
      }
      ctx.restore();
    }

    if (courseChip) {
      ctx.font = '700 14.5px system-ui, sans-serif';
      const w = ctx.measureText(courseChip).width + 24;
      const cx = Math.max(286, Math.min(VIEW_W - 356 - w, VIEW_W / 2 - w / 2));
      ctx.fillStyle = 'rgba(30,24,8,0.92)';
      ctx.strokeStyle = 'rgba(255,215,106,0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx, 52, w, 30, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'center';
      ctx.fillText(courseChip, cx + w / 2, 72);
    }

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = 'rgba(235,245,255,0.97)';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Meridian survey chart — rings mark the frontier, gold is your plotted course', 18, VIEW_H - 16);
    ctx.restore();
  }

  function draw(exp, extras) {
    if (exp.view === 'galaxy') drawGalaxyView(exp, extras);
    else drawSystemView(exp, extras);
  }

  return { draw, spawnParticles, flashPlanet, camera };
}

export { systemDistance };
