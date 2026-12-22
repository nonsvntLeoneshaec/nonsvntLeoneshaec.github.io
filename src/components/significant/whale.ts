/** The simple game: turn over cards until one of twenty useless tests looks like a discovery. */
import { ALPHA, FIRST, analyse, labFinds, newStudy } from './study';

const LABS = 100;

export function setupWhale(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const cards = [...root.querySelectorAll<HTMLButtonElement>('[data-card]')];
  const end = $('end');
  let tests = 0;
  let over = false;

  function start() {
    tests = 0;
    over = false;
    end.hidden = true;
    cards.forEach((card) => {
      card.disabled = false;
      card.dataset.state = '';
      card.querySelector('[data-result]')!.textContent = 'Test it';
    });
    $('status').textContent = 'Does whale song make you better at any of these? Tap a card to test it.';
  }

  function turn(card: HTMLButtonElement) {
    if (card.dataset.state || over) return;
    // a real test on fresh random numbers: 20 people hear whale song, 20 do not
    const { p, diff } = analyse(newStudy(), FIRST)!;
    const hit = p < ALPHA;
    tests += 1;
    card.dataset.state = hit ? 'hit' : 'miss';
    card.querySelector('[data-result]')!.textContent = hit ? (diff > 0 ? 'Better!' : 'Worse!') : 'No effect';
    if (hit) finish(card.dataset.card!, diff > 0);
    else if (tests === cards.length) finish(null, false);
    else $('status').textContent = `${tests} tested, no effect. Try another one.`;
  }

  function finish(skill: string | null, better: boolean) {
    over = true;
    cards.forEach((card) => (card.disabled = true));
    $('status').textContent = skill ? 'You found one!' : 'All 20 tested, no effect anywhere.';
    $('news').hidden = !skill;
    if (skill) $('headline').textContent = `Whale song makes you ${better ? 'better' : 'worse'} at ${skill}!`;
    const misses = skill ? tests - 1 : tests;
    $('truth').textContent = !skill
      ? 'No headline this time. That was the honest answer: whale song does nothing.'
      : misses === 0
        ? 'It isn\'t true. You got a lucky card on the very first try.'
        : `It isn't true. The newspaper just doesn't mention the ${misses === 1 ? 'card' : `${misses} cards`} that showed nothing.`;

    let found = 0;
    const labs = Array.from({ length: LABS }, () => {
      const hit = cards.some(() => labFinds(newStudy(), [FIRST]));
      if (hit) found += 1;
      const dot = document.createElement('span');
      dot.dataset.hit = String(hit);
      return dot;
    });
    $('labs').replaceChildren(...labs);
    const text = `${found} of 100 labs got a headline`;
    $('labs').setAttribute('aria-label', text);
    $('found').textContent = `${text}.`;
    // a moment to see the card light up before the newspaper arrives
    window.setTimeout(() => {
      end.hidden = false;
      end.focus({ preventScroll: true });
      end.scrollIntoView({ block: 'start' });
    }, 1200);
  }

  cards.forEach((card) => card.addEventListener('click', () => turn(card)));
  $('again').addEventListener('click', () => {
    start();
    root.scrollIntoView({ block: 'start' });
    cards[0].focus({ preventScroll: true });
  });
  start();
}
