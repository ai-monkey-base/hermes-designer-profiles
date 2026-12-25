import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { prepareInterview, validateDecisions } from '../profiles/design-director/skills/motion-art-direction/decision-gate.mjs';

const gate = fileURLToPath(new URL('../profiles/design-director/skills/motion-art-direction/decision-gate.mjs', import.meta.url));
const context = { board: 'studio-design', root: 'test-ui4', round: 2, revision: 'rev3', scope: 'storefront' };
const comparisonDigest = 'a'.repeat(64);
const evidence = { revision: context.revision, ref: 'Desktop:124' };
const visualIntent = {
  priority: 'visual',
  notice: 'Крупный аппетитный разрез',
  action: 'Добавить следующий слой',
  outcome: 'Локальная витрина с одним рецептом',
  subject: { description: 'Один клубничный кусок', desktop: 'frames/desktop.png',
    mobile: 'frames/mobile.png', response: evidence },
  references: [{ source: 'https://example.test/berrybell', evidence: 'frames/reference.png',
    checks: [{ state: 'Первый экран на телефоне', expected: 'Фон переходит в фон страницы без края подложки' }] }],
};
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

function recordDelivery(value, item, directory = '/tmp') {
  const original = item.status;
  item.status = 'open';
  const interview = prepareInterview(value, context, [item.id], directory);
  item.status = original;
  assert.equal(interview.ok, true, interview.problems.join('\n'));
  item.delivery = { ...evidence, ref: `Desktop:show-${item.id}`, comparisonDigest: interview.comparisons[item.id] };
}

function writeArtifact(directory, path, bytes) {
  writeFileSync(join(directory, path), bytes);
  return { path, sha256: createHash('sha256').update(bytes).digest('hex') };
}

const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1sAAAAASUVORK5CYII=', 'base64');
const otherPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAIAAAAW4yFwAAAADklEQVR4nGP4zwAE/xkACP8B/0AhLC4AAAAASUVORK5CYII=', 'base64');

function plan() {
  const ids = ['theme', 'typography', 'composition', 'icons', 'controls', 'navigation', 'motion', 'assets', 'catalog', 'product', 'cart'];
  const value = {
    ...context,
    scope: 'storefront',
    mode: 'interactive',
    researchScope: 'full',
    mainDecision: 'composition',
    visualIntent: structuredClone(visualIntent),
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

test('a visual-first brief requires a shown subject and observable reference checks before motion options', () => {
  const value = plan();
  delete value.visualIntent.subject.mobile;
  value.visualIntent.references[0].checks = [];
  value.decisions.find(item => item.id === 'motion').status = 'open';
  const problems = prepareInterview(value, context, ['motion'], '/tmp').problems;
  assert.ok(problems.includes('visualIntent: show the subject on desktop and mobile and record the owner response'));
  assert.ok(problems.includes('visualIntent: each reference needs preview evidence and observable state checks'));
});

test('a balanced brief cannot skip evidence for a new subject and composition', () => {
  const value = plan();
  value.visualIntent.priority = 'balanced';
  delete value.visualIntent.subject;
  for (const id of ['composition', 'assets']) {
    const item = value.decisions.find(decision => decision.id === id);
    Object.assign(item, { status: 'specified', choice: 'Новый ASCII-портрет в новой сетке', observation: 'Действия рядом с портретом' });
  }
  const result = check(value);
  assert.ok(result.problems.includes('compositionPlan: record how the new composition will be built'));
  assert.ok(result.problems.includes('visualIntent: show the subject on desktop and mobile and record the owner response'));
});

test('an approved single-proof composition still requires actual sources and its reviewed preview', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-composition-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  value.visualIntent.priority = 'balanced';
  value.visualIntent.reviewState = 'entry';
  const source = 'https://example.test/entry';
  const promptSource = 'https://example.test/lighting';
  value.compositionPlan = {
    mode: 'assemble',
    direction: 'Одна тёмная композиция с портретом и тремя действиями',
    parts: [
      { id: 'entry', useMode: 'adapt', source, kind: 'code', use: 'Взять форму, применить типографику проекта' },
      { id: 'lighting', useMode: 'adapt', source: promptSource, kind: 'prompt',
        use: 'Смена света на портрете при выборе роли' },
      { id: 'portrait', useMode: 'original', use: 'Подготовить портрет с читаемыми глазами',
        reason: 'Локальные ассеты и проверенные каталоги не дали подходящий ракурс' },
    ],
  };
  const run = (stage, extra = {}) => validateDecisions(value, {
    ...context, directory, stage, comparisonDigest, comparisonChoice: 'a', ...extra,
  });
  const brief = run('brief');
  assert.deepEqual(brief.problems, ['compositionPlan.firstScreen: map critical blocks for the two assembled first screens']);
  // An older brief already had approval for this exact digest before the A/B requirement.
  value.briefApproval = { ...evidence, decisionsDigest: brief.decisionsDigest };
  assert.match(run('concept').problems.join('\n'), /entry: record the acquired source/);
  value.referenceFiles = { entry: {
    kind: 'code', source, rights: 'Local test fixture', approval: evidence,
    ...writeArtifact(directory, 'entry.html', Buffer.from('<form><button>Войти</button></form>')),
  } };
  assert.match(run('concept').problems.join('\n'), /lighting: record the acquired source/);
  value.referenceFiles.lighting = {
    kind: 'prompt', source: promptSource, rights: 'Local test fixture', approval: evidence,
    ...writeArtifact(directory, 'lighting.txt', Buffer.from('<html>Preview only</html>')),
  };
  assert.match(run('concept').problems.join('\n'), /lighting: source file or SHA-256/);
  Object.assign(value.referenceFiles.lighting, writeArtifact(directory, 'lighting.txt',
    Buffer.from('Change the portrait lighting once when the visitor selects a role.')));
  assert.equal(run('concept').ok, true, run('concept').problems.join('\n'));
  assert.match(run('preview').problems.join('\n'), /compositionPreview/);
  const desktop = writeArtifact(directory, 'journey-entry-desktop-no-preference-1.png', tinyPng);
  const mobile = writeArtifact(directory, 'journey-entry-mobile-no-preference-1.png', otherPng);
  value.compositionPreview = {
    build_sha256: comparisonDigest,
    desktop, mobile, probeTask: 't_probe',
    review: {
      task: 't_review', build_sha256: comparisonDigest, decisionsDigest: brief.decisionsDigest, variant: 'a', verdict: 'ACCEPT',
      frames: { desktop: desktop.sha256, mobile: mobile.sha256 },
      observations: {
        composition: 'Взгляд первым цепляется за лицо, форма следует в том же ритме',
        typography: 'Текст формы читается рядом с крупным заголовком',
        visual: 'Глаза видны в обоих кадрах',
        mobile: 'Три действия остаются над портретом, без наложения',
        references: 'Из исходного компонента использована форма с согласованным масштабом',
      },
    },
  };
  const show = () => run('preview', { comparisonDigest });
  assert.equal(show().ok, true, show().problems.join('\n'));
  value.conceptApproval = { ...evidence, decisionsDigest: brief.decisionsDigest, comparisonDigest, choice: 'a' };
  assert.equal(run('production').ok, true, run('production').problems.join('\n'));
  value.compositionPreview.review.frames.mobile = desktop.sha256;
  assert.match(show().problems.join('\n'), /review/);
  assert.equal(run('production').ok, false);
  value.compositionPreview.review.frames.mobile = mobile.sha256;
  value.compositionPreview.review.verdict = 'REQUEST_CHANGES';
  assert.match(show().problems.join('\n'), /review/);
  value.compositionPreview.review.verdict = 'ACCEPT';
  assert.match(run('preview', { comparisonDigest: 'b'.repeat(64) }).problems.join('\n'), /current build/);
  assert.match(run('preview', { comparisonChoice: 'b' }).problems.join('\n'), /this variant/);
  value.compositionPreview.review.decisionsDigest = 'b'.repeat(64);
  assert.match(show().problems.join('\n'), /accepted review/);
  value.compositionPreview.review.decisionsDigest = brief.decisionsDigest;
  delete value.compositionPreview.review.observations.typography;
  assert.match(show().problems.join('\n'), /typography/);
  writeFileSync(join(directory, mobile.path), tinyPng);
  assert.match(show().problems.join('\n'), /desktop and mobile PNG/);
});

test('assembled Luna screens bind reviewed frames or an interactive owner choice to the frozen build', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-first-screen-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  const source = 'https://example.test/portrait';
  value.visualIntent.reviewState = 'feed-to-profile';
  value.compositionPlan = {
    mode: 'assemble',
    direction: 'Одна Luna и два расположения медиа и предложений',
    firstScreen: { header: { a: 'portrait', b: 'portrait' }, media: { a: 'media', b: 'media' },
      offers: { a: 'offers', b: 'offers' } },
    parts: [
      { id: 'portrait', useMode: 'adapt', source, kind: 'code', use: 'Ведущий портрет',
        component: 'PortraitHeader', preserve: 'Ник и действие у нижнего края', target: '#profile-header' },
      { id: 'offers', useMode: 'original', use: 'Встреча и заказ с ценой', target: '#offers',
        reason: 'Готовые блоки рассчитаны на подписки',
        checked: [{ source: 'https://example.test/plans', reason: 'Цена подписки вместо цены за встречу' }] },
      { id: 'media', useMode: 'original', use: 'Личные фото и видео Luna', target: '#media',
        reason: 'Редакционная галерея отделена от профиля',
        checked: [{ source: 'https://example.test/media', reason: 'Галерея ведёт на отдельную страницу' }] },
      { id: 'gallery', useMode: 'reference', source: 'https://example.test/gallery', use: 'Крупный просмотр после клика' },
    ],
  };
  const run = (stage, comparisonChoice, options = {}) => validateDecisions(value, {
    ...context, directory, stage, comparisonDigest, comparisonChoice, ...options,
  });
  value.compositionPlan.firstScreen.header.b = 'gallery';
  assert.match(run('brief').problems.join('\n'), /header\/b.*insertion point/);
  value.compositionPlan.parts[3].target = '#viewer';
  assert.match(run('brief').problems.join('\n'), /header\/b.*concrete source/);
  value.compositionPlan.firstScreen.header.b = 'portrait';
  const [checked] = value.compositionPlan.parts[1].checked;
  value.compositionPlan.parts[1].checked = [];
  assert.match(run('brief').problems.join('\n'), /offers\/a.*checked sources/);
  value.compositionPlan.parts[1].checked = [checked];
  const brief = run('brief');
  assert.equal(brief.ok, true, brief.problems.join('\n'));
  value.briefApproval = { ...evidence, decisionsDigest: brief.decisionsDigest };
  assert.match(run('concept').problems.join('\n'), /portrait: record the acquired source/);
  value.referenceFiles = { portrait: {
    kind: 'code', source, rights: 'Local test fixture', approval: evidence,
    ...writeArtifact(directory, 'portrait.html', Buffer.from('<header>Luna</header>')),
  } };
  assert.equal(run('concept').ok, true, run('concept').problems.join('\n'));

  const frames = {};
  const screenshots = {};
  const variants = {};
  const files = [];
  for (const variant of ['a', 'b']) {
    frames[variant] = {};
    const file = writeArtifact(directory, `${variant}.html`, Buffer.from(`<main>${variant}</main>`));
    files.push(file);
    for (const viewport of ['desktop', 'mobile']) {
      const key = `concept-${variant}-${viewport}`;
      const png = Buffer.concat([tinyPng, Buffer.from(key)]);
      frames[variant][viewport] = screenshots[key] = writeArtifact(directory, `${key}.png`, png);
    }
    variants[variant] = {
      verdict: 'ACCEPT',
      frames: { desktop: frames[variant].desktop.sha256, mobile: frames[variant].mobile.sha256 },
      observations: { composition: 'Портрет ведёт к офферу', typography: 'Ник и цена читаются',
        visual: 'Лицо открыто', mobile: 'Оба блока видны', references: 'Сохранили действие у края' },
      blocks: {
        header: { part: 'portrait', file: file.path, observation: 'Ник и действие остались у края на обоих кадрах' },
        media: { part: 'media', file: file.path, observation: 'Фото и клипы доступны в профиле' },
        offers: { part: 'offers', file: file.path, observation: 'Цена и действие читаются на обоих кадрах' },
      },
    };
  }
  const qaReport = {
    stage: 'concept-preview', qa_status: 'PASS', build_sha256: comparisonDigest,
    checks: ['desktop', 'mobile'].map(viewport => ({
      viewport, status: 'PASS', concepts: { a: { frame: `concept-a-${viewport}` }, b: { frame: `concept-b-${viewport}` } },
    })),
    review_snapshot: { build_sha256: comparisonDigest, files, media: { screenshots } },
  };
  const publishQa = () => writeArtifact(directory, 'qa.json', Buffer.from(JSON.stringify(qaReport)));
  value.compositionPreview = {
    build_sha256: comparisonDigest, probeTask: 't_probe', qa: publishQa(), frames,
    review: { task: 't_review', build_sha256: comparisonDigest, decisionsDigest: brief.decisionsDigest, variants },
  };
  assert.equal(run('preview', 'a').ok, true, run('preview', 'a').problems.join('\n'));
  value.conceptApproval = { ...evidence, decisionsDigest: brief.decisionsDigest, comparisonDigest, choice: 'a' };
  assert.equal(run('production', 'a').ok, true, run('production', 'a').problems.join('\n'));
  variants.b.verdict = 'REQUEST_CHANGES';
  assert.equal(run('preview', 'a').ok, true, run('preview', 'a').problems.join('\n'));
  assert.match(run('preview', 'b').problems.join('\n'), /chosen A\/B variant/);
  variants.b.blocks.header.file = 'unpublished.html';
  assert.match(run('production', 'a').problems.join('\n'), /b\/header.*frozen implementation/);
  variants.b.blocks.header.file = 'b.html';
  variants.b.frames.mobile = frames.a.mobile.sha256;
  assert.match(run('preview', 'a').problems.join('\n'), /concept-b-mobile/);
  variants.b.frames.mobile = frames.b.mobile.sha256;
  const variantB = variants.b;
  delete variants.b;
  assert.match(run('preview', 'a').problems.join('\n'), /independent verdict for b/);
  variants.b = variantB;

  value.compositionPlan.firstScreenReview = 'owner';
  const revised = run('brief');
  assert.equal(revised.ok, true, revised.problems.join('\n'));
  value.briefApproval.decisionsDigest = revised.decisionsDigest;
  const preview = value.compositionPreview;
  preview.decisionsDigest = revised.decisionsDigest;
  preview.review.decisionsDigest = revised.decisionsDigest;
  assert.match(run('preview', 'b').problems.join('\n'), /chosen A\/B variant/);
  delete preview.review;
  delete preview.probeTask;
  preview.blocks = { a: variants.a.blocks, b: variants.b.blocks };
  const comparison = run('preview');
  assert.equal(comparison.ok, true, comparison.problems.join('\n'));
  assert.deepEqual(comparison.message.split('\n').filter(line => line.startsWith('MEDIA:')),
    ['a-desktop', 'a-mobile', 'b-desktop', 'b-mobile'].map(key => `MEDIA:${join(directory, `concept-${key}.png`)}`));
  assert.equal(run('production', 'a').ok, false);
  value.conceptApproval = { ...evidence, decisionsDigest: revised.decisionsDigest, comparisonDigest,
    choice: 'a', presentationRef: 'Desktop:four-frames', framesDigest: comparison.framesDigest };
  assert.equal(run('production', 'a').ok, true, run('production', 'a').problems.join('\n'));
  assert.equal(run('production', 'b').ok, false);

  value.conceptApproval.presentationRef = value.conceptApproval.ref;
  assert.match(run('production', 'a').problems.join('\n'), /separate owner choice/);
  value.conceptApproval.presentationRef = 'Desktop:four-frames';
  const previous = preview.blocks.b.media.file;
  preview.blocks.b.media.file = 'unpublished.html';
  assert.match(run('preview').problems.join('\n'), /b\/media.*frozen implementation/);
  preview.blocks.b.media.file = previous;
  const newFrame = writeArtifact(directory, 'concept-b-mobile-new.png', Buffer.concat([tinyPng, Buffer.from('new frame')]));
  frames.b.mobile = screenshots['concept-b-mobile'] = newFrame;
  preview.qa = publishQa();
  assert.equal(run('preview').ok, true);
  assert.match(run('production', 'a').problems.join('\n'), /displayed four-frame comparison/);
  value.mode = 'autonomous';
  assert.match(run('brief').problems.join('\n'), /owner review applies to a new interactive/);

  await t.test('Desktop owner approval comes from two active native journal messages', t => {
    value.mode = 'interactive';
    value.compositionPlan.firstScreenReview = 'desktop-owner';
    const updated = run('brief');
    assert.equal(updated.ok, true, updated.problems.join('\n'));
    value.briefApproval.decisionsDigest = updated.decisionsDigest;
    preview.decisionsDigest = updated.decisionsDigest;
    assert.match(run('preview').problems.join('\n'), /directory named by its SHA-256/);
    for (const pair of Object.values(frames)) {
      for (const frame of Object.values(pair)) {
        const bytes = readFileSync(join(directory, frame.path));
        mkdirSync(join(directory, frame.sha256));
        frame.path = join(frame.sha256, frame.path);
        writeFileSync(join(directory, frame.path), bytes);
      }
    }
    preview.qa = publishQa();
    const shown = run('preview');
    assert.equal(shown.ok, true, shown.problems.join('\n'));
    assert.match(shown.message, /A, B или доработать\?/);

    const hermesHome = join(directory, 'hermes');
    const desktop = { profile: 'fixture-director', sessionId: 'local-fixture' };
    const profileHome = join(hermesHome, 'profiles', desktop.profile);
    mkdirSync(profileHome, { recursive: true });
    const db = new DatabaseSync(join(profileHome, 'state.db'));
    t.after(() => db.close());
    db.exec(`
      CREATE TABLE sessions (id TEXT, source TEXT, created_source TEXT, profile_name TEXT, cwd TEXT);
      CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, message_uid TEXT,
        finish_reason TEXT, active INTEGER DEFAULT 1, compacted INTEGER DEFAULT 0, display_kind TEXT,
        _compressed_summary INTEGER DEFAULT 0, display_metadata TEXT, platform_message_id TEXT);
    `);
    db.prepare(`INSERT INTO sessions VALUES (?, 'local', 'desktop', ?, ?)`).run(desktop.sessionId, desktop.profile, directory);
    const write = db.prepare(`INSERT INTO messages
      (id, session_id, role, content, message_uid, finish_reason, display_metadata, platform_message_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    const nativeSubmission = JSON.stringify({
      submission_id: 'a1b2c3d4-1234-1234-1234-123456789abc',
      gateway_input_owner: 'b1b2c3d4-1234-1234-1234-123456789abc',
    });
    const reply = (id, content, metadata = nativeSubmission) =>
      write.run(id, desktop.sessionId, 'user', content, id.toString(16).padStart(32, '0'), null, metadata, 'desktop-input');
    const post = (id, content) =>
      write.run(id, desktop.sessionId, 'assistant', content, id.toString(16).padStart(32, '0'), 'stop', null, null);
    const capture = () => run('desktop-choice', 'b', { desktop, hermesHome });
    const production = () => run('production', 'b', { hermesHome });

    assert.match(capture().problems.join('\n'), /four approved frame paths/);
    reply(1, 'B');
    post(2, shown.message.replace(/^MEDIA:.*\n/m, ''));
    assert.match(capture().problems.join('\n'), /four approved frame paths/);
    post(3, shown.message);
    assert.match(capture().problems.join('\n'), /reply choosing this variant must follow/);
    reply(4, 'B', '{}');
    assert.match(capture().problems.join('\n'), /reply choosing this variant must follow/);
    reply(5, 'Доработать');
    assert.match(capture().problems.join('\n'), /reply choosing this variant must follow/);
    reply(6, 'Выбираю B.\nУсловия видны раньше.');
    assert.equal(production().ok, false);
    const result = capture();
    assert.equal(result.ok, true, result.problems.join('\n'));
    assert.equal(result.conceptApproval.desktop.presentationUid, '3'.padStart(32, '0'));
    assert.equal(result.conceptApproval.desktop.replyUid, '6'.padStart(32, '0'));
    value.conceptApproval = { ...result.conceptApproval };
    assert.equal(production().ok, true, production().problems.join('\n'));
    reply(7, 'Какой итог проверки?');
    assert.equal(production().ok, true, production().problems.join('\n'));

    const otherPair = shown.message.replace(/^MEDIA:.*\n/m, `MEDIA:${join(directory, 'c'.repeat(64), 'different.png')}\n`);
    db.prepare('UPDATE messages SET content = ? WHERE id = 4').run(otherPair);
    db.exec("UPDATE messages SET role='assistant', finish_reason='stop' WHERE id = 4");
    assert.match(production().problems.join('\n'), /newer Desktop comparison/);
    db.exec('DELETE FROM messages WHERE id = 4');
    db.exec('UPDATE messages SET active = 0 WHERE id=6');
    assert.match(production().problems.join('\n'), /reply choosing this variant must follow/);
    db.exec('UPDATE messages SET active = 1 WHERE id=6');
    value.conceptApproval.presentationRef = 'Desktop:unverified-text';
    assert.match(production().problems.join('\n'), /references differ/);
    value.conceptApproval = result.conceptApproval;
    db.exec("UPDATE sessions SET created_source = 'cli'");
    assert.match(production().problems.join('\n'), /original Desktop chat/);
  });
});

test('reuse cannot bypass composition review when the main asset or registration flow changes', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-reused-composition-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  const source = 'https://example.test/imago';
  value.visualIntent.priority = 'balanced';
  delete value.visualIntent.subject;
  value.researchScope = 'reuse';
  value.baseline = { ref: 'Desktop:239', comparisonDigest };
  value.referenceArtifacts = true;
  value.mainDecision = 'composition';
  value.decisions = value.decisions.map(({ id, question, choice }) => ({
    id, question, choice, status: 'retained', previousChoiceRef: value.baseline.ref, response: evidence,
  }));
  const assets = value.decisions.find(item => item.id === 'assets');
  Object.assign(assets, { status: 'specified', choice: source, observation: 'Бабочка под карточкой' });
  const controls = value.decisions.find(item => item.id === 'controls');
  Object.assign(controls, { status: 'specified', choice: 'Два пути', observation: 'Появляются после Sign up' });
  const run = stage => check(value, stage, { ...context, directory });
  assert.match(run('brief').problems.join('\n'), /compositionPlan: record how/);
  assets.impact = 'secondary';
  Object.assign(assets, { useMode: 'adapt', artifactKind: 'asset' });
  const incomplete = run('brief');
  value.briefApproval = { ...evidence, decisionsDigest: incomplete.decisionsDigest };
  value.conceptApproval = { ...evidence, decisionsDigest: incomplete.decisionsDigest, comparisonDigest, choice: 'a' };
  assert.match(run('production').problems.join('\n'), /compositionPreview: record the static preview/);
  assert.match(run('brief').problems.join('\n'), /visualIntent: name the changed state/);
  assert.match(run('brief').problems.join('\n'), /visualIntent: name the original style roles/);
  value.compositionPlan = {
    mode: 'assemble', direction: 'Оригинальная форма с новым фоном',
    parts: [{ id: 'assets', useMode: 'adapt', kind: 'asset', source, use: 'В кадре видны крылья бабочки' }],
  };
  value.visualIntent.subject = structuredClone(visualIntent.subject);
  value.visualIntent.reviewState = 'signup';
  value.visualIntent.styleRoles = ['heading', 'primary', 'field', 'back'];
  assert.match(run('brief').problems.join('\n'), /compositionPlan: record what stays/);
  value.compositionPlan.preserve = 'Оригинальный компонент формы Liquid; его сетка и поля сохраняются.';
  value.compositionPlan.parts[0].target = 'AsciiLiquidLogin.customImageSrc';
  const sourceFile = writeArtifact(directory, 'liquid.tsx', Buffer.from('export const Liquid = () => <form />;'));
  value.baseline.sourceFile = sourceFile.path;
  value.baseline.sourceSha256 = sourceFile.sha256;
  value.referenceFiles = { assets: {
    kind: 'asset', source, rights: 'Local test fixture', approval: evidence,
    ...writeArtifact(directory, 'imago.png', tinyPng),
  } };
  const brief = run('brief');
  assert.equal(brief.ok, true, brief.problems.join('\n'));
  value.briefApproval = { ...evidence, decisionsDigest: brief.decisionsDigest };
  value.conceptApproval = { ...evidence, decisionsDigest: brief.decisionsDigest, comparisonDigest, choice: 'a' };
  assert.equal(run('concept').ok, true, run('concept').problems.join('\n'));
  writeFileSync(join(directory, 'liquid.tsx'), 'different component');
  assert.match(run('concept').problems.join('\n'), /baseline: verify the original/);
  writeFileSync(join(directory, 'liquid.tsx'), 'export const Liquid = () => <form />;');
  const desktop = writeArtifact(directory, 'journey-signup-desktop-no-preference-1.png', tinyPng);
  const login = writeArtifact(directory, 'journey-signup-mobile-no-preference-before.png', otherPng);
  value.compositionPreview = {
    build_sha256: comparisonDigest, desktop, mobile: login, probeTask: 't_probe',
    review: {
      task: 't_review', build_sha256: comparisonDigest, decisionsDigest: brief.decisionsDigest, variant: 'a',
      verdict: 'ACCEPT', frames: { desktop: desktop.sha256, mobile: login.sha256 },
      observations: { composition: 'Действия в исходной карточке', typography: 'Подписи переносятся',
        visual: 'Бабочка за карточкой', mobile: 'Оба действия в видимой области',
        references: 'Исходная сетка сохранена', preservation: 'Форма импортирована, изображение входит в customImageSrc' },
    },
  };
  assert.match(run('preview').problems.join('\n'), /desktop and mobile frames for signup/);
  assert.equal(run('production').ok, false);
  value.compositionPreview.mobile = writeArtifact(directory, 'journey-signup-mobile-no-preference-2.png', otherPng);
  assert.match(run('preview').problems.join('\n'), /after the same action/);
  value.compositionPreview.mobile = writeArtifact(directory, 'journey-signup-mobile-no-preference-1.png', otherPng);
  delete value.compositionPreview.review.observations.preservation;
  assert.match(run('preview').problems.join('\n'), /review preservation/);
  value.compositionPreview.review.observations.preservation = 'У исходной формы сохранены поля и порядок; бабочка в родном фоне.';
  assert.match(run('preview').problems.join('\n'), /style parity.*QA report/);
  const qa = {
    build_sha256: comparisonDigest, qa_status: 'PASS',
    checks: ['desktop', 'mobile'].map(viewport => ({
      viewport, status: 'PASS', journeys: [{ id: 'signup', mode: 'no-preference', steps: [
        { frame: `journey-signup-${viewport}-no-preference-1`, styleMatches: ['heading', 'primary'] },
        { frame: `journey-signup-${viewport}-no-preference-2`, styleMatches: ['field', 'back'] },
      ] }],
    })),
  };
  const recordQa = () => {
    value.compositionPreview.qa = writeArtifact(directory, 'qa.json', Buffer.from(JSON.stringify(qa)));
  };
  recordQa();
  assert.equal(run('preview').ok, true, run('preview').problems.join('\n'));
  assert.equal(run('production').ok, true, run('production').problems.join('\n'));
  qa.checks[1].journeys[0].steps[1].styleMatches = ['back'];
  recordQa();
  assert.match(run('preview').problems.join('\n'), /style parity.*mobile.*field/);
  qa.checks[1].journeys[0].steps[1].styleMatches = ['field', 'back'];
  qa.build_sha256 = 'b'.repeat(64);
  recordQa();
  assert.match(run('production').problems.join('\n'), /style parity.*QA report/);
  qa.build_sha256 = comparisonDigest;
  recordQa();
  value.compositionPreview.probeTask = value.compositionPreview.review.task;
  assert.match(run('production').problems.join('\n'), /separate probe and critic cards/);
});

test('adaptation keeps concrete owner choices and reuses an approved composition without a new comparison', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-owner-source-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  value.referenceArtifacts = true;
  value.researchScope = 'reuse';
  value.baseline = { ref: 'Desktop:239', comparisonDigest };
  value.mainDecision = 'site-template';
  value.decisions = value.decisions.map(({ id, question, choice }) => ({
    id, question, choice, status: 'retained', previousChoiceRef: 'Desktop:239', response: evidence,
  }));
  value.decisions.push({
    id: 'site-template', question: 'Основа локальной адаптации', status: 'specified',
    choice: 'briefs/parfait-builder.html', observation: 'Дуга выбора на desktop, ряд на mobile',
    useMode: 'adapt', artifactKind: 'code', response: evidence,
  });
  const approved = check(value);
  assert.equal(approved.ok, true, approved.problems.join('\n'));
  value.briefApproval = { ...evidence, decisionsDigest: approved.decisionsDigest };
  assert.match(check(value, 'concept', { ...context, directory }).problems.join('\n'), /acquired source/);
  value.referenceFiles = { 'site-template': {
    ...writeArtifact(directory, 'parfait-builder.html', Buffer.from('<main>Owner supplied fixture</main>')),
    source: 'briefs/parfait-builder.html', kind: 'code', rights: 'Originally supplied by the owner for local preview', approval: evidence,
  } };
  assert.equal(check(value, 'concept', { ...context, directory }).ok, true);
  value.decisions.find(item => item.id === 'motion').status = 'open';
  assert.ok(check(value).problems.includes('research: reuse cannot contain an open visual comparison'));
});

test('a layered asset brief needs a usable source route, ordered changes and fixed setup', () => {
  const value = plan();
  const states = [
    { id: 'sponge', change: 'Виден открытый корж' },
    { id: 'filling', change: 'Добавляется клубничная прослойка' },
    { id: 'cream', change: 'Добавляется крем' },
    { id: 'berries', change: 'Добавляются ягоды' },
  ];
  value.visualIntent.imageSeries = {
    states,
    fixed: { camera: 'Один ракурс в три четверти', lighting: 'Мягкий свет слева', framing: 'Одна тарелка и масштаб' },
  };
  assert.ok(check(value).problems.includes('imageSeries: record a source or production route for the complete series'));
  value.visualIntent.imageSeries.route = { kind: 'generate', ref: 'Desktop:gen-approval' };
  assert.equal(check(value).ok, true, check(value).problems.join('\n'));
  for (const provider of ['fal', 'openrouter']) {
    value.visualIntent.imageSeries.route.provider = provider;
    assert.equal(check(value).ok, true, check(value).problems.join('\n'));
  }
  states[3].id = states[2].id;
  assert.ok(check(value).problems.includes('imageSeries: name distinct states and the visible change in each'));
});

test('rejecting A and B or closing the panel keeps the decision open', () => {
  const value = selectedPlan();
  const item = value.decisions.find(decision => decision.id === 'theme');
  item.status = 'open';
  delete item.response;
  assert.ok(check(value, 'brief').problems.includes('theme: awaiting a decision'));
  assert.equal(check(value, 'production').ok, false);
});

test('a ready-made source enters the comparison and a new pick invalidates the old approval', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-reference-source-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = selectedPlan();
  value.referenceArtifacts = true;
  const item = value.decisions.find(decision => decision.id === 'product');
  item.searches.push({ source: 'HorizonX Library', query: 'meridian-runway', result: 'Код HTML/CSS/JS' });
  item.candidates.pop();
  item.candidates.push({
    id: 'meridian', source: 'https://horizonx.so/explore/meridian-runway', preview: 'previews/meridian.png',
    observation: 'Приближение по точкам интереса', use: 'Витрина фигурок', useMode: 'adapt', format: 'HTML/CSS/JS',
    rights: 'Проверить доступ к лицензированному пакету перед получением',
    capture: writeArtifact(directory, 'meridian.png', tinyPng),
  });
  item.candidates.at(-1).label = 'Meridian';
  item.choice = 'meridian';
  item.artifactKind = 'code';
  // Only this real catalogue candidate requires locally saved media.
  recordDelivery(value, item, directory);
  const run = stage => check(value, stage, { ...context, directory });
  const approved = run('brief');
  assert.equal(approved.ok, true, approved.problems.join('\n'));
  assert.match(run('production').problems.join('\n'), /brief approval/);
  value.briefApproval = { ...evidence, decisionsDigest: approved.decisionsDigest };
  assert.match(run('concept').problems.join('\n'), /acquired source/);
  value.referenceFiles = { product: {
    ...writeArtifact(directory, 'meridian.html', Buffer.from('<main>Chosen fixture</main>')),
    source: item.candidates.at(-1).source, kind: 'code', rights: 'Author permits use in the fixture', approval: evidence,
  } };
  assert.equal(run('concept').ok, true, run('concept').problems.join('\n'));
  assert.equal(run('concept').decisionsDigest, approved.decisionsDigest);
  value.referenceFiles.product.source = 'https://horizonx.so/explore/another-source';
  assert.match(run('concept').problems.join('\n'), /acquired source/);
  value.referenceFiles.product.source = item.candidates.at(-1).source;
  writeFileSync(join(directory, 'meridian.html'), 'different file');
  assert.match(run('concept').problems.join('\n'), /source file or SHA-256/);
  item.candidates.at(-1).rights = '';
  assert.match(run('brief').problems.join('\n'), /usage terms/);
});

test('a fitting ready-made site is offered as a whole site before a subject mock', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-ready-site-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  delete value.visualIntent.subject;
  const item = value.decisions.find(decision => decision.id === 'composition');
  item.status = 'open';
  const candidate = item.candidates[0];
  Object.assign(candidate, {
    label: 'Stone Mill Matcha',
    source: 'https://motionsites.ai/design/stone-mill-matcha',
    format: 'Готовый HTML через MotionSites Studio',
    useMode: 'adapt',
    capture: writeArtifact(directory, 'stone-mill-matcha.png', tinyPng),
    readySite: { fit: 'Японская витрина чая', changes: 'Заменить бренд и оставить каталог без оплаты' },
  });
  const present = () => prepareInterview(value, context, [item.id], directory);
  const interview = present();
  assert.equal(interview.ok, true, interview.problems.join('\n'));
  assert.match(interview.message, /Stone Mill Matcha/);
  assert.match(interview.message, /Скачать и использовать целиком/);
  assert.match(interview.message, /Скачать и доработать.*Заменить бренд и оставить каталог без оплаты/);
  value.visualIntent.subject = structuredClone(visualIntent.subject);
  value.referenceArtifacts = true;
  Object.assign(item, { status: 'accepted', choice: candidate.id, artifactKind: 'prompt',
    delivery: { ...evidence, ref: 'Desktop:show-ready-site', comparisonDigest: interview.comparisons[item.id] } });
  assert.match(check(value, 'brief', { ...context, directory }).problems.join('\n'), /requires the original code/);
  item.artifactKind = 'code';
  const brief = check(value, 'brief', { ...context, directory });
  assert.equal(brief.ok, true, brief.problems.join('\n'));
  value.briefApproval = { ...evidence, decisionsDigest: brief.decisionsDigest };
  assert.match(check(value, 'concept', { ...context, directory }).problems.join('\n'), /acquired source/);
  value.referenceFiles = { composition: {
    ...writeArtifact(directory, 'stone-mill-matcha.html', Buffer.from('<!doctype html><main>Fixture site</main>')),
    source: candidate.source, kind: 'code', rights: 'Local test fixture', approval: evidence,
  } };
  assert.equal(check(value, 'concept', { ...context, directory }).ok, true);

  item.status = 'open';
  delete value.visualIntent.subject;
  candidate.useMode = 'reference';
  assert.match(present().problems.join('\n'), /offer a ready-made site as an adaptable source/);
  delete candidate.readySite;
  assert.match(present().problems.join('\n'), /show the subject on desktop and mobile/);
});

test('adaptation verifies the chosen format instead of treating a preview as the source', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-artifact-kind-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  value.referenceArtifacts = true;
  const source = 'https://horizonx.so/explore/example';
  const decision = { id: 'site-template', status: 'specified', question: 'Which source?',
    choice: source, observation: 'Editable hero elements', useMode: 'adapt', response: evidence };
  value.decisions.push(decision);
  const run = stage => check(value, stage, { ...context, directory });
  assert.match(run('brief').problems.join('\n'), /choose the source format/);
  function approve(kind) {
    decision.artifactKind = kind;
    const brief = run('brief');
    assert.equal(brief.ok, true, brief.problems.join('\n'));
    value.briefApproval = { ...evidence, decisionsDigest: brief.decisionsDigest };
  }
  function receipt(kind, path, bytes, extra = {}) {
    value.referenceFiles = { 'site-template': { kind, source, rights: 'Fixture scope', approval: evidence,
      ...writeArtifact(directory, path, bytes), ...extra } };
  }
  approve('prompt');
  receipt('prompt', 'prompt.txt', tinyPng);
  assert.match(run('concept').problems.join('\n'), /source file or SHA-256/);
  receipt('prompt', 'prompt.txt', Buffer.from('Create the supplied layout with editable controls.'));
  assert.equal(run('concept').ok, true);

  approve('code');
  receipt('code', 'template.zip', tinyPng);
  assert.match(run('concept').problems.join('\n'), /source file or SHA-256/);
  receipt('code', 'component.tsx', Buffer.from('export default function Hero() {}'));
  assert.equal(run('concept').ok, true);

  approve('figma');
  const designUrl = 'https://www.figma.com/design/ExampleKey/Workspace?node-id=1-7';
  receipt('figma', 'figma.png', tinyPng, { designUrl });
  assert.match(run('concept').problems.join('\n'), /source file or SHA-256/);
  receipt('figma', 'figma.json', Buffer.from(JSON.stringify({
    fileKey: 'ExampleKey', nodeId: '1:8', layers: ['Heading', 'Product image'], ref: 'Figma:read-layers',
  })), { designUrl });
  assert.match(run('concept').problems.join('\n'), /source file or SHA-256/);
  receipt('figma', 'figma.json', Buffer.from(JSON.stringify({
    fileKey: 'ExampleKey', nodeId: '1:7', layers: ['Heading', 'Product image'], ref: 'Figma:read-layers',
  })), { designUrl });
  assert.equal(run('concept').ok, true);
});

test('the 21st, HorizonX, Behance and MotionSites results need local media before showing the shortlist', t => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-reference-previews-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = plan();
  const item = value.decisions.find(decision => decision.id === 'composition');
  item.status = 'open';
  const sources = ['https://21st.dev/example', 'https://horizonx.so/explore/example', 'https://www.behance.net/gallery/123/example',
    'https://studio.motionsites.ai/design/example'];
  for (const [index, source] of sources.entries()) {
    item.candidates[index].source = source;
    item.candidates[index].preview = `${source}/preview.png`;
  }
  const run = () => prepareInterview(value, context, ['composition'], directory);
  assert.equal(run().ok, false);
  assert.equal(run().problems.filter(problem => problem.includes('saved preview')).length, sources.length);
  for (const index of sources.keys()) {
    item.candidates[index].capture = writeArtifact(directory, `preview-${index}.png`, tinyPng);
  }
  const ready = run();
  assert.equal(ready.ok, true, ready.problems.join('\n'));
  for (const index of sources.keys()) assert.ok(ready.message.includes(`MEDIA:${join(directory, `preview-${index}.png`)}`));
  const path = join(directory, 'DECISIONS.json');
  writeFileSync(path, JSON.stringify(value));
  const cli = spawnSync(process.execPath, [gate, 'interview', path, context.board, context.root, context.round,
    context.revision, context.scope, item.id], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), ready);
  writeFileSync(join(directory, 'preview-1.png'), '<html>Sign in</html>');
  assert.match(run().problems.join('\n'), /saved preview/);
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

test('a short visual comparison with a public preview uses the chat and requires explicit fallback acceptance', () => {
  const value = plan();
  const item = value.decisions[0];
  item.status = 'fallback';
  item.reason = 'В целевом каталоге нет второго совместимого варианта';
  item.shortlistReason = item.reason;
  item.searches.push(search('21st.dev', 'component', 'revised theme'));
  item.candidates.splice(1);
  item.candidates[0].preview = 'https://example.test/preview';
  item.choice = 'a';
  item.status = 'open';
  const interview = prepareInterview(value, context, [item.id], '/tmp');
  assert.equal(interview.ok, true, interview.problems.join('\n'));
  assert.deepEqual(interview.questions, []);
  assert.match(interview.message, /https:\/\/example\.test\/preview/);
  item.status = 'fallback';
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
  assert.match(check(value).problems.join('\n'), /show the subject on desktop and mobile/);
  value.visualIntent.subject.assessmentRef = 'Desktop:director-assessment';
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

test('focused motion covers all four sources and keeps explicitly retained decisions', () => {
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

test('MotionSites is required even for a focused visual question without motion', () => {
  const value = plan();
  value.researchScope = 'focused';
  for (const item of value.decisions) {
    if (item.id === 'composition') continue;
    item.status = 'retained';
    item.previousChoiceRef = `Desktop:original-${item.id}`;
  }
  const composition = value.decisions.find(item => item.id === 'composition');
  assert.ok(check(value).problems.includes('research: missing motionsites.ai'));
  composition.status = 'open';
  assert.ok(prepareInterview(value, context, ['composition'], '/tmp').problems.includes('research: missing motionsites.ai'));
  composition.searches.push(search('motionsites.ai', 'designs', 'collectible store hero'));
  recordDelivery(value, composition);
  composition.status = 'accepted';
  assert.equal(check(value).ok, true, check(value).problems.join('\n'));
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

test('a ready composition can be shown while a separate motion choice awaits research', () => {
  const value = plan();
  value.researchScope = 'focused';
  const composition = value.decisions.find(item => item.id === 'composition');
  const motion = value.decisions.find(item => item.id === 'motion');
  composition.status = 'open';
  composition.searches.push(search('motionsites.ai', 'designs', 'creator profile layout'));
  motion.status = 'open';
  motion.searches = [];

  const interview = prepareInterview(value, context, ['composition'], '/tmp');
  assert.equal(interview.ok, true, interview.problems.join('\n'));
  for (const candidate of composition.candidates) {
    assert.ok(interview.message.includes(candidate.preview));
  }
  for (const ids of [['motion'], ['composition', 'motion']]) {
    const result = prepareInterview(value, context, ids, '/tmp');
    assert.equal(result.ok, false);
    assert.ok(result.problems.includes('motion: missing motionsites.ai/designs'));
  }
  assert.ok(check(value).problems.includes('motion: awaiting a decision'));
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

test('main and secondary comparisons show all candidates above six', () => {
  const value = plan();
  for (const id of ['composition', 'motion']) {
    const item = value.decisions.find(decision => decision.id === id);
    for (const option of ['g', 'h', 'i']) {
      item.candidates.push({
        ...item.candidates[0],
        id: option,
        label: `Вариант ${option} для ${id}`,
        source: `https://example.test/${id}/${option}`,
        preview: `previews/${id}-${option}.png`,
      });
    }
    item.choice = 'i';
    item.status = 'open';
    const display = prepareInterview(value, context, [id], '/tmp');
    assert.equal(display.ok, true, display.problems.join('\n'));
    assert.deepEqual(display.questions, []);
    for (const candidate of item.candidates) {
      assert.ok(display.message.includes(candidate.label));
      assert.ok(display.message.includes(candidate.preview));
    }
    item.status = 'accepted';
    item.delivery.comparisonDigest = display.comparisons[id];
  }
  const result = check(value);
  assert.equal(result.ok, true, result.problems.join('\n'));
});
