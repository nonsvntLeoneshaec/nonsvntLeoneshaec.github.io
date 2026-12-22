/** Optional sound: a synthetic meow, and one note per footprint. Silent until the visitor turns it on. */
const SCALE = [0, 2, 4, 7, 9]; // pentatonic, so any walk sounds like a tune

export class FogSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  on = false;

  toggle() {
    this.on = !this.on;
    if (this.on && !this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
    }
    if (this.on) void this.ctx!.resume();
    else void this.ctx?.suspend();
    return this.on;
  }

  /** Farther left or right on the street comes from that side. */
  meow(pan: number) {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const voice = ctx.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(420, t);
    voice.frequency.linearRampToValueAtTime(690, t + 0.18);
    voice.frequency.linearRampToValueAtTime(400, t + 0.65);
    const mouth = ctx.createBiquadFilter(); // opens and closes: "m-ya-ow"
    mouth.type = 'bandpass';
    mouth.Q.value = 2.5;
    mouth.frequency.setValueAtTime(500, t);
    mouth.frequency.linearRampToValueAtTime(1700, t + 0.2);
    mouth.frequency.linearRampToValueAtTime(600, t + 0.65);
    this.play(voice, mouth, t, 0.06, 0.7, 0.35, pan);
  }

  note(house: number, pan: number) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.01;
    const voice = this.ctx.createOscillator();
    voice.type = 'triangle';
    const semitones = 12 * Math.floor(house / SCALE.length) + SCALE[house % SCALE.length];
    voice.frequency.value = 220 * 2 ** (semitones / 12);
    this.play(voice, null, t, 0.008, 0.4, 0.22, pan);
  }

  private play(voice: OscillatorNode, filter: AudioNode | null, t: number, attack: number, length: number, level: number, pan: number) {
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    const side = this.ctx!.createStereoPanner();
    side.pan.value = pan;
    if (filter) voice.connect(filter).connect(gain);
    else voice.connect(gain);
    gain.connect(side).connect(this.out!);
    voice.start(t);
    voice.stop(t + length + 0.05);
  }
}
