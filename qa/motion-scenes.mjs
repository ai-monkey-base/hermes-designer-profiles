import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { swipeTouch } from './touch-input.mjs';
import { auditReviewState } from './review-coverage.mjs';

const exec = promisify(execFile);

const timeout = 4000;
const origin = 'http://127.0.0.1';

function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validCheck(check) {
  return nonempty(check?.selector) && nonempty(check.attribute) && typeof check.value === 'string';
}

function sitePath(path) {
  return typeof path === 'string' && path.startsWith('/') && new URL(path, origin).origin === origin;
}

function validAction(action) {
  if (action?.type === 'wheel') return Number.isFinite(action.dy) && action.dy !== 0;
  if (!nonempty(action?.selector)) return false;
  return action.type === 'click' || (action.type === 'press' && nonempty(action.key));
}

function validMobileAction(action) {
  return action === undefined || validAction(action) || (action?.type === 'swipe' &&
    ['up', 'down'].includes(action.direction) && Number.isInteger(action.distance) && action.distance >= 50);
}

export async function readMotionSpec(path) {
  return parseMotionSpec(await readFile(path));
}

export function parseMotionSpec(bytes) {
  const { scenes } = JSON.parse(bytes);
  assert.ok(Array.isArray(scenes) && scenes.length > 0, 'Motion spec requires a nonempty scenes array');
  const seen = new Set();
  return scenes.map(scene => {
    assert.ok(typeof scene?.id === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(scene.id),
      'Each motion scene requires a short lowercase ID');
    const { id, before, accent, after, action, mobileAction, path = '/', reduced = after, record = false, followUp = [] } = scene;
    assert.ok(!seen.has(id), `Duplicate motion scene: ${id}`);
    seen.add(id);
    assert.ok(sitePath(path), `${id}: use a same-site path`);
    assert.ok(validAction(action), `${id}: action must be click, press, or wheel`);
    assert.ok(validMobileAction(mobileAction), `${id}: mobileAction must be click, press, wheel, or a vertical swipe with distance in CSS px`);
    assert.ok(typeof record === 'boolean' && Array.isArray(followUp) && followUp.length <= 4 &&
      (record || !followUp.length) && followUp.every(step => validAction(step?.action) && validMobileAction(step.mobileAction) && validCheck(step.expect)),
    `${id}: followUp requires record and up to four action/expect steps`);
    assert.ok([before, after, reduced].every(validCheck), `${id}: checks require selector, attribute, and string value`);
    if (accent?.animation !== undefined) {
      assert.ok(nonempty(accent.selector) && nonempty(accent.animation) && accent.attribute === undefined,
        `${id}: a CSS/WAAPI accent requires selector and animation name, transition property or animation ID`);
    } else {
      assert.ok(validCheck(accent), `${id}: accent requires a browser-observable attribute or named animation`);
    }
    return { id, path, action, mobileAction, before, accent, after, reduced, record, followUp };
  });
}

function hasState({ selector, attribute, value }) {
  const element = document.querySelector(selector);
  return element?.getAttribute(attribute) === value &&
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

async function waitForState(page, state, description) {
  try {
    await (await page.waitForFunction(hasState, state)).dispose();
  } catch (error) {
    throw new Error(`${description}: ${state.selector} [${state.attribute}=${JSON.stringify(state.value)}]`, { cause: error });
  }
}

async function trigger(page, action, hasTouch) {
  if (action.type === 'swipe') {
    assert.ok(hasTouch, 'Swipe requires the touch viewport');
    await swipeTouch(page, action);
    return 'swipe';
  }
  if (action.type === 'wheel') {
    const { width, height } = page.viewportSize();
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, action.dy);
    return 'wheel';
  }
  const target = page.locator(action.selector);
  if (action.type === 'press') {
    await target.press(action.key);
    return 'press';
  }
  if (hasTouch) {
    await target.tap();
    return 'tap';
  }
  await target.click();
  return 'click';
}

function animationState({ selector, animation: name, hold, expectIdle, expectActive }) {
  const element = document.querySelector(selector);
  if (!element?.checkVisibility()) return expectIdle || false;
  const running = element.getAnimations().filter(animation =>
    (animation.animationName === name || animation.transitionProperty === name || animation.id === name) &&
    (animation.pending || animation.playState === 'running'));
  if (expectIdle) return running.length === 0;
  if (expectActive) return running.length === 1;
  if (!hold) return { active: running.length };
  if (running.length !== 1) return false;
  const [animation] = running;
  const { duration, delay, iterations, progress } = animation.effect.getComputedTiming();
  if (!(Number.isFinite(duration) && duration > 0 && iterations === 1 &&
      progress !== null && progress >= 0 && progress < 1)) return false;
  animation.pause();
  animation.currentTime = delay + duration / 2;
  return { animation, observed_progress: progress };
}

function watchReducedAccent(page, accent) {
  return page.evaluateHandle(({ selector, animation: name, attribute, value }) => {
    let accentSeen = false;
    let frame;
    const sample = () => {
      const element = document.querySelector(selector);
      const active = name ? element?.getAnimations().some(animation =>
        (animation.animationName === name || animation.transitionProperty === name || animation.id === name) &&
        (animation.pending || animation.playState === 'running') &&
        animation.effect.getComputedTiming().activeDuration > 0) : element?.getAttribute(attribute) === value;
      if (active) accentSeen = true;
      else frame = requestAnimationFrame(sample);
    };
    sample();
    return { stop() { cancelAnimationFrame(frame); return accentSeen; } };
  }, accent);
}

async function captureAccent(page, accent, save) {
  if (!accent.animation) {
    await waitForState(page, accent, 'Accent was never visible');
    const key = await save('accent');
    assert.ok(await page.evaluate(hasState, accent), 'Accent ended before the screenshot completed');
    return { key, method: 'live-state', state: accent };
  }
  const hold = await page.waitForFunction(animationState, { ...accent, hold: true }).catch(error => {
    throw new Error(`No single running animation ${accent.animation} on ${accent.selector} after the action`, { cause: error });
  });
  try {
    const timing = await hold.evaluate(async ({ animation, observed_progress }) => {
      await animation.ready;
      return { observed_progress, captured_progress: animation.effect.getComputedTiming().progress };
    });
    assert.ok(timing.captured_progress > 0 && timing.captured_progress < 1, 'Expected a frame inside the animation');
    const key = await save('accent');
    assert.ok(await hold.evaluate(({ animation }) => animation.playState === 'paused' && animation.effect.target.isConnected),
      'Animation detached before the screenshot completed');
    return { key, method: 'held-animation', ...timing };
  } finally {
    await hold.evaluate(({ animation }) => {
      if (animation.playState === 'paused') animation.play();
    });
    await hold.dispose();
  }
}

export async function publishRecording(video, result, output, key, observations) {
  const clip = join(output, `${key}.webm`);
  const strip = join(output, `${key}.png`);
  await rename(await video.path(), clip);
  const probe = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', clip]);
  const duration = Number(probe.stdout.trim());
  assert.ok(Number.isFinite(duration) && duration > 0, 'Motion recording has no playable duration');
  const interval = duration / 8;
  await exec('ffmpeg', ['-v', 'error', '-i', clip, '-vf', `fps=${1 / interval},scale=360:-2,tile=4x2`, '-frames:v', '1', strip]);
  result.screenshots[key] = strip;
  (result.recordings ??= {})[key] = clip;
  return { clip: key, filmstrip: key, duration_seconds: duration, sample_interval_seconds: interval, actions: observations };
}

async function inspectScene(browser, result, output, scene, viewport, preference, recording = false) {
  const mode = preference === 'reduce' ? 'reduce' : 'normal';
  const { name, width, height, hasTouch } = viewport;
  const action = hasTouch && scene.mobileAction ? scene.mobileAction : scene.action;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch, reducedMotion: preference, serviceWorkers: 'block',
    ...(recording && { recordVideo: { dir: output } }) });
  const errors = [];
  let recorded;
  context.setDefaultTimeout(timeout);
  try {
    const site = new URL(result.preview_url).origin;
    await context.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin === site && ['GET', 'HEAD'].includes(request.method())) return route.continue();
      errors.push(`Unexpected request: ${request.method()} ${new URL(request.url()).origin}`);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(new URL(scene.path, site).href);
    assert.ok(response?.ok(), `Could not open ${scene.path}`);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), mode === 'reduce');
    const save = async phase => {
      const key = `motion-${scene.id}-${name}-${mode}-${phase}`;
      const path = join(output, `${key}.png`);
      await page.screenshot({ path, animations: 'allow' });
      result.screenshots[key] = path;
      return key;
    };
    await waitForState(page, scene.before, 'Initial state was never visible');
    const finalState = mode === 'normal' ? scene.after : scene.reduced;
    assert.ok(!await page.evaluate(hasState, finalState), 'Final state was already visible before the action');
    if (scene.accent.animation) {
      const initial = await page.evaluate(animationState, scene.accent);
      assert.ok(!initial || initial.active === 0, 'Accented animation was already running before the action');
    } else if (mode === 'normal') {
      assert.ok(!await page.evaluate(hasState, scene.accent), 'Accent was already visible before the action');
    }
    if (recording) {
      await page.waitForTimeout(350);
      const started = performance.now();
      const input = await trigger(page, action, hasTouch);
      if (scene.accent.animation) {
        await (await page.waitForFunction(animationState, { ...scene.accent, expectActive: true })).dispose();
        await (await page.waitForFunction(animationState, { ...scene.accent, expectIdle: true })).dispose();
      } else {
        await waitForState(page, scene.accent, 'Live accent was never visible');
      }
      await waitForState(page, finalState, 'Live final state was never visible');
      const observations = [{ input, expect: finalState, elapsed_ms: Math.round(performance.now() - started) }];
      for (const step of scene.followUp) {
        const start = performance.now();
        const input = await trigger(page, hasTouch && step.mobileAction ? step.mobileAction : step.action, hasTouch);
        await waitForState(page, step.expect, 'Follow-up state was never visible');
        const elapsed = Math.round(performance.now() - start);
        const frame = await save(`follow-up-${observations.length}`);
        observations.push({ input, expect: step.expect, elapsed_ms: elapsed, frame });
      }
      await page.waitForTimeout(350);
      assert.deepEqual(errors, [], 'Browser errors or unexpected network requests');
      recorded = { video: page.video(), observations };
    } else {
      const before = await save('before');
      const reducedAccent = mode === 'reduce' ? await watchReducedAccent(page, scene.accent) : undefined;
      const input = await trigger(page, action, hasTouch);
      const accent = mode === 'normal' ? await captureAccent(page, scene.accent, save) : undefined;
      await waitForState(page, finalState, 'Final state was never visible');
      if (scene.accent.animation && mode === 'normal') {
        await (await page.waitForFunction(animationState, { ...scene.accent, expectIdle: true })).dispose();
      }
      const after = await save('after');
      if (reducedAccent) {
        assert.equal(await reducedAccent.evaluate(observer => observer.stop()), false,
          'The normal-motion accent ran with reduced motion');
        await reducedAccent.dispose();
      }
      const audit = result.git_sha && await auditReviewState(page, `${scene.id} ${name} ${mode} final state`);
      assert.ok(await page.evaluate(hasState, finalState), 'Final state ended before the screenshot completed');
      assert.deepEqual(errors, [], 'Browser errors or unexpected network requests');
      return { input, before, ...(accent && { accent }), after, final_state: finalState, ...(audit && { audit }) };
    }
  } finally {
    await context.close();
  }
  return publishRecording(recorded.video, result, output, `motion-${scene.id}-${name}-live`, recorded.observations);
}

export async function inspectMotionScenes(browser, result, output, scenes, viewports) {
  for (const [name, width, height] of viewports) {
    const viewport = { name, width, height, hasTouch: name === 'mobile' };
    const motionScenes = [];
    const check = { viewport: name, width, height, status: 'PASS', journey: { motion_scenes: motionScenes } };
    for (const scene of scenes) {
      const evidence = { id: scene.id, path: scene.path, action: viewport.hasTouch && scene.mobileAction ? scene.mobileAction : scene.action };
      for (const [mode, preference] of [['normal', 'no-preference'], ['reduce', 'reduce']]) {
        try {
          evidence[mode] = await inspectScene(browser, result, output, scene, viewport, preference);
          if (mode === 'normal' && scene.record) {
            evidence[mode].recording = await inspectScene(browser, result, output, scene, viewport, preference, true);
          }
        } catch (error) {
          check.status = 'FAIL';
          evidence[mode] = { error: error.message };
        }
      }
      motionScenes.push(evidence);
    }
    check.reduced_motion = {
      preference: 'reduce',
      browser_verified: motionScenes.every(scene => !scene.reduce.error),
      scope: 'declared motion scenes',
    };
    result.checks.push(check);
  }
}
