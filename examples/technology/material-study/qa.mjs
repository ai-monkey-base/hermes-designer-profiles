import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readBuild, startPreview } from '../../../qa/preview.mjs';
import { buildDigest } from '../../../qa/run.mjs';
import { publishVisualPackage, readVisualPackage, resolveReviewSourcesRoot } from '../../../qa/review-snapshot.mjs';

const [buildArgument, folder, visualCardId] = process.argv.slice(2);
assert.ok(buildArgument && folder && /^[a-zA-Z0-9_-]+$/.test(visualCardId ?? ''), 'Pass frozen B5 site, a new output directory, and visual card ID');
const build = resolve(buildArgument);
const output = resolve(folder);
const build_sha256 = await buildDigest(build);
const preview = await startPreview(build, 0, await readBuild(build));
const browser = await chromium.launch();
const assets = [];
const reports = [];

async function capture(locator, file, scene, viewport) {
  const path = join(output, file);
  const buffer = await locator.screenshot({ path, animations: 'disabled' });
  assets.push({ scene, path, sha256: createHash('sha256').update(buffer).digest('hex'), viewport, bytes: buffer.length });
  return buffer;
}

async function open(width, height, staticOnly = false) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600 });
  page.setDefaultTimeout(7500);
  if (staticOnly) {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
      };
    });
  }
  await page.goto(new URL('/?study=materials', preview.url).href);
  await page.getByRole('button', { name: 'Открыть 3D' }).press('Enter');
  return page;
}

try {
  await mkdir(output);
  const desktop = await open(1440, 900);
  const canvas = desktop.locator('#viewport canvas');
  await canvas.waitFor();
  await desktop.getByRole('button', { name: 'Матовая' }).waitFor();
  const matte = await capture(canvas, 'matte.png', 'cladding-matte', 'desktop');
  await desktop.getByRole('button', { name: 'Сатиновая' }).press('Enter');
  assert.equal(await canvas.getAttribute('data-finish'), 'satin');
  assert.equal(await desktop.getByRole('slider').inputValue(), '38');
  const satin = await capture(canvas, 'satin.png', 'cladding-satin', 'desktop');
  assert.notDeepEqual(matte, satin, 'Material switch must change the rendered comparison at the same camera');
  reports.push({ viewport: 'desktop', camera_degrees: 38, same_light_and_geometry: true, roughness: [.88, .24], rendered_frames_differ: true });
  await desktop.close();

  const mobile = await open(390, 844);
  const angle = mobile.getByRole('slider', { name: 'Поворот' });
  for (let step = 38; step < 62; step++) await angle.press('ArrowRight');
  await mobile.getByRole('button', { name: 'Сатиновая' }).tap();
  const mobileCanvas = mobile.locator('#viewport canvas');
  assert.equal(await mobileCanvas.getAttribute('data-finish'), 'satin');
  assert.equal(await angle.inputValue(), '62');
  const frames = await mobileCanvas.getAttribute('data-frames');
  await capture(mobileCanvas, 'mobile-poster.png', 'poster-mobile', 'mobile');
  assert.equal(await mobileCanvas.getAttribute('data-frames'), frames, 'The static mobile poster must come from an idle canvas');
  reports.push({ viewport: 'mobile', camera_degrees: 62, idle_frames: Number(frames) });
  await mobile.close();

  const fallback = await open(390, 844, true);
  await fallback.getByText('3D недоступно. Доступна схема.', { exact: true }).waitFor();
  assert.equal(await fallback.locator('#viewport canvas').count(), 0);
  assert.ok(await fallback.locator('#diagram').isVisible());
  assert.ok(!await fallback.getByRole('group', { name: 'Отделка облицовки' }).isVisible());
  const dimensions = fallback.getByRole('region', { name: 'Проба облицовки' });
  assert.match(await dimensions.textContent(), /161 × 49 × 15 мм/);
  assert.equal(await fallback.evaluate(() => document.documentElement.scrollWidth), 390);
  await capture(dimensions, 'dimensions.png', 'static-dimensions', 'mobile');
  reports.push({ viewport: 'mobile-without-webgl', static_diagram: true, dimensions_visible: true, no_canvas: true });
  await fallback.close();
  assert.equal(await buildDigest(build), build_sha256, 'B5 build changed during image capture');
} finally {
  await browser.close();
  await preview.close();
}

const manifest = join(output, 'ASSETS.md');
await copyFile(fileURLToPath(new URL('./ASSETS.md', import.meta.url)), manifest);
const receipt = join(output, 'receipt.json');
const manifest_sha256 = createHash('sha256').update(await readFile(manifest)).digest('hex');
await writeFile(receipt, JSON.stringify({ visual_card_id: visualCardId, manifest: { path: manifest, sha256: manifest_sha256 }, assets, previews: assets }, null, 2));
const root = await resolveReviewSourcesRoot(process.cwd());
const review = await publishVisualPackage(root, await readVisualPackage(receipt));
const report = { build_sha256, build_path: build, reports, visual_card_id: visualCardId, receipt, package_review: review };
await writeFile(join(output, 'study.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
