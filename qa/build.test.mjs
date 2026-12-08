import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildDigest } from './run.mjs';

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
