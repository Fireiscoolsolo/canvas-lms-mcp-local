// What setup writes into each AI app on each system. An app opened from the Dock on a Mac starts the server with a
// short PATH, so the entry has to name npx in full and give Node's folder. Temp files only; nothing is downloaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { entryFor, writeEntry, restartFor, APPS, NPX_ARGS } from '../lib/apps.js';
import { createShared } from '../core/shared.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const env = { CANVAS_BASE_URL: 'https://canvas.example.edu', CANVAS_API_TOKEN: 'made-up-token' };
const macNode = { nodeDir: '/Users/sam/.nvm/versions/node/v22.11.0/bin', exists: (p) => p === '/Users/sam/.nvm/versions/node/v22.11.0/bin/npx' };

test('Devin Desktop, which was Windsurf, is found by its own folder, and by the old one while that is still there', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-devin-'));
  const names = ['HOME', 'USERPROFILE', 'APPDATA'];
  const before = names.map((n) => process.env[n]);
  try {
    process.env.HOME = dir; process.env.USERPROFILE = dir; process.env.APPDATA = path.join(dir, 'Roaming');
    const own = process.platform === 'win32' ? path.join(dir, 'Roaming', 'devin', 'mcp_config.json') : path.join(dir, '.config', 'devin', 'mcp_config.json');
    assert.deepEqual(APPS.windsurf.files(), [own]);
    fs.mkdirSync(path.join(dir, '.codeium', 'windsurf'), { recursive: true });
    assert.deepEqual(APPS.windsurf.files(), [path.join(dir, '.codeium', 'windsurf', 'mcp_config.json')], 'it reads that one too, so Canvas is never in twice');
  } finally {
    names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('no settings file setup writes, and no backup of one, can be uploaded to Canvas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-private-'));
  const names = ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'CODEX_HOME', 'COPILOT_HOME', 'CLAUDE_CONFIG_DIR'];
  const before = names.map((n) => process.env[n]);
  try {
    for (const n of names) delete process.env[n];
    Object.assign(process.env, { HOME: dir, USERPROFILE: dir, APPDATA: path.join(dir, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(dir, 'AppData', 'Local') });
    fs.mkdirSync(path.join(dir, 'AppData', 'Local', 'Packages', 'Claude_abc'), { recursive: true }); // the Microsoft Store copy
    const files = Object.values(APPS).flatMap((app) => app.files());
    assert.ok(files.length >= Object.keys(APPS).length + (process.platform === 'win32' ? 1 : 0));
    const { filePreview } = createShared({ canvas: {}, cfg: { token: 'made-up-token', downloadDir: path.join(dir, 'Downloads') }, dates: {} });
    for (const file of files) {
      const { dir: folder, name, ext } = path.parse(file);
      fs.mkdirSync(folder, { recursive: true });
      for (const f of [file, path.join(folder, `${name}.backup-20260101-000000${ext}`)]) {
        fs.writeFileSync(f, 'nothing that gives it away');
        assert.throws(() => filePreview(f), /private file/, f);
      }
    }
  } finally {
    names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('on a Mac, each app gets the full path to npx and a PATH that starts with Node\'s folder', () => {
  for (const id of ['claude', 'cursor', 'vscode', 'windsurf', 'gemini', 'lmstudio', 'chatgpt']) {
    const e = entryFor(id, env, 'darwin', macNode);
    assert.equal(e.command, '/Users/sam/.nvm/versions/node/v22.11.0/bin/npx', id);
    assert.deepEqual(e.args, NPX_ARGS, id);
    assert.equal(e.env.PATH, '/Users/sam/.nvm/versions/node/v22.11.0/bin:/usr/bin:/bin:/usr/sbin:/sbin', id);
    assert.equal(e.env.CANVAS_API_TOKEN, 'made-up-token', id);
  }
  assert.equal(entryFor('chatgpt', env, 'darwin', macNode).startup_timeout_sec, 120);
  const noNpx = entryFor('claude', env, 'linux', { nodeDir: '/usr/local/bin', exists: () => false });
  assert.equal(noNpx.command, 'npx', 'falls back to plain npx when none sits next to Node');
  assert.match(noNpx.env.PATH, /^\/usr\/local\/bin:/);
});

test('on Windows, the entries name npx.cmd in full', () => {
  const win = { nodeDir: 'C:\\Program Files\\nodejs', exists: (p) => p === 'C:\\Program Files\\nodejs\\npx.cmd' };
  assert.deepEqual(entryFor('claude', env, 'win32', win), { command: 'C:\\Program Files\\nodejs\\npx.cmd', args: NPX_ARGS, env });
  assert.deepEqual(entryFor('cursor', env, 'win32', win), { command: 'cmd', args: ['/c', 'C:\\Program Files\\nodejs\\npx.cmd', ...NPX_ARGS], env });
  assert.deepEqual(entryFor('vscode', env, 'win32', win), { type: 'stdio', command: 'cmd', args: ['/c', 'C:\\Program Files\\nodejs\\npx.cmd', ...NPX_ARGS], env });
  assert.deepEqual(entryFor('chatgpt', env, 'win32', win), { command: 'cmd', args: ['/c', 'C:\\Program Files\\nodejs\\npx.cmd', ...NPX_ARGS], startup_timeout_sec: 120, tool_timeout_sec: 600, default_tools_approval_mode: 'writes', env });
});

test('restart steps use the right words on each system', () => {
  assert.match(restartFor('claude', 'win32'), /tray icon/);
  assert.match(restartFor('claude', 'darwin'), /⌘Q/);
  assert.doesNotMatch(restartFor('claude', 'darwin'), /tray/);
  for (const id of Object.keys(APPS)) for (const p of ['win32', 'darwin', 'linux']) assert.ok(restartFor(id, p), `${id} on ${p}`);
});

test('with only the system folders on PATH, the entry still finds npx and npx still finds Node', { skip: process.platform === 'win32' && 'a Windows entry runs through cmd' }, () => {
  const e = entryFor('claude', env, process.platform);
  assert.ok(path.isAbsolute(e.command), e.command);
  const r = spawnSync(e.command, ['--version'], { env: { HOME: os.homedir(), PATH: e.env.PATH }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('with only that PATH, the Node it finds starts the server and lists its tools', { skip: process.platform === 'win32' && 'a Windows entry runs through cmd' }, async () => {
  const e = entryFor('claude', env, process.platform);
  const node = path.join(path.dirname(e.command), 'node');
  // This repo's own server stands in for the package npx would download, so nothing goes to npm or to Canvas.
  const child = spawn(node, [path.join(ROOT, 'index.js')], {
    env: { HOME: os.homedir(), PATH: e.env.PATH, CANVAS_API_TOKEN: '', CANVAS_BASE_URL: '' },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  try {
    const listed = new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('no tools/list answer within 30 seconds')), 30000);
      child.stdout.on('data', (d) => {
        buf += d;
        for (const line of buf.split('\n')) {
          let msg = null;
          try { msg = JSON.parse(line); } catch { /* not a whole line yet */ }
          if (msg && msg.id === 2) { clearTimeout(timer); resolve(msg.result); }
        }
      });
      child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (code ${code})`)); });
    });
    const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'apps-test', version: '1' } } });
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/list', params: {} });
    const result = await listed;
    assert.ok(result.tools.length > 0, 'the server answered with its tools');
  } finally { child.kill(); }
});

test('a config that holds the token is readable only by you on macOS and Linux, and so is its backup', { skip: process.platform === 'win32' && 'Windows file modes don\'t work this way' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-apps-'));
  try {
    const file = path.join(dir, 'mcp.json');
    fs.writeFileSync(file, JSON.stringify({ mcpServers: { other: { command: 'x' } } }), { mode: 0o644 });
    writeEntry('cursor', env, { file });
    const r = writeEntry('cursor', env, { file });
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(r.backup).mode & 0o777, 0o600);
    const store = path.join(dir, 'store.json');
    writeEntry('cursor', { CANVAS_BASE_URL: 'https://canvas.example.edu', CANVAS_TOKEN_STORE: 'keychain' }, { file: store });
    assert.ok(fs.existsSync(store), 'a config without the token is written as usual');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
