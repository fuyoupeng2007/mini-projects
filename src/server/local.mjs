import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { handleApi } from './api.mjs';
import { handleCampusApi } from './campus-api.mjs';

const staticDirectory = fileURLToPath(new URL('../', import.meta.url));
const migrations = new URL('../drizzle/', import.meta.url);
const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

async function migrate(db) {
  const { entries } = JSON.parse(await readFile(new URL('meta/_journal.json', migrations), 'utf8'));
  const scripts = await Promise.all(entries.map(({ tag }) =>
    readFile(new URL(`${tag}.sql`, migrations), 'utf8')));
  db.exec('BEGIN IMMEDIATE');
  try {
    const { user_version: applied } = db.prepare('PRAGMA user_version').get();
    for (let index = applied; index < scripts.length; index++) {
      db.exec(scripts[index]);
      db.exec(`PRAGMA user_version = ${index + 1}`);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export async function openLocalEnvironment(directory) {
  await mkdir(directory, { recursive: true });
  await mkdir(resolve(directory, 'food-photos'), { recursive: true });
  const sqlite = new DatabaseSync(resolve(directory, 'food.sqlite'));
  sqlite.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  try {
    await migrate(sqlite);
  } catch (error) {
    sqlite.close();
    throw error;
  }
  const DB = {
    transaction(run) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = run();
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      const bind = (...args) => ({
        first: () => statement.get(...args),
        all: () => ({ results: statement.all(...args) }),
        run: () => statement.run(...args),
        bind,
      });
      return bind();
    },
    batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = statements.map((statement) => statement.all());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const BUCKET = {
    async get(key) {
      try {
        return { body: await readFile(resolve(directory, key)) };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    put: (key, bytes) => writeFile(resolve(directory, key), bytes),
    delete: (key) => rm(resolve(directory, key), { force: true }),
  };
  return { DB, BUCKET, close: () => sqlite.close() };
}

async function serveStatic(request) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const file = pathname === '/' ? '/index.html' : pathname;
  const extension = file.slice(file.lastIndexOf('.'));
  const type = mimeTypes.get(extension);
  const segments = file.slice(1).split('/');
  if (!type || segments.some((segment) => segment.startsWith('.') || segment.includes('\\'))) {
    return new Response('Not found', { status: 404 });
  }

  const fullPath = resolve(staticDirectory, ...segments);
  if (!fullPath.startsWith(resolve(staticDirectory) + sep)) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const body = await readFile(fullPath);
    return new Response(request.method === 'HEAD' ? null : body, {
      headers: { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      return new Response('Not found', { status: 404 });
    }
    throw error;
  }
}

export async function start({
  port = Number(process.env.PORT ?? 4173),
  host = process.env.FOOD_HOST ?? '127.0.0.1',
  dataDirectory = process.env.FOOD_DATA_DIR ?? fileURLToPath(new URL('../../.local-food/', import.meta.url)),
} = {}) {
  const env = await openLocalEnvironment(dataDirectory);
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url, 'http://localhost');
      const options = { method: incoming.method, headers: incoming.headers };
      if (!['GET', 'HEAD'].includes(incoming.method)) {
        options.body = Readable.toWeb(incoming);
        options.duplex = 'half';
      }
      const request = new Request(url, options);
      let response;
      if (url.pathname.startsWith('/api/campus/')) {
        response = await handleCampusApi(request, env);
      } else if (url.pathname.startsWith('/api/')) {
        response = await handleApi(request, env);
      } else {
        response = await serveStatic(request);
      }
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) {
        await pipeline(Readable.fromWeb(response.body), outgoing);
      } else {
        outgoing.end();
      }
    } catch (error) {
      if (outgoing.destroyed) return;
      console.error('Local preview request failed:', error);
      if (!outgoing.headersSent) outgoing.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      outgoing.end('服务暂时不可用。');
    }
  });
  server.once('close', () => env.close());
  try {
    await new Promise((ready, reject) => {
      server.once('error', reject);
      server.listen(port, host, ready);
    });
  } catch (error) {
    env.close();
    throw error;
  }
  const address = server.address();
  console.log(`Local http://${host}:${address.port}/`);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const server = await start();
    if (process.argv.includes('--open') && process.platform === 'darwin') {
      const { port } = server.address();
      const browser = spawn('/usr/bin/open', [`http://127.0.0.1:${port}/`], { stdio: 'ignore' });
      browser.on('error', () => console.log('请在浏览器手动打开上方的本地地址。'));
      browser.unref();
    }
  } catch (error) {
    console.error(error.code === 'EADDRINUSE'
      ? '端口已被占用。已有平台窗口时可以继续使用，或指定其他端口后重试。'
      : error.message);
    process.exitCode = 1;
  }
}
