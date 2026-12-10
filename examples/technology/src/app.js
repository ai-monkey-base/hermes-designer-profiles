import './style.css';

const descriptions = {
  cladding: 'Керамические панели формируют наружную плоскость и закрывают крепления со стороны улицы.',
  rails: 'Металлические направляющие принимают нагрузку от облицовки. Кронштейны удерживают направляющие у стены.',
  insulation: 'Плиты минеральной ваты снижают потери тепла. Крепления проходят через слой в местах опоры.',
  wall: 'Бетонная стена служит основанием для крепежа. Кронштейны передают на неё нагрузку от облицовки.',
};

const layerButtons = [...document.querySelectorAll('.layer-choice')];
const diagram = document.querySelector('#diagram');
const note = document.querySelector('#material-note');
const viewport = document.querySelector('#viewport');
const toggle = document.querySelector('#scene-toggle');
const controls = document.querySelector('#scene-controls');
const status = document.querySelector('#scene-state');
const angle = document.querySelector('#scene-angle');
const angleValue = document.querySelector('#angle-value');
const presets = [...document.querySelectorAll('[data-angle]')];
const spread = document.querySelector('#spread-toggle');
const materialStudy = new URLSearchParams(location.search).get('study') === 'materials';
const finishOptions = document.querySelector('#finish-options');
const finishes = [...finishOptions.querySelectorAll('button')];
let scene;
let loading = false;

toggle.hidden = false;
if (materialStudy) {
  document.querySelector('#material-study').hidden = false;
  for (const button of finishes) {
    button.addEventListener('click', () => {
      scene?.setFinish(button.dataset.finish);
      for (const candidate of finishes) candidate.setAttribute('aria-pressed', String(candidate === button));
    });
  }
}

for (const button of layerButtons) {
  button.addEventListener('click', () => {
    const layer = button.dataset.layer;
    for (const candidate of layerButtons) candidate.setAttribute('aria-pressed', String(candidate === button));
    note.textContent = descriptions[layer];
    diagram.dataset.layer = layer;
    scene?.select(layer);
  });
}

function orient(value) {
  angle.value = value;
  angleValue.textContent = `${value}°`;
  for (const preset of presets) preset.setAttribute('aria-pressed', String(Number(preset.dataset.angle) === value));
  scene?.pointAt(value);
}

function bindOrbit(canvas) {
  let drag;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, start: Number(angle.value) };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const delta = Math.round((drag.x - event.clientX) * .65);
    if (!delta && Number(angle.value) === drag.start) return;
    const value = ((drag.start + delta) % 360 + 360) % 360;
    if (Number(angle.value) !== value) orient(value);
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) drag = undefined;
  });
}

function closeScene(message = 'Схема') {
  const returnFocus = controls.contains(document.activeElement) || finishOptions.contains(document.activeElement);
  scene?.dispose();
  scene = undefined;
  controls.hidden = true;
  finishOptions.hidden = true;
  diagram.hidden = false;
  toggle.textContent = 'Открыть 3D';
  toggle.setAttribute('aria-expanded', 'false');
  status.textContent = message;
  if (returnFocus) toggle.focus();
}

async function loadScene() {
  loading = true;
  toggle.setAttribute('aria-busy', 'true');
  status.textContent = 'Подготовка 3D…';
  const canvas = document.createElement('canvas');
  let context;

  try {
    context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
    if (!context) throw new Error('WebGL 2 unavailable');
    const { mountScene } = await import('./scene.js');
    scene = mountScene(viewport, canvas, context, () => closeScene('3D прервано. Доступна схема.'), { materialStudy });
    bindOrbit(canvas);
    scene.select(diagram.dataset.layer);
    scene.pointAt(Number(angle.value));
    scene.separate(spread.getAttribute('aria-pressed') === 'true', false);
    if (materialStudy) {
      scene.setFinish(finishes.find(button => button.getAttribute('aria-pressed') === 'true').dataset.finish);
      finishOptions.hidden = false;
    }
    diagram.hidden = true;
    controls.hidden = false;
    toggle.textContent = 'Вернуться к схеме';
    toggle.setAttribute('aria-expanded', 'true');
    status.textContent = '3D · интерактивный узел';
  } catch {
    closeScene('3D недоступно. Доступна схема.');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } finally {
    toggle.removeAttribute('aria-busy');
    loading = false;
  }
}

toggle.addEventListener('click', () => {
  if (loading) return;
  if (scene) closeScene();
  else void loadScene();
});

angle.addEventListener('input', () => orient(Number(angle.value)));
for (const preset of presets) preset.addEventListener('click', () => orient(Number(preset.dataset.angle)));
spread.addEventListener('click', () => {
  const expanded = spread.getAttribute('aria-pressed') !== 'true';
  spread.setAttribute('aria-pressed', String(expanded));
  scene?.separate(expanded);
});
window.addEventListener('pagehide', () => closeScene());
