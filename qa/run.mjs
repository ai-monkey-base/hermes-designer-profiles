import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { checkDashboard } from '../examples/dashboard/qa.mjs';
import { checkLanding } from '../examples/landing/qa.mjs';
import { checkTechnology, measureTechnology } from '../examples/technology/qa.mjs';
import { buildFiles, startPreview } from './preview.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const viewports = [
  ['desktop', 1440, 900],
  ['tablet', 834, 1112],
  ['mobile', 390, 844],
  ['narrow', 320, 740],
];
const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function buildDigest(directory) {
  const files = await buildFiles(directory);
  const entries = await Promise.all(files.map(async file => [
    file,
    sha256(await readFile(join(directory, file))),
  ]));
  return sha256(JSON.stringify(entries));
}

const scenarios = {
  landing: { primary: '#primary-cta', journey: checkLanding },
  dashboard: { fixture: 'dashboard', primary: '.project', journey: checkDashboard },
  technology: { fixture: 'technology', primary: '.layer-choice', journey: checkTechnology, measure: measureTechnology },
};

async function inspectViewport(browser, result, name, width, height, outputDirectory, scenario, staticView) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  if (staticView) {
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
      };
    });
  }
  const unexpected = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === result.preview_url) return route.continue();
    unexpected.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  const capture = async key => {
    const screenshot = join(outputDirectory, `${key}.png`);
    await page.screenshot({ path: screenshot, animations: 'disabled' });
    result.screenshots[key] = screenshot;
  };
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const check = { viewport: name, width, height, status: 'FAIL' };

  try {
    const response = await page.goto(result.preview_url);
    assert.equal(response?.status(), 200);
    await page.locator('h1').waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (!scenario.fixture) {
      const imageReady = await page.locator('.project img').evaluate(image => image.complete && image.naturalWidth > 0);
      assert.ok(imageReady, 'Project image must load');
    }
    if (name !== 'narrow' && scenario.fixture !== 'technology') await capture(name);
    const layout = await page.evaluate(selector => ({
      pageWidth: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      transition: getComputedStyle(document.querySelector(selector)).transitionDuration,
    }), scenario.primary);
    assert.ok(layout.pageWidth <= layout.viewport, 'Page must not overflow horizontally');
    assert.equal(layout.reduced, true, 'Browser must use reduced-motion preference');
    assert.equal(layout.transition, '0s', 'Reduced motion must suppress UI transitions');
    check.axe = [];
    const audit = async () => {
      const { violations } = await new AxeBuilder({ page }).withTags(axeTags).analyze();
      check.axe.push(...violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(node => node.target) })));
      assert.deepEqual(check.axe, [], 'Accessibility violations');
    };
    await audit();
    const shouldCapture = scenario.fixture === 'technology' ? name !== 'narrow' : name === 'mobile';
    const details = await scenario.journey(page, shouldCapture ? capture : undefined, { name, staticView, audit });
    if (details) check.journey = details;
    assert.deepEqual(pageErrors, [], 'Unexpected browser errors');
    assert.deepEqual(unexpected, [], 'Unexpected external requests');
    check.status = 'PASS';
  } catch (error) {
    check.error = error.message;
  } finally {
    result.checks.push(check);
    await context.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      label: { type: 'string', default: 'local' },
      'break-action': { type: 'boolean' },
      dashboard: { type: 'boolean' },
      fixture: { type: 'string' },
      'static-view': { type: 'boolean' },
    },
  });
  const scenario = scenarios[values.fixture ?? (values.dashboard ? 'dashboard' : 'landing')];
  if (!Object.values(scenarios).includes(scenario)) throw new Error('Unknown fixture');
  if (scenario.fixture && values['break-action']) throw new Error('--break-action applies to the landing page');
  if (values['static-view'] && scenario.fixture !== 'technology') throw new Error('--static-view applies to B5');
  const label = values.label.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 70) || 'local';
  const builds = join(root, '.studio', 'builds');
  await mkdir(builds, { recursive: true });
  const output = await mkdtemp(join(builds, `${label}-`));
  const build = join(output, 'site');
  const example = join(root, 'examples', scenario.fixture ?? 'landing');
  if (scenario.fixture) {
    const { build: bundle } = await import('vite');
    await bundle({ root: example, base: './', build: { outDir: build, emptyOutDir: false } });
  } else {
    await cp(join(example, 'site'), build, { recursive: true });
  }
  if (values['break-action']) {
    const index = join(build, 'index.html');
    const html = await readFile(index, 'utf8');
    await writeFile(index, html.replace('<html ', '<html data-qa-broken-action="true" '));
  }

  const result = {
    qa_status: 'FAIL',
    build_path: build,
    build_sha256: await buildDigest(build),
    qa_report: join(output, 'qa.json'),
    screenshots: {},
    checks: [],
  };
  let preview;
  let browser;
  try {
    if (scenario.measure) result.performance = await scenario.measure(build);
    preview = await startPreview(build);
    result.preview_url = preview.url;
    browser = await chromium.launch({
      headless: true,
      ...(process.env.STUDIO_CHROMIUM_PATH ? { executablePath: process.env.STUDIO_CHROMIUM_PATH } : {}),
    });
    for (const [name, width, height] of viewports) {
      await inspectViewport(browser, result, name, width, height, output, scenario, values['static-view']);
    }
    result.qa_status = result.checks.every(check => check.status === 'PASS') ? 'PASS' : 'FAIL';
  } catch (error) {
    result.error = error.message;
  } finally {
    await browser?.close();
    await preview?.close();
  }
  const json = JSON.stringify(result, null, 2) + '\n';
  await writeFile(result.qa_report, json);
  process.stdout.write(json);
  if (result.qa_status === 'FAIL') process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
