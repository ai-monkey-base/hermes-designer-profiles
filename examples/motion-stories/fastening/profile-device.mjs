import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch, platform, release } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { readBuild, startPreview } from '../../../qa/preview.mjs';
import { buildDigest } from '../../../qa/run.mjs';

const [build, output] = process.argv.slice(2);
const executablePath = process.env.STORY_CHROME;
assert.ok(build && output && executablePath, 'Pass a build and output directory, and set STORY_CHROME to the local Chrome executable');
const build_sha256 = await buildDigest(build);
await mkdir(output, { recursive: true });
const preview = await startPreview(build, 0, await readBuild(build));

async function sample(browser, viewport, isStatic) {
  const { name, hasTouch, ...emulation } = viewport;
  const mode = isStatic ? 'static' : 'webgl';
  const context = await browser.newContext({ ...emulation, hasTouch, reducedMotion: 'no-preference', acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const canvas = page.locator('#study[data-renderer="webgl"] canvas');
  const path = new URL(preview.url);
  path.searchParams.set('profile', '1');
  path.searchParams.set('build', build_sha256);
  if (isStatic) path.searchParams.set('view', 'static');
  const action = locator => hasTouch ? locator.tap() : locator.press('Enter');
  const pressStage = code => action(page.locator(`[data-cue="${code}"]`));
  const settle = value => page.waitForFunction(value => {
    const canvas = document.querySelector('canvas');
    return canvas?.dataset.spread === value && !canvas.dataset.moving;
  }, value);

  try {
    await page.goto(path.href);
    await page.locator('#story-profile').waitFor();
    await page.waitForFunction(() => document.querySelector('#story-poster').naturalWidth > 0);
    if (isStatic) {
      for (const stage of ['detail', 'layers', 'detail']) {
        await pressStage(stage);
        await page.waitForFunction(stage => {
          const poster = document.querySelector('#story-poster');
          return poster.complete && poster.currentSrc.endsWith(`/${stage}.webp`) && poster.naturalWidth > 0;
        }, stage);
      }
    } else {
      await action(page.getByRole('button', { name: 'Открыть 3D' }));
      await canvas.waitFor();
      await pressStage('detail');
      for (let repetition = 0; repetition < 5; repetition++) {
        await pressStage('layers');
        await settle('1.000');
        await pressStage('detail');
        await settle('0.250');
      }
    }
    await page.getByText('Замер производительности', { exact: true }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), action(page.locator('#save-profile'))]);
    const destination = join(output, `${name}-${mode}.json`);
    await download.saveAs(destination);
    const report = JSON.parse(await readFile(destination, 'utf8'));
    assert.equal(report.build_sha256, build_sha256);
    assert.equal(report.idle.extra_draws, 0);
    assert.equal(report.idle.stable, true);
    const rendererLoaded = report.all_resources.some(resource => /\/scene-[^/]+\.js$/.test(resource.path));
    assert.equal(rendererLoaded, !isStatic);
    if (!isStatic) assert.ok(report.frame_intervals.sample_count >= 20, 'Repeated separation must yield measurable browser frame intervals');
    return { target: name, mode, metrics: destination, ...report };
  } finally {
    await context.close();
  }
}

try {
  const browser = await chromium.launch({ headless: false, executablePath });
  try {
    const cdp = await browser.newBrowserCDPSession();
    const { gpu } = await cdp.send('SystemInfo.getInfo');
    await cdp.detach();
    const reports = [];
    for (const viewport of [
      { name: 'desktop-native', viewport: null, hasTouch: false },
      { name: 'mobile-emulated', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
    ]) {
      reports.push(await sample(browser, viewport, true), await sample(browser, viewport, false));
    }
    assert.equal(await buildDigest(build), build_sha256);
    const result = { build_sha256, build_path: build, browser: browser.version(), os: platform(), os_release: release(),
      architecture: arch(), chrome_gpu: gpu.auxAttributes?.glRenderer, chrome_webgl: gpu.featureStatus?.webgl,
      reports };
    const report = join(output, 'device-profile.json');
    await writeFile(report, JSON.stringify(result, null, 2));
    console.log(report);
  } finally {
    await browser.close();
  }
} finally {
  await preview.close();
}
