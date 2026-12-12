import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, mkdir, realpath, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { buildDigest } from './preview.mjs';

const exec = promisify(execFile);
const git = async (directory, ...args) => (await exec('git', ['-C', directory, ...args])).stdout.trim();

function validPath(path) {
  return typeof path === 'string' && !isAbsolute(path) &&
    path.split('/').every(part => part && part !== '..' && part !== '.');
}

async function sourceTree(checkout, revision, path) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  assert.ok(path === '.' || validPath(path), 'Build source must be inside the Git checkout');
  assert.equal(await git(checkout, 'cat-file', '-t', revision), 'commit', 'Git revision must exist as a commit');
  const tree = await git(checkout, 'rev-parse', '--verify', path === '.' ? `${revision}^{tree}` : `${revision}:${path}`)
    .catch(error => { throw new Error(`Build source must exist in the Git revision: ${path}`, { cause: error }); });
  assert.equal(await git(checkout, 'cat-file', '-t', tree), 'tree', 'Build source must exist in the Git revision');
  return tree;
}

export async function readCommittedFile(proof, path) {
  assert.ok(validPath(path), 'Review source must be a Git-relative path');
  return (await exec('git', ['-C', proof.checkout, 'show', `${proof.revision}:${path}`],
    { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 })).stdout;
}

async function linkDependencies(checkout, snapshot, path = '') {
  const modules = join(checkout, path, 'node_modules');
  try {
    if ((await stat(modules)).isDirectory()) await symlink(modules, join(snapshot, path, 'node_modules'), 'dir');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export async function proveBuild({ workspace, source, revision, buildHash, destination, vite = false }) {
  const checkout = await realpath(await git(workspace, 'rev-parse', '--show-toplevel'));
  const path = relative(checkout, await realpath(source)).split(sep).join('/') || '.';
  const tree = await sourceTree(checkout, revision, path);
  const scratch = await mkdtemp(join(tmpdir(), 'studio-git-build-'));
  try {
    const archive = join(scratch, 'source.tar');
    const snapshot = join(scratch, 'source');
    await mkdir(snapshot);
    await git(checkout, 'archive', '--format=tar', `--output=${archive}`, revision);
    await exec('tar', ['-xf', archive, '-C', snapshot]);
    let expected = join(snapshot, path);
    if (vite) {
      await linkDependencies(checkout, snapshot);
      if (path !== '.') await linkDependencies(checkout, snapshot, path);
      const { build } = await import('vite');
      const outDir = join(scratch, 'dist');
      await build({ root: expected, base: './', logLevel: 'error', build: {
        outDir, emptyOutDir: false,
        // Frozen previews have separate namespaces. Stable names keep the result
        // independent of Rolldown's path-dependent entry chunk hash.
        rolldownOptions: { output: {
          entryFileNames: 'assets/[name]-studio.js',
          chunkFileNames: 'assets/[name]-studio.js',
          assetFileNames: 'assets/[name]-studio[extname]',
        } },
      } });
      expected = outDir;
    }
    const reproduced = await buildDigest(expected);
    if (buildHash) assert.equal(reproduced, buildHash, 'Build bytes differ from the Git reproduction');
    if (destination) await cp(expected, destination, { recursive: true, errorOnExist: true, force: false });
    return { checkout, revision, source_path: path, source_tree: tree,
      recipe: vite ? 'vite' : 'static', build_sha256: reproduced };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function verifyBuildProof(proof, revision, buildHash, workspace) {
  assert.ok(proof, 'Final review requires build provenance from Git');
  assert.equal(proof.revision, revision, 'Build provenance uses a different Git revision');
  assert.equal(proof.build_sha256, buildHash, 'Build provenance uses a different build SHA-256');
  assert.ok(['static', 'vite'].includes(proof.recipe), 'Unknown build recipe');
  // Use the operator's checkout, not a path supplied by the review package.
  const checkout = await realpath(await git(workspace, 'rev-parse', '--show-toplevel'));
  assert.equal(await sourceTree(checkout, revision, proof.source_path), proof.source_tree,
    'Git source tree differs from the build proof');
  await proveBuild({ workspace: checkout, source: join(checkout, proof.source_path), revision, buildHash,
    vite: proof.recipe === 'vite' });
}
