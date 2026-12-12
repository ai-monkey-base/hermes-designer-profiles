import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { readBuild, startPreview } from '../../../qa/preview.mjs';

const [build, output, study] = process.argv.slice(2);
assert.ok(build && output, 'Pass the Vite build and a poster output directory');
const scratch = await mkdtemp(join(tmpdir(), 'fastening-posters-'));
const exec = promisify(execFile);
const preview = await startPreview(build, 0, await readBuild(build));
try {
  const browser = await chromium.launch();
  try {
    await mkdir(output, { recursive: true });
    const lighting = study === 'lighting';
    const captures = lighting
      ? [['', 1440, 900, 500], ['-mobile', 390, 594, 360]]
      : [['', 1440, 900, 500]];
    for (const [suffix, viewportWidth, width, height] of captures) {
      const page = await browser.newPage({ viewport: { width: viewportWidth, height: 900 }, reducedMotion: 'reduce' });
      await page.goto(new URL(lighting ? '?study=lighting' : '/', preview.url).href);
      await page.addStyleTag({ content: `#study #viewport {width:${width}px; height:${height}px; min-height:0}` });
      await page.getByRole('button', { name: 'Открыть 3D' }).press('Enter');
      const canvas = page.locator('#study[data-renderer="webgl"] canvas');
      const shots = lighting ? ['diffuse', 'raking'] : ['overview', 'detail', 'layers'];
      for (const shot of shots) {
        await page.locator(lighting ? `[data-light="${shot}"]` : `[data-cue="${shot}"]`).press('Enter');
        const name = lighting
          ? shot === 'diffuse' && !suffix ? 'overview' : `light-${shot}${suffix}`
          : shot;
        const png = join(scratch, `${name}.png`);
        await canvas.screenshot({ path: png });
        await exec('cwebp', ['-quiet', '-q', '87', png, '-o', join(output, `${name}.webp`)]);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  await preview.close();
  await rm(scratch, { recursive: true, force: true });
}
