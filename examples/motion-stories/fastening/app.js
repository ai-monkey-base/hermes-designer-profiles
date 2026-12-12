import './style.css';

const stages = {
  overview: {
    title: 'Фасад в сборе',
    note: 'Облицовка закрывает крепёж. Вес панели передаётся на металлические направляющие.',
    alt: 'Собранный фасад с терракотовой облицовкой и видимой кромкой стены',
    camera: { degrees: 33, focus: [0, 1.36, 0], zoom: 1.2 },
  },
  detail: {
    title: 'Кронштейн крупно',
    note: 'Кронштейн за наружным краем направляющей проходит через утеплитель и передаёт нагрузку на стену.',
    alt: 'Сбоку видны торец терракотовой панели, металлическая направляющая и крепёж у утеплителя',
    camera: { degrees: 83, focus: [1.22, 2.04, .02], zoom: 3.2 },
  },
  layers: {
    title: 'Слои в разрезе',
    note: 'От панели к стене идут облицовка, направляющие с крепежом, утеплитель и несущая стена.',
    alt: 'Четыре разнесённых слоя фасада показывают положение крепежа между облицовкой и стеной',
    camera: { degrees: 66, focus: [0, 1.4, 0], zoom: 1.1 },
  },
};

const params = new URLSearchParams(location.search);
const story = document.querySelector('#study');
const viewport = document.querySelector('#viewport');
const poster = document.querySelector('#story-poster');
const posterBase = new URL('.', poster.src);
const title = document.querySelector('#story-title');
const note = document.querySelector('#story-note');
const status = document.querySelector('#story-status');
const toggle = document.querySelector('#story-toggle');
const buttons = [...document.querySelectorAll('[data-cue]')];
const lightControls = document.querySelector('#study-lighting');
const lightingStudy = params.get('study') === 'lighting';
const mobilePoster = matchMedia('(max-width: 720px)');
const lightLabels = {
  diffuse: 'Ровный свет. Лицевая поверхность и швы читаются по всей панели.',
  raking: 'Боковой свет. Торец светлее лицевой поверхности, видна глубина облицовки.',
};
let stage = 'overview';
let lighting = 'diffuse';
let scene;
let loading = false;
let profile;

function showPoster() {
  const { alt } = stages[stage];
  const compareLight = lightingStudy && stage === 'overview';
  poster.alt = compareLight ? `${alt}. ${lightLabels[lighting]}` : alt;
  const name = compareLight && (lighting !== 'diffuse' || mobilePoster.matches)
    ? `light-${lighting}${mobilePoster.matches ? '-mobile' : ''}` : stage;
  const source = new URL(`${name}.webp`, posterBase).href;
  if (poster.src !== source) poster.src = source;
}

function choose(next, animate = true) {
  stage = next;
  const { camera, note: description, title: heading } = stages[stage];
  story.dataset.stage = stage;
  title.textContent = heading;
  note.textContent = description;
  lightControls.hidden = !lightingStudy || stage !== 'overview';
  if (!lightControls.hidden) note.textContent = lightLabels[lighting];
  for (const button of buttons) {
    if (button.dataset.cue === stage) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  if (scene) {
    profile?.cue(stage, animate);
    scene.frameView(camera);
    scene.separate(stage === 'layers', animate);
    if (lightingStudy) scene.setLighting(stage === 'overview' ? lighting : 'diffuse');
  } else showPoster();
}

function showStatic(message = 'Статичный вид') {
  scene?.dispose();
  scene = undefined;
  showPoster();
  story.dataset.renderer = 'static';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.textContent = 'Открыть 3D';
  status.textContent = message;
}

async function open3D() {
  loading = true;
  toggle.setAttribute('aria-busy', 'true');
  status.textContent = 'Подготовка 3D…';
  const started = performance.now();
  profile?.start();
  const canvas = document.createElement('canvas');
  let context;
  try {
    context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
    if (!context) throw new Error('WebGL 2 unavailable');
    const { mountScene } = await import('../../technology/src/scene.js');
    scene = mountScene(viewport, canvas, context, () => showStatic('3D прервано. Доступны статичные виды.'), {
      onFrame: profile?.frame,
    });
    choose(stage, false);
    story.dataset.renderer = 'webgl';
    toggle.setAttribute('aria-pressed', 'true');
    toggle.textContent = 'Вернуться к схеме';
    status.textContent = 'Интерактивная модель';
    profile?.activation(started);
  } catch {
    showStatic('3D недоступно. Доступны статичные виды.');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } finally {
    toggle.removeAttribute('aria-busy');
    loading = false;
  }
}

for (const button of buttons) button.addEventListener('click', () => {
  if (stage !== button.dataset.cue) choose(button.dataset.cue);
});
if (lightingStudy) {
  const controls = [...lightControls.querySelectorAll('button')];
  for (const button of controls) button.addEventListener('click', () => {
    lighting = button.dataset.light;
    for (const option of controls) option.setAttribute('aria-pressed', String(option === button));
    choose(stage, false);
  });
  mobilePoster.addEventListener('change', () => { if (!scene) showPoster(); });
  choose(stage, false);
}
document.querySelector('#story-cues').hidden = false;
if (params.get('view') !== 'static') {
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    if (loading) return;
    if (scene) showStatic();
    else void open3D();
  });
}
window.addEventListener('pagehide', () => showStatic());

if (params.get('profile') === '1') {
  const { bindProfile } = await import('./profile.js');
  profile = bindProfile(story, params.get('build'));
}
