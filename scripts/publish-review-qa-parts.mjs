import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { verifyReviewSnapshot } from '../qa/review-snapshot.mjs';

const [manifestPath, target] = process.argv.slice(2);
assert.ok(manifestPath && target, 'Pass a review.json path and a new output directory');
const output = resolve(target);
await assert.rejects(lstat(output), { code: 'ENOENT' }, 'The output directory must be new');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const { qa_report_sha256: expectedHash } = JSON.parse(await readFile(manifestPath, 'utf8'));
const { manifest } = await verifyReviewSnapshot(manifestPath);
const report = await readFile(manifest.qa_report_path);
assert.equal(digest(report), expectedHash, 'QA report changed while reading');

await mkdir(dirname(output), { recursive: true });
const staging = await mkdtemp(join(dirname(output), '.qa-parts-'));
const parts = [];
const limit = 5000;
try {
  for (let start = 0; start < report.length;) {
    let end = Math.min(start + limit, report.length);
    if (end < report.length) {
      const newline = report.lastIndexOf(10, end - 1);
      if (newline >= start) end = newline + 1;
      else while ((report[end] & 0xc0) === 0x80) end -= 1;
    }
    const bytes = report.subarray(start, end);
    const name = `qa-${String(parts.length + 1).padStart(3, '0')}.txt`;
    await writeFile(join(staging, name), bytes);
    parts.push({ file: name, bytes: bytes.length, sha256: digest(bytes) });
    start = end;
  }
  const index = {
    build_sha256: manifest.build_sha256,
    qa_report: manifest.qa_report_path,
    qa_report_sha256: expectedHash,
    bytes: report.length,
    parts,
  };
  await writeFile(join(staging, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  await rename(staging, output);
  console.log(join(output, 'index.json'));
} finally {
  await rm(staging, { recursive: true, force: true });
}
