/**
 * Generative ambient music, played live with the Web Audio API and driven by the hero animation:
 *   - a slow pad cycles through four chords (filtered, with a long synthetic reverb)
 *   - ripple (prediction error)   → a plucked note; pitch from height, stereo from position,
 *                                   louder for bigger errors
 *   - pulse (repeated beat)       → a soft bell that gets quieter with each repeat
 *   - oddball                     → a brighter, higher bell
 *   - breakthrough / suppressed   → the pad's filter opens / closes
 * Nothing plays until the visitor presses the button. Hiding the tab mutes it.
 */
import { HERO_EVENT, type HeroEventDetail } from './hero-canvas';

const ROOT_HZ = 196; // G3
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic
const CHORDS = [
  [0, 7, 14, 16], // G add9
  [-3, 4, 7, 12], // Em7
  [5, 9, 12, 16], // C
  [2, 9, 14, 18], // D
];
const CHORD_SECONDS = 9;
const MASTER_LEVEL = 0.55;
const MIN_NOTE_GAP = 0.12;

const hz = (semitones: number) => ROOT_HZ * 2 ** (semitones / 12);

function makeImpulse(ac: AudioContext, seconds: number, decay: number) {
  const length = Math.floor(ac.sampleRate * seconds);
  const buffer = ac.createBuffer(2, length, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
  }
  return buffer;
}

interface Voice { oscillators: OscillatorNode[]; gain: GainNode }

export function setupSound(button: HTMLButtonElement) {
  const label = button.querySelector<HTMLElement>('[data-label]');
  let ac: AudioContext | null = null;
  let master!: GainNode;
  let dry!: GainNode;
  let reverb!: ConvolverNode;
  let padFilter!: BiquadFilterNode;
  let padBus!: GainNode;
  let voices: Voice[] = [];
  let chordIndex = 0;
  let chordTimer = 0;
  let lastNoteAt = 0;
  let on = false;

  function build() {
    ac = new AudioContext();
    master = ac.createGain();
    master.gain.value = 0;
    const compressor = ac.createDynamicsCompressor();
    master.connect(compressor).connect(ac.destination);

    reverb = ac.createConvolver();
    reverb.buffer = makeImpulse(ac, 3.6, 2.4);
    const wet = ac.createGain();
    wet.gain.value = 0.5;
    reverb.connect(wet).connect(master);

    dry = ac.createGain();
    dry.gain.value = 0.75;
    dry.connect(master);

    padFilter = ac.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 900;
    padFilter.Q.value = 0.6;
    padBus = ac.createGain();
    padBus.gain.value = 0.6;
    padBus.connect(padFilter);
    padFilter.connect(dry);
    padFilter.connect(reverb);

    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoDepth = ac.createGain();
    lfoDepth.gain.value = 300;
    lfo.connect(lfoDepth).connect(padFilter.frequency);
    lfo.start();
  }

  function nextChord() {
    if (!ac) return;
    const now = ac.currentTime;
    for (const v of voices) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(v.gain.gain.value, now);
      v.gain.gain.linearRampToValueAtTime(0, now + 3.5);
      for (const o of v.oscillators) o.stop(now + 4);
    }
    voices = CHORDS[chordIndex % CHORDS.length].map((semi) => {
      const gain = ac!.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 3.5);
      gain.connect(padBus);
      const oscillators = [
        { type: 'triangle' as OscillatorType, detune: -5 },
        { type: 'sine' as OscillatorType, detune: 6 },
      ].map(({ type, detune }) => {
        const o = ac!.createOscillator();
        o.type = type;
        o.frequency.value = hz(semi);
        o.detune.value = detune;
        o.connect(gain);
        o.start(now);
        return o;
      });
      return { oscillators, gain };
    });
    chordIndex += 1;
  }

  function note(freq: number, opts: { pan: number; level: number; decay: number; bell?: boolean }) {
    if (!ac) return;
    const now = ac.currentTime;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.level), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.decay);
    const panner = ac.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
    gain.connect(panner);
    panner.connect(dry);
    panner.connect(reverb);

    const partials = opts.bell ? [[1, 1], [2.76, 0.35], [5.4, 0.12]] : [[1, 1], [2, 0.25]];
    for (const [ratio, amount] of partials) {
      const o = ac.createOscillator();
      o.type = opts.bell ? 'sine' : 'triangle';
      o.frequency.value = freq * ratio;
      const g = ac.createGain();
      g.gain.value = amount;
      o.connect(g).connect(gain);
      o.start(now);
      o.stop(now + opts.decay + 0.1);
    }
  }

  function moveFilter(target: number) {
    if (!ac) return;
    padFilter.frequency.setTargetAtTime(target, ac.currentTime, 0.8);
  }

  function onHeroEvent(event: Event) {
    if (!on || !ac) return;
    const d = (event as CustomEvent<HeroEventDetail>).detail;
    const now = ac.currentTime;
    if (d.kind !== 'scene' && now - lastNoteAt < MIN_NOTE_GAP) return;
    // particles can wander just past the edges, so positions may fall outside 0–1
    const x = Math.min(1, Math.max(0, d.x));
    const y = Math.min(1, Math.max(0, d.y));
    const pan = x * 2 - 1;
    switch (d.kind) {
      case 'ripple': {
        const step = Math.min(9, Math.floor((1 - y) * 10));
        const semi = 12 + SCALE[step % SCALE.length] + 12 * Math.floor(step / SCALE.length);
        note(hz(semi), { pan, level: 0.1 + 0.12 * d.strength, decay: 1.6 });
        break;
      }
      case 'pulse':
        note(hz(24), { pan: pan * 0.5, level: 0.09 * d.strength, decay: 1.8, bell: true });
        break;
      case 'oddball':
        note(hz(31), { pan: pan * 0.5, level: 0.13, decay: 2.6, bell: true });
        break;
      case 'breakthrough':
        moveFilter(2400);
        note(hz(19), { pan: pan * 0.6, level: 0.08, decay: 2.4, bell: true });
        break;
      case 'suppressed':
        moveFilter(900);
        break;
      case 'scene':
        moveFilter(900);
        break;
    }
    if (d.kind !== 'scene') lastNoteAt = now;
  }

  function render() {
    button.setAttribute('aria-pressed', String(on));
    button.dataset.state = on ? 'on' : 'off';
    if (label) label.textContent = on ? 'Sound on' : 'Play sound';
  }

  async function start() {
    if (!ac) build();
    await ac!.resume();
    const now = ac!.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(MASTER_LEVEL, now, 0.6);
    on = true;
    nextChord();
    chordTimer = window.setInterval(nextChord, CHORD_SECONDS * 1000);
    render();
  }

  function stop() {
    on = false;
    window.clearInterval(chordTimer);
    if (ac) {
      const now = ac.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.25);
      window.setTimeout(() => {
        if (!on) void ac?.suspend();
      }, 1500);
    }
    render();
  }

  button.addEventListener('click', () => {
    if (on) stop();
    else void start();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && on) stop();
  });
  window.addEventListener(HERO_EVENT, onHeroEvent);
  render();
}
