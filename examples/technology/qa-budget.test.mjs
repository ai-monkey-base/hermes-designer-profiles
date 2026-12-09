import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runQa } from '../../qa/run.mjs';

test('B5 counts scripts requested after load and before the first input', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'studio-b5-startup-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const example = join(workspace, 'examples', 'technology');
  await cp(fileURLToPath(new URL('./', import.meta.url)), example, { recursive: true });
  await symlink(fileURLToPath(new URL('../../node_modules', import.meta.url)), join(workspace, 'node_modules'));
  await mkdir(join(example, 'public'), { recursive: true });
  const extra = "document.documentElement.dataset.startupLoaded = 'yes';\n/* " + 'x'.repeat(60 * 1024) + ' */';
  await writeFile(join(example, 'public', 'late-startup.js'), extra);
  const index = join(example, 'index.html');
  const original = await readFile(index, 'utf8');
  await writeFile(index, original.replace('</head>', `
    <style>html:not([data-startup-loaded]) .layer-choice { visibility: hidden; }</style>
    <script>
    window.addEventListener('keydown', () => {
      if (!document.documentElement.dataset.startupLoaded) throw new Error('Startup script did not run before input');
    }, { once: true });
    window.addEventListener('load', () => setTimeout(() => {
      const script = document.createElement('script');
      script.src = './late-startup.js';
      document.head.append(script);
    }, 100));
    </script></head>`));
  const options = { fixture: 'technology', 'static-view': true };
  const qa = await runQa(options, workspace);
  assert.equal(qa.qa_status, 'FAIL');
  assert.match(qa.error, /Initial JS is 67\d\d\d bytes/);
  assert.equal(qa.checks.length, 4);
  assert.ok(qa.checks.every(check => check.status === 'PASS'), JSON.stringify(qa.checks));

  const inline = `document.documentElement.dataset.inlineAudit = "${'x'.repeat(40 * 1024)}";`;
  await writeFile(index, original.replace('</head>', `<script>${inline}</script></head>`));
  const inlineBudget = await runQa(options, workspace);
  assert.equal(inlineBudget.qa_status, 'FAIL');
  assert.match(inlineBudget.error, /Initial JS is 46893 bytes/);

  await writeFile(index, original.replace('</head>', `<script type="application/json">"${'x'.repeat(40 * 1024)}"</script></head>`));
  const inlineData = await runQa(options, workspace);
  assert.equal(inlineData.qa_status, 'PASS', inlineData.error ?? JSON.stringify(inlineData.checks));
  assert.equal(inlineData.performance.inline_js_bytes, 0);
});
