import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
};

export async function buildFiles(directory, root = directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await buildFiles(path, root));
    else if (entry.isFile()) files.push(relative(root, path).split(sep).join('/'));
    else throw new Error(`Unexpected build entry: ${relative(root, path)}`);
  }
  return files.sort();
}

export async function readBuild(directory) {
  const files = await buildFiles(directory);
  return new Map(await Promise.all(files.map(async file => [file, await readFile(join(directory, file))])));
}

export function snapshotDigest(snapshot) {
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const entries = Array.from(snapshot, ([file, bytes]) => [file, digest(bytes)]);
  return digest(JSON.stringify(entries));
}

export async function buildDigest(directory) {
  return snapshotDigest(await readBuild(directory));
}

export async function startPreview(directory, port = 0, snapshot) {
  const root = resolve(directory);
  const files = snapshot ?? new Set(await buildFiles(root));
  if (!files.has('index.html')) throw new Error(`Build has no index.html: ${root}`);
  const server = createServer(async (req, res) => {
    try {
      const route = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      const file = route === '/' ? 'index.html' : route.slice(1);
      if (!files.has(file)) {
        res.writeHead(404).end('Not found');
        return;
      }
      const body = snapshot ? snapshot.get(file) : await readFile(join(root, file));
      res.writeHead(200, {
        'Content-Type': mimeTypes[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      }).end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      res.writeHead(error instanceof URIError ? 400 : 500).end('Preview request failed');
    }
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolveListen);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolveClose, reject) => {
      server.close(error => error ? reject(error) : resolveClose());
    }),
  };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    review: { type: 'string' }, 'brief-dir': { type: 'string' }, 'git-revision': { type: 'string' },
    'build-sha256': { type: 'string' }, 'source-checkout': { type: 'string' }, 'axe-review': { type: 'string' }, verify: { type: 'boolean' },
  } });
  let [directory, port = '0'] = positionals;
  let snapshot;
  if (values.review) {
    if (positionals.length > 1 || (values.verify &&
        (!values['brief-dir'] || !values['git-revision'] || !values['build-sha256']))) {
      throw new Error('--review accepts an optional port. --verify requires --brief-dir, --git-revision and --build-sha256');
    }
    port = positionals[0] ?? '0';
    const { verifyReviewSnapshot } = await import('./review-snapshot.mjs');
    const verified = await verifyReviewSnapshot(values.review, {
      briefDirectory: values['brief-dir'], gitRevision: values['git-revision'], buildHash: values['build-sha256'],
      sourceCheckout: values['source-checkout'],
      axeReview: values['axe-review'] && JSON.parse(await readFile(values['axe-review'], 'utf8')),
    });
    process.stderr.write(`Verified ${verified.manifest.build_sha256}\n`);
    if (values.verify) return;
    directory = verified.manifest.build_path;
    snapshot = verified.build;
  } else if (!directory || positionals.length > 2 || Object.keys(values).length) {
    throw new Error('Usage: npm run preview -- <build-directory> [port] or --review <review.json> [port]');
  }
  const preview = await startPreview(directory, Number(port), snapshot);
  process.stdout.write(`${preview.url}\n`);
  process.once('SIGINT', () => void preview.close());
  process.once('SIGTERM', () => void preview.close());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Let this module finish evaluating before the verifier imports its build helpers.
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
