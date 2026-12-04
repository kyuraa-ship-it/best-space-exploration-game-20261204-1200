// Synthesized sound: no audio files, just WebAudio oscillators shaped
// into thrust hum, scan pings, discovery chimes and dock clunks. The
// context starts on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null;
  let thrustGain = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;
    osc.connect(filter).connect(thrustGain).connect(ctx.destination);
    osc.start();
    return true;
  }

  function tone(freq, seconds, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
    if (!ensure()) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(env).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  return {
    unlock() {
      ensure();
    },
    setThrust(on) {
      if (!ctx || !thrustGain) return;
      thrustGain.gain.setTargetAtTime(on ? 0.05 : 0, ctx.currentTime, 0.08);
    },
    scan() {
      tone(620, 0.5, 'sine', 0.1, 1240);
    },
    reveal() {
      tone(880, 0.18, 'triangle', 0.09);
      tone(1318, 0.24, 'triangle', 0.07, null, 0.07);
    },
    discovery() {
      tone(659, 0.2, 'triangle', 0.1);
      tone(988, 0.3, 'triangle', 0.1, null, 0.09);
    },
    fragment() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.11, null, i * 0.09));
    },
    dock() {
      tone(140, 0.22, 'square', 0.08, 90);
      tone(392, 0.16, 'sine', 0.06, null, 0.1);
    },
    damage() {
      tone(160, 0.3, 'sawtooth', 0.1, 60);
    },
    jump() {
      tone(220, 0.6, 'sine', 0.1, 880);
    },
    click() {
      tone(740, 0.06, 'square', 0.04);
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, 'triangle', 0.11, null, i * 0.12));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.1, null, i * 0.14));
    },
  };
}
