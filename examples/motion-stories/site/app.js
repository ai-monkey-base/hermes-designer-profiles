const routes = [
  { key: 'one', title: 'Фонари на набережной', description: 'Через проходные дворы к последним огням на воде.', minutes: 35 },
  { key: 'two', title: 'Тихие дворы', description: 'Под арками, где слышнее шаги и шорох листьев.', minutes: 28 },
  { key: 'three', title: 'Вид с моста', description: 'Выше воды и улиц, до первого открытого горизонта.', minutes: 42 },
];
const scene = document.querySelector('#scene');
const chapter = document.querySelector('#chapter');
const title = document.querySelector('#route-title');
const description = document.querySelector('#description');
const counter = document.querySelector('#counter');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const chosen = document.querySelector('#chosen');
const status = document.querySelector('#route-status');
let index = 0;

document.querySelector('#choose').addEventListener('click', () => {
  if (scene.dataset.state === 'selected') return;
  scene.dataset.state = 'selected';
  chosen.hidden = false;
  status.textContent = chosen.textContent;
});
chosen.querySelector('a').addEventListener('click', () => showRoute(0));

function showRoute(indexToShow) {
  if (indexToShow === index || indexToShow < 0 || indexToShow >= routes.length) return;
  index = indexToShow;
  const route = routes[index];
  title.textContent = route.title;
  description.textContent = route.description;
  counter.textContent = `${index + 1} из ${routes.length} · ${route.minutes} мин`;
  chapter.dataset.chapter = route.key;
  // Replacing the number detaches any previous accent; no delayed update can overwrite this route.
  const number = document.createElement('span');
  number.textContent = String(index + 1).padStart(2, '0');
  number.className = 'revealed';
  chapter.replaceChildren(number);
  const active = document.activeElement;
  previous.disabled = index === 0;
  next.disabled = index === routes.length - 1;
  if (active === previous && previous.disabled) next.focus({ preventScroll: true });
  if (active === next && next.disabled) previous.focus({ preventScroll: true });
}

previous.addEventListener('click', () => showRoute(index - 1));
next.addEventListener('click', () => showRoute(index + 1));
