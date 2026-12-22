/** The player: play/pause, seek, full screen. The sound loads on the first press and then drives the clock. */
import { drawFilm } from './film-draw';
import { DURATION, LINES, bars } from './film-score';

const SOUNDTRACK = '/film/before-the-note.mp3'; // made by film-sound.ts
const POSTER_TIME = 34.75; // the dot mid-leap; not the end, which would spoil it
const STILL_TIMES = LINES.map(([from, to]) => bars((from + to) / 2));

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function setupFilm(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const canvas = $<HTMLCanvasElement>('screen');
  const ctx = canvas.getContext('2d')!;
  const cover = $<HTMLButtonElement>('cover');
  const toggle = $<HTMLButtonElement>('toggle');
  const seek = $<HTMLInputElement>('seek');
  const time = $('time');
  const full = $<HTMLButtonElement>('full');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let ac: AudioContext | null = null;
  let track: Promise<AudioBuffer> | null = null;
  let source: AudioBufferSourceNode | null = null;
  let startedAt = 0;
  let position = 0;
  let playing = false;
  let busy = false;
  let failed = false;
  let started = false;
  let raf = 0;

  seek.max = String(DURATION);

  const now = () => (playing && ac ? Math.min(DURATION, Math.max(0, ac.currentTime - startedAt)) : position);

  function draw(t: number) {
    // reduced motion: one still per line of text instead of the moving picture
    let shown = t;
    if (reduceMotion.matches && started) {
      let k = 0;
      while (k < LINES.length - 1 && bars(LINES[k + 1][0]) <= t) k++;
      shown = STILL_TIMES[k];
    }
    drawFilm(ctx, canvas.width, canvas.height, started ? shown : POSTER_TIME);
    seek.value = String(t);
    seek.setAttribute('aria-valuetext', `${clock(t)} of ${clock(DURATION)}`);
    time.textContent = `${clock(t)} / ${clock(DURATION)}`;
  }

  function render() {
    toggle.textContent = busy ? 'Loading…' : failed ? 'Could not load. Try again' : playing ? 'Pause' : now() >= DURATION ? 'Play again' : 'Play';
    toggle.disabled = busy;
    cover.hidden = started;
  }

  function frame() {
    const t = now();
    draw(t);
    if (t >= DURATION) {
      pause();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  async function load(context: AudioContext) {
    const response = await fetch(SOUNDTRACK);
    if (!response.ok) throw new Error(`soundtrack: ${response.status}`);
    return context.decodeAudioData(await response.arrayBuffer());
  }

  async function play() {
    if (playing || busy) return;
    if (position >= DURATION) position = 0;
    busy = true;
    failed = false;
    started = true;
    render();
    draw(position);
    try {
      ac ??= new AudioContext();
      const ready = ac.resume(); // must happen inside the click
      track ??= load(ac);
      const buffer = await track;
      await ready;
      source = ac.createBufferSource();
      source.buffer = buffer;
      source.connect(ac.destination);
      source.start(0, position);
      startedAt = ac.currentTime - position + (ac.outputLatency || 0);
      playing = true;
    } catch {
      track = null;
      failed = true;
    }
    busy = false;
    render();
    if (playing) raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (!playing) return;
    position = now();
    playing = false;
    cancelAnimationFrame(raf);
    source?.stop();
    source = null;
    void ac?.suspend();
    draw(position);
    render();
  }

  function flip() {
    if (playing) pause();
    else void play();
  }

  cover.addEventListener('click', () => {
    void play();
    toggle.focus({ preventScroll: true });
  });
  toggle.addEventListener('click', flip);
  canvas.addEventListener('click', flip);
  seek.addEventListener('input', () => {
    const wasPlaying = playing;
    pause();
    position = Number(seek.value);
    started = true;
    draw(position);
    render();
    if (wasPlaying) void play();
  });
  full.addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.requestFullscreen?.();
  });
  if (!document.fullscreenEnabled) full.hidden = true;

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pause();
  });
  new ResizeObserver(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    draw(now());
  }).observe(canvas);
  render();
}
