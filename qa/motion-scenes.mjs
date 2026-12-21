import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { swipeTouch } from './touch-input.mjs';
import { auditReviewState, reviewPage } from './review-coverage.mjs';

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

export function settledPosition(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    let previous = scrollY;
    let steady = 0;
    let remaining = 240;
    const sample = () => {
      steady = scrollY === previous ? steady + 1 : 0;
      previous = scrollY;
      if (steady >= 8) resolve(scrollY);
      else if (--remaining === 0) reject(new Error('Scroll did not settle'));
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }));
}

async function waitForSettledState(page, state, description, input) {
  await waitForState(page, state, description);
  if (input === 'wheel' || input === 'swipe') {
    await settledPosition(page);
    assert.ok(await page.evaluate(hasState, state), `${description} after scroll settled`);
  }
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
    const site = new URL(result.preview_url);
    const page = await reviewPage(context, site, errors);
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
      await waitForSettledState(page, finalState, 'Live final state was never visible', input);
      const observations = [{ input, expect: finalState, elapsed_ms: Math.round(performance.now() - started) }];
      for (const step of scene.followUp) {
        const start = performance.now();
        const input = await trigger(page, hasTouch && step.mobileAction ? step.mobileAction : step.action, hasTouch);
        await waitForSettledState(page, step.expect, 'Follow-up state was never visible', input);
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
      await waitForSettledState(page, finalState, 'Final state was never visible', input);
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
      const follow_up = [];
      if (result.git_sha) {
        for (const step of scene.followUp) {
          const input = await trigger(page, hasTouch && step.mobileAction ? step.mobileAction : step.action, hasTouch);
          await waitForSettledState(page, step.expect, 'Follow-up state was never visible', input);
          const frame = await save(`step-${follow_up.length + 1}`);
          follow_up.push({ input, frame, audit: await auditReviewState(page, frame) });
        }
      }
      assert.deepEqual(errors, [], 'Browser errors or unexpected network requests');
      return { input, before, ...(accent && { accent }), after, final_state: finalState, ...(audit && { audit, follow_up }) };
    }
  } finally {
    await context.close();
  }
  return publishRecording(recorded.video, result, output, `motion-${scene.id}-${name}-live`, recorded.observations);
}

export async function inspectMotionScenes(browser, result, output, scenes, viewports) {
  for (const [name, width, height] of viewports) {
    const viewport = { name, width, height, hasTouch: ['mobile', 'narrow'].includes(name) };
    const motionScenes = [];
    const check = { viewport: name, width, height, status: 'PASS', journey: { motion_scenes: motionScenes } };
    for (const scene of scenes) {
      const evidence = { id: scene.id, path: scene.path, action: viewport.hasTouch && scene.mobileAction ? scene.mobileAction : scene.action };
      for (const [mode, preference] of [['normal', 'no-preference'], ['reduce', 'reduce']]) {
        try {
          evidence[mode] = await inspectScene(browser, result, output, scene, viewport, preference);
          if (mode === 'normal' && scene.record && ['desktop', 'mobile'].includes(name)) {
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

export function parseJourneySpec(bytes) {
  const { journeys } = JSON.parse(bytes);
  assert.ok(Array.isArray(journeys) && journeys.length, 'Journey spec requires a nonempty journeys array');
  const seen = new Set();
  for (const journey of journeys) {
    const { id, path = '/', before, steps, captureBefore = false, styleBaseline } = journey;
    assert.ok(typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(id) && !seen.has(id), 'Each journey needs a unique short ID');
    assert.ok(typeof captureBefore === 'boolean', `${id}: captureBefore must be a boolean`);
    assert.ok(sitePath(path) && validCheck(before) && Array.isArray(steps) && (steps.length || captureBefore) &&
      steps.every(step => ['click', 'press'].includes(step?.action?.type) && validAction(step.action) && validCheck(step.expect)),
    `${id}: declare a same-site path, initial state and click/press steps or captureBefore`);
    const validStyles = value => value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length && Object.entries(value).every(([role, selector]) =>
        /^[a-z][a-z0-9-]*$/.test(role) && nonempty(selector));
    if (styleBaseline !== undefined) assert.ok(validStyles(styleBaseline), `${id}: invalid styleBaseline`);
    for (const { styleMatches } of steps) {
      if (styleMatches === undefined) continue;
      assert.ok(validStyles(styleMatches) && styleBaseline &&
        Object.keys(styleMatches).every(role => Object.hasOwn(styleBaseline, role)),
      `${id}: styleMatches must refer to roles in styleBaseline`);
    }
    seen.add(id);
  }
  return journeys;
}

const formStyleProperties = ['fontFamily', 'fontSize', 'fontWeight', 'color', 'backgroundColor', 'borderRadius'];

async function readFormStyles(page, selector) {
  const styles = await page.locator(selector).evaluateAll((elements, properties) => elements.map(element => {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const computed = getComputedStyle(element);
    return Object.fromEntries(properties.map(property => [property, computed[property]]));
  }), formStyleProperties);
  assert.ok(styles.length && styles.every(Boolean), `Style selector must match visible elements: ${selector}`);
  return styles;
}

export async function inspectJourneys(browser, result, output, journeys, viewports) {
  const site = new URL(result.preview_url);
  for (const [viewport, width, height] of viewports) {
    const hasTouch = ['tablet', 'mobile', 'narrow'].includes(viewport);
    const journeysEvidence = [];
    const check = { viewport, width, height, status: 'PASS', journeys: journeysEvidence };
    for (const { id, path = '/', before, steps, captureBefore, styleBaseline } of journeys) {
      for (const mode of ['no-preference', 'reduce']) {
        const context = await browser.newContext({ viewport: { width, height }, hasTouch, reducedMotion: mode, serviceWorkers: 'block' });
        const errors = [];
        const evidence = { id, mode, steps: [] };
        journeysEvidence.push(evidence);
        try {
          const page = await reviewPage(context, site, errors);
          const response = await page.goto(new URL(path, site).href);
          assert.ok(response?.ok(), `Could not open ${path}`);
          await page.evaluate(() => document.fonts.ready);
          await waitForState(page, before, 'Initial state was never visible');
          const originalStyles = new Map();
          for (const [role, selector] of Object.entries(styleBaseline ?? {})) {
            const [style, extra] = await readFormStyles(page, selector);
            assert.ok(!extra, `Style baseline ${role} must identify exactly one original element`);
            originalStyles.set(role, style);
          }
          if (captureBefore) {
            const frame = `journey-${id}-${viewport}-${mode}-before`;
            const file = join(output, `${frame}.png`);
            await page.screenshot({ path: file, animations: 'disabled' });
            assert.ok(await page.evaluate(hasState, before), 'Initial state changed during the screenshot');
            result.screenshots[frame] = file;
            evidence.before = { frame, audit: await auditReviewState(page, frame) };
          }
          for (const [index, { action, expect, styleMatches }] of steps.entries()) {
            assert.ok(!await page.evaluate(hasState, expect), 'Expected state was present before the action');
            const input = await trigger(page, action, hasTouch);
            if (styleMatches) await page.mouse.move(0, 0);
            await waitForState(page, expect, 'Expected state was never visible after the action');
            const frame = `journey-${id}-${viewport}-${mode}-${index + 1}`;
            for (const [role, selector] of Object.entries(styleMatches ?? {})) {
              for (const actual of await readFormStyles(page, selector)) {
                assert.deepEqual(actual, originalStyles.get(role), `${frame}: ${role} style differs from the original`);
              }
            }
            const file = join(output, `${frame}.png`);
            await page.screenshot({ path: file, animations: 'disabled' });
            assert.ok(await page.evaluate(hasState, expect), 'Expected state ended before the screenshot completed');
            result.screenshots[frame] = file;
            evidence.steps.push({ input, frame, audit: await auditReviewState(page, frame),
              ...(styleMatches && { styleMatches: Object.keys(styleMatches) }) });
          }
          assert.deepEqual(errors, [], 'Browser errors or unexpected network requests');
        } catch (error) {
          check.status = 'FAIL';
          evidence.error = error.message;
        } finally {
          await context.close();
        }
      }
    }
    result.checks.push(check);
  }
}
