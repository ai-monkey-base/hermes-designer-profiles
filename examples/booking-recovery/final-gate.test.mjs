import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { verifyReviewSnapshot } from '../../qa/review-snapshot.mjs';

const script = fileURLToPath(new URL('../../qa/run.mjs', import.meta.url));
const state = value => ({ selector: 'main', attribute: 'data-state', value });
const button = { type: 'press', selector: 'button', key: 'Enter' };

test('external static final QA audits the journey, missing assets and unresolved axe findings', async t => {
  const project = await mkdtemp(join(tmpdir(), 'studio-external-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const source = join(project, 'site');
  await mkdir(source);
  const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
  git('init', '-q');
  const journey = join(project, 'journey.json');
  const motion = join(project, 'motion.json');
  await Promise.all([
    writeFile(join(project, 'PRODUCT.md'), '# Выбор настроек'),
    writeFile(join(project, 'DESIGN.md'), '# Панель помещается в viewport'),
    writeFile(journey, JSON.stringify({ journeys: [{
      id: 'settings', before: state('closed'), steps: [{ action: button, expect: state('open') }],
    }] })),
    writeFile(motion, JSON.stringify({ scenes: [{
      id: 'settings', before: state('closed'), action: button, accent: state('opening'), after: state('open'),
    }] })),
  ]);
  async function commit({ head = '', detail = '' } = {}) {
    await writeFile(join(source, 'index.html'), `<!doctype html><html lang="ru"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>Настройки</title>${head}
      <main data-state="closed"><h1>Настройки</h1><button>Открыть настройки</button>${detail}</main>
      <script>
        const section = document.querySelector('main');
        document.querySelector('button').onclick = () => {
          if (matchMedia('(prefers-reduced-motion: reduce)').matches) section.dataset.state = 'open';
          else {
            section.dataset.state = 'opening';
            setTimeout(() => { section.dataset.state = 'open'; }, 600);
          }
        };
      </script>`);
    git('add', 'site');
    git('-c', 'user.name=Studio QA', '-c', 'user.email=studio@example.invalid', '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Fixture state');
    return git('rev-parse', 'HEAD');
  }
  function run(sha, spec = ['--journey-spec', journey]) {
    const result = spawnSync(process.execPath, [script,
      '--build', source, '--source-checkout', project, '--git-revision', sha, '--brief-dir', project,
      '--review-sources-root', join(project, 'reviews'), ...spec,
    ], { cwd: project, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    assert.ok(result.stdout, result.stderr);
    return JSON.parse(result.stdout);
  }

  const cleanSha = await commit();
  const clean = run(cleanSha);
  assert.equal(clean.qa_status, 'PASS');
  assert.deepEqual(clean.checks.map(check => check.width), [1440, 834, 390, 320]);
  const verify = (report, gitRevision, axeReview) => verifyReviewSnapshot(report.review_snapshot.manifest_path, {
    briefDirectory: project, sourceCheckout: project, gitRevision, buildHash: report.build_sha256, axeReview,
  });
  await verify(clean, cleanSha);

  const overflow = run(await commit({
    head: '<style>@media (800px <= width <= 900px) {main[data-state=open] {width:1200px}}</style>',
  }), ['--motion-spec', motion]);
  assert.equal(overflow.qa_status, 'FAIL');
  assert.match(overflow.checks.find(check => check.viewport === 'tablet').journey.motion_scenes[0].normal.error,
    /Horizontal overflow/);

  const missing = run(await commit({ head: '<link rel="stylesheet" href="/missing-theme.css">' }));
  assert.equal(missing.qa_status, 'FAIL');
  assert.match(missing.checks[0].journeys[0].error, /HTTP 404 .*missing-theme.css/);

  const contrastSha = await commit({
    detail: '<p style="color:#fefefe;background:linear-gradient(180deg,#fefefe,#fff)">Важный текст</p>',
  });
  const contrast = run(contrastSha);
  assert.equal(contrast.qa_status, 'PASS');
  await assert.rejects(verify(contrast, contrastSha), /Unresolved axe finding.*color-contrast/);
  const manifest = JSON.parse(await readFile(contrast.review_snapshot.manifest_path, 'utf8'));
  await assert.rejects(verify(contrast, contrastSha, { qa_report_sha256: manifest.qa_report_sha256, findings: [] }),
    /Unresolved axe finding.*color-contrast/);
});
