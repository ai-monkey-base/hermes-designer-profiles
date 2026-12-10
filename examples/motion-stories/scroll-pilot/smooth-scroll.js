import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

const eligible = '(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)';
const scrollKeys = new Set(['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' ']);

export function bindSmoothScroll(atlas, { gsap, ScrollTrigger } = {}) {
  const preference = matchMedia(eligible);
  let teardown;

  function sync() {
    if (!preference.matches) {
      teardown?.();
      teardown = undefined;
      return;
    }
    if (teardown) return;
    const lenis = new Lenis({ autoRaf: !gsap, anchors: true, syncTouch: false, stopInertiaOnNavigate: true });
    const tick = seconds => lenis.raf(seconds * 1000);
    const unsubscribe = ScrollTrigger && lenis.on('scroll', ScrollTrigger.update);
    function releaseForKeyboard(event) {
      if (!event.defaultPrevented && scrollKeys.has(event.key) && lenis.isScrolling === 'smooth') lenis.reset();
    }
    function releaseForBackground() {
      if (document.hidden && lenis.isScrolling === 'smooth') lenis.reset();
    }
    document.addEventListener('keydown', releaseForKeyboard);
    document.addEventListener('visibilitychange', releaseForBackground);
    gsap?.ticker.add(tick);
    atlas.dataset.scrollDriver = 'lenis';
    teardown = () => {
      document.removeEventListener('keydown', releaseForKeyboard);
      document.removeEventListener('visibilitychange', releaseForBackground);
      gsap?.ticker.remove(tick);
      unsubscribe?.();
      lenis.destroy();
      delete atlas.dataset.scrollDriver;
    };
  }

  preference.addEventListener('change', sync);
  sync();
  return () => {
    preference.removeEventListener('change', sync);
    teardown?.();
    teardown = undefined;
  };
}
