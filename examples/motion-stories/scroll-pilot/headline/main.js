const hero = document.querySelector('#hero');
const heading = document.querySelector('#headline');
const defaultHeading = heading.firstElementChild.cloneNode(true);
const replay = document.querySelector('#replay');
const reset = document.querySelector('#reset');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wantsSplit = new URLSearchParams(location.search).get('title') === 'split';
let root;
let revision = 0;

function restore() {
  revision += 1;
  root?.unmount();
  root = undefined;
  heading.replaceChildren(defaultHeading.cloneNode(true));
  heading.style.removeProperty('block-size');
  hero.dataset.phase = 'before';
}

replay.addEventListener('click', async () => {
  restore();
  const run = revision;
  if (!wantsSplit || reduced.matches) {
    hero.dataset.phase = 'after';
    return;
  }
  const { renderHeadline } = await import('./split.jsx');
  if (revision !== run) return;
  heading.style.blockSize = `${heading.getBoundingClientRect().height}px`;
  hero.dataset.phase = 'accent';
  root = renderHeadline(heading, defaultHeading.textContent, () => {
    if (revision === run) hero.dataset.phase = 'after';
  });
});
reset.addEventListener('click', () => {
  restore();
  replay.focus();
});
window.addEventListener('resize', restore);
reduced.addEventListener('change', restore);
replay.hidden = false;
reset.hidden = false;
