const atlas = document.querySelector('#atlas');
const rail = document.querySelector('#rail');
const track = rail.querySelector('.rail-track');
const fill = track.querySelector('.rail-fill');
const point = track.querySelector('.rail-point');
const chapters = document.querySelector('.pilot-chapters');
const movement = matchMedia('(prefers-reduced-motion: no-preference)');
const params = new URLSearchParams(location.search);
const useGsap = params.get('engine') === 'gsap';
if (params.has('scroll')) document.querySelector('#route-notes').hidden = false;
const chapterNames = ['one', 'two', 'three'];
const clamp = progress => Math.min(1, Math.max(progress, 0));
const pointTravel = () => track.clientWidth;

function updateState(progress) {
  const chapter = Math.min(2, Math.floor(progress * 3));
  rail.dataset.chapter = chapterNames[chapter];
  rail.dataset.phase = movement.matches ? ['start', 'accent', 'end'][chapter] : 'static';
  rail.dataset.progress = progress.toFixed(4);
}

function clearTrack() {
  fill.style.removeProperty('transform');
  point.style.removeProperty('transform');
}

function startNativeScene() {
  const listeners = new AbortController();
  const update = () => {
    const offset = -atlas.getBoundingClientRect().top;
    const progress = clamp(offset / chapters.offsetHeight);
    updateState(progress);
    if (movement.matches) {
      fill.style.transform = `scaleX(${progress})`;
      point.style.transform = `translateX(${progress * pointTravel()}px)`;
    } else {
      clearTrack();
    }
  };
  addEventListener('scroll', update, { passive: true, signal: listeners.signal });
  addEventListener('resize', update, { signal: listeners.signal });
  movement.addEventListener('change', update, { signal: listeners.signal });
  update();
  return () => {
    listeners.abort();
    clearTrack();
  };
}

let stopNative = startNativeScene();
atlas.dataset.motionReady = '';
let runtime;
if (useGsap) {
  const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
  ]);
  gsap.registerPlugin(ScrollTrigger);
  runtime = { gsap, ScrollTrigger };
  const media = gsap.matchMedia();
  media.add('(prefers-reduced-motion: no-preference)', () => {
    stopNative();
    atlas.dataset.engine = 'gsap';
    const timeline = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: atlas, pin: rail, start: 'top top', end: () => `+=${chapters.offsetHeight}`,
        pinSpacing: false, scrub: true, invalidateOnRefresh: true,
        onUpdate: trigger => updateState(trigger.progress),
      },
    });
    timeline.fromTo(fill, { scaleX: 0 }, { scaleX: 1 }, 0)
      .fromTo(point, { x: 0 }, { x: pointTravel }, 0);
    timeline.scrollTrigger.refresh();
    updateState(timeline.scrollTrigger.progress);
    return () => {
      delete atlas.dataset.engine;
      stopNative = startNativeScene();
    };
  });
}

if (params.get('scroll') === 'lenis' && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const { bindSmoothScroll } = await import('./smooth-scroll.js');
  bindSmoothScroll(atlas, runtime);
}
atlas.dataset.runtimeReady = '';
