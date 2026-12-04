// Keyboard and mouse input. Held keys and the pointer are polled each
// frame for flight; discrete presses (scan, interact, map) fire callbacks
// so a held key never double-triggers an action.

export function createInput(canvas, callbacks) {
  const held = new Set();
  const pointer = { x: 0, y: 0, down: false, seen: false };

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    held.add(key);
    if (key === 's') callbacks.onScan();
    if (key === 'e') callbacks.onInteract();
    if (key === 'm' || key === 'tab') {
      event.preventDefault();
      callbacks.onToggleMap();
    }
    if (key === 'escape') callbacks.onEscape();
  }

  function onKeyUp(event) {
    held.delete(event.key.toLowerCase());
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function onPointerMove(event) {
    const point = canvasPoint(event);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.seen = true;
  }

  function onPointerDown(event) {
    const point = canvasPoint(event);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.down = true;
    pointer.seen = true;
    callbacks.onCanvasClick(point.x, point.y);
  }

  function onPointerUp() {
    pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  // Flight intent for this frame: thrust while W/↑ or the pointer is held,
  // heading toward the pointer when it has been seen, A/D nudge the nose.
  function flightIntent(shipScreenX, shipScreenY) {
    const thrust = held.has('w') || held.has('arrowup') || pointer.down;
    let heading = null;
    if (pointer.seen) heading = Math.atan2(pointer.y - shipScreenY, pointer.x - shipScreenX);
    if (held.has('a') || held.has('arrowleft')) heading = (heading ?? 0) - 0.9;
    if (held.has('d') || held.has('arrowright')) heading = (heading ?? 0) + 0.9;
    return { thrust, heading, mining: held.has('e') };
  }

  return { flightIntent, pointer };
}
