import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { prepareInterview, validateDecisions } from '../profiles/design-director/skills/motion-art-direction/decision-gate.mjs';

const gate = fileURLToPath(new URL('../profiles/design-director/skills/motion-art-direction/decision-gate.mjs', import.meta.url));
const context = { board: 'studio-design', root: 'test-ui4', round: 2, revision: 'rev3', scope: 'storefront' };
const comparisonDigest = 'a'.repeat(64);
const evidence = { revision: context.revision, ref: 'Desktop:124' };
const search = (source, channel, query) => ({
  source, channel, query, result: `Найдены проверяемые варианты: ${query}`,
  ref: `tool:${channel}:${query}`, outcome: 'matched',
});
const routes = {
  theme: [search('21st.dev', 'theme', 'dark collectible theme'),
    search('behance.net', 'gallery', 'site:behance.net/gallery art toy packaging')],
  composition: [search('21st.dev', 'template', 'collectible store'),
    search('horizonx.so', 'library', 'product launch'),
    search('behance.net', 'gallery', 'site:behance.net/gallery toy site')],
  motion: [search('horizonx.so', 'tools', 'product intro'),
    search('motionsites.ai', 'designs', 'cinematic product reveal')],
};

function recordDelivery(value, item) {
  const original = item.status;
  item.status = 'open';
  const interview = prepareInterview(value, context, [item.id], '/tmp');
  item.status = original;
  assert.equal(interview.ok, true, interview.problems.join('\n'));
  item.delivery = { ...evidence, ref: `Desktop:show-${item.id}`, comparisonDigest: interview.comparisons[item.id] };
}

function plan() {
  const ids = ['theme', 'typography', 'composition', 'icons', 'controls', 'navigation', 'motion', 'assets', 'catalog', 'product', 'cart'];
  const value = {
    ...context,
    scope: 'storefront',
    mode: 'interactive',
    researchScope: 'full',
    mainDecision: 'composition',
    decisions: ids.map(id => ({
      id,
      question: `Варианты для ${id}`,
      status: 'accepted',
      searches: structuredClone(routes[id] ?? [search('21st.dev', 'component', id)]),
      candidates: ['a', 'b', 'c', 'd', 'e', 'f'].map(option => ({
        id: option,
        label: `Вариант ${option} для ${id}`,
        format: 'Публичный кейс',
        rights: 'Открытый просмотр',
        ...(id === 'typography' ? { sample: 'Ночные находки' } : {}),
        ...(id === 'motion' ? { action: 'Поворот', result: 'Видна фигура' } : {}),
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
  for (const item of value.decisions) recordDelivery(value, item);
  return value;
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
  item.candidates.pop();
  item.candidates.push({
    id: 'meridian', source: 'https://horizonx.so/explore/meridian-runway', preview: 'previews/meridian.png',
    observation: 'Приближение по точкам интереса', use: 'Витрина фигурок', useMode: 'adapt', format: 'HTML/CSS/JS',
    rights: 'Проверить доступ к лицензированному пакету перед получением',
  });
  item.candidates.at(-1).label = 'Meridian';
  item.choice = 'meridian';
  recordDelivery(value, item);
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
  assert.match(check(value).problems.join('\n'), /at least 6/);
});

test('one repeated comparison and reply cannot close two different questions in a new brief', () => {
  const value = plan();
  const motion = value.decisions.find(decision => decision.id === 'motion');
  const icons = value.decisions.find(decision => decision.id === 'icons');
  motion.candidates = structuredClone(icons.candidates).reverse();
  for (const candidate of motion.candidates) Object.assign(candidate, { action: 'Поворот', result: 'Видна фигура' });
  recordDelivery(value, motion);

  const combined = check(value);
  assert.deepEqual(combined.problems, [
    'Reused comparison and answer for icons, motion. Record the question answered and compare the other decisions separately.',
  ]);
  value.briefApproval = { ...evidence, decisionsDigest: combined.decisionsDigest };
  assert.equal(check(value, 'concept').ok, false, 'a repeated comparison cannot bypass the concept check');

  for (const candidate of motion.candidates) candidate.use = `Проверить движение ${candidate.id}`;
  recordDelivery(value, motion);
  assert.equal(check(value).ok, true, 'a batched response may record distinct applications of the same references');
  assert.equal(check(value, 'concept').ok, false, 'editing the comparison requires current brief approval');
});

test('one candidate is allowed after explicit fallback acceptance', () => {
  const value = plan();
  const item = value.decisions[0];
  item.status = 'fallback';
  item.reason = 'В целевом каталоге нет второго совместимого варианта';
  item.shortlistReason = item.reason;
  item.searches.push(search('21st.dev', 'component', 'revised theme'));
  item.candidates.splice(1);
  item.choice = 'a';
  recordDelivery(value, item);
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
  const theme = value.decisions.find(decision => decision.id === 'theme');
  value.decisions.find(decision => decision.id === 'assets').searches.push(...theme.searches);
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

test('broad visual questions keep every option in the ordinary chat output', () => {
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
    delete motion.candidates[1].result;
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
    assert.deepEqual(ready.data.questions, []);
    for (const decision of [typography, motion]) {
      for (const candidate of decision.candidates) {
        assert.ok(ready.data.message.includes(candidate.source));
        assert.ok(ready.data.message.includes(candidate.preview));
        assert.ok(ready.data.message.includes(`${candidate.id} — ${candidate.label}`));
      }
    }
    assert.ok(ready.data.message.includes('Ночные находки'));
    assert.ok(ready.data.message.includes('Камера показывает боковой стык'));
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

test('AMNESIA full briefing needs template, theme, components, Library, Tools and two Behance queries', () => {
  const full = selectedPlan();
  assert.equal(check(full, 'concept').ok, true);
  for (const [source, channel] of [
    ['21st.dev', 'template'], ['21st.dev', 'theme'], ['21st.dev', 'component'],
    ['horizonx.so', 'library'], ['horizonx.so', 'tools'], ['behance.net', 'gallery'],
  ]) {
    const value = structuredClone(full);
    for (const item of value.decisions) {
      item.searches = item.searches.filter(search => search.source !== source || search.channel !== channel);
    }
    assert.ok(check(value).problems.includes(`research: missing ${source}/${channel}`));
  }
  full.decisions.find(item => item.id === 'composition').searches.at(-1).query = routes.theme[1].query;
  assert.match(check(full).problems.join('\n'), /distinct Behance queries/);
});

test('a missing or altered delivery stops the AMNESIA concept even with a current brief digest', () => {
  const complete = selectedPlan();
  for (const alter of [
    item => { delete item.delivery; },
    item => { item.candidates[0].preview = 'previews/changed.png'; },
    item => { item.delivery.ref = item.response.ref; },
  ]) {
    const value = structuredClone(complete);
    alter(value.decisions.find(item => item.id === 'composition'));
    value.briefApproval.decisionsDigest = check(value).decisionsDigest;
    assert.match(check(value, 'concept').problems.join('\n'), /composition: record delivery/);
  }
  const main = complete.decisions.find(item => item.id === 'composition');
  main.status = 'open';
  const display = prepareInterview(complete, context, ['composition'], '/tmp/amnesia');
  assert.equal(display.ok, true, display.problems.join('\n'));
  assert.deepEqual(display.questions, []);
  for (const candidate of main.candidates) {
    assert.ok(display.message.includes(candidate.label));
    assert.ok(display.message.includes(candidate.preview));
  }
  main.candidates.pop();
  assert.match(prepareInterview(complete, context, ['composition'], '/tmp/amnesia').problems.join('\n'), /at least 6/);
});

test('focused motion covers all three sources and keeps explicitly retained decisions', () => {
  const value = plan();
  value.researchScope = 'focused';
  value.mainDecision = 'motion';
  for (const item of value.decisions) {
    if (item.id === 'motion') continue;
    item.status = 'retained';
    item.previousChoiceRef = `Desktop:original-${item.id}`;
  }
  const motion = value.decisions.find(item => item.id === 'motion');
  motion.searches.push(search('21st.dev', 'component', 'text reveal'),
    search('behance.net', 'gallery', 'site:behance.net/gallery title animation'));
  recordDelivery(value, motion);
  assert.equal(check(value).ok, true);
  motion.searches.find(item => item.source === 'horizonx.so').outcome = 'blocked';
  assert.match(check(value).problems.join('\n'), /approved replacement/);
  motion.searches.find(item => item.source === 'horizonx.so').fallbackApproval = evidence;
  assert.equal(check(value).ok, true);
  motion.searches.at(-1).query = 'title animation';
  assert.match(check(value).problems.join('\n'), /research: missing behance.net/);
});


test('MotionSites is required for full discovery and the active motion comparison', () => {
  const value = selectedPlan();
  const motion = value.decisions.find(item => item.id === 'motion');
  const native = motion.searches.pop();
  assert.ok(check(value, 'concept').problems.includes('research: missing motionsites.ai'));
  motion.status = 'open';
  const display = () => prepareInterview(value, context, ['motion'], '/tmp/amnesia');
  assert.ok(display().problems.includes('motion: missing motionsites.ai/designs'));
  motion.searches.push({ ...native, outcome: 'blocked' });
  assert.equal(display().ok, false);
  motion.searches.at(-1).fallbackApproval = evidence;
  assert.equal(display().ok, true);
  motion.searches.at(-1).channel = 'backgrounds';
  assert.ok(display().problems.includes('motion: missing motionsites.ai/designs'));
});

test('a secondary motion question needs six previews before it can be shown', () => {
  const value = plan();
  const motion = value.decisions.find(item => item.id === 'motion');
  motion.status = 'open';
  const display = () => prepareInterview(value, context, ['motion'], '/tmp/amnesia');
  assert.equal(display().ok, true);
  motion.candidates.pop();
  assert.ok(display().problems.includes('motion: show at least 6 candidate(s)'));
});
