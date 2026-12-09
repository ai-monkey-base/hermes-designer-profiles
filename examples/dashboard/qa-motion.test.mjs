import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runQa } from '../../qa/run.mjs';

test('B3 measures motion while the drawer closes on Escape', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'studio-b3-motion-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const example = join(workspace, 'examples', 'dashboard');
  await cp(fileURLToPath(new URL('./', import.meta.url)), example, { recursive: true });
  await symlink(fileURLToPath(new URL('../../node_modules', import.meta.url)), join(workspace, 'node_modules'));
  const css = join(example, 'src', 'style.css');
  const baseCss = await readFile(css, 'utf8');
  const closeStyle = duration => `${baseCss}
    @media (prefers-reduced-motion: reduce) {
      dialog {
        opacity: 0;
        transform: translateX(32px);
        transition: opacity ${duration}, transform ${duration},
          display ${duration} allow-discrete, overlay ${duration} allow-discrete;
      }
      dialog[open] { opacity: 1; transform: none; transition: none; }
    }
  `;
  await writeFile(css, closeStyle('400ms'));
  const moving = await runQa({ dashboard: true }, workspace);
  assert.equal(moving.qa_status, 'FAIL', JSON.stringify(moving));
  assert.equal(moving.checks.length, 4);
  assert.ok(moving.checks.every(check => check.error?.includes('Closing the drawer must suppress motion')));

  await writeFile(css, closeStyle('0s'));
  const still = await runQa({ dashboard: true }, workspace);
  assert.equal(still.qa_status, 'PASS', JSON.stringify(still.checks));
  assert.ok(still.checks.every(check => check.journey.motion.drawer_close.active_animations === 0));
  assert.ok(still.review_snapshot.screenshots.narrow);
  assert.equal(still.review_snapshot.build_path, still.build_path);
  assert.equal(still.review_snapshot.qa_status, 'PASS');
  for (const check of still.checks) {
    assert.equal(check.journey.initial.count, 'Показано 6 из 6');
    assert.equal(check.journey.keyboard.enter_opened, 'Садовый корпус');
    assert.equal(check.journey.recovered.focused_element, 'h1');
    assert.deepEqual(check.axe_runs.map(run => run.state), ['initial', 'drawer_open', 'empty', 'load_error']);
    assert.ok(Object.values(check.journey.first_frame).every(element => element.in_viewport));
  }

  const main = join(example, 'src', 'main.tsx');
  const source = await readFile(main, 'utf8');
  assert.ok(source.includes('>Закрыть</button>'));
  await writeFile(main, source.replace('>Закрыть</button>', '><span aria-hidden="true">×</span></button>'));
  const missingName = await runQa({ dashboard: true }, workspace);
  assert.equal(missingName.qa_status, 'FAIL');
  assert.ok(missingName.checks.every(check => check.error?.includes('Accessibility violations in drawer_open') &&
    check.axe.some(rule => rule.id === 'button-name')));
});
