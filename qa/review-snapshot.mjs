import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { buildFiles, readBuild } from './preview.mjs';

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

export async function publishReviewSnapshot(root, output, input, files, qa, visualPackage, { brief, motionSpec } = {}) {
  await mkdir(root, { recursive: true });
  const path = join(await realpath(root), basename(output));
  const temp = await mkdtemp(join(root, '.pending-'));
  try {
    for (const entry of files) {
      const bytes = await readFile(join(input, entry.path));
      if (digest(bytes) !== entry.sha256) throw new Error(`Review source changed during build: ${entry.path}`);
      const target = join(temp, entry.path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
    const screenshots = {};
    for (const [key, file] of Object.entries(qa.screenshots)) {
      const name = basename(file);
      await cp(file, join(temp, name));
      screenshots[key] = join(path, name);
    }
    const recordings = {};
    for (const [key, file] of Object.entries(qa.recordings ?? {})) {
      const name = basename(file);
      await cp(file, join(temp, name));
      recordings[key] = join(path, name);
    }
    if (visualPackage) await writeFile(join(temp, 'ASSETS.md'), visualPackage.manifest);
    const briefs = {};
    for (const [name, bytes] of Object.entries(brief ?? {})) {
      await writeFile(join(temp, name), bytes);
      briefs[name] = { path: join(path, name), sha256: digest(bytes) };
    }
    const motionSpecFile = 'motion-scenes.json';
    if (motionSpec) await writeFile(join(temp, motionSpecFile), motionSpec);
    const manifest = {
      build_path: qa.build_path,
      build_sha256: qa.build_sha256,
      qa_status: qa.qa_status,
      files,
      screenshots,
      ...(Object.keys(recordings).length && { recordings }),
      ...(brief && { briefs }),
      ...(motionSpec && { motion_spec: { path: join(path, motionSpecFile), sha256: digest(motionSpec) } }),
      ...(visualPackage && {
        package_manifest_path: join(path, 'ASSETS.md'),
        package_manifest_sha256: visualPackage.receipt.manifest.sha256,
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
    const report = JSON.stringify({ ...qa, review_snapshot: snapshot }, null, 2) + '\n';
    await writeFile(join(temp, 'qa.json'), report);
    await writeFile(join(temp, 'review.json'), JSON.stringify({
      ...manifest,
      qa_report_path: snapshot.qa_report_path,
      qa_report_sha256: digest(report),
    }, null, 2) + '\n');
    await rename(temp, path);
    return snapshot;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
