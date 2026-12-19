'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: { ...process.env, PORT: '0', HOST: '127.0.0.1', GEMINI_API_KEY: '' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Server did not start in time: ' + output));
    }, 10000);

    const onData = (chunk) => {
      output += chunk.toString();
      const match = output.match(/http:\/\/localhost:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ child, base: 'http://localhost:' + match[1] });
      }
    };

    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('Server exited early with code ' + code + ': ' + output));
    });
  });
}

test('AI Chatbot local server', async (t) => {
  const { child, base } = await startServer();
  t.after(() => child.kill());

  await t.test('serves the landing page', async () => {
    const res = await fetch(base + '/');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const html = await res.text();
    assert.match(html, /AI Чат-бот/);
  });

  await t.test('rewrites /chat to chat.html and redirects /chat/', async () => {
    const page = await fetch(base + '/chat');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /id="chatLog"/);

    const redirect = await fetch(base + '/chat/', { redirect: 'manual' });
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('location'), '/chat');
  });

  await t.test('serves static assets with long-term caching', async () => {
    const css = await fetch(base + '/css/styles.css');
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);

    const img = await fetch(base + '/assets/mascot.webp');
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/webp');
    assert.match(img.headers.get('cache-control'), /immutable/);
  });

  await t.test('does not expose files outside the public site', async () => {
    for (const url of ['/server.js', '/package.json', '/.env', '/%2e%2e/.env', '/assets/../api/chat.js']) {
      const res = await fetch(base + url);
      assert.equal(res.status, 404, url + ' must not be served');
    }
  });

  await t.test('returns the custom 404 page for unknown paths', async () => {
    const res = await fetch(base + '/no-such-page');
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(await res.text(), /404/);
  });

  await t.test('rejects non-POST requests to /api/chat', async () => {
    const res = await fetch(base + '/api/chat');
    assert.equal(res.status, 405);
    assert.deepEqual(await res.json(), { error: 'Только POST.' });
  });

  await t.test('validates the /api/chat payload', async () => {
    const res = await fetch(base + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [] })
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'Нет сообщения.');
  });

  await t.test('reports a missing Gemini key instead of crashing', async () => {
    const res = await fetch(base + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Привет' }] })
    });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'Не получилось ответить. Попробуй ещё раз.');
  });
});
