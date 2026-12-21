import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { checkDashboard } from '../examples/dashboard/qa.mjs';
import { checkLanding, inspectLandingImages } from '../examples/landing/qa.mjs';
import { checkTechnology, measureInlineScripts, measureTechnology } from '../examples/technology/qa.mjs';
import { buildDigest, readBuild, snapshotDigest, startPreview } from './preview.mjs';
import { measureMotion } from './reduced-motion.mjs';
import { inspectJourneys, inspectMotionScenes, parseJourneySpec, parseMotionSpec } from './motion-scenes.mjs';
import { inspectConceptPreviews } from './concept-preview.mjs';
import { proveBuild, readCommittedFile } from './build-provenance.mjs';
import { captureReviewCoverage, reviewViewports } from './review-coverage.mjs';
import { parseConceptSpec } from './concept-spec.mjs';
import { prepareReviewInput, publishReviewSnapshot, publishVisualPackage,
  readReviewBrief, readVisualPackage, resolveReviewSourcesRoot } from './review-snapshot.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const viewports = reviewViewports;
const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export { buildDigest, snapshotDigest } from './preview.mjs';

const scenarios = {
  landing: { primary: '#primary-cta', journey: checkLanding, inspectImages: inspectLandingImages, projectScene: 'house-on-slope' },
  dashboard: { fixture: 'dashboard', primary: '.project', journey: checkDashboard },
  technology: { fixture: 'technology', primary: '.layer-choice', journey: checkTechnology, measure: measureTechnology },
};

async function loadPage(page, url) {
  const response = await page.goto(url);
  assert.equal(response?.status(), 200);
  await page.locator('h1').waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function checkLandingAssets(page, result, check, capture, { inspectImages, projectScene }) {
  const imageResponses = new Map();
  page.on('response', response => {
    if (response.request().resourceType() === 'image') {
      imageResponses.set(response.url(), response);
    }
  });
  await loadPage(page, result.preview_url);
  const expected = result.required_assets
    .filter(asset => !asset.viewport || asset.viewport === check.viewport)
    .map(({ viewport, ...asset }) => asset);
  const captureAll = expected.length > 0;
  const captureImage = check.viewport !== 'narrow' || captureAll ? capture : undefined;
  check.images = await inspectImages(page, captureImage, captureAll);
  for (const image of check.images) {
    const response = imageResponses.get(image.source);
    if (response) image.http_status = response.status();
    if (image.loaded && response?.ok() && captureAll) image.sha256 = sha256(await response.body());
  }
  const matched = [];
  const unmatched = [];
  for (const asset of expected) {
    const candidates = check.images.filter(image => image.screenshot && (!asset.scene || image.scene === asset.scene));
    const image = asset.scene
      ? candidates.length === 1 && candidates[0]
      : candidates.find(image => image.sha256 === asset.sha256);
    if (image && image.sha256 === asset.sha256 && (asset.scene !== projectScene || image.isProjectImage)) {
      matched.push({ ...asset, source: image.source, alt: image.alt, screenshot: image.screenshot });
    } else {
      unmatched.push(asset.path);
    }
  }
  check.asset_coverage = { expected, matched };
  const missing = check.images.find(image => !image.loaded);
  assert.ok(!missing, `Landing image must load: ${missing?.source}`);
  assert.ok(check.images.some(image => image.isProjectImage && image.rendered), 'Project image must be visible');
  assert.deepEqual(unmatched, [], 'Required package files were not rendered');
}

async function inspectViewport(browser, result, name, width, height, outputDirectory, scenario, staticView, startup) {
  const unexpected = [];
  const formRequests = [];
  const pageErrors = [];
  const contexts = [];
  const openPage = async () => {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    contexts.push(context);
    if (staticView) {
      await context.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
        };
      });
    }
    await context.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin !== result.preview_url) {
        unexpected.push(request.url());
        return route.abort();
      }
      if (scenario.inspectImages && !['GET', 'HEAD'].includes(request.method())) {
        formRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => pageErrors.push(error.message));
    return page;
  };
  const capturePage = async (page, key, frame) => {
    const screenshot = join(outputDirectory, `${key}.png`);
    if (frame) await writeFile(screenshot, frame);
    else await page.screenshot({ path: screenshot, animations: 'disabled' });
    result.screenshots[key] = screenshot;
    return screenshot;
  };
  const check = { viewport: name, width, height, status: 'FAIL' };

  try {
    const page = await openPage();
    const capture = key => capturePage(page, key);
    const recordScript = request => {
      const url = new URL(request.url());
      if (request.resourceType() === 'script' && url.origin === result.preview_url) {
        startup.files.add(decodeURIComponent(url.pathname.slice(1)));
      }
    };
    if (startup) page.on('request', recordScript);
    await loadPage(page, result.preview_url);
    const measureLayout = () => page.evaluate(() => {
      const pageWidth = document.documentElement.scrollWidth;
      const viewport = window.innerWidth;
      return { pageWidth, viewport, horizontal_overflow: pageWidth > viewport,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
    });
    check.layout = await measureLayout();
    assert.ok(!check.layout.horizontal_overflow, 'Page must not overflow horizontally');
    assert.equal(check.layout.reduced, true, 'Browser must use reduced-motion preference');
    const primary = page.locator(scenario.primary).first();
    const motion = await measureMotion(primary);
    assert.equal(motion.active_animations, 0, 'Reduced motion must suppress movement on the primary control');
    check.reduced_motion = {
      browser_verified: true,
      selector: scenario.primary,
      preference: 'reduce',
      ...motion,
    };
    if (scenario.fixture !== 'technology') await capture(name);
    check.axe = [];
    check.axe_runs = [];
    const audit = async (state = 'initial') => {
      const layout = state === 'initial' ? check.layout : await measureLayout();
      const report = await new AxeBuilder({ page }).withTags(axeTags).analyze();
      const contrast = ['violations', 'incomplete', 'passes', 'inapplicable'].find(outcome =>
        report[outcome].some(rule => rule.id === 'color-contrast'));
      const manualContrast = report.incomplete.find(rule => rule.id === 'color-contrast');
      check.axe_runs.push({
        state,
        layout,
        tags: axeTags,
        color_contrast: contrast ?? 'not_run',
        ...(manualContrast && {
          color_contrast_review: manualContrast.nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
        }),
      });
      check.axe.push(...report.violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(node => node.target) })));
      assert.equal(layout.horizontal_overflow, false, `Page must not overflow horizontally in ${state}`);
      assert.deepEqual(check.axe, [], `Accessibility violations in ${state}`);
    };
    await audit();
    const shouldCapture = scenario.fixture === 'technology' || scenario.fixture === 'dashboard'
      ? name !== 'narrow' : name === 'mobile';
    const details = await scenario.journey(page, shouldCapture ? capture : undefined, {
      name, staticView, audit,
      finishStartup: async () => {
        page.off('request', recordScript);
        startup.inlineBytes ??= await measureInlineScripts(page, startup.html);
      },
    });
    if (details) check.journey = details;
    const hoverPage = await openPage();
    await loadPage(hoverPage, result.preview_url);
    const hoverTarget = hoverPage.locator(scenario.primary).first();
    await hoverTarget.hover();
    const hoverMotion = await measureMotion(hoverTarget);
    check.reduced_motion.hovered_control = hoverMotion;
    assert.equal(hoverMotion.active_animations, 0, 'Reduced motion must suppress movement on hover');
    if (scenario.inspectImages) {
      const gallery = await openPage();
      const captureImage = (key, frame) => capturePage(gallery, `${name}_${key}`, frame);
      await checkLandingAssets(gallery, result, check, captureImage, scenario);
    }
    assert.deepEqual(formRequests, [], 'Unexpected requests from the demo form');
    assert.deepEqual(pageErrors, [], 'Unexpected browser errors');
    assert.deepEqual(unexpected, [], 'Unexpected external requests');
    check.status = 'PASS';
  } catch (error) {
    check.error = error.message;
  } finally {
    result.checks.push(check);
    await Promise.all(contexts.map(context => context.close()));
  }
}

export async function runQa(values, workspace = root) {
  const externalBuild = values.build !== undefined || values['build-source'] !== undefined;
  const hasMotionSpec = values['motion-spec'] !== undefined;
  const hasJourneySpec = values['journey-spec'] !== undefined;
  const conceptPreview = values['concept-preview'] === true;
  assert.ok(!values['concept-spec'] || conceptPreview, '--concept-spec requires --concept-preview');
  assert.equal(Number(hasMotionSpec) + Number(hasJourneySpec) + Number(conceptPreview), Number(externalBuild),
    'For an external build choose one of --journey-spec, --motion-spec or --concept-preview');
  assert.ok(!conceptPreview || values.build, '--concept-preview requires --build');
  if (externalBuild && (values.fixture || values.dashboard)) {
    throw new Error('--build takes a project directory instead of --fixture or --dashboard');
  }
  if (conceptPreview && values['brief-dir']) throw new Error('Concept review takes neutral frames and keeps the approved brief separate');
  const brief = values['brief-dir'] ? await readReviewBrief(values['brief-dir']) : undefined;
  const gitRevision = values['git-revision'];
  assert.ok(gitRevision === undefined || (brief && /^[0-9a-f]{40}$/.test(gitRevision)),
    '--git-revision requires a full Git SHA and --brief-dir');
  assert.ok(!values['build-source'] || gitRevision, '--build-source requires --git-revision');
  assert.ok(!values['source-checkout'] || gitRevision, '--source-checkout requires --git-revision');
  const buildRecipe = values['build-recipe'] ?? (values['build-source'] ? 'vite' : 'static');
  assert.ok(['static', 'vite'].includes(buildRecipe) && (!values['build-recipe'] || (externalBuild && gitRevision)),
    '--build-recipe must be static or vite and applies to an external Git build');
  assert.ok(buildRecipe !== 'vite' || values['build-source'], 'Vite reproduction requires --build-source');
  assert.ok(!gitRevision || !values['break-action'], 'A deliberately broken build has no Git provenance');
  assert.ok(!values['assets-doc'] || (brief && !values['asset-manifest']),
    '--assets-doc requires --brief-dir and applies when no --asset-manifest is supplied');
  const assetsDoc = values['assets-doc'] ? await readFile(values['assets-doc']) : undefined;
  const conceptSpecBytes = values['concept-spec'] ? await readFile(values['concept-spec']) : undefined;
  const conceptSpec = conceptSpecBytes ? parseConceptSpec(conceptSpecBytes) : undefined;
  const motionSpecBytes = hasMotionSpec ? await readFile(values['motion-spec']) : undefined;
  const motionSpec = motionSpecBytes ? parseMotionSpec(motionSpecBytes) : undefined;
  const journeySpecBytes = hasJourneySpec ? await readFile(values['journey-spec']) : undefined;
  const journeySpec = journeySpecBytes ? parseJourneySpec(journeySpecBytes) : undefined;
  const selectedViewports = conceptPreview || (hasMotionSpec && !gitRevision) ?
    viewports.filter(([name]) => name === 'desktop' || name === 'mobile') : viewports;
  const scenario = externalBuild ? {} : scenarios[values.fixture ?? (values.dashboard ? 'dashboard' : 'landing')];
  if (!externalBuild && !Object.values(scenarios).includes(scenario)) throw new Error('Unknown fixture');
  if ((externalBuild || scenario.fixture) && values['break-action']) throw new Error('--break-action applies to the landing page');
  if (values['static-view'] && scenario.fixture !== 'technology') throw new Error('--static-view applies to B5');
  const assets = values.asset ?? [];
  if (assets.length && !scenario.inspectImages) throw new Error('--asset applies to the landing page');
  if (values['asset-manifest'] && (!scenario.inspectImages || assets.length)) {
    throw new Error('--asset-manifest applies to the landing page and replaces --asset');
  }
  const visualPackage = values['asset-manifest'] ? await readVisualPackage(values['asset-manifest']) : undefined;
  const visualCardId = visualPackage?.receipt.visual_card_id;
  if (values['visual-card-id'] !== undefined && values['visual-card-id'] !== visualCardId) {
    throw new Error('--visual-card-id requires a matching published --asset-manifest');
  }
  const requiredAssets = visualPackage?.receipt.assets.map(({ path, sha256, scene, viewport }) => ({
    path, sha256, scene, ...(viewport && { viewport }),
  })) ?? await Promise.all(assets.map(async value => {
    const scoped = /^(desktop|tablet|mobile|narrow)=(.+)$/.exec(value);
    const path = scoped?.[2] ?? value;
    return { path, ...(scoped && { viewport: scoped[1] }), sha256: sha256(await readFile(path)) };
  }));
  if (visualCardId) {
    const names = viewports.map(([name]) => name);
    assert.ok(requiredAssets.every(({ viewport }) => !viewport || names.includes(viewport)),
      'Package contains an unknown viewport');
    for (const name of names) {
      const scenes = requiredAssets.filter(asset => !asset.viewport || asset.viewport === name).map(asset => asset.scene);
      assert.ok(scenes.length && scenes.length === new Set(scenes).size,
        `Package must define distinct scenes for ${name}`);
    }
  }
  const reviewPaths = values['review-source'] ?? [];
  const reviewRoot = await resolveReviewSourcesRoot(workspace, values['review-sources-root']);
  const label = (values.label ?? 'local').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 70) || 'local';
  const builds = join(workspace, '.studio', 'builds');
  await mkdir(builds, { recursive: true });
  const output = await mkdtemp(join(builds, `${label}-`));
  const build = join(output, 'site');
  const example = join(workspace, 'examples', scenario.fixture ?? 'landing');
  let source = externalBuild ? values.build : scenario.fixture ? example : join(example, 'site');
  const sourceCheckout = values['source-checkout'] ?? workspace;
  const vite = Boolean(scenario.fixture || buildRecipe === 'vite');
  const gitBuild = Boolean(gitRevision && (scenario.fixture || !source));
  let proof;
  if (gitBuild) {
    proof = await proveBuild({ workspace: sourceCheckout, source: values['build-source'] ?? source, revision: gitRevision,
      vite, destination: build });
    if (externalBuild) source = build;
  }
  const input = reviewPaths.length ? join(output, 'input') : source;
  const reviewFiles = reviewPaths.length ? await prepareReviewInput(source, input, reviewPaths) : [];
  if (!gitBuild && scenario.fixture) {
    const { build: bundle } = await import('vite');
    await bundle({ root: input, base: './', build: { outDir: build, emptyOutDir: false } });
  } else if (!gitBuild) {
    await cp(input, build, { recursive: true });
  }
  if (values['break-action']) {
    const index = join(build, 'index.html');
    const html = await readFile(index, 'utf8');
    await writeFile(index, html.replace('<html ', '<html data-qa-broken-action="true" '));
  }

  const snapshot = await readBuild(build);
  const buildHash = snapshotDigest(snapshot);
  if (gitRevision && !proof) proof = await proveBuild({
    workspace: sourceCheckout, source: values['build-source'] ?? source, revision: gitRevision, buildHash, vite,
  });
  if (proof) assert.equal(buildHash, proof.build_sha256, 'Git build changed before QA');
  if (proof && !externalBuild) {
    for (const entry of reviewFiles) {
      const path = proof.source_path === '.' ? entry.path : `${proof.source_path}/${entry.path}`;
      assert.equal(sha256(await readCommittedFile(proof, path)), entry.sha256, `Review source differs from Git: ${path}`);
    }
  }
  const result = {
    qa_status: 'FAIL',
    build_path: build,
    build_sha256: buildHash,
    ...(gitRevision && { git_sha: gitRevision, build_proof: proof }),
    qa_report: join(output, 'qa.json'),
    required_assets: requiredAssets,
    screenshots: {},
    checks: [],
  };
  let preview;
  let browser;
  const startup = scenario.measure && { files: new Set(), html: snapshot.get('index.html').toString('utf8') };
  try {
    preview = await startPreview(build, 0, snapshot);
    result.preview_url = preview.url;
    browser = await chromium.launch({
      headless: true,
      ...(process.env.STUDIO_CHROMIUM_PATH ? { executablePath: process.env.STUDIO_CHROMIUM_PATH } : {}),
    });
    if (conceptPreview) {
      result.stage = 'concept-preview';
      await inspectConceptPreviews(browser, result, output, selectedViewports, conceptSpec);
    } else if (motionSpec) {
      await inspectMotionScenes(browser, result, output, motionSpec, selectedViewports);
    } else if (journeySpec) {
      await inspectJourneys(browser, result, output, journeySpec, selectedViewports);
    } else {
      for (const [name, width, height] of selectedViewports) {
        await inspectViewport(browser, result, name, width, height, output, scenario, values['static-view'], startup);
      }
    }
    if (scenario.measure) result.performance = scenario.measure(snapshot, startup.files, startup.inlineBytes);
    if (gitRevision && result.checks.every(check => check.status === 'PASS')) {
      result.review_coverage = await captureReviewCoverage(browser, result, output);
    }
  } catch (error) {
    result.error = error.message;
  } finally {
    await browser?.close();
    await preview?.close();
  }
  if (visualCardId) {
    result.package_check = {
      visual_card_id: visualCardId,
      build_sha256: result.build_sha256,
      viewports: Object.fromEntries(result.checks.map(check => [
        check.viewport, check.asset_coverage ?? { expected: [], matched: [] },
      ])),
    };
  }
  if (!result.error && result.checks.length === selectedViewports.length &&
      result.checks.every(check => check.status === 'PASS')) {
    try {
      assert.equal(await buildDigest(build), result.build_sha256, 'Build changed during browser QA');
      result.qa_status = 'PASS';
      result.review_snapshot = await publishReviewSnapshot(reviewRoot, output, input, reviewFiles, result, visualPackage,
        { brief, motionSpec: motionSpecBytes, journeySpec: journeySpecBytes, conceptSpec: conceptSpecBytes, assetsDoc });
    } catch (error) {
      result.qa_status = 'FAIL';
      result.error = error.message;
    }
  }
  const json = JSON.stringify(result, null, 2) + '\n';
  await writeFile(result.qa_report, json);
  return result;
}

export function summarizeQa(result) {
  const { qa_status, build_path, build_sha256, git_sha, stage, qa_report, review_snapshot, error, checks } = result;
  return {
    qa_status, build_path, build_sha256, git_sha, stage, qa_report,
    ...(review_snapshot && { review_snapshot: {
      manifest_path: review_snapshot.manifest_path,
      qa_report_path: review_snapshot.qa_report_path,
    } }),
    ...(error && { error }),
    ...(qa_status === 'FAIL' && { failed_viewports: checks.filter(check => check.status === 'FAIL').map(check => check.viewport) }),
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      label: { type: 'string', default: 'local' },
      'break-action': { type: 'boolean' },
      dashboard: { type: 'boolean' },
      fixture: { type: 'string' },
      'static-view': { type: 'boolean' },
      asset: { type: 'string', multiple: true },
      'asset-manifest': { type: 'string' },
      'publish-package': { type: 'string' },
      'visual-card-id': { type: 'string' },
      'review-source': { type: 'string', multiple: true },
      'review-sources-root': { type: 'string' },
      build: { type: 'string' },
      'motion-spec': { type: 'string' },
      'journey-spec': { type: 'string' },
      'concept-preview': { type: 'boolean' },
      'concept-spec': { type: 'string' },
      'brief-dir': { type: 'string' },
      'git-revision': { type: 'string' },
      'build-source': { type: 'string' },
      'source-checkout': { type: 'string' },
      'build-recipe': { type: 'string' },
      'assets-doc': { type: 'string' },
      summary: { type: 'boolean' },
    },
  });
  if (values['publish-package']) {
    if (['build', 'motion-spec', 'journey-spec', 'concept-preview', 'concept-spec', 'brief-dir', 'git-revision',
      'build-source', 'source-checkout', 'build-recipe', 'assets-doc']
      .some(key => values[key] !== undefined)) {
      throw new Error('--publish-package is a separate operation');
    }
    const reviewRoot = await resolveReviewSourcesRoot(root, values['review-sources-root']);
    const review = await publishVisualPackage(reviewRoot, await readVisualPackage(values['publish-package']));
    process.stdout.write(JSON.stringify(review, null, 2) + '\n');
    return;
  }
  const result = await runQa(values);
  process.stdout.write(JSON.stringify(values.summary ? summarizeQa(result) : result, null, 2) + '\n');
  if (result.qa_status === 'FAIL') process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
