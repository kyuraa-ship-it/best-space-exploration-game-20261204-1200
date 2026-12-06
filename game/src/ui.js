// DOM interface for Farlight Drift: resource bars, the discovery log,
// planet readouts, station trading, jump planning, event choices and the
// start/end overlays. main.js owns the rules; this file owns the panels
// and forwards button presses through callbacks.

import { EXPEDITION_DAYS, CHART_FRAGMENTS_TO_WIN, ECONOMY } from './config.js';
import { currentSystem, selectedPlanet, daysRemaining, computeScore, nextObjective } from './expedition.js';
import { formatDamage } from './ship.js';
import { describeTraits } from './scan.js';
import { availableUpgrades } from './economy.js';
import { recentEntries } from './log.js';
import { frontierMultiplier, depthLabel, plotCourse, courseSummary } from './course.js';
import { planetPosition } from './scan.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function bar(label, className) {
  const wrap = el('div', 'stat');
  const head = el('div', 'stat-head');
  const name = el('span', '', label);
  const value = el('span', 'stat-value', '');
  head.append(name, value);
  const track = el('div', 'bar-track');
  const fill = el('div', `bar-fill ${className}`);
  track.append(fill);
  wrap.append(head, track);
  return { wrap, fill, value };
}

export function createUi(root, callbacks) {
  root.innerHTML = '';

  const topBar = el('div', 'top-bar');
  const title = el('div', 'ship-title', 'ISS FARLIGHT · Meridian Survey');
  const dayLabel = el('div', 'top-stat', '');
  const fragLabel = el('div', 'top-stat', '');
  const scoreLabel = el('div', 'top-stat', '');
  topBar.append(title, dayLabel, fragLabel, scoreLabel);

  const leftPanel = el('div', 'panel left-panel');
  leftPanel.append(el('h3', '', 'Ship'));
  const fuelBar = bar('Fuel', 'fuel');
  const hullBar = bar('Hull', 'hull');
  const cargoBar = bar('Cargo (ore)', 'cargo');
  const creditsLine = el('div', 'credits', '');
  const systemLine = el('div', 'system-line', '');
  const objectiveLine = el('div', 'objective-line', '');
  leftPanel.append(fuelBar.wrap, hullBar.wrap, cargoBar.wrap, creditsLine, systemLine, objectiveLine);

  const actions = el('div', 'actions');
  const scanBtn = el('button', 'btn primary', 'Scan (S)');
  const interactBtn = el('button', 'btn', 'Investigate (E)');
  const mineBtn = el('button', 'btn', 'Mine (hold E)');
  const dockBtn = el('button', 'btn', 'Dock');
  const mapBtn = el('button', 'btn', 'Galaxy map (M)');
  scanBtn.addEventListener('click', () => callbacks.onScan());
  interactBtn.addEventListener('click', () => callbacks.onInvestigate());
  mineBtn.addEventListener('click', () => callbacks.onMineToggle());
  dockBtn.addEventListener('click', () => callbacks.onDock());
  mapBtn.addEventListener('click', () => callbacks.onToggleMap());
  actions.append(scanBtn, interactBtn, mineBtn, dockBtn, mapBtn);
  leftPanel.append(actions);

  const readout = el('div', 'readout');
  readout.append(el('h3', '', 'Target'));
  const readoutBody = el('div', 'readout-body', 'Click a planet, or scan to reveal what is out there.');
  readout.append(readoutBody);
  leftPanel.append(readout);

  const rightPanel = el('div', 'panel right-panel');
  rightPanel.append(el('h3', '', 'Expedition log'));
  const logList = el('div', 'log-list');
  rightPanel.append(logList);

  const jumpPanel = el('div', 'panel jump-panel hidden');
  jumpPanel.append(el('h3', '', 'Jump planner'));
  const courseLine = el('div', 'course-line', 'Select a system to plot a course.');
  const jumpList = el('div', 'jump-list');
  const jumpBtn = el('button', 'btn primary', 'Jump (1 day)');
  jumpBtn.addEventListener('click', () => callbacks.onJump());
  jumpPanel.append(courseLine, jumpList, jumpBtn);

  const stationPanel = el('div', 'panel station-panel hidden');
  const stationTitle = el('h3', '', 'Station');
  const stationBody = el('div', 'station-body');
  const undockBtn = el('button', 'btn primary', 'Undock');
  undockBtn.addEventListener('click', () => callbacks.onUndock());
  stationPanel.append(stationTitle, stationBody, undockBtn);

  const banner = el('div', 'banner hidden');
  const bannerTitle = el('div', 'banner-title', '');
  const bannerText = el('div', 'banner-text', '');
  banner.append(bannerTitle, bannerText);

  const eventModal = el('div', 'modal hidden');
  const eventTitle = el('h2', '', '');
  const eventBody = el('p', '', '');
  const eventChoices = el('div', 'event-choices');
  eventModal.append(eventTitle, eventBody, eventChoices);

  const startOverlay = el('div', 'overlay');
  startOverlay.innerHTML = `
    <h1>FARLIGHT DRIFT</h1>
    <p class="tagline">Five Meridian Chart fragments lie hidden in the far systems.
    Survey, scan, mine and trade your way outward — then bring the charts home
    to Solace Station before day ${EXPEDITION_DAYS}.</p>
    <div class="controls-grid">
      <span><b>W / hold mouse</b> thrust toward pointer</span>
      <span><b>A · D</b> turn</span>
      <span><b>S</b> scan pulse</span>
      <span><b>E</b> investigate / mine</span>
      <span><b>M</b> galaxy map &amp; jumps</span>
      <span><b>Click</b> select planet or system</span>
    </div>
    <p class="hint">Plot a course on the galaxy map: every jump costs fuel and a day, and the deep
    frontier pays up to ×2.6 for charts, ore and salvage. Nebulae are rich and corrosive.
    Anomalies may hide a fragment — or a flare. A Deep Scanner tells them apart, and a ruin
    star-map points at the next fragment.</p>`;
  const launchBtn = el('button', 'btn primary big', 'Launch expedition');
  launchBtn.addEventListener('click', () => callbacks.onLaunch());
  startOverlay.append(launchBtn);

  const endOverlay = el('div', 'overlay hidden');
  const endTitle = el('h1', '', '');
  const endBody = el('p', 'tagline', '');
  const endScore = el('div', 'end-score', '');
  const againBtn = el('button', 'btn primary big', 'New expedition');
  againBtn.addEventListener('click', () => callbacks.onRestart());
  endOverlay.append(endTitle, endBody, endScore, againBtn);

  const hintBar = el('div', 'hint-bar', 'W thrust · S scan · E investigate/mine · M galaxy map · click to select');

  root.append(topBar, leftPanel, rightPanel, jumpPanel, stationPanel, banner, eventModal, startOverlay, endOverlay, hintBar);

  let lastLogLength = -1;
  let bannerUntil = 0;

  function setBar(barObj, value, max, text) {
    barObj.fill.style.width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
    barObj.value.textContent = text;
  }

  function updateLog(exp) {
    if (exp.log.entries.length === lastLogLength) return;
    lastLogLength = exp.log.entries.length;
    logList.innerHTML = '';
    for (const entry of recentEntries(exp.log, 8)) {
      const row = el('div', `log-entry ${entry.kind}`);
      row.append(el('span', 'log-day', `d${entry.day}`), el('span', '', entry.text));
      logList.append(row);
    }
    logList.scrollTop = logList.scrollHeight;
  }

  let lastReadoutText = null;
  function updateReadout(exp) {
    const planet = selectedPlanet(exp);
    if (!planet) {
      const text = 'Click a planet, or scan to reveal what is out there.';
      if (lastReadoutText !== text) {
        lastReadoutText = text;
        readoutBody.textContent = text;
      }
      return;
    }
    const lines = [`${planet.name} — ${planet.type} world`];
    if (planet.scanned) lines.push(...describeTraits(planet, exp.ship.stats.deepScan));
    else lines.push('Unscanned. Fly within scanner range and press S.');
    if (planet.scanned && planet.traits.deposits > 0) {
      lines.push(planet.minedOut ? 'Deposits mined out.' : `Ore remaining: ${Math.ceil(planet.depositsLeft)}`);
    }
    const pos = planetPosition(planet);
    const dist = Math.round(Math.hypot(pos.x - exp.ship.x, pos.y - exp.ship.y));
    const premium = frontierMultiplier(exp.galaxy, currentSystem(exp));
    lines.push(`Course: ${dist}u to fly${premium > 1.05 ? ` · ${depthLabel(exp.galaxy, currentSystem(exp))} pays ×${premium.toFixed(1)}` : ''}`);
    const text = lines.join('\n');
    if (text === lastReadoutText) return;
    lastReadoutText = text;
    readoutBody.innerHTML = '';
    for (const line of lines) readoutBody.append(el('div', '', line));
  }

  // Station trade controls are built ONCE and updated in place. The old
  // per-frame innerHTML rebuild destroyed each button between a human's
  // mousedown and mouseup, so clicks never landed and the trade loop
  // (sell ore -> buy fuel -> upgrades) was unreachable.
  const sellBtn = el('button', 'btn wide', '');
  const buyFuelBtn = el('button', 'btn wide', '');
  const repairBtn = el('button', 'btn wide', '');
  sellBtn.addEventListener('click', () => callbacks.onSellOre());
  buyFuelBtn.addEventListener('click', () => callbacks.onBuyFuel());
  repairBtn.addEventListener('click', () => callbacks.onRepair());
  stationBody.append(sellBtn, buyFuelBtn, repairBtn, el('h4', '', 'Upgrades'));
  const upgradeRows = new Map(); // upgrade id -> { name, btn }

  function ensureUpgradeRow(upgrade) {
    let row = upgradeRows.get(upgrade.id);
    if (row) return row;
    const wrap = el('div', 'upgrade-row');
    const info = el('div', 'upgrade-info');
    const name = el('div', 'upgrade-name', '');
    info.append(name, el('div', 'upgrade-blurb', upgrade.blurb));
    const btn = el('button', 'btn', 'Buy');
    btn.addEventListener('click', () => callbacks.onBuyUpgrade(upgrade.id));
    wrap.append(info, btn);
    stationBody.append(wrap);
    row = { name, btn };
    upgradeRows.set(upgrade.id, row);
    return row;
  }

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function updateStation(exp) {
    const system = currentSystem(exp);
    setText(stationTitle, `${system.name} Station`);
    const ship = exp.ship;
    // The label quotes the exact hold and the exact proceeds sellOre
    // will pay at this station's frontier multiplier (cargo can be
    // fractional after a partial mine).
    const premium = frontierMultiplier(exp.galaxy, system);
    const proceeds = Math.round(ship.cargo * ECONOMY.orePrice * premium * 10) / 10;
    setText(sellBtn, `Sell ore (${formatDamage(Math.round(ship.cargo * 10) / 10)} ore → ${formatDamage(proceeds)} cr${premium > 1.05 ? ` · frontier ×${premium.toFixed(1)}` : ''})`);
    setText(buyFuelBtn, `Buy fuel (fill tanks, ${ECONOMY.fuelPrice} cr/unit)`);
    setText(repairBtn, `Repair hull (${ECONOMY.repairPrice} cr/point)`);
    for (const upgrade of availableUpgrades(ship)) {
      const row = ensureUpgradeRow(upgrade);
      setText(row.name, `${upgrade.name} — ${upgrade.price} cr`);
      setText(row.btn, upgrade.owned ? 'Installed' : 'Buy');
      row.btn.disabled = upgrade.owned || !upgrade.verdict.ok;
      const title = !upgrade.owned && !upgrade.verdict.ok ? upgrade.verdict.reason : '';
      if (row.btn.title !== title) row.btn.title = title;
    }
  }

  // Jump rows are keyed by system id and reused the same way: a row is
  // created once, then only its label and classes change in place. The
  // list order is touched only when the option order itself changes.
  const jumpRows = new Map(); // system id -> button
  let lastJumpOrder = '';

  function updateJumpPanel(exp, options, selectedSystemId) {
    const order = options.map((o) => o.system.id).join(',');
    const reorder = order !== lastJumpOrder;
    if (reorder) {
      lastJumpOrder = order;
      // Detach every row, then re-append the current options in order
      // below. The row objects (and their listeners) survive in jumpRows;
      // only membership changes, e.g. the system just jumped into drops
      // out of its own planner list.
      jumpList.innerHTML = '';
    }
    for (const option of options) {
      const s = option.system;
      let row = jumpRows.get(s.id);
      if (!row) {
        row = el('button', 'jump-row');
        row.addEventListener('click', () => callbacks.onSelectSystem(s.id));
        jumpRows.set(s.id, row);
      }
      const course = plotCourse(exp.galaxy, exp.ship, currentSystem(exp).id, s.id);
      const className = `jump-row${s.id === selectedSystemId ? ' selected' : ''}${course.reachable ? '' : ' unreachable'}`;
      if (row.className !== className) row.className = className;
      const premium = frontierMultiplier(exp.galaxy, s);
      const tags = [
        s.station ? '⚓ station' : '',
        s.nebula ? 'nebula' : '',
        s.visited ? 'charted' : 'uncharted',
        premium > 1.5 ? `frontier ×${premium.toFixed(1)}` : '',
      ].filter(Boolean).join(' · ');
      setText(row, course.reachable
        ? `${s.name} — ${course.hops.length} jump${course.hops.length === 1 ? '' : 's'} · ${course.totalFuel} fuel · ${tags}`
        : `${s.name} — no course at this drive range · ${tags}`);
      if (reorder) jumpList.append(row);
    }
    const chosen = options.find((o) => o.system.id === selectedSystemId);
    if (chosen) {
      const course = plotCourse(exp.galaxy, exp.ship, currentSystem(exp).id, chosen.system.id);
      setText(courseLine, courseSummary(exp.galaxy, exp.ship, currentSystem(exp).id, chosen.system.id));
      jumpBtn.disabled = !course.reachable;
      if (course.reachable && course.hops.length > 1) {
        const firstHop = exp.galaxy.systems.find((s) => s.id === course.hops[0]);
        setText(jumpBtn, `Jump toward ${chosen.system.name} — hop 1/${course.hops.length} to ${firstHop.name}`);
      } else {
        setText(jumpBtn, `Jump to ${chosen.system.name} (${chosen.fuelCost} fuel, 1 day)`);
      }
    } else {
      setText(courseLine, 'Select a system to plot a course.');
      jumpBtn.disabled = true;
      setText(jumpBtn, 'Jump (1 day)');
    }
  }

  function showBanner(kind, title, text, now) {
    banner.className = `banner ${kind}`;
    bannerTitle.textContent = title;
    bannerText.textContent = text;
    bannerUntil = now + 4.2;
  }

  function showEvent(event) {
    eventTitle.textContent = event.title;
    eventBody.textContent = event.body;
    eventChoices.innerHTML = '';
    for (const choice of event.choices) {
      const btn = el('button', 'btn wide', choice.label);
      btn.addEventListener('click', () => callbacks.onEventChoice(choice.id));
      eventChoices.append(btn);
    }
    eventModal.classList.remove('hidden');
  }

  function hideEvent() {
    eventModal.classList.add('hidden');
  }

  function update(exp, extras) {
    const { time, jumpOpts, selectedSystemId, started } = extras;
    const ship = exp.ship;
    dayLabel.textContent = `Day ${exp.day}/${EXPEDITION_DAYS} (${daysRemaining(exp)} left)`;
    fragLabel.textContent = `Fragments ${'◆'.repeat(ship.fragments)}${'◇'.repeat(Math.max(0, CHART_FRAGMENTS_TO_WIN - ship.fragments))} ${ship.fragments}/${CHART_FRAGMENTS_TO_WIN}`;
    scoreLabel.textContent = `Score ${computeScore(exp)}`;
    setBar(fuelBar, ship.fuel, ship.stats.maxFuel, `${Math.floor(ship.fuel)}/${ship.stats.maxFuel}`);
    setBar(hullBar, ship.hull, ship.stats.maxHull, `${Math.ceil(ship.hull)}/${ship.stats.maxHull}`);
    setBar(cargoBar, ship.cargo, ship.stats.cargoCapacity, `${Math.floor(ship.cargo)}/${ship.stats.cargoCapacity}`);
    fuelBar.fill.classList.toggle('low', ship.fuel < 22);
    hullBar.fill.classList.toggle('low', ship.hull < 30);
    creditsLine.textContent = `Credits: ${formatDamage(Math.round(ship.credits * 10) / 10)}`;
    const system = currentSystem(exp);
    systemLine.textContent = `${system.name}${system.nebula ? ' · nebula (hull drain)' : ''}${system.station ? ' · station' : ''}`;
    setText(objectiveLine, `Objective: ${nextObjective(exp)}`);
    scanBtn.disabled = exp.scanCooldown > 0 || exp.docked;
    scanBtn.textContent = exp.scanCooldown > 0 ? `Scan (${exp.scanCooldown.toFixed(1)}s)` : 'Scan (S)';
    dockBtn.disabled = !system.station || exp.docked;
    dockBtn.textContent = exp.docked ? 'Docked' : 'Dock';
    mapBtn.textContent = exp.view === 'galaxy' ? 'System view (M)' : 'Galaxy map (M)';
    updateLog(exp);
    updateReadout(exp);
    jumpPanel.classList.toggle('hidden', exp.view !== 'galaxy' || exp.docked);
    if (exp.view === 'galaxy') updateJumpPanel(exp, jumpOpts, selectedSystemId);
    stationPanel.classList.toggle('hidden', !exp.docked);
    if (exp.docked) updateStation(exp);
    if (time > bannerUntil) banner.classList.add('hidden');
    startOverlay.classList.toggle('hidden', started);
    if (exp.over) {
      endOverlay.classList.remove('hidden');
      const titles = { won: 'THE CHARTS ARE WHOLE', destroyed: 'SHIP LOST', stranded: 'STRANDED', recalled: 'EXPEDITION RECALLED' };
      endTitle.textContent = titles[exp.outcome] ?? 'EXPEDITION OVER';
      endBody.textContent = exp.banner?.text ?? '';
      endScore.textContent = `Final score ${computeScore(exp)} · fragments ${ship.fragments}/${CHART_FRAGMENTS_TO_WIN} · discoveries ${ship.discoveries} · credits ${ship.credits} · day ${exp.day}`;
    } else {
      endOverlay.classList.add('hidden');
    }
  }

  return { update, showBanner, showEvent, hideEvent };
}
