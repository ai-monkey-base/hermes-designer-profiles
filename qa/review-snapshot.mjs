import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { cp, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { buildFiles, readBuild, snapshotDigest } from './preview.mjs';
import { parseJourneySpec, parseMotionSpec } from './motion-scenes.mjs';
import { verifyBuildProof } from './build-provenance.mjs';
import { reviewViewports, verifyReviewAudit, verifyReviewCoverage } from './review-coverage.mjs';
import { publishReviewParts } from './review-parts.mjs';

const sourceExtensions = new Set(['.css', '.html', '.js', '.jsx', '.mjs', '.ts', '.tsx', '.svg']);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function readPackageFile(entry, root) {
  if (!isAbsolute(entry?.path ?? '') || !/^[0-9a-f]{64}$/.test(entry.sha256 ?? '')) {
    throw new Error('Package file requires an absolute path and published SHA-256');
  }
  const location = relative(root, await realpath(entry.path));
  if (isAbsolute(location) || location === '..' || location.startsWith('..' + sep) ||
      !(await lstat(entry.path)).isFile()) {
    throw new Error(`Package file must be inside its directory: ${entry.path}`);
  }
  const bytes = await readFile(entry.path);
  if (digest(bytes) !== entry.sha256) throw new Error(`Published package file changed: ${entry.path}`);
  return bytes;
}

export async function readVisualPackage(file) {
  const receipt = JSON.parse(await readFile(file, 'utf8'));
  if (!/^[a-zA-Z0-9_-]+$/.test(receipt.visual_card_id ?? '') ||
      !Array.isArray(receipt.assets) || !receipt.assets.length ||
      !isAbsolute(receipt.manifest?.path ?? '') || basename(receipt.manifest.path) !== 'ASSETS.md') {
    throw new Error('Package receipt requires visual_card_id, assets and ASSETS.md');
  }
  const root = await realpath(dirname(receipt.manifest.path));
  const manifest = await readPackageFile(receipt.manifest, root);
  for (const asset of receipt.assets) {
    if (!/^[a-zA-Z0-9_-]+$/.test(asset.scene ?? '')) throw new Error('Package asset requires a scene ID');
    await readPackageFile(asset, root);
  }
  return { receipt, root, manifest };
}

export async function prepareReviewInput(source, input, paths) {
  const selected = [...new Set(paths)];
  for (const path of selected) {
    if (isAbsolute(path) || path.split(/[\\/]/).some(part => !part || part.startsWith('.')) ||
        !sourceExtensions.has(extname(path))) {
      throw new Error(`Invalid --review-source: ${path}. Use a source file path relative to the fixture.`);
    }
  }
  await cp(source, input, {
    recursive: true,
    filter: path => !['.git', 'node_modules'].includes(basename(path)),
  });
  if (!(await lstat(input)).isDirectory()) throw new Error('Review input must be a regular directory');
  await buildFiles(input);
  const root = await realpath(input);
  return Promise.all(selected.map(async path => {
    const file = join(input, path);
    if (relative(root, await realpath(file)) !== path.split('/').join(sep) || !(await stat(file)).isFile()) {
      throw new Error(`Review source must be a regular file in the captured fixture: ${path}`);
    }
    return { path, sha256: digest(await readFile(file)) };
  }));
}

export async function resolveReviewSourcesRoot(workspace, directory, env = process.env) {
  const explicit = directory ?? env.STUDIO_REVIEW_SOURCES;
  if (!env.HERMES_HOME) return resolve(workspace, explicit ?? '.studio/p5/review-sources');
  const home = resolve(env.HERMES_HOME);
  const studioHome = basename(dirname(home)) === 'profiles' ? dirname(dirname(home)) : home;
  const marker = join(studioHome, 'studio-review-sources.path');
  let configured;
  try {
    configured = (await readFile(marker, 'utf8')).trim();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (explicit) return resolve(workspace, explicit);
    throw new Error(`Missing ${marker}. Configure the shared Studio review root before running QA.`);
  }
  if (!isAbsolute(configured)) throw new Error(`Expected an absolute review root in ${marker}`);
  if (explicit && resolve(workspace, explicit) !== resolve(configured)) {
    throw new Error(`Requested review root differs from Studio review root: ${configured}`);
  }
  return configured;
}

export async function readReviewBrief(directory) {
  return Object.fromEntries(await Promise.all(['PRODUCT.md', 'DESIGN.md'].map(async name => {
    const path = join(directory, name);
    if (!(await lstat(path)).isFile()) throw new Error(`Brief must be a regular file: ${path}`);
    return [name, await readFile(path)];
  })));
}

export async function publishVisualPackage(root, { receipt, root: packageRoot, manifest }) {
  if (!Array.isArray(receipt.previews) || !receipt.previews.length) {
    throw new Error('Package review requires PNG previews');
  }
  await mkdir(root, { recursive: true });
  const path = join(await realpath(root), `package-${receipt.visual_card_id}`);
  const temp = await mkdtemp(join(root, '.pending-'));
  try {
    await writeFile(join(temp, 'ASSETS.md'), manifest);
    const previews = [];
    for (const entry of receipt.previews) {
      if (extname(entry.path ?? '') !== '.png') throw new Error('Expected a PNG package preview');
      const name = `preview-${previews.length + 1}.png`;
      await writeFile(join(temp, name), await readPackageFile(entry, packageRoot));
      previews.push({ ...entry, review_path: join(path, name) });
    }
    const review = {
      visual_card_id: receipt.visual_card_id,
      manifest_path: join(path, 'ASSETS.md'),
      manifest_sha256: receipt.manifest.sha256,
      assets: receipt.assets,
      previews,
    };
    await writeFile(join(temp, 'package.json'), JSON.stringify(review, null, 2) + '\n');
    try {
      await rename(temp, path);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code) || !(await lstat(path)).isDirectory()) throw error;
      const [staged, published] = await Promise.all([readBuild(temp), readBuild(path)]);
      const previous = JSON.parse(published.get('package.json').toString('utf8'));
      if (!Object.hasOwn(previous, 'assets')) {
        throw new Error(`Legacy package ${receipt.visual_card_id} has no recorded web assets. Reissue it under a new visual_card_id.`);
      }
      if (staged.size !== published.size ||
          [...staged].some(([name, bytes]) => !published.has(name) || !bytes.equals(published.get(name)))) {
        throw new Error(`Package already published with different contents: ${receipt.visual_card_id}`);
      }
      return previous;
    }
    return review;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function publishReviewSnapshot(root, output, input, files, qa, visualPackage,
  { brief, motionSpec, journeySpec, conceptSpec, assetsDoc } = {}) {
  await mkdir(root, { recursive: true });
  const path = join(await realpath(root), basename(output));
  const temp = await mkdtemp(join(root, '.pending-'));
  try {
    for (const entry of files) {
      const bytes = await readFile(join(input, entry.path));
      if (digest(bytes) !== entry.sha256) throw new Error(`Review source changed during build: ${entry.path}`);
      const target = join(temp, entry.path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes, { flag: 'wx' });
    }
    const publish = async (name, bytes) => {
      await writeFile(join(temp, name), bytes, { flag: 'wx' });
      return { path: join(path, name), sha256: digest(bytes) };
    };
    const media = async files => Object.fromEntries(await Promise.all(Object.entries(files ?? {}).map(
      async ([key, file]) => [key, await publish(basename(file), await readFile(file))],
    )));
    const screenshotFiles = await media(qa.screenshots);
    const recordingFiles = await media(qa.recordings);
    const screenshots = Object.fromEntries(Object.entries(screenshotFiles).map(([key, file]) => [key, file.path]));
    const recordings = Object.fromEntries(Object.entries(recordingFiles).map(([key, file]) => [key, file.path]));
    const assets = visualPackage?.manifest ?? assetsDoc;
    const assetManifest = assets && await publish('ASSETS.md', assets);
    const briefs = {};
    for (const [name, bytes] of Object.entries(brief ?? {})) {
      briefs[name] = await publish(name, bytes);
    }
    const manifest = {
      build_path: qa.build_path,
      build_sha256: qa.build_sha256,
      qa_status: qa.qa_status,
      ...(qa.git_sha && { git_sha: qa.git_sha, ...(qa.build_proof && { build_proof: qa.build_proof }) }),
      ...(qa.review_coverage && { review_coverage: qa.review_coverage }),
      files,
      screenshots,
      ...(Object.keys(recordings).length && { recordings }),
      media: { screenshots: screenshotFiles, recordings: recordingFiles },
      ...(brief && { briefs }),
      ...(motionSpec && { motion_spec: await publish('motion-scenes.json', motionSpec) }),
      ...(journeySpec && { journey_spec: await publish('journeys.json', journeySpec) }),
      ...(conceptSpec && { concept_spec: await publish('concept-spec.json', conceptSpec) }),
      ...(assetManifest && {
        package_manifest_path: assetManifest.path,
        package_manifest_sha256: assetManifest.sha256,
      }),
      reduced_motion: Object.fromEntries(qa.checks.map(check => [
        check.viewport, { ...check.reduced_motion, ...check.journey?.motion },
      ])),
    };
    const keyboard = qa.checks.filter(check => check.journey?.keyboard);
    if (keyboard.length) {
      manifest.keyboard = Object.fromEntries(keyboard.map(check => [check.viewport, check.journey.keyboard]));
    }
    const snapshot = {
      path,
      manifest_path: join(path, 'review.json'),
      qa_report_path: join(path, 'qa.json'),
      ...manifest,
    };
    const report = Buffer.from(JSON.stringify({ ...qa, review_snapshot: snapshot }, null, 2) + '\n');
    const review = Buffer.from(JSON.stringify({
      ...manifest, qa_report_path: snapshot.qa_report_path, qa_report_sha256: digest(report),
    }, null, 2) + '\n');
    await writeFile(join(temp, 'qa.json'), report, { flag: 'wx' });
    await writeFile(join(temp, 'review.json'), review, { flag: 'wx' });
    await publishReviewParts(join(temp, 'qa_parts'), snapshot.qa_report_path, report, qa.build_sha256);
    await publishReviewParts(join(temp, 'review_parts'), snapshot.manifest_path, review, qa.build_sha256);
    if (motionSpec) {
      await publishReviewParts(join(temp, 'motion_spec_parts'), manifest.motion_spec.path, motionSpec, qa.build_sha256);
    }
    await rename(temp, path);
    return snapshot;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function verifyReviewSnapshot(file, { briefDirectory, gitRevision, buildHash, sourceCheckout = process.cwd(), axeReview } = {}) {
  const directory = await realpath(dirname(file));
  const manifestBytes = await readFile(file);
  const { qa_report_sha256: reportHash, ...manifest } = JSON.parse(manifestBytes);
  const read = entry => readPackageFile(entry, directory);
  const reportBytes = await read({ path: manifest.qa_report_path, sha256: reportHash });
  const report = JSON.parse(reportBytes);
  const { path, manifest_path: manifestPath, ...published } = report.review_snapshot;
  assert.equal(await realpath(path), directory, 'QA points to a different review directory');
  assert.equal(await realpath(manifestPath), await realpath(file), 'QA points to a different review manifest');
  assert.deepEqual(published, manifest, 'Review manifest differs from the published QA report');
  assert.equal(manifest.qa_status, 'PASS', 'A passing QA report is required');
  for (const field of ['qa_status', 'build_path', 'build_sha256', 'git_sha']) {
    assert.equal(report[field], manifest[field], `QA and review differ on ${field}`);
  }
  const build = await readBuild(manifest.build_path);
  assert.equal(snapshotDigest(build), manifest.build_sha256, 'Frozen build digest changed');
  if (buildHash) assert.equal(manifest.build_sha256, buildHash, 'Build SHA-256 differs from the engineering card');
  for (const entry of manifest.files) await read({ ...entry, path: join(directory, entry.path) });
  for (const spec of [manifest.motion_spec, manifest.journey_spec, manifest.concept_spec].filter(Boolean)) await read(spec);
  if (manifest.package_manifest_path) {
    await read({ path: manifest.package_manifest_path, sha256: manifest.package_manifest_sha256 });
  }
  for (const type of ['screenshots', 'recordings']) {
    const qaFiles = report[type] ?? {};
    const publishedFiles = manifest[type] ?? {};
    assert.deepEqual(Object.keys(publishedFiles).sort(), Object.keys(qaFiles).sort(), `Missing ${type} in review`);
    for (const [key, file] of Object.entries(publishedFiles)) {
      if (!manifest.media) {
        // Historical snapshots have paths but no media digests.
        await stat(file);
        continue;
      }
      const entry = manifest.media[type][key];
      assert.equal(entry?.path, file, `Missing media digest for ${key}`);
      await read(entry);
    }
  }
  const approved = briefDirectory && await readReviewBrief(briefDirectory);
  for (const name of ['PRODUCT.md', 'DESIGN.md']) {
    const entry = manifest.briefs?.[name];
    if (entry || approved) {
      const bytes = await read(entry);
      if (approved) assert.ok(bytes.equals(approved[name]), `Published brief is stale: ${name}`);
    }
  }
  if (gitRevision) {
    assert.match(gitRevision, /^[0-9a-f]{40}$/);
    assert.equal(manifest.git_sha, gitRevision, 'Git SHA differs from the approved candidate');
    assert.deepEqual(report.build_proof, manifest.build_proof, 'QA and review differ on build provenance');
    await verifyBuildProof(manifest.build_proof, gitRevision, buildHash ?? manifest.build_sha256, sourceCheckout);
    assert.deepEqual(report.review_coverage, manifest.review_coverage, 'QA and review differ on viewport evidence');
    if (axeReview) {
      assert.equal(axeReview.qa_report_sha256, reportHash, 'Axe review is for a different QA report');
      assert.ok(Array.isArray(axeReview.findings) && axeReview.findings.every(finding =>
        typeof finding.observation === 'string' && finding.observation.trim()), 'Axe review requires observations');
    }
    verifyReviewCoverage(manifest.review_coverage, manifest.screenshots, axeReview);
    assert.ok(manifest.media && manifest.briefs && Object.keys(manifest.screenshots).length,
      'Final review requires briefs and hashed media');
    assert.notEqual(report.stage, 'concept-preview', 'A concept preview is not a production candidate');
    assert.ok(report.checks.length && report.checks.every(check => check.status === 'PASS'),
      'Every published viewport must pass');
    const verifyState = ({ frame, audit }) => {
      assert.ok(frame && manifest.screenshots[frame], `Missing reported state frame: ${frame}`);
      verifyReviewAudit(audit, frame, axeReview);
    };
    for (const check of report.checks) check.review_states?.forEach(verifyState);
    if (manifest.journey_spec) {
      const journeys = parseJourneySpec(await read(manifest.journey_spec));
      for (const [viewport] of reviewViewports) {
        const check = report.checks.find(check => check.viewport === viewport);
        for (const { id, steps } of journeys) {
          for (const mode of ['no-preference', 'reduce']) {
            const evidence = check?.journeys?.find(journey => journey.id === id && journey.mode === mode);
            assert.equal(evidence?.steps?.length, steps.length, `Missing ${id} journey evidence on ${viewport} (${mode})`);
            evidence.steps.forEach(verifyState);
          }
        }
      }
    }
    if (manifest.motion_spec) {
      const scenes = parseMotionSpec(await read(manifest.motion_spec));
      for (const [viewport] of reviewViewports) {
        const check = report.checks.find(check => check.viewport === viewport);
        for (const { id, record, followUp } of scenes) {
          const scene = check?.journey?.motion_scenes?.find(scene => scene.id === id);
          assert.ok(scene, `Missing ${id} motion evidence on ${viewport}`);
          for (const mode of ['normal', 'reduce']) {
            const state = scene[mode];
            assert.ok(state, `Missing ${id} motion state on ${viewport} (${mode})`);
            verifyState({ frame: state.after, audit: state.audit });
            assert.equal(state.follow_up?.length, followUp.length, `Missing ${id} follow-up evidence on ${viewport} (${mode})`);
            state.follow_up.forEach(verifyState);
          }
          const frames = [scene.normal.before, scene.normal.accent?.key, scene.normal.after, scene.reduce.before, scene.reduce.after];
          if (record && ['desktop', 'mobile'].includes(viewport)) {
            const recording = scene.normal.recording;
            assert.ok(manifest.recordings?.[recording?.clip] && recording.actions.length === 1 + followUp.length,
              `Missing ${id} recording or return evidence on ${viewport}`);
            frames.push(recording.filmstrip, ...recording.actions.slice(1).map(action => action.frame));
          }
          assert.ok(frames.every(key => manifest.screenshots[key]), `Missing ${id} frames on ${viewport}`);
        }
      }
    }
  }
  return { manifest, build, manifestBytes, reportBytes };
}
