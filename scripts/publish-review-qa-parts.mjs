import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { verifyReviewSnapshot } from '../qa/review-snapshot.mjs';
import { publishReviewParts } from '../qa/review-parts.mjs';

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
await publishReviewParts(output, manifest.qa_report_path, report, manifest.build_sha256);
console.log(join(output, 'index.json'));
