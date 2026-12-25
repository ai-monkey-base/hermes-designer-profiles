import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { ensureReviewParts } from '../qa/review-parts.mjs';
import { verifyReviewSnapshot } from '../qa/review-snapshot.mjs';

const taskId = /^t_[a-z0-9]+$/;
const sha256 = /^[0-9a-f]{64}$/;

export function verifyReviewApproval(show, expected) {
  assert.equal(show.task?.id, expected.approval_card, 'Review approval card differs');
  assert.equal(show.task.status, 'done', 'Review approval is inactive');
  assert.equal(show.task.assignee, 'design-director', 'Review approval must come from the design director');
  assert.ok(show.parents.includes(expected.root), 'Review approval belongs to a different project');
  const approval = JSON.parse(show.task.body);
  for (const field of ['board', 'root', 'round', 'revision', 'review_task', 'scope', 'build_sha256']) {
    assert.equal(approval[field], expected[field], `Review approval differs on ${field}`);
  }
  if (expected.scope === 'production') {
    assert.ok(typeof expected.direction === 'string' && expected.direction.trim(), 'Missing approved direction');
    assert.equal(approval.direction, expected.direction, 'Review approval differs on direction');
    if (expected.comparison_sha256 !== undefined) assert.match(expected.comparison_sha256, sha256);
    assert.equal(approval.comparison_sha256, expected.comparison_sha256, 'Review approval differs on comparison_sha256');
  }
  assert.ok(typeof approval.owner_ref === 'string' && approval.owner_ref.trim(), 'Missing owner decision reference');
  return approval;
}

export async function prepareReviewEvidence(request, allowed) {
  assert.match(request.build_sha256, sha256);
  assert.ok(Array.isArray(request.reviews) && request.reviews.length, 'At least one review manifest is required');
  const manifestPaths = request.reviews.map(item => item.manifest);
  assert.deepEqual([...new Set(manifestPaths)].sort(), [...allowed].sort(), 'Review manifests differ from the scoped files');
  const textPaths = [];
  const mediaPaths = [];
  const sourcePaths = [];
  for (const item of request.reviews) {
    const { manifest, manifestBytes, reportBytes } = await verifyReviewSnapshot(item.manifest, { buildHash: request.build_sha256 });
    const directory = dirname(item.manifest);
    const documents = [
      [item.manifest, 'review_parts', manifestBytes],
      [manifest.qa_report_path, 'qa_parts', reportBytes],
    ];
    assert.ok(Array.isArray(item.frames) && item.frames.length, 'List the screenshots required for review');
    let frames = item.frames;
    if (manifest.motion_spec) {
      const spec = await readFile(manifest.motion_spec.path);
      assert.equal(createHash('sha256').update(spec).digest('hex'), manifest.motion_spec.sha256, 'Motion specification changed');
      const sceneIds = new Set(JSON.parse(spec).scenes.map(scene => scene.id));
      documents.push([manifest.motion_spec.path, 'motion_spec_parts', spec]);
      assert.ok(Array.isArray(item.gestures) && item.gestures.length, 'List the key gestures and their review frames');
      frames = frames.concat(item.gestures.flatMap(gesture => {
        assert.ok(sceneIds.has(gesture.id) && gesture.viewport && gesture.before && gesture.after,
          'A gesture needs its ID, viewport and before/after frames');
        assert.ok(gesture.accent || gesture.instant === true, 'An animated gesture needs an accent frame');
        const phases = [gesture.before, gesture.accent, gesture.after].filter(Boolean);
        assert.equal(new Set(phases).size, phases.length, 'Gesture phases need distinct published frames');
        return phases;
      }));
      const gestureReport = join(directory, 'gesture-report.json');
      const report = await readFile(gestureReport).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (report) {
        assert.equal(JSON.parse(report).build_sha256, request.build_sha256, 'Gesture report belongs to a different build');
        documents.push([gestureReport, 'gesture_parts', report]);
      }
    } else {
      assert.ok(!item.gestures?.length, 'Gesture review needs a motion manifest with a motion specification');
    }
    for (const key of new Set(frames)) {
      const file = manifest.media?.screenshots?.[key];
      assert.ok(file?.path, `Missing published review frame: ${key}`);
      mediaPaths.push(file.path);
    }
    for (const name of ['PRODUCT.md', 'DESIGN.md']) {
      if (manifest.briefs?.[name]) sourcePaths.push(manifest.briefs[name].path);
    }
    for (const input of item.inputs ?? []) {
      assert.ok(input && ['text', 'image'].includes(input.kind) && typeof input.path === 'string' &&
        input.path && !isAbsolute(input.path), 'Review input needs a relative path and kind text or image');
      assert.match(input.sha256, sha256, 'Review input needs a published SHA-256');
      const file = resolve(directory, input.path);
      const location = relative(directory, file);
      assert.ok(location && location !== '..' && !location.startsWith('..' + sep) && !isAbsolute(location),
        `Review input must be inside its assigned snapshot: ${input.path}`);
      assert.ok(await realpath(file) === file && (await lstat(file)).isFile(),
        `Review input must be a regular file: ${input.path}`);
      assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'), input.sha256,
        `Review input changed: ${input.path}`);
      (input.kind === 'image' ? mediaPaths : sourcePaths).push(file);
    }
    for (const [file, subdir, bytes] of documents) {
      assert.equal(dirname(file), directory, 'Review document must be inside its assigned manifest directory');
      assert.equal(await realpath(file), file, 'Review document must be a regular file inside its snapshot');
      assert.ok((await lstat(file)).isFile());
      assert.ok(bytes.equals(await readFile(file)), 'Review document changed during preflight');
      textPaths.push(...await ensureReviewParts(join(directory, subdir), file, bytes, request.build_sha256));
    }
  }
  return { textPaths, mediaPaths, sourcePaths };
}

export async function probeReviewFilesystem(command, directories, { textPaths, mediaPaths, sourcePaths = [] }) {
  const server = spawn(command, ['--read-only', '--confine-roots', ...directories], {
    stdio: ['pipe', 'pipe', 'ignore'],
    signal: AbortSignal.timeout(45_000),
  });
  server.on('error', () => server.stdout.destroy());
  server.stdin.on('error', () => server.stdout.destroy());
  const lines = createInterface({ input: server.stdout });
  const replies = lines[Symbol.asyncIterator]();
  let id = 0;
  const send = message => server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  async function request(method, params) {
    send({ id: ++id, method, params });
    for (;;) {
      const { value, done } = await replies.next();
      assert.ok(!done, 'Confined review-files process closed before answering');
      const response = JSON.parse(value);
      if (response.id !== id) continue;
      assert.ok(response.result && !response.result.isError, `Scoped ${params.name ?? method} failed for ${params.arguments?.path ?? 'preflight'}`);
      return response.result;
    }
  }
  try {
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'studio-review-preflight', version: '1' } });
    send({ method: 'notifications/initialized' });
    for (const path of textPaths) {
      const result = await request('tools/call', { name: 'read_text_file', arguments: { path } });
      assert.ok(JSON.stringify(result).length <= 22000, `Scoped result is too large to read safely: ${basename(path)}`);
    }
    for (const path of new Set(sourcePaths)) {
      await request('tools/call', { name: 'read_text_file', arguments: { path, head: 1 } });
    }
    for (const path of new Set(mediaPaths)) {
      const result = await request('tools/call', { name: 'read_media_file', arguments: { path } });
      assert.ok(result.content?.some(item => item.type === 'image'), `Scoped frame cannot be opened: ${basename(path)}`);
    }
  } finally {
    lines.close();
    server.stdin.end();
    server.kill();
  }
}

async function main() {
  const [requestFile, home, board, reviewTask, command, ...allowed] = process.argv.slice(2);
  const request = JSON.parse(await readFile(requestFile, 'utf8'));
  assert.equal(request.board, board);
  assert.equal(request.review_task, reviewTask);
  for (const id of [request.root, request.approval_card, reviewTask]) assert.match(id, taskId);
  assert.ok(new Set([request.root, request.approval_card, reviewTask]).size === 3);
  assert.ok(Number.isSafeInteger(request.round) && request.round > 0 && request.revision?.trim());
  assert.ok(['concept', 'production'].includes(request.scope));
  const show = id => execFileSync('hermes', ['kanban', '--board', board, 'show', id, '--json'],
      { encoding: 'utf8', env: { ...process.env, HERMES_HOME: home }, timeout: 15_000 });
  const checkReviewTask = () => {
    const { task, runs } = JSON.parse(show(reviewTask));
    assert.equal(task.id, reviewTask);
    assert.equal(task.assignee, 'design-critic', 'The review card must be assigned to design-critic');
    assert.equal(task.status, 'blocked', 'Hold the review card before preparing scoped access');
    assert.ok(!task.current_run_id && !task.worker_pid && !runs.some(run => run.status === 'running'),
      'A review worker is already assigned');
  };
  const showApproval = () => {
    const output = show(request.approval_card);
    assert.ok(Buffer.byteLength(output) <= 12000, 'Review approval needs a compact Kanban card');
    return verifyReviewApproval(JSON.parse(output), request);
  };
  checkReviewTask();
  const approval = showApproval();
  const evidence = await prepareReviewEvidence(request, allowed);
  await probeReviewFilesystem(command, [...new Set(allowed.map(dirname))], evidence);
  assert.deepEqual(showApproval(), approval, 'Review approval changed during preflight');
  checkReviewTask();
  console.log(`Review preflight PASS: ${reviewTask}, ${request.build_sha256}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
