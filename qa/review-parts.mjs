import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const partSize = 5000;
const pageSize = 50;

export async function publishReviewParts(output, source, bytes, buildHash) {
  const staging = await mkdtemp(join(dirname(output), '.review-parts-'));
  try {
    const parts = [];
    for (let start = 0; start < bytes.length;) {
      let end = Math.min(start + partSize, bytes.length);
      if (end < bytes.length) {
        const newline = bytes.lastIndexOf(10, end - 1);
        if (newline >= start) end = newline + 1;
        else while ((bytes[end] & 0xc0) === 0x80) end -= 1;
      }
      const part = bytes.subarray(start, end);
      const name = `${basename(source, '.json')}-${String(parts.length + 1).padStart(3, '0')}.txt`;
      await writeFile(join(staging, name), part);
      parts.push({ file: name, bytes: part.length, sha256: digest(part) });
      start = end;
    }
    const index = { build_sha256: buildHash, qa_report: source, qa_report_sha256: digest(bytes), bytes: bytes.length };
    if (parts.length <= pageSize) index.parts = parts;
    else {
      index.pages = [];
      for (let start = 0; start < parts.length; start += pageSize) {
        const name = `page-${index.pages.length + 1}.json`;
        const page = JSON.stringify({ build_sha256: buildHash, parts: parts.slice(start, start + pageSize) });
        await writeFile(join(staging, name), page);
        index.pages.push({ file: name, bytes: Buffer.byteLength(page), sha256: digest(page) });
      }
    }
    await writeFile(join(staging, 'index.json'), JSON.stringify(index, null, 2) + '\n');
    await rename(staging, output);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function verifyReviewParts(output, source, bytes, buildHash) {
  const indexFile = join(output, 'index.json');
  const read = async file => {
    assert.equal(await realpath(file), file, 'Review parts must be regular files inside the snapshot');
    assert.ok((await lstat(file)).isFile(), 'Review parts must be regular files');
    return readFile(file);
  };
  const readEntry = async (entry, pattern) => {
    assert.match(entry.file, pattern);
    const body = await read(join(output, entry.file));
    assert.equal(body.length, entry.bytes, `Invalid size for ${entry.file}`);
    assert.equal(digest(body), entry.sha256, `Changed review part ${entry.file}`);
    return body;
  };
  const index = JSON.parse(await read(indexFile));
  assert.equal(index.build_sha256, buildHash, 'Review parts belong to another build');
  assert.equal(index.qa_report, source, 'Review parts are for another file');
  assert.equal(index.qa_report_sha256, digest(bytes), 'Review parts describe different bytes');
  assert.equal(index.bytes, bytes.length);
  const paths = [indexFile];
  const parts = index.parts ?? [];
  for (const entry of index.pages ?? []) {
    const page = JSON.parse(await readEntry(entry, /^page-\d+\.json$/));
    assert.equal(page.build_sha256, buildHash);
    paths.push(join(output, entry.file));
    parts.push(...page.parts);
  }
  let offset = 0;
  for (const entry of parts) {
    const part = await readEntry(entry, /^(?:qa|review|motion-scenes|gesture-report)-\d+\.txt$/);
    assert.ok(part.length > 0 && part.length <= partSize, 'Review part exceeds the read budget');
    assert.ok(part.equals(bytes.subarray(offset, offset + part.length)), 'Review parts do not reconstruct the source');
    offset += part.length;
    paths.push(join(output, entry.file));
  }
  assert.equal(offset, bytes.length, 'Review parts are incomplete');
  return paths;
}

export async function ensureReviewParts(output, source, bytes, buildHash) {
  // Another preparation may publish the same sidecar first. Always verify its bytes.
  try {
    await lstat(output);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try {
      await publishReviewParts(output, source, bytes, buildHash);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error;
    }
  }
  return verifyReviewParts(output, source, bytes, buildHash);
}
