import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { readBuild, startPreview } from '../../qa/preview.mjs';
import { publishReviewSnapshot, readReviewBrief, resolveReviewSourcesRoot } from '../../qa/review-snapshot.mjs';
import { buildDigest, snapshotDigest } from '../../qa/run.mjs';
import { proveBuild } from '../../qa/build-provenance.mjs';
import { captureReviewCoverage } from '../../qa/review-coverage.mjs';

const workspace = fileURLToPath(new URL('../..', import.meta.url));
const source = fileURLToPath(new URL('./site', import.meta.url));
const viewports = [
  ['desktop', 1440, 900],
  ['tablet', 834, 1112],
  ['mobile', 390, 844],
  ['narrow', 320, 740],
];
const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const workLight = [1, 0, 0];
const eveningLight = [0, 1, 1];

async function observeScene(page) {
  await page.evaluate(() => {
    const fixed = ['.viewport-art', '#fixed-lamp', '#fixed-props'].map(selector =>
      document.querySelector(selector));
    const layers = Array.from(document.querySelectorAll('.illum'));
    const box = element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const frames = [];
    window.sceneProof = {
      frames,
      read: () => ({
        geometry: fixed.map(box),
        opacity: layers.map(layer => Number(getComputedStyle(layer).opacity)),
        duration: layers.map(layer => getComputedStyle(layer).transitionDuration),
      }),
    };
    function sample() {
      frames.push(window.sceneProof.read());
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
}

async function runJourney(browser, url, output, report, [viewport, width, height], reduced) {
  const keyboard = viewport === 'desktop';
  const label = `${viewport}-${reduced ? 'reduced' : 'normal'}`;
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: !keyboard,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  const errors = [];
  const failures = [];
  const trace = join(output, `${label}.zip`);
  await context.tracing.start({ screenshots: true, snapshots: true });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    await context.route('**/*', route => {
      const { origin } = new URL(route.request().url());
      if (origin === url) return route.continue();
      failures.push(`External origin: ${origin}`);
      return route.abort();
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => failures.push(request.url()));
    page.on('response', response => {
      if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
    });
    assert.equal((await page.goto(url)).status(), 200);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Сумерки');
    const trigger = page.getByRole('button', { name: 'Подобрать свет', exact: true });
    const group = page.getByRole('group', { name: 'Режим освещения' });
    const work = page.getByRole('button', { name: 'Рабочий свет', exact: true });
    const evening = page.getByRole('button', { name: 'Вечерний свет', exact: true });
    const status = page.getByRole('status');
    const capture = async (state, style) => {
      const key = `${label}-${state}`;
      const file = join(output, `${key}.png`);
      await page.screenshot({ path: file, style });
      report.screenshots[key] = file;
    };
    const monochrome = !reduced && (viewport === 'desktop' || viewport === 'mobile');
    const grayscale = 'html { filter: grayscale(1); }';
    const fits = async locator => {
      const rect = await locator.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width &&
        rect.y >= 0 && rect.y + rect.height <= height, 'The control must fit in the first viewport');
      return rect;
    };
    const assertMode = async (choice, selected, title) => {
      assert.equal(await choice.getAttribute('aria-pressed'), 'true');
      assert.equal(await selected.getAttribute('aria-pressed'), 'false');
      assert.equal((await status.textContent()).trim(), `Сейчас: ${title}`);
    };
    const readScene = () => page.evaluate(() => window.sceneProof.read());
    const expectLight = async opacity => {
      if (reduced) assert.deepEqual((await readScene()).opacity, opacity);
      else await page.waitForFunction(values => window.sceneProof.read().opacity.every(
        (value, index) => value === values[index]), opacity);
    };
    const waitForBlend = () => page.waitForFunction(() => window.sceneProof.read().opacity.some(
      value => value > 0 && value < 1));

    await observeScene(page);
    const initial = await readScene();
    assert.deepEqual(initial.opacity, workLight);
    assert.ok(initial.geometry.every(rect => rect.width > 0 && rect.height > 0));
    const [frame, ...objects] = initial.geometry;
    for (const object of objects) {
      assert.ok(object.x >= frame.x && object.x + object.width <= frame.x + frame.width &&
        object.y >= frame.y && object.y + object.height <= frame.y + frame.height,
      'The lamp and props must be fully in view');
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(await group.isVisible(), false);
    assert.ok((await fits(trigger)).y < frame.y);
    await capture('initial');

    if (keyboard) {
      await page.keyboard.press('Tab');
      assert.ok(await trigger.evaluate(button => button === document.activeElement &&
        button.matches(':focus-visible') && parseFloat(getComputedStyle(button).outlineWidth) >= 2));
      await page.keyboard.press('Space');
      await page.keyboard.press('Tab');
      assert.ok(await work.evaluate(button => button === document.activeElement));
      await page.keyboard.press('Tab');
      assert.ok(await evening.evaluate(button => button === document.activeElement));
      await page.keyboard.press('Shift+Tab');
      assert.ok(await work.evaluate(button => button === document.activeElement));
      await page.keyboard.press('Tab');
      assert.ok(await evening.evaluate(button => button === document.activeElement));
    } else {
      await trigger.tap();
    }
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    await assertMode(work, evening, 'Рабочий свет');
    await fits(work);
    assert.ok((await fits(evening)).y < frame.y);
    assert.deepEqual((await readScene()).geometry, initial.geometry);
    await capture('choices');
    if (monochrome) await capture('mono-work', grayscale);

    if (keyboard) await page.keyboard.press('Enter');
    else await evening.tap();
    await expectLight(eveningLight);
    await assertMode(evening, work, 'Вечерний свет');
    await capture('evening');
    if (monochrome) await capture('mono-evening', grayscale);
    const ax = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    assert.deepEqual(ax.violations.map(({ id }) => id), []);

    const pick = choice => keyboard ? choice.press('Enter') : choice.tap();
    await pick(work);
    await expectLight(workLight);
    await assertMode(work, evening, 'Рабочий свет');
    await pick(evening);
    if (!reduced) await waitForBlend();
    await pick(work);
    await expectLight(workLight);
    await assertMode(work, evening, 'Рабочий свет');
    if (keyboard) {
      await page.keyboard.press('Escape');
      assert.ok(await trigger.evaluate(button => button === document.activeElement));
    } else {
      await trigger.tap();
    }
    assert.equal(await group.isVisible(), false);
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await capture('restored');

    const frames = await page.evaluate(() => window.sceneProof.frames);
    for (const sample of frames) assert.deepEqual(sample.geometry, initial.geometry);
    const blendedFrames = frames.filter(({ opacity }) => opacity.some(value => value > 0 && value < 1));
    assert.equal(initial.duration.every(value => value === '0s'), reduced);
    if (reduced) assert.equal(blendedFrames.length, 0);
    else assert.ok(blendedFrames.length >= 2, 'The opacity transition must be observable');
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    await context.tracing.stop();
    return {
      viewport, width, height, status: 'PASS',
      reduced_motion: { emulated: reduced, opacity_duration: initial.duration },
      journey: {
        input: keyboard ? 'keyboard' : 'touch',
        ...(keyboard && {
          keyboard: { visible_focus: true, reverse_tab: true, escape_restored_focus: true },
        }),
        motion: { stable_geometry_frames: frames.length, blended_frames: blendedFrames.length },
        states: ['work', 'evening', 'work', 'evening→work'],
      },
      axe_violations: ax.violations.length,
    };
  } catch (error) {
    await context.tracing.stop({ path: trace });
    return { viewport, width, height, reduced_motion: { emulated: reduced }, status: 'FAIL',
      error: error.message, errors, failures, trace };
  } finally {
    await context.close();
  }
}

const { values } = parseArgs({ options: { 'brief-dir': { type: 'string' }, 'git-revision': { type: 'string' } } });
const brief = values['brief-dir'] ? await readReviewBrief(values['brief-dir']) : undefined;
const gitRevision = values['git-revision'];
assert.ok(!gitRevision || (brief && /^[0-9a-f]{40}$/.test(gitRevision)),
  '--git-revision requires a full Git SHA and --brief-dir');
const builds = join(workspace, '.studio', 'builds');
await mkdir(builds, { recursive: true });
const output = await mkdtemp(join(builds, 'sumerki-b-'));
const build = join(output, 'site');
await cp(source, build, { recursive: true });
const snapshot = await readBuild(build);
const buildHash = snapshotDigest(snapshot);
const proof = gitRevision && await proveBuild({ workspace, source, revision: gitRevision, buildHash });
const files = Array.from(snapshot, ([path, bytes]) => ({
  path, sha256: createHash('sha256').update(bytes).digest('hex'),
}));
const report = {
  project: 'Сумерки — Страница о свете',
  stage: 'local-candidate',
  build_path: build,
  build_sha256: buildHash,
  ...(gitRevision && { git_sha: gitRevision, build_proof: proof }),
  qa_status: 'FAIL',
  checks: [],
  screenshots: {},
};
const preview = await startPreview(build, 0, snapshot);
try {
  const browser = await chromium.launch();
  try {
    for (const viewport of viewports) {
      for (const reduced of [false, true]) {
        report.checks.push(await runJourney(browser, preview.url, output, report, viewport, reduced));
      }
    }
    if (gitRevision && report.checks.every(check => check.status === 'PASS')) {
      report.review_coverage = await captureReviewCoverage(browser, { ...report, preview_url: preview.url }, output);
    }
  } finally {
    await browser.close();
  }
  assert.equal(await buildDigest(build), report.build_sha256);
  if (report.checks.every(check => check.status === 'PASS')) {
    const root = await resolveReviewSourcesRoot(workspace);
    // The Studio manifest indexes reduced-motion and keyboard proof by viewport.
    const finalChecks = viewports.map(([viewport]) => {
      const [normal, reduced] = report.checks.filter(check => check.viewport === viewport);
      return { ...normal, reduced_motion: {
        ...reduced.reduced_motion,
        reduced_geometry_frames: reduced.journey.motion.stable_geometry_frames,
        reduced_blended_frames: reduced.journey.motion.blended_frames,
      } };
    });
    const published = await publishReviewSnapshot(root, output, build, files, {
      ...report, qa_status: 'PASS', checks: finalChecks, browser_runs: report.checks,
    }, undefined, { brief });
    report.review_snapshot = published;
    report.qa_status = 'PASS';
  }
} finally {
  await preview.close();
  const path = join(output, 'qa.json');
  await writeFile(path, JSON.stringify(report, null, 2) + '\n');
  console.log(`${report.qa_status} ${report.build_sha256}\n${path}`);
}
assert.equal(report.qa_status, 'PASS');
