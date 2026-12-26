// How the server behaves with the app and the computer around it: when the app closes, and where files go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The server as an app starts it, with a small client. `home` stands in for the student's home folder. */
function start(env, home = os.tmpdir()) {
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], { cwd: ROOT, env: { ...process.env, HOME: home, USERPROFILE: home, CANVAS_STATE_DIR: path.join(home, 'state'), CANVAS_API_TOKEN: 'fake', CANVAS_DOWNLOAD_DIR: '', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; });
  const answer = async (id) => { for (;;) { const m = buf.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } }).find((x) => x.id === id); if (m) return m; await new Promise((r) => { setTimeout(r, 30); }); } };
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } });
  send({ method: 'notifications/initialized' });
  return { child, answer, call: (id, name, args = {}) => send({ id, method: 'tools/call', params: { name, arguments: args } }) };
}

test('the server ends when the app closes during a question', { timeout: 30000 }, async () => {
  let asked;
  const reached = new Promise((r) => { asked = r; });
  const canvas = http.createServer((q, res) => { if (q.url.includes('/courses')) asked(); setTimeout(() => res.end('[]'), 1000); }).listen(0, '127.0.0.1');
  await new Promise((r) => { canvas.once('listening', r); });
  const { child, answer, call } = start({ CANVAS_BASE_URL: `http://127.0.0.1:${canvas.address().port}` });
  try {
    await answer(1);
    call(2, 'list_courses');
    await reached;
    const ended = new Promise((r) => { child.once('exit', () => r(true)); setTimeout(() => r(false), 12000).unref(); });
    for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe.destroy();
    assert.equal(await ended, true, 'still running 12 seconds after the app closed');
  } finally { child.kill(); canvas.closeAllConnections(); canvas.close(); }
});

test('without a Downloads folder, files are saved in the home folder and not inside the package', { timeout: 30000 }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-home-'));
  const { child, answer, call } = start({ CANVAS_BASE_URL: 'http://127.0.0.1:9' }, home);
  try {
    call(2, 'get_server_config');
    const shown = JSON.parse((await answer(2)).result.content[0].text);
    assert.equal(shown.download_dir, path.join(home, 'Canvas downloads'));
  } finally { child.kill(); await new Promise((r) => { child.once('exit', r); }); fs.rmSync(home, { recursive: true, force: true }); }
});
