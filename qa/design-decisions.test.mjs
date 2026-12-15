import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateDecisions } from '../profiles/design-director/skills/motion-art-direction/decision-gate.mjs';

const gate = fileURLToPath(new URL('../profiles/design-director/skills/motion-art-direction/decision-gate.mjs', import.meta.url));
const context = { board: 'studio-design', root: 'test-ui4', round: 2, revision: 'rev3', scope: 'storefront' };
const comparisonDigest = 'a'.repeat(64);
const evidence = { revision: context.revision, ref: 'Desktop:124' };

function plan() {
  const ids = ['theme', 'typography', 'composition', 'icons', 'controls', 'navigation', 'motion', 'assets', 'catalog', 'product', 'cart'];
  return {
    ...context,
    scope: 'storefront',
    mode: 'interactive',
    decisions: ids.map(id => ({
      id,
      question: `Варианты для ${id}`,
      status: 'accepted',
      searches: [{ source: 'Каталог', query: id, result: 'Найдены два сравнимых решения' }],
      candidates: ['a', 'b'].map(option => ({
        id: option,
        source: `https://example.test/${id}/${option}`,
        preview: `previews/${id}-${option}.png`,
        observation: `Вариант ${option} для ${id}`,
        use: `Проверить ${id}`,
        useMode: 'reference',
      })),
      recommendation: 'a',
      choice: 'b',
      response: evidence,
    })),
  };
}

function check(value, stage = 'brief', expected = context) {
  return validateDecisions(value, { ...expected, stage, comparisonDigest, comparisonChoice: 'a' });
}

function selectedPlan() {
  const value = plan();
  const { decisionsDigest } = check(value);
  value.briefApproval = { ...evidence, decisionsDigest };
  value.conceptApproval = { ...evidence, decisionsDigest, comparisonDigest, choice: 'a' };
  return value;
}

test('found hero does not cover missing typography or missing storefront behavior', () => {
  const value = plan();
  value.decisions = value.decisions.filter(decision => !['typography', 'cart'].includes(decision.id));
  value.services = { '21st': 'matched', horizonx: 'matched' };
  assert.deepEqual(check(value).problems, ['typography: missing decision', 'cart: missing decision']);
});

test('rejecting A and B or closing the panel keeps the decision open', () => {
  const value = selectedPlan();
  const item = value.decisions.find(decision => decision.id === 'theme');
  item.status = 'open';
  delete item.response;
  assert.ok(check(value, 'brief').problems.includes('theme: awaiting a decision'));
  assert.equal(check(value, 'production').ok, false);
});

test('a ready-made source enters the comparison and a new pick invalidates the old approval', () => {
  const value = selectedPlan();
  const item = value.decisions.find(decision => decision.id === 'product');
  item.searches.push({ source: 'HorizonX Library', query: 'meridian-runway', result: 'Код HTML/CSS/JS' });
  item.candidates.push({
    id: 'meridian', source: 'https://horizonx.so/explore/meridian-runway', preview: 'previews/meridian.png',
    observation: 'Приближение по точкам интереса', use: 'Витрина фигурок', useMode: 'adapt', format: 'HTML/CSS/JS',
    rights: 'Проверить доступ к лицензированному пакету перед получением',
  });
  item.choice = 'meridian';
  assert.equal(check(value, 'brief').ok, true);
  assert.match(check(value, 'production').problems.join('\n'), /brief approval/);
  item.candidates.at(-1).rights = '';
  assert.match(check(value).problems.join('\n'), /usage terms/);
});

test('candidate count, distinct previews and current decisions are verified', () => {
  const value = plan();
  const item = value.decisions[0];
  item.response = { ...evidence, revision: 'rev2' };
  item.candidates[1].preview = item.candidates[0].preview;
  item.choice = 'absent';
  assert.match(check(value).problems.join('\n'), /current decision[\s\S]+repeat candidate[\s\S]+choice must name/);
  item.candidates.pop();
  assert.match(check(value).problems.join('\n'), /at least 2/);
});

test('one repeated comparison and reply cannot close two different questions in a new brief', () => {
  const value = plan();
  const composition = value.decisions.find(decision => decision.id === 'composition');
  const motion = value.decisions.find(decision => decision.id === 'motion');
  motion.candidates = structuredClone(composition.candidates).reverse();

  const combined = check(value);
  assert.deepEqual(combined.problems, [
    'Reused comparison and answer for composition, motion. Record the question answered and compare the other decisions separately.',
  ]);
  value.briefApproval = { ...evidence, decisionsDigest: combined.decisionsDigest };
  assert.equal(check(value, 'concept').ok, true, 'an already confirmed snapshot remains usable');

  for (const candidate of motion.candidates) candidate.use = `Проверить движение ${candidate.id}`;
  assert.equal(check(value).ok, true, 'a batched response may record distinct applications of the same references');
  assert.equal(check(value, 'concept').ok, false, 'editing the comparison requires current brief approval');
});

test('one candidate is allowed after explicit fallback acceptance', () => {
  const value = plan();
  const item = value.decisions[0];
  item.status = 'fallback';
  item.reason = 'В целевом каталоге нет второго совместимого варианта';
  item.candidates.pop();
  item.choice = 'a';
  assert.equal(check(value).ok, true);
  delete item.response;
  assert.equal(check(value).ok, false);
});

test('exclusions and delegated choices require a recorded owner response', () => {
  const value = plan();
  const item = value.decisions[0];
  item.status = 'delegated';
  delete item.response;
  assert.match(check(value).problems.join('\n'), /explicit delegation/);
  item.status = 'not_applicable';
  item.reason = 'Состояние не входит в сценарий';
  assert.match(check(value).problems.join('\n'), /current owner decision/);
  item.response = evidence;
  assert.equal(check(value).ok, true);
  value.mode = 'autonomous';
  assert.match(check(value).problems.join('\n'), /mode: autonomous/);
  value.delegation = evidence;
  assert.equal(check(value).ok, true);
});

test('approval is tied to current project, round, revision and comparison', () => {
  const value = selectedPlan();
  assert.equal(check(value, 'production').ok, true);
  for (const [field, different] of Object.entries({ board: 'other', root: 'other', round: 3, revision: 'rev4', scope: 'site' })) {
    assert.match(check(value, 'production', { ...context, [field]: different }).problems[0], new RegExp(field));
  }
  value.conceptApproval.comparisonDigest = 'b'.repeat(64);
  assert.match(check(value, 'production').problems.join('\n'), /comparison digest/);
  value.conceptApproval.comparisonDigest = comparisonDigest;
  value.conceptApproval.choice = 'b';
  assert.equal(check(value, 'production').ok, false);
});

test('the CLI used by Hermes blocks without the owner choice and passes after it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-decisions-'));
  try {
    const path = join(dir, 'DECISIONS.json');
    const value = selectedPlan();
    const selection = value.conceptApproval;
    delete value.conceptApproval;
    const args = ['production', path, context.board, context.root, context.round, context.revision, context.scope, comparisonDigest, 'a'];
    writeFileSync(path, JSON.stringify(value));
    const open = spawnSync(process.execPath, [gate, ...args], { encoding: 'utf8' });
    assert.equal(open.status, 1);
    assert.equal(JSON.parse(open.stdout).ok, false);
    value.conceptApproval = selection;
    writeFileSync(path, JSON.stringify(value));
    const approved = spawnSync(process.execPath, [gate, ...args], { encoding: 'utf8' });
    assert.equal(approved.status, 0);
    assert.equal(JSON.parse(approved.stdout).ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a visual question carries the comparison in the panel when commentary is hidden', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-decisions-'));
  try {
    const path = join(dir, 'DECISIONS.json');
    const value = plan();
    const typography = value.decisions.find(item => item.id === 'typography');
    const motion = value.decisions.find(item => item.id === 'motion');
    for (const decision of [typography, motion]) {
      decision.status = 'open';
      for (const candidate of decision.candidates) {
        candidate.label = candidate.observation;
        candidate.preview = `https://example.test/preview/${decision.id}/${candidate.id}`;
      }
    }
    typography.candidates[0].sample = 'Ночные находки';
    typography.candidates[1].sample = 'Другой заголовок';
    motion.candidates[0].action = 'Запустить демонстрацию';
    motion.candidates[0].result = 'Видно лицо фигурки';
    motion.candidates[1].action = 'Нажать кнопку осмотра';
    const args = ['interview', path, context.board, context.root, context.round, context.revision, context.scope, 'typography', 'motion'];
    const run = () => {
      writeFileSync(path, JSON.stringify(value));
      const { status, stdout, stderr } = spawnSync(process.execPath, [gate, ...args], { encoding: 'utf8' });
      assert.equal(stderr, '');
      return { status, data: JSON.parse(stdout) };
    };
    const incomplete = run();
    assert.equal(incomplete.status, 1);
    assert.match(incomplete.data.problems.join('\n'), /typography: compare the same sample/);
    assert.match(incomplete.data.problems.join('\n'), /motion: b needs a verified action and visible result/);
    assert.equal(incomplete.data.message, undefined);
    assert.equal(incomplete.data.questions, undefined);

    typography.candidates[1].sample = 'Ночные находки';
    motion.candidates[1].result = 'Камера показывает боковой стык';
    motion.recommendation = 'b';
    const ready = run();
    assert.equal(ready.status, 0);
    assert.deepEqual(ready.data.questions.map(question => question.choices), [
      ['a — Вариант a для typography', 'b — Вариант b для typography'],
      ['b — Вариант b для motion', 'a — Вариант a для motion'],
    ]);
    for (const [index, decision] of [typography, motion].entries()) {
      const { question } = ready.data.questions[index];
      assert.ok(question.includes(context.revision));
      for (const candidate of decision.candidates) {
        assert.ok(ready.data.message.includes(candidate.source));
        assert.ok(ready.data.message.includes(candidate.preview));
        assert.ok(ready.data.message.includes(`${candidate.id} — ${candidate.label}`));
        assert.ok(question.includes(candidate.source));
        assert.ok(question.includes(candidate.preview));
        assert.ok(question.includes(`${candidate.id} — ${candidate.label}`));
      }
    }
    assert.ok(ready.data.message.includes('Ночные находки'));
    assert.ok(ready.data.message.includes('Камера показывает боковой стык'));
    assert.ok(ready.data.questions[0].question.includes('Ночные находки'));
    assert.ok(ready.data.questions[1].question.includes('Камера показывает боковой стык'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a visual round with local media asks in the chat and keeps the full comparison', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-decisions-'));
  try {
    const path = join(dir, 'DECISIONS.json');
    const value = plan();
    const [theme, typography] = value.decisions;
    for (const decision of [theme, typography]) {
      decision.status = 'open';
      for (const candidate of decision.candidates) candidate.label = candidate.observation;
    }
    for (const candidate of theme.candidates) candidate.preview = `https://example.test/preview/${candidate.id}`;
    for (const candidate of typography.candidates) candidate.sample = 'Ночные находки';
    writeFileSync(path, JSON.stringify(value));

    const args = ['interview', path, context.board, context.root, context.round, context.revision, context.scope, 'theme', 'typography'];
    const { status, stdout, stderr } = spawnSync(process.execPath, [gate, ...args], { encoding: 'utf8' });
    assert.equal(stderr, '');
    assert.equal(status, 0);
    const result = JSON.parse(stdout);
    assert.deepEqual(result.questions, []);
    assert.ok(result.message.includes(theme.candidates[0].preview));
    for (const candidate of typography.candidates) {
      assert.ok(result.message.includes(`MEDIA:${join(dir, candidate.preview)}`));
    }
    assert.match(result.message, /Ответь в чате/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
