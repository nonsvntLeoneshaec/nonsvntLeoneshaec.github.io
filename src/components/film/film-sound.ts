/**
 * The band: plays the score into an OfflineAudioContext and returns the finished soundtrack.
 * This takes 20 seconds or so, far too long for a visitor, so the site ships the result as
 * public/film/before-the-note.mp3. Nothing on the site imports this file; run it again (see
 * docs/SKELETON.md) whenever film-score.ts or this file changes.
 */
import { AT, BAR, BEAT, DURATION, NOTES, bars, seeded, type Note } from './film-score';

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export async function renderSoundtrack(sampleRate = 44100): Promise<AudioBuffer> {
  const ac = new OfflineAudioContext(2, Math.ceil(DURATION * sampleRate), sampleRate);
  const rand = seeded(21);

  const noise = ac.createBuffer(1, sampleRate * 2, sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = rand() * 2 - 1;

  // --- mix: music → gate (cut dead at the gap) → glue → out
  const out = ac.createGain();
  out.gain.value = 0.7;
  const glue = ac.createDynamicsCompressor();
  glue.threshold.value = -16;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.2;
  glue.connect(out).connect(ac.destination);
  const gate = ac.createGain();
  const gap = bars(AT.gap);
  gate.gain.setValueAtTime(1, gap - 0.05);
  gate.gain.linearRampToValueAtTime(0, gap + 0.07); // reverb tail included: real silence
  gate.gain.setValueAtTime(1, bars(AT.gap + 1) - 0.01);
  gate.gain.setValueAtTime(1, bars(AT.end - 1));
  gate.gain.linearRampToValueAtTime(0, DURATION - 0.05);
  gate.connect(glue);

  const reverb = ac.createConvolver();
  const tail = ac.createBuffer(2, Math.floor(sampleRate * 3.2), sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = tail.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const k = i / d.length;
      low += (0.75 - 0.6 * k) * (rand() * 2 - 1 - low); // darker as it fades
      d[i] = low * (1 - k) ** 3;
    }
  }
  reverb.buffer = tail;
  const wet = ac.createGain();
  wet.gain.value = 0.9;
  reverb.connect(wet).connect(gate);

  const echo = ac.createDelay(1);
  echo.delayTime.value = BEAT * 0.75;
  const feedback = ac.createGain();
  feedback.gain.value = 0.34;
  const echoOut = ac.createGain();
  echoOut.gain.value = 0.3;
  echo.connect(feedback).connect(echo);
  echo.connect(echoOut).connect(gate);
  echoOut.connect(reverb);

  // pads and bass duck a little under each kick
  const duck = ac.createGain();
  for (const n of NOTES) {
    if (n.on !== 'kick') continue;
    duck.gain.setValueAtTime(1 - 0.45 * n.vel, n.t);
    duck.gain.linearRampToValueAtTime(1, n.t + 0.26);
  }
  duck.connect(gate);

  function strip(n: Note, dest: AudioNode, room: number, delay = 0) {
    const gain = ac.createGain();
    const pan = ac.createStereoPanner();
    pan.pan.value = n.pan;
    gain.connect(pan).connect(dest);
    if (room > 0) {
      const send = ac.createGain();
      send.gain.value = room;
      pan.connect(send).connect(reverb);
    }
    if (delay > 0) {
      const send = ac.createGain();
      send.gain.value = delay;
      pan.connect(send).connect(echo);
    }
    return gain;
  }
  function osc(type: OscillatorType, freq: number, from: number, to: number, dest: AudioNode, level = 1, detune = 0) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    const g = ac.createGain();
    g.gain.value = level;
    o.connect(g).connect(dest);
    o.start(from);
    o.stop(to);
    return o;
  }
  /** Quick attack, exponential decay. */
  function strike(gain: GainNode, t: number, level: number, decay: number, attack = 0.004) {
    gain.gain.setValueAtTime(0, 0);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.setTargetAtTime(0, t + attack, decay / 4);
  }
  function hiss(t: number, len: number, dest: AudioNode, type: BiquadFilterType, freq: number, q = 0.7) {
    const src = ac.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(dest);
    src.start(t, rand());
    src.stop(t + len);
    return f;
  }

  const play: Record<Note['on'], (n: Note) => void> = {
    pluck(n) {
      const g = strip(n, gate, 0.35, 0.3);
      const end = n.t + n.len + 1;
      strike(g, n.t, n.vel * 0.5, n.len);
      osc('triangle', hz(n.midi), n.t, end, g);
      osc('sine', hz(n.midi) * 2, n.t, end, g, 0.3);
    },
    lead(n) {
      const g = strip(n, gate, 0.3, 0.45);
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 2;
      f.frequency.setValueAtTime(5200, n.t);
      f.frequency.setTargetAtTime(1300, n.t, 0.12);
      f.connect(g);
      const end = n.t + n.len + 1;
      strike(g, n.t, n.vel * 0.42, n.len * 1.2, 0.006);
      osc('sawtooth', hz(n.midi), n.t, end, f, 0.35, -6);
      osc('sawtooth', hz(n.midi), n.t, end, f, 0.35, 7);
      osc('triangle', hz(n.midi), n.t, end, f, 0.8);
    },
    bell(n) {
      const g = strip(n, gate, 0.6, 0.2);
      const end = n.t + n.len + 0.5;
      strike(g, n.t, n.vel * 0.42, n.len);
      const mod = ac.createOscillator();
      const depth = ac.createGain();
      mod.frequency.value = hz(n.midi) * 3.5;
      depth.gain.setValueAtTime(hz(n.midi) * 1.6 * Math.min(1, n.vel * 2), n.t);
      depth.gain.setTargetAtTime(0, n.t, 0.25);
      const carrier = osc('sine', hz(n.midi), n.t, end, g);
      mod.connect(depth).connect(carrier.frequency);
      mod.start(n.t);
      mod.stop(end);
    },
    pad(n) {
      const g = strip(n, duck, 0.5);
      const rise = Math.min(1.1, n.len * 0.35);
      const level = n.vel * 0.16;
      const end = n.t + n.len;
      g.gain.setValueAtTime(0, 0);
      g.gain.setValueAtTime(0, n.t);
      g.gain.linearRampToValueAtTime(level, n.t + rise);
      g.gain.setValueAtTime(level, end - 0.2);
      g.gain.linearRampToValueAtTime(0, end + 0.7);
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(500, n.t);
      f.frequency.linearRampToValueAtTime(1500, n.t + n.len * 0.6);
      f.connect(g);
      osc('sawtooth', hz(n.midi), n.t, end + 0.8, f, 0.5, -9);
      osc('sawtooth', hz(n.midi), n.t, end + 0.8, f, 0.5, 8);
      osc('sine', hz(n.midi), n.t, end + 0.8, f, 0.7);
    },
    bass(n) {
      const g = strip(n, duck, 0);
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 3;
      f.frequency.setValueAtTime(900, n.t);
      f.frequency.setTargetAtTime(220, n.t, 0.1);
      f.connect(g);
      strike(g, n.t, n.vel * 0.55, n.len * 1.6, 0.008);
      const end = n.t + n.len + 0.6;
      osc('sawtooth', hz(n.midi), n.t, end, f, 0.45);
      osc('sine', hz(n.midi), n.t, end, f, 0.9);
    },
    kick(n) {
      const g = strip(n, gate, 0);
      strike(g, n.t, n.vel * 0.75, 0.32, 0.002);
      const o = osc('sine', 50, n.t, n.t + 0.6, g);
      o.frequency.setValueAtTime(165, n.t);
      o.frequency.exponentialRampToValueAtTime(48, n.t + 0.09);
    },
    clap(n) {
      const g = strip(n, gate, 0.35);
      strike(g, n.t, n.vel * 0.6, 0.18, 0.002);
      hiss(n.t, 0.6, g, 'bandpass', 1700, 0.9);
    },
    hat(n) {
      const g = strip(n, gate, 0.05);
      strike(g, n.t, n.vel * 0.32, 0.07, 0.001);
      hiss(n.t, 0.2, g, 'highpass', 7500);
    },
    sub(n) {
      const g = strip(n, gate, 0.1);
      strike(g, n.t, n.vel * 0.8, n.len, 0.01);
      const end = n.t + n.len + 0.5;
      const o = osc('sine', hz(n.midi), n.t, end, g);
      o.frequency.setValueAtTime(hz(n.midi) * 1.8, n.t);
      o.frequency.exponentialRampToValueAtTime(hz(n.midi), n.t + 0.12);
      osc('triangle', hz(n.midi) * 2, n.t, end, g, 0.25); // so small speakers have something to play
    },
  };
  for (const n of NOTES) play[n.on](n);

  // wind over the opening, and the breath in before the surprise
  const wind = ac.createGain();
  wind.gain.setValueAtTime(0, 0);
  wind.gain.linearRampToValueAtTime(0.05, 2);
  wind.gain.setValueAtTime(0.05, bars(3));
  wind.gain.linearRampToValueAtTime(0, bars(AT.repeat + 1));
  wind.connect(gate);
  const air = hiss(0, bars(AT.repeat + 1), wind, 'bandpass', 500, 1.2);
  air.frequency.linearRampToValueAtTime(1300, bars(1.5));
  air.frequency.linearRampToValueAtTime(400, bars(4));

  const riser = ac.createGain();
  const from = bars(AT.gap + 1);
  riser.gain.setValueAtTime(0, from);
  riser.gain.setTargetAtTime(0.02, from, 0.4);
  riser.gain.exponentialRampToValueAtTime(0.3, from + BAR - 0.03);
  riser.gain.linearRampToValueAtTime(0, from + BAR);
  riser.connect(gate);
  const sweep = hiss(from, BAR, riser, 'bandpass', 300, 1.5);
  sweep.frequency.setValueAtTime(300, from);
  sweep.frequency.exponentialRampToValueAtTime(6000, from + BAR);

  const crash = ac.createGain();
  strike(crash, bars(AT.surprise), 0.28, 3, 0.003);
  crash.connect(gate);
  crash.connect(reverb);
  hiss(bars(AT.surprise), 4, crash, 'highpass', 4200);

  return ac.startRendering();
}
