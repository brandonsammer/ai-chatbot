'use strict';

/**
 * Zero-dependency local dev server for AI Chatbot.
 *
 * Serves the static site from the project root and routes /api/chat to the
 * same serverless handler that runs on Vercel (api/chat.js).
 *
 * Usage: npm run dev  ->  http://localhost:3000
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;
const HOST = process.env.HOST || '127.0.0.1';

function loadEnvFiles() {
  for (const filename of ['.env', '.env.local']) {
    const envPath = path.join(ROOT, filename);
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

loadEnvFiles();

// Loaded after .env so GEMINI_API_KEY / GEMINI_MODELS / CHAT_DAILY_LIMIT are picked up.
const chatHandler = require('./api/chat.js');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

// Only public site files are exposed locally, mirroring the Vercel deployment.
const STATIC_DIRS = ['assets/', 'css/', 'js/'];
const STATIC_FILES = new Set([
  '/index.html',
  '/chat.html',
  '/privacy.html',
  '/robots.txt'
]);

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
}

async function sendFile(res, filePath, statusCode, extraHeaders) {
  let data;
  try {
    data = await fsp.readFile(filePath);
  } catch {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = statusCode;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  if (extraHeaders) {
    for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  }
  res.end(data);
}

async function handleStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }

  if (pathname === '/chat/') {
    res.statusCode = 308;
    res.setHeader('Location', '/chat');
    res.end();
    return;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = '';
  }

  let relPath = null;
  if (decoded === '/' || decoded === '/index.html') relPath = 'index.html';
  else if (decoded === '/chat') relPath = 'chat.html';
  else if (STATIC_FILES.has(decoded)) relPath = decoded.slice(1);
  else if (STATIC_DIRS.some((dir) => decoded.startsWith('/' + dir))) {
    const candidate = decoded.replace(/^\/+/, '');
    // Reject traversal, null bytes and hidden files inside public folders.
    if (!candidate.includes('\0') && !candidate.split('/').some((part) => part === '..' || part.startsWith('.'))) {
      relPath = candidate;
    }
  }

  if (relPath) {
    const filePath = path.resolve(ROOT, relPath);
    if (filePath.startsWith(ROOT + path.sep) || filePath === ROOT) {
      const extra =
        relPath.startsWith('assets/')
          ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
          : undefined;
      await sendFile(res, filePath, 200, extra);
      return;
    }
  }

  await sendFile(res, path.join(ROOT, '404.html'), 404);
}

const server = http.createServer(async (req, res) => {
  applySecurityHeaders(res);

  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    res.statusCode = 400;
    res.end('Bad Request');
    return;
  }

  try {
    if (pathname === '/api/chat') {
      return chatHandler(req, res);
    }
    await handleStatic(req, res, pathname);
  } catch (err) {
    console.error('[server] error', err && err.message);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    }
    res.end('Internal Server Error');
  }
});

const PORT = Number(process.env.PORT ?? 3000);
server.listen(PORT, HOST, () => {
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : PORT;
  console.log(`AI Chatbot running at http://localhost:${port}`);
  if (!process.env.GEMINI_API_KEY) {
    console.warn('GEMINI_API_KEY is not set: /api/chat requests will fail with HTTP 500. Add it to .env');
  }
});
