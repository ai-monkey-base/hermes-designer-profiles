export function measureMotion(locator) {
  return locator.evaluate(element => {
    const style = getComputedStyle(element);
    const active = element.ownerDocument.getAnimations().filter(animation =>
      (animation.pending || animation.playState === 'running') &&
      animation.effect?.getComputedTiming().activeDuration > 0);
    return {
      transition_duration: style.transitionDuration,
      animation_name: style.animationName,
      active_animations: active.length,
    };
  });
}
