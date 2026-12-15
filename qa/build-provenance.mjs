import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, realpath, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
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

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function installViteInputs(snapshot, source) {
  let viteRoot;
  for (let directory = source; ; directory = dirname(directory)) {
    const manifest = await readJson(join(directory, 'package.json'));
    if (manifest) {
      const lock = await readJson(join(directory, 'package-lock.json'));
      assert.ok(lock?.packages, `Vite builds require a committed npm lockfile in ${relative(snapshot, directory) || '.'}`);
      for (const [name, entry] of Object.entries(lock.packages)) {
        if (!name.split('/').includes('node_modules')) continue;
        if (entry.link) {
          assert.ok(validPath(relative(snapshot, resolve(directory, entry.resolved))),
            `Lockfile link must stay inside the Git snapshot: ${name}`);
        } else if (!entry.inBundle) {
          assert.ok(/^https:\/\//.test(entry.resolved ?? '') && entry.integrity,
            `Lockfile must pin the registry bytes for ${name}`);
        }
      }
      await exec('npm', ['ci', '--ignore-scripts', '--include=dev', '--prefer-offline', '--no-audit', '--no-fund'],
        { cwd: directory });
      if (!viteRoot && (manifest.devDependencies?.vite || manifest.dependencies?.vite)) viteRoot = directory;
    }
    if (directory === snapshot) break;
  }
  assert.ok(viteRoot, 'Declare Vite in a committed package.json and npm lockfile');
  const require = createRequire(join(viteRoot, 'package.json'));
  const vite = await import(pathToFileURL(require.resolve('vite')).href);
  return { build: vite.build, runtime: { node: process.version, vite: vite.version } };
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
    let runtime;
    if (vite) {
      const toolchain = await installViteInputs(snapshot, expected);
      runtime = toolchain.runtime;
      const outDir = join(scratch, 'dist');
      await toolchain.build({ root: expected, base: './', logLevel: 'error', build: {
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
      recipe: vite ? 'vite' : 'static', build_sha256: reproduced, ...(runtime && { runtime }) };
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
  const reproduced = await proveBuild({ workspace: checkout, source: join(checkout, proof.source_path), revision, buildHash,
    vite: proof.recipe === 'vite' });
  assert.deepEqual(reproduced.runtime, proof.runtime, 'Build toolchain differs from the build proof');
}
