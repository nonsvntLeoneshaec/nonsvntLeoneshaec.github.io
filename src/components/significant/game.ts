/** Ties the noise, the buttons, the plot, the paper and the reveal together. */
import { STORIES, type Story } from './stories';
import {
  ALPHA, EVERYTHING, FIRST, MAX, STEP, analyse, labFinds, newStudy, type Choice, type Result, type Study, type Who,
} from './study';

const LABS = 10_000;
const SIDE = 100; // the field of labs is SIDE × SIDE
const WHO: Record<Who, string> = { all: 'everyone', early: 'early birds', late: 'night owls' };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Never rounds across the line: .0496 must not read as ".050". */
function showP(p: number) {
  if (p < 0.001) return '< .001';
  const digits = Math.abs(p - ALPHA) < 0.0005 ? 4 : 3;
  return `= ${p.toFixed(digits).replace(/^0/, '')}`;
}
const percent = (k: number, n: number) => {
  const v = (100 * k) / n;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)}%`;
};

export function setupSignificant(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const plot = $('plot');
  const more = $<HTMLButtonElement>('more');
  const trim = $<HTMLInputElement>('trim');
  const tail = $<HTMLInputElement>('tail');
  const report = $<HTMLButtonElement>('report');
  const paper = $('paper');
  const field = $<HTMLCanvasElement>('field');
  const radios = (name: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];

  let turn = 0;
  let story: Story = STORIES[0];
  let study: Study = newStudy();
  let choice: Choice = { ...FIRST };
  let log: { choice: Choice; p: number }[] = [];
  let overnight: Choice[] = []; // analyses the assistant ran when the player got stuck
  let before = 0; // the p-value before the latest change, 0 at the start of a study
  let run = 0; // cancels a simulation that is no longer wanted

  const same = (a: Choice, b: Choice) => JSON.stringify(a) === JSON.stringify(b);
  const describe = (c: Choice) => [
    cap(story.measures[c.measure]), c.who === 'all' ? '' : `${WHO[c.who]} only`, `${c.n} per group`,
    c.trim ? 'no outliers' : '', c.oneTailed ? 'one-tailed' : '',
  ].filter(Boolean).join(', ');

  function start() {
    run += 1;
    story = STORIES[turn++ % STORIES.length];
    study = newStudy();
    choice = { ...FIRST };
    log = [];
    before = 0;
    overnight = [];
    paper.hidden = true;
    $('lab').hidden = false;
    $('question').textContent = story.question;
    radios('measure').forEach((r, i) => {
      r.checked = i === 0;
      r.nextElementSibling!.textContent = cap(story.measures[i]);
    });
    radios('who').forEach((r) => (r.checked = r.value === 'all'));
    trim.checked = false;
    tail.checked = false;
    test();
  }

  function test() {
    const result = analyse(study, choice);
    if (!result) return;
    if (!log.some((entry) => same(entry.choice, choice))) log.push({ choice: { ...choice }, p: result.p });
    const hit = result.p < ALPHA;
    $('p').textContent = `p ${showP(result.p)}`;
    const moved = before === 0 || Math.abs(result.p - before) < 0.0005 ? '' : result.p < before ? 'Closer. ' : 'Further away. ';
    before = result.p;
    $('verdict').textContent = hit ? 'You got it! Now publish.' : `${moved}Not below .05 yet.`;
    $('needle').style.left = `${Math.min(100, (Math.log10(result.p) / -3) * 100)}%`;
    const times = 100 * result.p;
    $('meaning').textContent = `What p means: if nothing is going on, a gap at least this big${choice.oneTailed ? ' in this direction' : ''} still turns up ${times < 1 ? 'less than once' : times < 1.5 ? 'about once' : `about ${times < 10 ? +times.toFixed(1) : Math.round(times)} times`} in 100 studies.`;
    suggest(hit);
    $('reading').dataset.hit = String(hit);
    report.textContent = hit ? 'Publish it' : 'Give up and report nothing';
    report.classList.toggle('sig__button--main', hit);
    more.disabled = choice.n >= MAX;
    more.textContent = choice.n >= MAX ? 'Out of budget' : `Test ${STEP} more per group`;
    $('count').textContent = count(log.length, 'analysis', 'analyses');
    const notebook = $('log');
    notebook.replaceChildren(...log.map((entry) => {
      const li = document.createElement('li');
      li.dataset.hit = String(entry.p < ALPHA);
      const p = document.createElement('strong');
      p.textContent = `p ${showP(entry.p)}`;
      li.append(p, ` ${describe(entry.choice)}`);
      return li;
    }));
    notebook.scrollTop = notebook.scrollHeight;
    draw(result);
  }

  /** Points at one control worth trying next, so nobody has to guess what the buttons are for. */
  function suggest(hit: boolean) {
    const tried = (f: (c: Choice) => boolean) => log.some((e) => f(e.choice));
    let next = '';
    let text = '';
    if (hit) [next, text] = ['report', 'Next: press "Publish it" to see your paper, and what it is worth.'];
    else if (![0, 1, 2].every((m) => tried((c) => c.measure === m))) [next, text] = ['measure', 'Next: switch to another test score. Maybe that one works.'];
    else if (!tried((c) => c.who === 'early') || !tried((c) => c.who === 'late')) [next, text] = ['who', 'Next: count only the early birds, or only the night owls.'];
    else if (!tried((c) => c.trim) || !tried((c) => c.oneTailed)) [next, text] = ['adjust', 'Next: bend the rules a little.'];
    else if (choice.n < MAX) [next, text] = ['more', 'Next: test more people, then look again.'];
    else {
      // out of ideas: the assistant tries every remaining combination on the same data
      overnight = EVERYTHING.filter((c) => c.n === choice.n);
      const best = overnight
        .map((c) => ({ c, p: analyse(study, c)?.p ?? 1 }))
        .reduce((a, b) => (b.p < a.p ? b : a));
      if (best.p < ALPHA) {
        const { measure, who, trim: cut } = best.c;
        text = `Your assistant tried everything overnight. This works: ${[cap(story.measures[measure]), cap(WHO[who]), `extreme scores ${cut ? 'removed' : 'kept'}`, 'direction "predicted"'].join(', ')}.`;
      } else {
        next = 'report';
        text = 'Your assistant tried everything overnight and nothing works. This noise wins: give up.';
      }
    }
    $('hint').textContent = text;
    root.querySelectorAll<HTMLElement>('[data-try]').forEach((el) => (el.dataset.next = String(el.dataset.try === next)));
    more.dataset.next = String(next === 'more');
    report.dataset.next = String(next === 'report');
  }

  function draw(result: Result) {
    const w = Math.max(260, plot.clientWidth);
    const rowH = 104;
    const h = rowH * 2 + 26;
    const x = (v: number) => 12 + ((Math.max(-3.6, Math.min(3.6, v)) + 3.6) / 7.2) * (w - 24);
    let svg = '';
    result.groups.forEach((g, k) => {
      const mid = rowH * k + 66;
      const kind = k === 0 ? 'a' : 'b';
      const dot = (v: number, i: number, dropped: boolean) => {
        const y = mid + ((((i * 7) % 11) - 5) / 5) * 17; // fixed scatter, so dots do not jump between tests
        return `<circle class="sig-dot sig-dot--${kind}${dropped ? ' sig-dot--out' : ''}" cx="${x(v).toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"><title>${dropped ? 'Excluded. ' : ''}Score ${(50 + v * 10).toFixed(0)}</title></circle>`;
      };
      const n = g.values.length;
      svg += `<text class="sig-label" x="12" y="${mid - 36}"><tspan class="sig-key sig-key--${kind}">■</tspan> ${story.groups[k]}<tspan class="sig-sub" dx="8">${n} people, mean ${(50 + g.mean * 10).toFixed(1)}</tspan></text>`;
      svg += g.values.map((v, i) => dot(v, i, false)).join('') + g.dropped.map((v, i) => dot(v, i + 3, true)).join('');
      svg += `<line class="sig-ci" x1="${x(g.mean - g.ci).toFixed(1)}" x2="${x(g.mean + g.ci).toFixed(1)}" y1="${mid}" y2="${mid}"/>`;
      svg += `<line class="sig-mean" x1="${x(g.mean).toFixed(1)}" x2="${x(g.mean).toFixed(1)}" y1="${mid - 13}" y2="${mid + 13}"/>`;
    });
    svg += [-3, -2, -1, 0, 1, 2, 3].map((v) => `<text class="sig-tick" text-anchor="middle" x="${x(v).toFixed(1)}" y="${h - 4}">${50 + v * 10}</text>`).join('');
    const label = `${cap(story.measures[choice.measure])} scores. ${story.groups.map((name, k) => `${name}: ${result.groups[k].values.length} people, mean ${(50 + result.groups[k].mean * 10).toFixed(1)}`).join('. ')}.`;
    plot.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${svg}</svg>`;
  }

  function publish() {
    const result = analyse(study, choice)!;
    const hit = result.p < ALPHA;
    const up = result.diff > 0;
    const measure = story.measures[choice.measure];
    const among = choice.who === 'all' ? '' : ` in ${WHO[choice.who]}`;
    const verb = `${up ? 'boost' : 'harm'}${story.plural ? '' : 's'}`;
    $('truth').textContent = hit ? 'You did it. Your paper is out, and its effect does not exist.' : 'You stopped without a result.';
    $('clipping').dataset.hit = String(hit);
    $('headline').textContent = hit ? `${story.cause} ${verb} ${measure}${among}` : 'Rejected: "The results are not interesting."';
    const [a, b] = result.groups;
    $('abstract').textContent = hit
      ? `As predicted, ${measure} was ${up ? 'higher' : 'lower'}${among} with ${story.groups[0].toLowerCase()} (n = ${a.values.length}) than with ${story.groups[1].toLowerCase()} (n = ${b.values.length}), t(${result.df.toFixed(1)}) = ${result.t.toFixed(2)}, p ${showP(result.p)}${choice.oneTailed ? ', one-tailed' : ''}.`
      : 'You looked, found nothing, and said so. No newspaper will call. It is also the only correct answer: there was nothing to find.';

    // measures that were tried and never came out significant
    const others = [0, 1, 2].filter((m) => {
      const tries = log.filter((e) => e.choice.measure === m);
      return m !== choice.measure && tries.length > 0 && tries.every((e) => e.p >= ALPHA);
    }).length;
    const omitted = hit ? [
      log.length > 1 ? `This was analysis number ${log.findIndex((e) => same(e.choice, choice)) + 1} of ${log.length}.` : '',
      others > 0 ? `${count(others, 'other measure')} did not work out.` : '',
      choice.n > FIRST.n ? `We checked the result first and kept adding people until we liked it.` : '',
      choice.who !== 'all' ? `Focusing on ${WHO[choice.who]} was not the plan.` : '',
      choice.trim && a.dropped.length + b.dropped.length > 0 ? `${count(a.dropped.length + b.dropped.length, 'person', 'people')} did not fit and had to go.` : '',
      overnight.length > 0 ? `An assistant tried ${overnight.length} combinations overnight to find this one.` : '',
      choice.oneTailed ? 'The direction was "predicted" after seeing the data.' : '',
    ].filter(Boolean) : [];
    if (hit && omitted.length === 0) omitted.push('Nothing, actually. You got lucky on the first try, which happens to about 1 lab in 20.');
    $('omitted').hidden = !hit;
    $('omissions').replaceChildren(...omitted.map((text) => Object.assign(document.createElement('li'), { textContent: text })));

    $('lab').hidden = true;
    paper.hidden = false;
    $('headline').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
    void reveal([...log.map((e) => e.choice), ...overnight]);
  }

  /** 10,000 other labs with fresh noise repeat exactly these steps, stopping at the first success. */
  async function reveal(path: Choice[]) {
    const mine = ++run;
    const ctx = field.getContext('2d')!;
    const cs = getComputedStyle(root);
    const cell = 6;
    field.width = field.height = SIDE * cell;
    const quiet = cs.getPropertyValue('--color-border-strong');
    const loud = cs.getPropertyValue('--hero-2');
    ctx.clearRect(0, 0, field.width, field.height);
    const found = { plan: 0, you: 0, all: 0 };
    const set = (name: 'plan' | 'you' | 'all', done: number) => {
      const text = percent(found[name], done);
      $(`rate-${name}`).textContent = text;
      $(`bar-${name}`).style.transform = `scaleX(${found[name] / done})`;
    };
    $('steps').textContent = path.length === 1 ? 'your single analysis' : `your ${path.length} analyses`;
    $('conclusion').textContent = 'Asking 10,000 labs…';
    const batch = 250;
    for (let i = 0; i < LABS; i += batch) {
      for (let k = i; k < i + batch; k++) {
        const lab = newStudy();
        if (labFinds(lab, [FIRST])) found.plan += 1;
        if (labFinds(lab, EVERYTHING)) found.all += 1;
        const hit = labFinds(lab, path);
        if (hit) found.you += 1;
        ctx.fillStyle = hit ? loud : quiet;
        ctx.fillRect((k % SIDE) * cell, Math.floor(k / SIDE) * cell, cell - 1, cell - 1);
      }
      set('plan', i + batch);
      set('you', i + batch);
      set('all', i + batch);
      await new Promise((r) => window.setTimeout(r, 16));
      if (mine !== run) return;
    }
    const text = `${found.you.toLocaleString('en')} of 10,000 labs found a "significant" effect by repeating ${path.length === 1 ? 'your single analysis' : 'your steps'}. All of them are wrong. That is the trick this page is about: try enough analyses and noise will look like a discovery.`;
    $('conclusion').textContent = text;
    field.setAttribute('aria-label', text);
  }

  const change = (part: Partial<Choice>) => {
    choice = { ...choice, ...part };
    test();
  };
  more.addEventListener('click', () => change({ n: Math.min(MAX, choice.n + STEP) }));
  radios('measure').forEach((r) => r.addEventListener('change', () => change({ measure: Number(r.value) })));
  radios('who').forEach((r) => r.addEventListener('change', () => change({ who: r.value as Who })));
  trim.addEventListener('change', () => change({ trim: trim.checked }));
  tail.addEventListener('change', () => change({ oneTailed: tail.checked }));
  report.addEventListener('click', publish);
  $('again').addEventListener('click', () => {
    start();
    $('question').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  });

  let width = 0;
  new ResizeObserver(() => {
    if (plot.clientWidth === width || plot.clientWidth === 0) return;
    width = plot.clientWidth;
    const result = analyse(study, choice);
    if (result) draw(result);
  }).observe(plot);
  start();
}
