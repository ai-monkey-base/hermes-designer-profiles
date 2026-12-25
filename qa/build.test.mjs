import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { measureTechnology } from '../examples/technology/qa.mjs';
import { readBuild } from './preview.mjs';
import { buildDigest, summarizeQa } from './run.mjs';
import { parseJourneySpec, readMotionSpec } from './motion-scenes.mjs';
import { proveBuild } from './build-provenance.mjs';
import { faceSupportsWeight } from './concept-spec.mjs';
import { reviewViewports } from './review-coverage.mjs';
import { prepareReviewEvidence, verifyReviewApproval } from '../scripts/studio-review-preflight.mjs';
import { prepareReviewInput, publishReviewSnapshot, publishVisualPackage, readReviewBrief,
  readVisualPackage, resolveReviewSourcesRoot, verifyReviewSnapshot } from './review-snapshot.mjs';

test('a static journey can publish the initial state without a synthetic interaction', () => {
  const journey = {
    id: 'auth', before: { selector: 'main', attribute: 'data-state', value: 'initial' },
    captureBefore: true, steps: [],
  };
  const parse = () => parseJourneySpec(JSON.stringify({ journeys: [journey] }));
  assert.deepEqual(parse(), [journey]);
  journey.captureBefore = 'true';
  assert.throws(parse, /captureBefore must be a boolean/);
  journey.captureBefore = false;
  assert.throws(parse, /click\/press steps or captureBefore/);
});

test('a journey can compare styles to visible original controls by role', () => {
  const journey = {
    id: 'signup', before: { selector: 'main', attribute: 'data-state', value: 'login' },
    styleBaseline: { primary: '#continue' },
    steps: [{
      action: { type: 'click', selector: '#signup' },
      expect: { selector: 'main', attribute: 'data-state', value: 'roles' },
      styleMatches: { primary: '.role-button' },
    }],
  };
  const parse = () => parseJourneySpec(JSON.stringify({ journeys: [journey] }));
  assert.deepEqual(parse(), [journey]);
  journey.steps[0].styleMatches = { back: '.role-button' };
  assert.throws(parse, /roles in styleBaseline/);
});

test('a short QA result retains failure status and links while full review evidence remains intact', () => {
  const qa = {
    stage: 'concept-preview',
    qa_status: 'PASS',
    build_path: '/tmp/site',
    build_sha256: 'a'.repeat(64),
    qa_report: '/tmp/qa.json',
    checks: [{ viewport: 'mobile', status: 'PASS' }],
    review_snapshot: {
      manifest_path: '/tmp/review/review.json', qa_report_path: '/tmp/review/qa.json',
      screenshots: { mobile: '/tmp/mobile.png' },
    },
  };
  const summary = summarizeQa(qa);
  assert.equal(summary.qa_status, 'PASS');
  assert.equal(summary.build_sha256, qa.build_sha256);
  assert.equal(summary.qa_report, qa.qa_report);
  assert.equal(summary.stage, qa.stage);
  assert.deepEqual(summary.review_snapshot, {
    manifest_path: '/tmp/review/review.json',
    qa_report_path: '/tmp/review/qa.json',
  });
  assert.deepEqual(qa.review_snapshot.screenshots, { mobile: '/tmp/mobile.png' });
  const failure = summarizeQa({ ...qa, qa_status: 'FAIL', review_snapshot: undefined,
    checks: [...qa.checks, { viewport: 'desktop', status: 'FAIL' }] });
  assert.deepEqual(failure.failed_viewports, ['desktop']);
  assert.equal(failure.qa_status, 'FAIL');
  assert.equal(failure.review_snapshot, undefined);
});

test('final review checks frozen build, current briefs and published media', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-review-verification-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const build = join(temp, 'build');
  const briefDirectory = join(temp, 'approved');
  await Promise.all([mkdir(build), mkdir(briefDirectory)]);
  const index = join(build, 'index.html');
  const product = join(briefDirectory, 'PRODUCT.md');
  const frame = join(temp, 'frame.png');
  await Promise.all([
    writeFile(index, 'verified build'), writeFile(product, 'approved product'),
    writeFile(join(briefDirectory, 'DESIGN.md'), 'approved design'), writeFile(frame, 'captured frame'),
  ]);
  const git = (...args) => execFileSync('git', args, { cwd: temp, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', 'build/index.html');
  git('-c', 'user.name=Studio QA', '-c', 'user.email=studio@example.invalid', 'commit', '-qm', 'QA fixture');
  const gitRevision = git('rev-parse', 'HEAD');
  const buildHash = await buildDigest(build);
  const proof = await proveBuild({ workspace: temp, source: build, revision: gitRevision, buildHash });
  const coverage = Object.fromEntries(reviewViewports.map(([viewport, width, height]) =>
    [viewport, { width, height, frame: `review-${viewport}-opening`, horizontal_overflow: false, axe: { violations: [], incomplete: [] } }]));
  const screenshots = Object.fromEntries(await Promise.all(Object.values(coverage).map(async ({ frame: key }) => {
    const file = join(temp, `${key}.png`);
    await writeFile(file, 'fixture frame');
    return [key, file];
  })));
  const qa = { qa_status: 'PASS', git_sha: gitRevision, build_path: build, build_sha256: buildHash,
    build_proof: proof, review_coverage: coverage,
    checks: [{ viewport: 'mobile', status: 'PASS' }], screenshots: { ...screenshots, mobile: frame } };
  const snapshot = await publishReviewSnapshot(join(temp, 'review'), join(temp, 'output'), build, [], qa, undefined,
    { brief: await readReviewBrief(briefDirectory) });
  const verify = overrides => verifyReviewSnapshot(snapshot.manifest_path,
    { briefDirectory, gitRevision, buildHash, sourceCheckout: temp, ...overrides });
  assert.equal((await verify()).manifest.build_sha256, buildHash);
  for (const [parts, file] of [['qa_parts', 'qa.json'], ['review_parts', 'review.json']]) {
    const index = JSON.parse(await readFile(join(snapshot.path, parts, 'index.json'), 'utf8'));
    assert.equal(index.build_sha256, buildHash);
    const bytes = await Promise.all(index.parts.map(async part => {
      const bytes = await readFile(join(snapshot.path, parts, part.file));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), part.sha256);
      assert.ok(bytes.length <= 5000);
      return bytes;
    }));
    assert.deepEqual(Buffer.concat(bytes), await readFile(join(snapshot.path, file)));
  }
  const request = { build_sha256: buildHash, reviews: [{ manifest: snapshot.manifest_path, frames: ['mobile'] }] };
  const evidence = await prepareReviewEvidence(request, [snapshot.manifest_path]);
  assert.deepEqual(evidence.mediaPaths, [snapshot.screenshots.mobile]);
  assert.deepEqual(evidence.sourcePaths, ['PRODUCT.md', 'DESIGN.md'].map(name => join(snapshot.path, name)));
  await assert.rejects(prepareReviewEvidence(request, []), /scoped files/);
  const absentFrame = { ...request, reviews: [{ manifest: snapshot.manifest_path, frames: ['missing-accent'] }] };
  await assert.rejects(prepareReviewEvidence(absentFrame, [snapshot.manifest_path]), /Missing published review frame/);
  const baseline = [{ path: 'baseline/profile.png', kind: 'image', content: 'selected baseline frame' },
    { path: 'baseline/source.html', kind: 'text', content: '<main>Selected profile composition</main>' }];
  const withInputs = inputs => prepareReviewEvidence({
    ...request, reviews: [{ ...request.reviews[0], inputs }],
  }, [snapshot.manifest_path]);
  const inputs = baseline.map(({ path, kind, content }) => ({
    path, kind, sha256: createHash('sha256').update(content).digest('hex'),
  }));
  await assert.rejects(withInputs(inputs), /ENOENT.*profile\.png/);
  await mkdir(join(snapshot.path, 'baseline'));
  await Promise.all(baseline.map(({ path, content }) => writeFile(join(snapshot.path, path), content)));
  const completeEvidence = await withInputs(inputs);
  assert.deepEqual(completeEvidence.mediaPaths, [...evidence.mediaPaths, join(snapshot.path, baseline[0].path)]);
  assert.deepEqual(completeEvidence.sourcePaths, [...evidence.sourcePaths, join(snapshot.path, baseline[1].path)]);
  await assert.rejects(withInputs([{ ...inputs[1], path: '../../approved/PRODUCT.md' }]), /inside its assigned snapshot/);
  await symlink(product, join(snapshot.path, 'baseline/linked.md'));
  await assert.rejects(withInputs([{ ...inputs[1], path: 'baseline/linked.md' }]), /regular file/);
  await writeFile(join(snapshot.path, baseline[1].path), 'different source');
  await assert.rejects(withInputs(inputs), /Review input changed.*source\.html/);
  const { tablet, ...incompleteCoverage } = coverage;
  const incomplete = await publishReviewSnapshot(join(temp, 'review'), join(temp, 'incomplete'), build, [],
    { ...qa, review_coverage: incompleteCoverage }, undefined, { brief: await readReviewBrief(briefDirectory) });
  await assert.rejects(verifyReviewSnapshot(incomplete.manifest_path, { briefDirectory, gitRevision, buildHash, sourceCheckout: temp }),
    /Missing review viewport tablet/);
  await assert.rejects(verify({ gitRevision: 'b'.repeat(40) }), /Git SHA differs/);
  await assert.rejects(verify({ buildHash: 'b'.repeat(64) }), /differs from the engineering card/);
  await writeFile(product, 'next round');
  await assert.rejects(verify(), /Published brief is stale: PRODUCT.md/);
  await writeFile(product, 'approved product');
  await writeFile(snapshot.screenshots.mobile, 'changed frame');
  await assert.rejects(verify(), /Published package file changed/);
  await rm(snapshot.screenshots.mobile);
  await assert.rejects(verify(), { code: 'ENOENT' });
  await writeFile(index, 'changed candidate');
  await assert.rejects(verify(), /Frozen build digest changed/);
  await assert.rejects(proveBuild({ workspace: temp, source: build, revision: gitRevision, buildHash: await buildDigest(build) }),
    /Build bytes differ from the Git reproduction/);
});

test('a scoped review accepts only the current Kanban permission for that attempt’s build', () => {
  const expected = { board: 'studio-design', root: 't_f00', round: 7, revision: 'rev1',
    approval_card: 't_a00', review_task: 't_c00', scope: 'concept', build_sha256: 'a'.repeat(64) };
  const body = { ...expected, owner_ref: 't_f00#comment-317' };
  const show = { task: { id: expected.approval_card, status: 'done', assignee: 'design-director',
    body: JSON.stringify(body) }, parents: [expected.root] };
  assert.deepEqual(verifyReviewApproval(show, expected), body);
  assert.throws(() => verifyReviewApproval({ ...show, task: { ...show.task, status: 'archived' } }, expected),
    /approval is inactive/);
  assert.throws(() => verifyReviewApproval(show, { ...expected, build_sha256: 'b'.repeat(64) }),
    /differs on build_sha256/);
  assert.throws(() => verifyReviewApproval({ ...show, parents: ['t_other'] }, expected), /different project/);
  const production = { ...expected, scope: 'production', direction: 'B', comparison_sha256: 'c'.repeat(64) };
  const selection = { ...show, task: { ...show.task, body: JSON.stringify({ ...production, owner_ref: body.owner_ref }) } };
  assert.equal(verifyReviewApproval(selection, production).direction, 'B');
  assert.throws(() => verifyReviewApproval(selection, { ...production, comparison_sha256: 'd'.repeat(64) }),
    /differs on comparison_sha256/);
});

test('font weights compare CSS keyword descriptors with computed numeric weights', () => {
  assert.ok(faceSupportsWeight('normal', 400));
  assert.ok(faceSupportsWeight('bold', 700));
  assert.ok(faceSupportsWeight('300 700', 550));
  assert.ok(!faceSupportsWeight('normal', 700));
});

test('build digest binds names and bytes independently of output directory', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-digest-'));
  try {
    const first = join(temp, 'first');
    const second = join(temp, 'second');
    await mkdir(first);
    await mkdir(second);
    await writeFile(join(first, 'index.html'), 'same contents');
    await writeFile(join(second, 'index.html'), 'same contents');
    const firstDigest = await buildDigest(first);
    assert.equal(firstDigest, await buildDigest(second));
    await rename(join(second, 'index.html'), join(second, 'other.html'));
    assert.notEqual(firstDigest, await buildDigest(second));
    await writeFile(join(first, 'index.html'), 'new contents');
    assert.notEqual(firstDigest, await buildDigest(first));
    await symlink(join(first, 'index.html'), join(first, 'linked.html'));
    await assert.rejects(() => buildDigest(first), /Unexpected build entry: linked.html/);
  } finally {
    await rm(temp, { force: true, recursive: true });
  }
});

test('B5 checks the budget against the bytes frozen for preview', async t => {
  const build = await mkdtemp(join(tmpdir(), 'studio-b5-budget-'));
  t.after(() => rm(build, { force: true, recursive: true }));
  await mkdir(join(build, 'assets'));
  const entry = join(build, 'assets', 'index-test.js');
  await writeFile(entry, Buffer.alloc(37891, ' '));
  const frozen = await readBuild(build);

  await writeFile(entry, Buffer.alloc(5883, ' '));
  const initial = new Set(['assets/index-test.js']);
  assert.throws(() => measureTechnology(frozen, initial), /Initial JS is 37891 bytes/);
  assert.equal(measureTechnology(await readBuild(build), initial).initial_js_bytes, 5883);
  await writeFile(join(build, 'startup.js'), Buffer.alloc(60 * 1024, ' '));
  const startupBuild = await readBuild(build);
  initial.add('startup.js');
  assert.throws(() => measureTechnology(startupBuild, initial), /Initial JS is 67323 bytes/);
});

test('publication resumes with the same package and protects the published receipt', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-package-retry-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  const source = join(temp, 'source');
  const shared = join(temp, 'shared');
  await mkdir(source);
  const entry = async (name, bytes) => {
    const path = join(source, name);
    await writeFile(path, bytes);
    return { path, sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const file = join(source, 'receipt.json');
  const receipt = {
    visual_card_id: 't_retry',
    manifest: await entry('ASSETS.md', 'Approved synthetic package'),
    assets: [{ ...await entry('approved.svg', '<svg/>'), scene: 'house-on-slope' }],
    previews: [await entry('preview.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5sAAAAASUVORK5CYII=', 'base64'))],
  };
  await writeFile(file, JSON.stringify(receipt));
  const review = await publishVisualPackage(shared, await readVisualPackage(file));
  const published = join(shared, 'package-t_retry', 'package.json');
  const before = await readFile(published);
  assert.deepEqual(await publishVisualPackage(shared, await readVisualPackage(file)), review);

  receipt.assets[0] = { ...await entry('approved.svg', '<svg><path/></svg>'), scene: 'house-on-slope' };
  await writeFile(file, JSON.stringify(receipt));
  await assert.rejects(publishVisualPackage(shared, await readVisualPackage(file)), /already published with different contents/);
  assert.deepEqual(await readFile(published), before);

  const { assets, ...legacy } = review;
  const legacyBytes = JSON.stringify(legacy, null, 2) + '\n';
  await writeFile(published, legacyBytes);
  const reissueError = /Legacy package t_retry has no recorded web assets\. Reissue it under a new visual_card_id\./;
  await assert.rejects(publishVisualPackage(shared, await readVisualPackage(file)), reissueError);

  receipt.assets = [{ ...await entry('approved.svg', '<svg/>'), scene: assets[0].scene }];
  await writeFile(file, JSON.stringify(receipt));
  await assert.rejects(publishVisualPackage(shared, await readVisualPackage(file)), reissueError);

  receipt.visual_card_id = 't_reissued';
  await writeFile(file, JSON.stringify(receipt));
  const reissued = await publishVisualPackage(shared, await readVisualPackage(file));
  assert.equal(reissued.visual_card_id, 't_reissued');
  assert.deepEqual(reissued.assets, assets);
  assert.equal(await readFile(published, 'utf8'), legacyBytes);
});

test('review input rejects symlinks outside the selected source list', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-review-input-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  const source = join(temp, 'source');
  await mkdir(join(source, 'src'), { recursive: true });
  await writeFile(join(source, 'src', 'real-style.css'), 'body { color: black; }');
  await symlink('real-style.css', join(source, 'src', 'style.css'));
  await assert.rejects(prepareReviewInput(source, join(temp, 'input'), ['src/real-style.css']),
    /Unexpected build entry: src\/style\.css/);
});

test('review snapshots use the studio root across task checkouts and role homes', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-review-root-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  const workspace = join(temp, 'parallel', 'checkout');
  const studioHome = join(temp, 'studio-home');
  const reviewRoot = join(temp, 'shared-review');
  const engineerHome = join(studioHome, 'profiles', 'frontend-engineer');
  await mkdir(engineerHome, { recursive: true });

  await assert.rejects(resolveReviewSourcesRoot(workspace, undefined, { HERMES_HOME: engineerHome }), /Configure the shared Studio review root/);
  await writeFile(join(studioHome, 'studio-review-sources.path'), reviewRoot + '\n');
  assert.equal(await resolveReviewSourcesRoot(workspace, undefined, { HERMES_HOME: engineerHome }), reviewRoot);
  assert.equal(await resolveReviewSourcesRoot(workspace, undefined, { HERMES_HOME: studioHome }), reviewRoot);
  await assert.rejects(resolveReviewSourcesRoot(workspace, join(workspace, 'wrong'), { HERMES_HOME: engineerHome }), /differs from Studio review root/);
  assert.equal(await resolveReviewSourcesRoot(workspace, undefined, {}), join(workspace, '.studio', 'p5', 'review-sources'));
});

test('motion follow-up actions are bound to recording and require a state check', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-recording-config-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  const path = join(temp, 'motion.json');
  const spec = JSON.parse(await readFile(new URL('../examples/motion-stories/motion-scenes.json', import.meta.url), 'utf8'));
  await writeFile(path, JSON.stringify(spec));
  const [, chapter] = await readMotionSpec(path);
  assert.equal(chapter.followUp[0].action.type, 'press');

  spec.scenes[1].record = false;
  await writeFile(path, JSON.stringify(spec));
  await assert.rejects(readMotionSpec(path), /followUp requires record/);
  spec.scenes[1].record = true;
  delete spec.scenes[1].followUp[0].expect;
  await writeFile(path, JSON.stringify(spec));
  await assert.rejects(readMotionSpec(path), /action\/expect steps/);
});

test('motion specs keep desktop wheel and mobile swipe separate, including the recorded reversal', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-swipe-config-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  const path = join(temp, 'motion.json');
  const spec = JSON.parse(await readFile(new URL('../examples/motion-stories/scroll-pilot/lenis-scenes.json', import.meta.url), 'utf8'));
  await writeFile(path, JSON.stringify(spec));
  const [scene] = await readMotionSpec(path);
  assert.equal(scene.action.type, 'wheel');
  assert.equal(scene.mobileAction.type, 'swipe');
  assert.equal(scene.followUp[0].mobileAction.direction, 'down');
  spec.scenes[0].action = scene.mobileAction;
  await writeFile(path, JSON.stringify(spec));
  await assert.rejects(readMotionSpec(path), /action must be click, press, or wheel/);
  spec.scenes[0].action = scene.action;
  spec.scenes[0].mobileAction.distance = 0;
  await writeFile(path, JSON.stringify(spec));
  await assert.rejects(readMotionSpec(path), /mobileAction must be/);
});

test('published movie and filmstrip share a review key and a frozen build', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-motion-review-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  const output = join(temp, 'build');
  await mkdir(output);
  const clip = join(output, 'gesture.webm');
  const frames = join(output, 'gesture.png');
  await writeFile(clip, 'clip bytes');
  await writeFile(frames, 'frame bytes');
  const qa = { qa_status: 'PASS', build_path: output, build_sha256: 'build-digest', checks: [],
    screenshots: { gesture: frames }, recordings: { gesture: clip } };
  const brief = { 'PRODUCT.md': Buffer.from('mock product'), 'DESIGN.md': Buffer.from('approved design') };
  const motionSpec = Buffer.from('{"scenes":[]}');
  const snapshot = await publishReviewSnapshot(join(temp, 'shared'), output, output, [], qa, undefined, { brief, motionSpec });
  const manifest = JSON.parse(await readFile(snapshot.manifest_path, 'utf8'));
  assert.equal(manifest.build_sha256, qa.build_sha256);
  assert.equal(await readFile(manifest.recordings.gesture, 'utf8'), 'clip bytes');
  assert.equal(await readFile(manifest.screenshots.gesture, 'utf8'), 'frame bytes');
  assert.equal(await readFile(manifest.briefs['DESIGN.md'].path, 'utf8'), 'approved design');
  assert.equal(manifest.briefs['DESIGN.md'].sha256, createHash('sha256').update(brief['DESIGN.md']).digest('hex'));
  assert.deepEqual(await readFile(manifest.motion_spec.path), motionSpec);
  assert.equal(manifest.motion_spec.sha256, createHash('sha256').update(motionSpec).digest('hex'));
  const report = await readFile(manifest.qa_report_path);
  assert.equal(createHash('sha256').update(report).digest('hex'), manifest.qa_report_sha256);
});
