// How the server behaves with the app and the computer around it: when the app closes, and where files go.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './core/fake-canvas.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the server ends when the app closes during a question', { timeout: 30000 }, async (t) => {
  let asked;
  const reached = new Promise((r) => { asked = r; });
  const canvas = http.createServer((q, res) => { if (q.url.includes('/courses')) asked(); setTimeout(() => res.end('[]'), 1000); }).listen(0, '127.0.0.1');
  await new Promise((r) => { canvas.once('listening', r); });
  t.after(() => { canvas.closeAllConnections(); canvas.close(); });
  const { child, rpc } = await start(t, { CANVAS_API_TOKEN: 'fake', CANVAS_BASE_URL: `http://127.0.0.1:${canvas.address().port}` });
  rpc('tools/call', { name: 'list_courses', arguments: {} });
  await reached;
  const ended = new Promise((r) => { child.once('exit', () => r(true)); setTimeout(() => r(false), 12000).unref(); });
  for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe.destroy();
  assert.equal(await ended, true, 'still running 12 seconds after the app closed');
});

test('someone who runs it from the source can keep the settings in a .env next to index.js', { timeout: 30000 }, async (t) => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-source-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  for (const f of ['index.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(copy, f));
  for (const f of ['core', 'node_modules']) fs.symlinkSync(path.join(ROOT, f), path.join(copy, f), 'junction');
  fs.writeFileSync(path.join(copy, '.env'), '# mine\nCANVAS_BASE_URL=https://from-the-file.example.edu\nCANVAS_PROFILE="study"\nCANVAS_TIMEZONE=Europe/Paris\n');
  const { rpc } = await start(t, { CANVAS_TIMEZONE: 'America/Chicago' }, { file: path.join(copy, 'index.js') });
  const shown = JSON.parse((await rpc('tools/call', { name: 'get_server_config', arguments: {} })).result.content[0].text);
  assert.equal(shown.base_url, 'https://from-the-file.example.edu');
  assert.equal(shown.profile, 'study');
  assert.equal(shown.timezone, 'America/Chicago', 'what the app sets wins');
});

test('without a Downloads folder, files are saved in the home folder and not inside the package', { timeout: 30000 }, async (t) => {
  const { dir, rpc } = await start(t, { CANVAS_API_TOKEN: 'fake', CANVAS_BASE_URL: 'http://127.0.0.1:9', CANVAS_DOWNLOAD_DIR: '' });
  const shown = JSON.parse((await rpc('tools/call', { name: 'get_server_config', arguments: {} })).result.content[0].text);
  assert.equal(shown.download_dir, path.join(dir, 'Canvas downloads'));
});
