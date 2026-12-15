import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';
import { publishRecording } from '../../../qa/motion-scenes.mjs';
import { buildDigest, readBuild, snapshotDigest, startPreview } from '../../../qa/preview.mjs';
import { proveBuild, readCommittedFile } from '../../../qa/build-provenance.mjs';
import { auditReviewState, captureReviewCoverage, reviewPage, reviewViewports } from '../../../qa/review-coverage.mjs';
import { publishReviewSnapshot, readReviewBrief, resolveReviewSourcesRoot } from '../../../qa/review-snapshot.mjs';

const [input, label = 'p2-fastening', gitSha] = process.argv.slice(2);
assert.ok(input && /^[\w-]+$/.test(label), 'Pass a Vite build or --git-build and a short run label');
assert.ok(!gitSha || /^[0-9a-f]{40}$/.test(gitSha), 'Pass a full Git SHA for the candidate');
assert.ok(input !== '--git-build' || gitSha, '--git-build requires a full Git SHA');
const example = fileURLToPath(new URL('.', import.meta.url));
const builds = resolve('.studio/builds');
await mkdir(builds, { recursive: true });
const output = await mkdtemp(join(builds, `${label}-`));
const build = join(output, 'site');
let proof;
if (input === '--git-build') {
  proof = await proveBuild({ workspace: process.cwd(), source: example, revision: gitSha, destination: build, vite: true });
} else await cp(resolve(input), build, { recursive: true });
const snapshot = await readBuild(build);
const build_sha256 = snapshotDigest(snapshot);
const result = { build_path: build, build_sha256, qa_status: 'FAIL', qa_report: join(output, 'qa.json'), checks: [], screenshots: {}, recordings: {} };
if (gitSha) {
  result.git_sha = gitSha;
  result.build_proof = proof ?? await proveBuild({
    workspace: process.cwd(), source: example, revision: gitSha, buildHash: build_sha256, vite: true,
  });
  assert.equal(result.build_proof.build_sha256, build_sha256, 'Git build changed before QA');
}
const recordingViewports = reviewViewports.filter(([name]) => ['desktop', 'mobile'].includes(name));
const viewports = gitSha ? reviewViewports : recordingViewports;
const touchViewport = name => ['tablet', 'mobile', 'narrow'].includes(name);
const stages = ['overview', 'detail', 'layers'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const preview = await startPreview(build, 0, snapshot);

async function recordPage(browser, viewport, preference = 'reduce', { record = false, noWebGL = false, javaScriptEnabled = true } = {}) {
  const [name, width, height] = viewport;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touchViewport(name), javaScriptEnabled,
    serviceWorkers: 'block',
    reducedMotion: preference, ...(record && { recordVideo: { dir: output } }) });
  const errors = [];
  const page = await reviewPage(context, new URL(preview.url), errors);
  page.setDefaultTimeout(7500);
  if (noWebGL) await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  return { page, context, errors };
}

async function capture(locator, key) {
  const path = join(output, `${key}.png`);
  const picture = await locator.screenshot({ path });
  result.screenshots[key] = path;
  return sha256(picture);
}

function readCaption(page) {
  return page.locator('#story-title, #story-note').allTextContents();
}

async function axe(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(violations.map(({ id }) => id), [], 'Accessibility violations');
}

async function resources(page) {
  const items = await page.evaluate(() => performance.getEntriesByType('resource').map(e => ({
    path: new URL(e.name).pathname.slice(1), body_bytes: e.decodedBodySize, transfer_bytes: e.transferSize,
  })));
  return items.filter(item => snapshot.has(item.path)).map(item => ({ ...item, gzip_reference_bytes: gzipSync(snapshot.get(item.path)).length }));
}

async function show(stage, page, touch) {
  const button = page.locator(`[data-cue="${stage}"]`);
  await (touch ? button.tap() : button.press('Enter'));
  assert.equal(await button.getAttribute('aria-current'), 'step');
}

async function imageReady(page) {
  await page.waitForFunction(() => document.querySelector('#story-poster').naturalWidth > 0);
}

async function staticRun(browser, viewport, noWebGL = false) {
  const [name, width] = viewport;
  const { page, context, errors } = await recordPage(browser, viewport, 'reduce', { noWebGL });
  const prefix = `${name}-${noWebGL ? 'no-webgl' : 'static'}`;
  try {
    await page.goto(new URL(noWebGL ? '/' : '/?view=static', preview.url).href);
    await imageReady(page);
    if (noWebGL) {
      await page.getByRole('button', { name: 'Открыть 3D' }).press('Enter');
      assert.match(await page.locator('#story-status').textContent(), /3D недоступно/);
    }
    const captions = {};
    for (const stage of stages) {
      await show(stage, page, touchViewport(name));
      await page.waitForFunction(stage => {
        const poster = document.querySelector('#story-poster');
        return poster.currentSrc.endsWith(`/${stage}.webp`) && poster.complete && poster.naturalWidth > 0;
      }, stage);
      captions[stage] = await readCaption(page);
      await capture(page.locator('#study'), `${prefix}-${stage}`);
    }
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await axe(page);
    const traffic = await resources(page);
    assert.ok(traffic.every(({ path }) => !/^assets\/scene-/.test(path)), 'Static paths must skip the renderer');
    assert.deepEqual(traffic.filter(({ path }) => path.endsWith('.webp')).map(({ path }) => basename(path)).sort(),
      stages.map(stage => `${stage}.webp`).sort());
    assert.deepEqual(errors, []);
    return { captions, resources: traffic, no_webgl: noWebGL };
  } finally {
    await context.close();
  }
}

async function checkLighting(browser, viewport) {
  const [name, width] = viewport;
  const mobile = name === 'mobile';
  const { page, context, errors } = await recordPage(browser, viewport, 'reduce', { noWebGL: mobile });
  try {
    await page.goto(new URL('/?study=lighting', preview.url).href);
    const lighting = async mode => {
      const button = page.locator(`[data-light="${mode}"]`);
      await (mobile ? button.tap() : button.press('Enter'));
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
    };
    const poster = page.locator('#story-poster');
    const presets = {};
    for (const mode of ['diffuse', 'raking']) {
      await lighting(mode);
      const image = await poster.evaluate(async (img, mobile) => {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const luminance = (x, y) => {
          const [red, green, blue] = ctx.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data;
          return Number((red * .2126 + green * .7152 + blue * .0722).toFixed(1));
        };
        // Compare the face and the visible right edge of the second tile on both crops.
        return { source: img.currentSrc, size: [canvas.width, canvas.height], fit: getComputedStyle(img).objectFit,
          face: luminance(.56, .34), edge: luminance(mobile ? .670 : .656, .36), alt: img.alt };
      }, mobile);
      assert.ok(image.source.endsWith(mode === 'diffuse' && !mobile
        ? '/overview.webp' : `/light-${mode}${mobile ? '-mobile' : ''}.webp`));
      assert.deepEqual(image.size, mobile ? [594, 361] : [900, 501]);
      assert.equal(image.fit, 'contain');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const frame = `${name}-light-${mode}`;
      await capture(page.locator('#study'), frame);
      presets[mode] = { ...image, frame };
    }
    assert.ok(presets.diffuse.face - presets.raking.face > 35, 'Raking light must leave the face visibly darker');
    assert.ok(presets.raking.edge - presets.raking.face > 25, 'Raking light must reveal the tile edge');
    const open = page.getByRole('button', { name: 'Открыть 3D' });
    await (mobile ? open.tap() : open.press('Enter'));
    if (mobile) {
      assert.match(await page.locator('#story-status').textContent(), /3D недоступно/);
      assert.equal(await page.locator('canvas').count(), 0);
      assert.ok(await poster.isVisible());
      assert.equal(await poster.evaluate(img => img.currentSrc), presets.raking.source);
    } else {
      const canvas = page.locator('#study[data-renderer="webgl"] canvas');
      const first = await capture(canvas, 'desktop-light-raking-live');
      await lighting('diffuse');
      assert.notEqual(await capture(canvas, 'desktop-light-diffuse-live'), first);
      await lighting('raking');
      assert.equal(await capture(canvas, 'desktop-light-raking-return'), first, 'Light switch must restore the same view');
      const close = page.getByRole('button', { name: 'Вернуться к схеме' });
      await close.press('Enter');
      await poster.waitFor({ state: 'visible' });
      await poster.evaluate(img => img.decode());
      assert.equal(await poster.evaluate(img => img.currentSrc), presets.raking.source);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'story-toggle');
    }
    assert.deepEqual(errors, []);
    return { presets, input: mobile ? 'tap' : 'Enter', without_webgl: mobile, restored_light: 'raking' };
  } finally {
    await context.close();
  }
}

async function liveRun(browser, viewport, preference, expected) {
  const [name, width] = viewport;
  const touch = touchViewport(name);
  const reduce = preference === 'reduce';
  const mode = reduce ? 'reduce' : 'normal';
  const prefix = `${name}-${mode}`;
  const record = recordingViewports.includes(viewport);
  const { page, context, errors } = await recordPage(browser, viewport, preference, { record });
  const video = page.video();
  const observations = [];
  const review_states = [];
  const audit = async step => {
    if (!gitSha) return;
    const frame = `${prefix}-${step}-page`;
    const path = join(output, `${frame}.png`);
    await page.screenshot({ path, animations: 'disabled' });
    result.screenshots[frame] = path;
    review_states.push({ frame, audit: await auditReviewState(page, frame) });
  };
  const canvas = page.locator('#study[data-renderer="webgl"] canvas');
  const frames = () => canvas.getAttribute('data-frames').then(Number);
  const settled = value => page.waitForFunction(value => {
    const canvas = document.querySelector('canvas');
    return canvas?.dataset.spread === value && !canvas.dataset.moving;
  }, value);
  const action = async (label, target) => {
    await (touch ? target.tap() : target.press('Enter'));
    observations.push({ input: touch ? 'tap' : 'Enter', action: label });
  };

  let report;
  try {
    await page.goto(preview.url);
    await imageReady(page);
    const before = await resources(page);
    assert.ok(before.every(({ path }) => !/^assets\/scene-/.test(path)), 'Loading the poster must skip the renderer');
    const startupJs = before.filter(({ path }) => path.endsWith('.js')).reduce((n, file) => n + file.body_bytes, 0);
    assert.ok(startupJs <= 30 * 1024, `Initial JS over budget: ${startupJs}`);
    await action('open-3d', page.getByRole('button', { name: 'Открыть 3D' }));
    await settled('0.250');
    assert.deepEqual(await readCaption(page), expected.overview);
    const overview = await capture(canvas, `${prefix}-overview`);
    await audit('overview');
    await show('detail', page, touch);
    observations.push({ input: touch ? 'tap' : 'Enter', action: 'detail', observed_spread: .25 });
    assert.deepEqual(await readCaption(page), expected.detail);
    const detail = await capture(canvas, `${prefix}-detail`);
    assert.notEqual(detail, overview, 'Close-up must change the rendered framing');

    const separate = page.getByRole('button', { name: 'Слои в разрезе' });
    if (!reduce) await canvas.evaluate(canvas => {
      const observer = new MutationObserver(() => {
        const spread = Number(canvas.dataset.spread);
        if (!canvas.dataset.moving || spread <= .25 || spread >= 1) return;
        // Read the submitted WebGL frame before the browser clears its drawing buffer.
        window.fasteningAccent = { spread, image: canvas.toDataURL('image/png').split(',')[1] };
        observer.disconnect();
      });
      observer.observe(canvas, { attributes: true, attributeFilter: ['data-frames'] });
    });
    await separate.evaluate(button => button.addEventListener('click', () => {
      const { moving, spread } = document.querySelector('canvas').dataset;
      button.dataset.spreadOnInput = spread;
      button.dataset.movingOnInput = String(Boolean(moving));
    }, { once: true }));
    await action('separate-layers', separate);
    const motionAtInput = {
      moving: await separate.getAttribute('data-moving-on-input') === 'true',
      spread: Number(await separate.getAttribute('data-spread-on-input')),
    };
    assert.deepEqual(motionAtInput, reduce ? { moving: false, spread: 1 } : { moving: true, spread: .25 });
    observations.at(-1).state_on_input = motionAtInput;
    let accent;
    if (!reduce) {
      const observed = await page.waitForFunction(() => window.fasteningAccent);
      const { spread, image } = await observed.jsonValue();
      await observed.dispose();
      accent = spread;
      observations.at(-1).observed_accent_spread = accent;
      const file = join(output, `${prefix}-accent.png`);
      await writeFile(file, Buffer.from(image, 'base64'));
      result.screenshots[`${prefix}-accent`] = file;
    } else assert.equal(await canvas.getAttribute('data-moving'), null);
    await settled('1.000');
    assert.deepEqual(await readCaption(page), expected.layers);
    const layers = await capture(canvas, `${prefix}-layers`);
    assert.notEqual(layers, detail, 'The separated assembly must have different rendered pixels');
    observations.at(-1).settled_spread = 1;
    await audit('layers');

    const idleBefore = await frames();
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 600)));
    const idleDraws = await frames() - idleBefore;
    assert.equal(idleDraws, 0, 'Settled 3D should skip draws');
    await action('reverse-to-detail', page.getByRole('button', { name: 'Кронштейн крупно' }));
    await settled('0.250');
    observations.at(-1).settled_spread = .25;
    assert.equal(await capture(canvas, `${prefix}-reverse`), detail, 'Returning to detail must restore the exact pose');
    await action('return-to-static', page.getByRole('button', { name: 'Вернуться к схеме' }));
    await page.waitForFunction(() => document.querySelector('#story-poster').currentSrc.endsWith('/detail.webp'));
    await imageReady(page);
    assert.equal(await canvas.count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'story-toggle');
    await audit('returned');
    const after = await resources(page);
    const sceneFiles = after.filter(({ path }) => /^assets\/scene-/.test(path));
    assert.equal(sceneFiles.length, 1, 'Expected one lazy WebGL scene chunk');
    assert.ok(sceneFiles[0].gzip_reference_bytes <= 230 * 1024, 'Delayed scene is over the B5 budget');
    assert.ok(after.every(({ path }) => !/\.(?:png|jpe?g|hdr|exr|ktx2)$/i.test(path)), 'Unexpected network texture');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    report = { input: touch ? 'touch tap' : 'Enter', normal_accent_spread: accent, idle_draws: idleDraws,
      reduced_instant: reduce && motionAtInput.spread === 1 && !motionAtInput.moving,
      first_poster: before.find(({ path }) => path === 'posters/overview.webp'),
      initial_js_bytes: startupJs, before_activation: before, through_return: after, review_states };
  } finally {
    await context.close();
  }
  if (record) report.recording = await publishRecording(video, result, output, `${prefix}-live`, observations);
  return report;
}

async function checkContextLoss(browser) {
  const { page, context, errors } = await recordPage(browser, viewports[0]);
  try {
    await page.goto(preview.url);
    const open = page.getByRole('button', { name: 'Открыть 3D' });
    const canvas = page.locator('#study[data-renderer="webgl"] canvas');
    await open.press('Enter');
    await canvas.waitFor();
    await show('detail', page, false);
    await canvas.evaluate(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await canvas.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelector('#story-poster').currentSrc.endsWith('/detail.webp'));
    await imageReady(page);
    assert.match(await page.locator('#story-status').textContent(), /3D прервано/);
    await open.press('Enter');
    await canvas.waitFor();
    assert.equal(await page.locator('#study').getAttribute('data-stage'), 'detail');
    assert.deepEqual(errors, []);
    return { selected_stage: 'detail', poster_restored: true, reopened: true };
  } finally {
    await context.close();
  }
}

async function checkReducedInterruption(browser) {
  const { page, context, errors } = await recordPage(browser, viewports[0], 'no-preference');
  try {
    await page.addInitScript(() => {
      const query = '(prefers-reduced-motion: reduce)';
      const match = window.matchMedia.bind(window);
      const media = match(query);
      window.matchMedia = requested => requested === query ? media : match(requested);
      window.readFasteningPose = () => {
        const { frames, moving, spread } = document.querySelector('canvas').dataset;
        return { frames: Number(frames), spread: Number(spread), moving: Boolean(moving) };
      };
      // Register before the renderer so the same media event exposes both sides of its listener.
      media.addEventListener('change', event => {
        if (event.matches) window.fasteningInterruption = { before: window.readFasteningPose() };
      });
    });
    await page.exposeBinding('reduceFasteningMotion', () => page.emulateMedia({ reducedMotion: 'reduce' }));
    await page.goto(preview.url);
    await page.getByRole('button', { name: 'Открыть 3D' }).press('Enter');
    const canvas = page.locator('#study[data-renderer="webgl"] canvas');
    await canvas.waitFor();
    await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
      if (event.matches) window.fasteningInterruption.after = window.readFasteningPose();
    }));
    const reports = [];
    for (const [step, expected, from] of [['layers', 1, .25], ['detail', .25, 1]]) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await canvas.evaluate((canvas, from) => {
        window.fasteningInterruption = undefined;
        const observer = new MutationObserver(() => {
          const pose = window.readFasteningPose();
          if (!pose.moving || pose.spread <= .25 || pose.spread >= 1 || pose.spread === from) return;
          observer.disconnect();
          void window.reduceFasteningMotion();
        });
        observer.observe(canvas, { attributes: true, attributeFilter: ['data-frames'] });
      }, from);
      await show(step, page, false);
      await page.waitForFunction(() => window.fasteningInterruption?.after);
      const measurement = await page.evaluate(() => window.fasteningInterruption);
      assert.equal(measurement.before.moving, true);
      assert.ok(measurement.before.spread > .25 && measurement.before.spread < 1);
      assert.equal(measurement.after.moving, false);
      assert.equal(measurement.after.spread, expected);
      await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 290)));
      assert.equal(Number(await canvas.getAttribute('data-frames')), measurement.after.frames);
      reports.push({ step, ...measurement, extra_draws_after_switch: 0 });
    }
    assert.deepEqual(errors, []);
    return reports;
  } finally {
    await context.close();
  }
}

try {
  const browser = await chromium.launch();
  try {
    for (const viewport of viewports) {
      const staticA = await staticRun(browser, viewport);
      const normal = await liveRun(browser, viewport, 'no-preference', staticA.captions);
      const reduced_motion = await liveRun(browser, viewport, 'reduce', staticA.captions);
      result.checks.push({ viewport: viewport[0], width: viewport[1], height: viewport[2], staticA, normal, reduced_motion,
        review_states: [...normal.review_states, ...reduced_motion.review_states], status: 'PASS' });
    }
    result.without_webgl = await staticRun(browser, recordingViewports[1], true);
    result.lighting = {};
    for (const viewport of recordingViewports) result.lighting[viewport[0]] = await checkLighting(browser, viewport);
    result.context_loss = await checkContextLoss(browser);
    result.reduced_interruption = await checkReducedInterruption(browser);
    const { page, context, errors } = await recordPage(browser, ['narrow', 320, 740], 'reduce', { javaScriptEnabled: false });
    try {
      await page.goto(preview.url);
      await imageReady(page);
      assert.ok(await page.locator('#assembly').isVisible());
      assert.equal(await page.locator('canvas').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
      assert.deepEqual(errors, []);
      await capture(page.locator('#study'), 'narrow-no-js');
      result.without_js = { width: 320, image_loaded: true, plain_text_steps: true };
    } finally {
      await context.close();
    }
    if (gitSha) result.review_coverage = await captureReviewCoverage(browser, { ...result, preview_url: preview.url }, output);
    assert.equal(await buildDigest(build), build_sha256);
  } finally {
    await browser.close();
  }

  const reviewInput = join(output, 'review-input');
  const source = join(reviewInput, 'source');
  await mkdir(source, { recursive: true });
  for (const file of ['app.js', 'index.html', 'style.css', 'profile.js', 'qa.mjs']) {
    if (result.build_proof) {
      const path = `${result.build_proof.source_path}/${file}`;
      await writeFile(join(source, file), await readCommittedFile(result.build_proof, path));
    } else await copyFile(join(example, file), join(source, file));
  }
  if (result.build_proof) {
    await writeFile(join(source, 'scene.js'), await readCommittedFile(result.build_proof, 'examples/technology/src/scene.js'));
  } else await copyFile(resolve(example, '../../technology/src/scene.js'), join(source, 'scene.js'));
  const files = Array.from(await readBuild(reviewInput), ([path, bytes]) => ({ path, sha256: sha256(bytes) }));
  result.qa_status = 'PASS';
  result.review_snapshot = await publishReviewSnapshot(await resolveReviewSourcesRoot(process.cwd()), output, reviewInput,
    files, result, undefined, { brief: await readReviewBrief(example), assetsDoc: await readFile(join(example, 'ASSETS.md')) });
} catch (error) {
  result.qa_status = 'FAIL';
  result.error = error.stack;
  process.exitCode = 1;
} finally {
  await preview.close();
  await writeFile(result.qa_report, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ qa_status: result.qa_status, build_sha256, build_path: build, qa_report: result.qa_report,
    review: result.review_snapshot?.manifest_path, error: result.error }, null, 2));
}
