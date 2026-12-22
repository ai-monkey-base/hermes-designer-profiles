import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runQa } from '../../qa/run.mjs';
import { verifyReviewSnapshot } from '../../qa/review-snapshot.mjs';

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#58421e"/></svg>';
const html = extra => `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body { margin: 0; }
h1 { position:absolute; inset: 12px auto auto 24px; margin:0; font: 600 28px Studio, sans-serif; }
img, button, figcaption { position:absolute; left:24px; }
img { top:64px; width:160px; height:90px; object-fit:contain; }
figcaption { top:162px; width:160px; height:24px; }
button { top:200px; width:164px; height:44px; }
${extra}
</style>
<h1>Свет в комнате</h1>
<img src="./light.svg" alt="Проба цвета">
<figcaption>Ровный свет</figcaption>
<button data-primary-action>Подобрать свет</button>
</html>`;
const frame = {
  images: [{ selector: 'img', source: '/light.svg', natural: [160, 90], fit: 'contain',
    position: '50% 50%', box: [24, 64, 160, 90], tolerance: 1 }],
  positions: [
    { selector: 'figcaption', box: [24, 162, 160, 24], tolerance: 1 },
    { selector: '[data-primary-action]', box: [24, 200, 164, 44], tolerance: 1 },
  ],
};

test('concept capture checks four frames and rejects defects before publication', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-concept-check-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const build = join(temp, 'input');
  await mkdir(build);
  const spec = join(temp, 'concept-spec.json');
  await writeFile(join(build, 'index.html'), html(''));
  const capture = async ({ variantCss = '', image = svg, font = false, missing = false } = {}) => {
    await writeFile(join(build, 'a.html'), html(''));
    await writeFile(join(build, 'b.html'), html(variantCss));
    if (missing) await rm(join(build, 'light.svg'), { force: true });
    else await writeFile(join(build, 'light.svg'), image);
    const b = { ...frame, ...(font && { fonts: [{ selector: 'h1', family: 'Studio', style: 'normal', weight: 600 }] }) };
    const frames = { 'a-desktop': frame, 'a-mobile': frame, 'b-desktop': b, 'b-mobile': b };
    await writeFile(spec, JSON.stringify({ frames }));
    return runQa({
      build, 'concept-preview': true, 'concept-spec': spec,
      'review-source': ['a.html', 'b.html'], 'review-sources-root': join(temp, 'review'),
    }, temp);
  };
  const positive = await capture({ variantCss: 'body { background: #e9e3dd; }' });
  assert.equal(positive.qa_status, 'PASS');
  assert.equal(Object.keys(positive.screenshots).length, 4);
  assert.ok(positive.checks.every(check => check.concepts.b.images[0].natural[0] === 160));
  const { manifest } = await verifyReviewSnapshot(positive.review_snapshot.manifest_path);
  assert.equal(manifest.build_sha256, positive.build_sha256);
  assert.deepEqual(manifest.files.map(file => file.path), ['a.html', 'b.html']);
  assert.equal(new Set(Object.values(manifest.media.screenshots).map(frame => frame.sha256)).size, 4);

  await writeFile(join(build, 'studio.woff2'), 'broken font bytes');
  for (const [options, expected] of [
    [{ missing: true }, /image load\/decode failed/],
    [{ image: '<svg broken' }, /image load\/decode failed/],
    [{ variantCss: 'img {object-fit:cover}' }, /unexpected object-fit/],
    [{ variantCss: '@media (max-width:500px) {button {left:-80px}}' }, /must fit inside the first frame/],
    [{ variantCss: 'body::after {content:"";position:absolute;inset:195px auto auto 20px;width:175px;height:60px;background:black}' }, /covered/],
    [{ variantCss: 'body::after {content:"";position:absolute;inset:195px auto auto 20px;width:175px;height:60px;background:black;pointer-events:none}' }, /covered/],
    [{ variantCss: 'body::after {content:"";position:absolute;left:32px;top:200px;width:156px;height:44px;background:black;pointer-events:none}' }, /covered/],
    [{ variantCss: 'body::after {content:"";position:absolute;left:54px;top:210px;width:104px;height:24px;background:black;pointer-events:none}' }, /covered/],
    [{ font: true }, /no matching loaded font face/],
    [{ font: true, variantCss: '@font-face {font-family: Studio; font-weight:600; src:url("./studio.woff2")}' }, /font load failed/],
    [{ font: true, variantCss: '@font-face {font-family: Studio; font-weight:600; src:url("./absent.woff2")}' }, /font load failed/],
  ]) {
    const result = await capture(options);
    assert.equal(result.qa_status, 'FAIL');
    assert.equal(result.review_snapshot, undefined);
    const failure = result.checks.find(check => check.status === 'FAIL');
    assert.match(failure?.error ?? JSON.stringify(result), expected);
    assert.ok((await readFile(failure.trace)).subarray(0, 2).equals(Buffer.from('PK')));
    if (options.variantCss?.includes('absent.woff2')) {
      assert.equal(failure.font_requests.b.find(request => request.status)?.status, 404);
    }
  }
});
