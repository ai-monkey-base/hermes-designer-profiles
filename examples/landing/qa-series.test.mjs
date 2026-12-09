import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, appendFile, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runQa } from '../../qa/run.mjs';

const drawing = color => `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="32"><rect width="40" height="32" fill="${color}"/></svg>`;

async function landingCopy(t) {
  const workspace = await mkdtemp(join(tmpdir(), 'studio-b1-series-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const site = join(workspace, 'examples', 'landing', 'site');
  await cp(fileURLToPath(new URL('./site/', import.meta.url)), site, { recursive: true });
  return { workspace, site };
}

test('B1 proves package coverage and keeps initial evidence separate from interactions', async t => {
  const { workspace, site } = await landingCopy(t);
  const reference = join(workspace, 'package');
  await mkdir(reference);
  const deck = join(site, 'assets', 'deck.svg');
  const bridge = join(site, 'assets', 'bridge.svg');
  const expectedBridge = join(reference, 'bridge.svg');
  const expectedDeck = join(reference, 'deck.svg');
  const expectedHouse = join(reference, 'field-house.jpg');
  await writeFile(bridge, drawing('olive'));
  await cp(bridge, expectedBridge);
  await cp(join(site, 'assets', 'field-house.jpg'), expectedHouse);
  await writeFile(expectedDeck, drawing('steelblue'));
  await cp(expectedDeck, deck);
  const packageNotes = join(reference, 'ASSETS.md');
  await writeFile(packageNotes, '# Утверждённая серия\n');
  const publishedFile = async path => ({ path, sha256: createHash('sha256').update(await readFile(path)).digest('hex') });
  const [house, bridgeAsset, deckAsset] = await Promise.all([expectedHouse, expectedBridge, expectedDeck].map(publishedFile));
  const published = [
    { ...house, scene: 'house-on-slope' }, { ...bridgeAsset, scene: 'bridge' }, { ...deckAsset, scene: 'deck' },
  ];
  const packageReceipt = join(reference, 'receipt.json');
  const manifest = await publishedFile(packageNotes);
  const writeReceipt = async (path, assets) => writeFile(path, JSON.stringify({
    visual_card_id: 't_series', manifest, assets,
  }));
  await writeReceipt(packageReceipt, published);

  const index = join(site, 'index.html');
  const original = await readFile(index, 'utf8');
  const contact = '<section id="contact"';
  assert.ok(original.includes(contact));
  await writeFile(index, original.replace(contact, `
    <section aria-labelledby="qa-series-title" style="margin-top: 100vh">
      <h2 id="qa-series-title">Иллюстрации для проверки</h2>
      <figure><img src="./assets/bridge.svg" data-scene="bridge" alt="Мост"><figcaption>Мост</figcaption></figure>
      <figure class="qa-deck"><img src="./assets/deck.svg" data-scene="deck" alt="Настил" loading="lazy" style="visibility: visible !important"><figcaption>Настил</figcaption></figure>
    </section>
    ${contact}`));

  const options = { 'visual-card-id': 't_series', 'asset-manifest': packageReceipt };
  await assert.rejects(runQa({ 'visual-card-id': 't_series' }, workspace), /requires a matching published --asset-manifest/);
  const partialReceipt = join(reference, 'partial.json');
  await writeReceipt(partialReceipt, [{ ...deckAsset, scene: 'deck', viewport: 'desktop' }]);
  await assert.rejects(runQa({ ...options, 'asset-manifest': partialReceipt }, workspace), /distinct scenes for tablet/);

  const reviewRoot = join(workspace, 'review-sources');
  const studioHome = join(workspace, 'studio-home');
  const roleHome = join(studioHome, 'profiles', 'frontend-engineer');
  await mkdir(roleHome, { recursive: true });
  await writeFile(join(studioHome, 'studio-review-sources.path'), reviewRoot + '\n');
  const originalHome = process.env.HERMES_HOME;
  const originalRoot = process.env.STUDIO_REVIEW_SOURCES;
  process.env.HERMES_HOME = roleHome;
  delete process.env.STUDIO_REVIEW_SOURCES;
  t.after(() => {
    if (originalHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = originalHome;
    if (originalRoot === undefined) delete process.env.STUDIO_REVIEW_SOURCES;
    else process.env.STUDIO_REVIEW_SOURCES = originalRoot;
  });
  await assert.rejects(runQa({ ...options, 'review-source': ['../index.html'] }, workspace), /Invalid --review-source/);
  const complete = await runQa({
    ...options,
    'review-source': ['index.html', 'style.css'],
  }, workspace);
  assert.equal(complete.qa_status, 'PASS', complete.error ?? JSON.stringify(complete.checks.filter(check => check.error)));
  assert.ok(complete.screenshots.narrow, 'Missing the initial B1 frame at 320px');
  assert.ok(complete.screenshots.narrow_image_2);
  assert.notDeepEqual(await readFile(complete.screenshots.narrow), await readFile(complete.screenshots.narrow_image_2));
  const snapshot = complete.review_snapshot;
  assert.ok(snapshot, 'Successful QA must publish the requested source snapshot');
  assert.ok(snapshot.path.startsWith(await realpath(reviewRoot) + '/'));
  const review = JSON.parse(await readFile(snapshot.manifest_path, 'utf8'));
  assert.equal(review.build_sha256, complete.build_sha256);
  assert.equal(review.qa_report_path, join(snapshot.path, 'qa.json'));
  const sharedReport = await readFile(review.qa_report_path);
  assert.deepEqual(sharedReport, await readFile(complete.qa_report));
  assert.equal(review.qa_report_sha256, createHash('sha256').update(sharedReport).digest('hex'));
  assert.deepEqual(await readFile(review.screenshots.narrow), await readFile(complete.screenshots.narrow));
  assert.deepEqual(await readFile(review.package_manifest_path), await readFile(packageNotes));
  assert.equal(review.package_manifest_sha256, manifest.sha256);
  assert.deepEqual(review.files.map(file => file.path), ['index.html', 'style.css']);
  const sourceCss = await readFile(join(site, 'style.css'));
  assert.deepEqual(await readFile(join(snapshot.path, 'style.css')), sourceCss);
  assert.equal(review.reduced_motion.mobile.transition_duration, '0s');
  assert.equal(review.reduced_motion.mobile.animation_name, 'none');
  assert.equal(review.reduced_motion.mobile.browser_verified, true);
  assert.ok(review.keyboard.mobile.tab_count > 0);
  assert.equal(review.keyboard.mobile.primary_focus, '#primary-cta');
  assert.equal(review.keyboard.mobile.focus_indicator_visible, true);
  assert.equal(review.keyboard.mobile.enter_target, '#contact');
  assert.equal(review.keyboard.mobile.focus_target, 'contact-title');
  const receipt = complete.package_check;
  assert.equal(receipt.visual_card_id, 't_series');
  assert.equal(receipt.build_sha256, complete.build_sha256);
  for (const viewport of ['desktop', 'tablet', 'mobile', 'narrow']) {
    const check = complete.checks.find(item => item.viewport === viewport);
    assert.equal(check.layout.horizontal_overflow, false);
    assert.ok(['passes', 'incomplete'].includes(check.axe_runs[0].color_contrast));
    assert.equal(check.images.length, 3);
    const coverage = receipt.viewports[viewport];
    assert.deepEqual(coverage.expected, published);
    assert.deepEqual(coverage.matched.map(({ path, sha256, scene }) => ({ path, sha256, scene })), published);
    assert.match(coverage.matched[0].alt, /Низкий светлый дом/);
    for (const file of ['bridge.svg', 'deck.svg']) {
      const evidence = check.images.find(image => image.source.endsWith(`/${file}`));
      assert.ok(evidence?.screenshot, `Missing ${viewport} screenshot of ${file}`);
      await access(evidence.screenshot);
      assert.equal(coverage.matched.find(image => image.source === evidence.source)?.screenshot, evidence.screenshot);
    }
  }

  const series = await readFile(index, 'utf8');
  await writeFile(expectedDeck, drawing('maroon'));
  await cp(expectedDeck, deck);
  await assert.rejects(runQa(options, workspace), /Published package file changed.*deck\.svg/);
  await writeFile(expectedDeck, drawing('steelblue'));
  await cp(expectedDeck, deck);
  await writeFile(index, series.replace('data-scene="deck"', 'data-scene="extra"'));
  const wrongScene = await runQa(options, workspace);
  assert.equal(wrongScene.qa_status, 'FAIL');
  assert.ok(wrongScene.checks.every(check => check.error?.includes(expectedDeck)));

  const wrongLocation = series
    .replace('./assets/field-house.jpg" data-scene="house-on-slope"', './assets/bridge.svg" data-scene="replacement"')
    .replace(contact, `<img src="./assets/field-house.jpg" data-scene="house-on-slope" width="80" height="54" alt="Вспомогательный кадр">${contact}`);
  assert.notEqual(wrongLocation, series);
  await writeFile(index, wrongLocation);
  const relocated = await runQa(options, workspace);
  assert.equal(relocated.qa_status, 'FAIL');
  assert.ok(relocated.checks.every(check => check.error?.includes(expectedHouse)));

  await writeFile(index, series.replace(contact,
    `<img src="./assets/bridge.svg" data-scene="house-on-slope" width="80" height="54" alt="Второй кадр сцены">${contact}`));
  const duplicate = await runQa(options, workspace);
  assert.equal(duplicate.qa_status, 'FAIL');
  assert.ok(duplicate.checks.every(check => check.error?.includes(expectedHouse)));

  await writeFile(index, series.replace(contact, `<img src="./assets/missing-empty-alt.png" alt="">${contact}`));
  const zeroArea = await runQa({}, workspace);
  assert.equal(zeroArea.qa_status, 'FAIL');
  assert.equal(zeroArea.checks.length, 4);
  for (const check of zeroArea.checks) {
    assert.match(check.error, /Landing image must load: .*\/missing-empty-alt\.png/);
    const broken = check.images.find(image => image.source.endsWith('/missing-empty-alt.png'));
    assert.equal(broken.http_status, 404);
    assert.equal(broken.loaded, false);
  }
  await writeFile(index, series);

  await rm(deck);
  const missing = await runQa({}, workspace);
  assert.equal(missing.qa_status, 'FAIL');
  assert.equal(missing.checks.length, 4);
  for (const check of missing.checks) assert.match(check.error, /Landing image must load: .*\/deck\.svg/);

  await writeFile(deck, drawing('maroon'));
  const substituted = await runQa(options, workspace);
  assert.equal(substituted.qa_status, 'FAIL');
  for (const check of substituted.checks) {
    assert.match(check.error, /Required package files were not rendered[\s\S]*\/deck\.svg/);
  }
  await cp(expectedDeck, deck);

  const css = join(site, 'style.css');
  const baseCss = await readFile(css, 'utf8');
  await writeFile(css, `${baseCss}\n@media (max-width: 480px) { .qa-deck { opacity: 0; } }\n`);
  const transparent = await runQa(options, workspace);
  assert.deepEqual(transparent.checks.map(check => check.status), ['PASS', 'PASS', 'FAIL', 'FAIL']);
  const transparentDeck = transparent.checks[2].images.find(image => image.source.endsWith('/deck.svg'));
  assert.equal(transparentDeck.loaded, true);
  assert.ok(transparentDeck.sha256);
  assert.equal(transparentDeck.rendered, false);
  assert.equal(transparentDeck.screenshot, undefined);
  assert.deepEqual(transparent.package_check.viewports.mobile.matched.map(file => file.path), published.slice(0, -1).map(file => file.path));

  await writeFile(css, `${baseCss}
    @media (width <= 480px) { .qa-deck { filter: opacity(0); } }
    @media (width > 480px) {
      .qa-deck { position: relative; }
      .qa-deck::after { content: ''; position: absolute; inset: 0; background: purple; pointer-events: none; }
    }
  `);
  const missingPixels = await runQa(options, workspace);
  assert.equal(missingPixels.qa_status, 'FAIL');
  for (const check of missingPixels.checks) {
    assert.match(check.error, /Required package files were not rendered[\s\S]*\/deck\.svg/);
    const deckImage = check.images.find(image => image.source.endsWith('/deck.svg'));
    assert.equal(deckImage.loaded, true);
    assert.equal(deckImage.rendered, false);
    assert.equal(deckImage.screenshot, undefined);
  }

  const responsiveReceipt = join(reference, 'responsive.json');
  await writeReceipt(responsiveReceipt, [
    ...published.slice(0, -1), { ...published[2], viewport: 'desktop' }, { ...published[2], viewport: 'tablet' },
  ]);
  const responsiveOptions = { ...options, 'asset-manifest': responsiveReceipt };
  await writeFile(css, `${baseCss}\n@media (max-width: 480px) { .qa-deck { display: none; } }\n`);
  const hidden = await runQa(options, workspace);
  assert.equal(hidden.qa_status, 'FAIL');
  assert.deepEqual(hidden.checks.map(check => check.status), ['PASS', 'PASS', 'FAIL', 'FAIL']);
  const responsive = await runQa(responsiveOptions, workspace);
  assert.equal(responsive.qa_status, 'PASS', responsive.error ?? JSON.stringify(responsive.checks.filter(check => check.error)));
  assert.deepEqual(responsive.package_check.viewports.desktop.expected, published);
  assert.deepEqual(responsive.package_check.viewports.mobile.expected, published.slice(0, -1));

  await writeFile(css, baseCss);
  await writeFile(index, series.replace('</body>', `<script>
    if (!localStorage.getItem('mockFormSubmitted')) document.querySelector('.qa-deck img').src = './assets/bridge.svg';
    document.querySelector('.contact-form').addEventListener('submit', () => localStorage.setItem('mockFormSubmitted', 'true'));
  </script></body>`));
  const actionChangesPackage = await runQa(options, workspace);
  assert.equal(actionChangesPackage.qa_status, 'FAIL');
  for (const check of actionChangesPackage.checks) {
    assert.match(check.error, /Required package files were not rendered[\s\S]*\/deck\.svg/);
  }

  await writeFile(css, `${baseCss}\n@media (360px <= width <= 480px) { #primary-cta { visibility: hidden; } }\n`);
  await writeFile(index, series.replace('</body>', `<script>
    addEventListener('scroll', () => {
      if (scrollY > 0) document.querySelector('#primary-cta').style.visibility = 'visible';
    });
  </script></body>`));
  const scrollRevealsAction = await runQa(options, workspace);
  assert.equal(scrollRevealsAction.qa_status, 'FAIL');
  assert.deepEqual(scrollRevealsAction.checks.map(check => check.status), ['PASS', 'PASS', 'FAIL', 'PASS']);
  assert.match(scrollRevealsAction.checks[2].error, /Primary action must be visible on initial load/);
  await access(scrollRevealsAction.screenshots.mobile);
});

test('B1 rejects invisible keyboard focus and accepts a zero-duration animation', async t => {
  const { workspace, site } = await landingCopy(t);
  const css = join(site, 'style.css');
  const baseCss = await readFile(css, 'utf8');
  await writeFile(css, `${baseCss}
    #primary-cta:focus { outline: 0 solid transparent !important; box-shadow: none !important; }
    #primary-cta:focus::after { content: ''; position: absolute; width: 1px; height: 1px; background: #fff; }
    body:has(#primary-cta:focus) { background: #e4ecde; }
  `);
  const invisible = await runQa({}, workspace);
  assert.equal(invisible.qa_status, 'FAIL');
  assert.ok(invisible.checks.every(check => check.error?.includes('Keyboard focus must be visible')));
  const zeroDuration = `${baseCss}
    #primary-cta:focus { outline: 0 solid transparent !important; box-shadow: 0 0 0 3px #222 !important; }
    @keyframes studio-test-motion { from { opacity: .8; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
      #primary-cta { animation: studio-test-motion 0s !important; }
    }
  `;
  await writeFile(css, zeroDuration);
  const still = await runQa({}, workspace);
  assert.equal(still.qa_status, 'PASS', JSON.stringify(still.checks));
  assert.equal(still.checks[0].reduced_motion.animation_name, 'studio-test-motion');
  assert.deepEqual(still.review_snapshot.files, []);
  assert.deepEqual(await readFile(still.review_snapshot.qa_report_path), await readFile(still.qa_report));
  await writeFile(css, `${baseCss}
    #primary-cta:focus { border-radius: 0; outline: 3px solid #222 !important; outline-offset: 16px !important; }
  `);
  const offsetOutline = await runQa({}, workspace);
  assert.equal(offsetOutline.qa_status, 'PASS', JSON.stringify(offsetOutline.checks));
  assert.ok(offsetOutline.checks.every(check => check.journey.keyboard.focus_indicator_visible));
  await writeFile(css, `${zeroDuration}
    @media (prefers-reduced-motion: reduce) {
      body:not(:has(#form-status:not(:empty))) #primary-cta { transition: transform 1s !important; }
      #primary-cta:hover { transform: translateX(4px); }
    }
  `);
  const hover = await runQa({}, workspace);
  assert.equal(hover.qa_status, 'FAIL');
  assert.ok(hover.checks.every(check => check.error?.includes('Reduced motion must suppress movement on hover')));
  await writeFile(css, `${zeroDuration}
    @media (prefers-reduced-motion: reduce) {
      body:has(#primary-cta:hover) h1 { animation: studio-test-motion 5s infinite !important; }
    }
  `);
  const headingMotion = await runQa({}, workspace);
  assert.equal(headingMotion.qa_status, 'FAIL');
  assert.ok(headingMotion.checks.every(check => check.error?.includes('Reduced motion must suppress movement on hover')));
  await writeFile(css, `${zeroDuration}
    @media (prefers-reduced-motion: reduce) {
      #primary-cta { animation: studio-test-motion 1s infinite !important; }
    }
  `);
  const moving = await runQa({}, workspace);
  assert.equal(moving.qa_status, 'FAIL');
  assert.ok(moving.checks.every(check => check.error?.includes('Reduced motion must suppress')));
});

async function waitForFrame(workspace, frame) {
  const builds = join(workspace, '.studio', 'builds');
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const [name] = await readdir(builds).catch(() => []);
    if (name && await stat(join(builds, name, frame)).then(file => file.size > 0, () => false)) return join(builds, name);
    await delay(20);
  }
  throw new Error(`QA did not produce ${frame}`);
}

test('B1 rejects a build changed while the browser is running', async t => {
  const { workspace } = await landingCopy(t);
  const job = runQa({ 'review-source': ['style.css'] }, workspace);
  const output = await waitForFrame(workspace, 'desktop.png');
  await appendFile(join(output, 'site', 'style.css'), '\n/* build changed during browser verification */\n');
  const result = await job;
  assert.equal(result.qa_status, 'FAIL');
  assert.match(result.error, /Build changed during browser QA/);
  assert.equal(result.review_snapshot, undefined);
});

test('B1 checks contrast and reduced motion in the submitted form states', async t => {
  const { workspace, site } = await landingCopy(t);
  const css = join(site, 'style.css');
  const base = await readFile(css, 'utf8');
  await writeFile(css, `${base}
    #email-error:not(:empty) { color: #f5f1e8 !important; background: #fff !important; }
  `);
  const lowContrast = await runQa({}, workspace);
  assert.equal(lowContrast.qa_status, 'FAIL');
  assert.ok(lowContrast.checks.every(check =>
    check.error?.includes('Accessibility violations in invalid_email') &&
    check.axe.some(rule => rule.id === 'color-contrast')));

  await writeFile(css, `${base}
    @keyframes confirmation-motion { from { transform: none; } to { transform: translateX(15px); } }
    @media (prefers-reduced-motion: reduce) {
      #form-status:not(:empty) { animation: confirmation-motion 5s infinite alternate !important; }
    }
  `);
  const movingConfirmation = await runQa({}, workspace);
  assert.equal(movingConfirmation.qa_status, 'FAIL');
  assert.ok(movingConfirmation.checks.every(check => check.error?.includes('movement in the form confirmation')));

  await writeFile(css, `${base}
    #email-error:not(:empty) { min-width: calc(100vw + 150px); }
  `);
  const overflowingError = await runQa({}, workspace);
  assert.equal(overflowingError.qa_status, 'FAIL');
  assert.ok(overflowingError.checks.every(check => check.error?.includes('overflow horizontally in invalid_email')));

  await writeFile(css, base);
  const app = join(site, 'app.js');
  const script = await readFile(app, 'utf8');
  const start = script.indexOf("email.addEventListener('input'");
  const end = script.indexOf("form.addEventListener('submit'");
  assert.ok(start >= 0 && end > start);
  await writeFile(app, script.slice(0, start) + script.slice(end));
  const staleError = await runQa({}, workspace);
  assert.equal(staleError.qa_status, 'FAIL');
  assert.ok(staleError.checks.every(check => check.error?.includes('error must clear when the email is corrected')));

  const submitMarker = '  // Form is valid - submit success';
  assert.ok(script.includes(submitMarker));
  await writeFile(app, script.replace(submitMarker, `${submitMarker}
    void fetch('./index.html', { method: 'POST', body: 'synthetic-audit' }).catch(() => {});
  `));
  const networkSubmission = await runQa({}, workspace);
  assert.equal(networkSubmission.qa_status, 'FAIL');
  assert.ok(networkSubmission.checks.every(check => check.error?.includes('Unexpected requests from the demo form')));
});

test('B1 captures the original bytes during a transient stylesheet change', async t => {
  const { workspace } = await landingCopy(t);
  const job = runQa({ 'review-source': ['style.css'] }, workspace);
  const output = await waitForFrame(workspace, 'desktop.png');
  const css = join(output, 'site', 'style.css');
  const original = await readFile(css);
  await appendFile(css, '\nhtml, body { background: rgb(222,235,216) !important; }\n');
  await waitForFrame(workspace, 'tablet.png');
  await writeFile(css, original);
  const qa = await job;
  assert.equal(qa.qa_status, 'PASS', JSON.stringify(qa.checks));
  assert.equal(qa.review_snapshot.build_sha256, qa.build_sha256);

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const frames = await Promise.all(['desktop', 'tablet', 'mobile'].map(name => readFile(qa.screenshots[name], 'base64')));
    const [desktop, tablet, mobile] = await page.evaluate(frames => Promise.all(frames.map(async frame => {
      const pixels = Uint8Array.from(atob(frame), char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([pixels], { type: 'image/png' }));
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      image.close();
      return [...context.getImageData(0, 0, 1, 1).data];
    })), frames);
    assert.deepEqual(tablet, desktop);
    assert.deepEqual(mobile, desktop);
  } finally {
    await browser.close();
  }
});
