import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { readBuild, startPreview } from '../../../qa/preview.mjs';

const [build, output] = process.argv.slice(2);
assert.ok(build && output, 'Pass the Vite build and a poster output directory');
const scratch = await mkdtemp(join(tmpdir(), 'fastening-posters-'));
const exec = promisify(execFile);
const preview = await startPreview(build, 0, await readBuild(build));
try {
  const browser = await chromium.launch();
  try {
    await mkdir(output, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(preview.url);
    await page.addStyleTag({ content: '#viewport {width:900px; height:500px; min-height:0}' });
    await page.getByRole('button', { name: 'Открыть 3D' }).press('Enter');
    const canvas = page.locator('#study[data-renderer="webgl"] canvas');
    for (const stage of ['overview', 'detail', 'layers']) {
      await page.locator(`[data-cue="${stage}"]`).press('Enter');
      const png = join(scratch, `${stage}.png`);
      await canvas.screenshot({ path: png });
      await exec('cwebp', ['-quiet', '-q', '87', png, '-o', join(output, `${stage}.webp`)]);
    }
  } finally {
    await browser.close();
  }
} finally {
  await preview.close();
  await rm(scratch, { recursive: true, force: true });
}
