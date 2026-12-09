import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Usage: npm run preview -- <build-directory> [port]');
  const preview = await startPreview(directory, process.argv[3] ? Number(process.argv[3]) : 0);
  process.stdout.write(`${preview.url}\n`);
  process.once('SIGINT', () => void preview.close());
  process.once('SIGTERM', () => void preview.close());
}
