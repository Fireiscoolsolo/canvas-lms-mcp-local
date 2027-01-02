// setup, doctor, token and remove in the situations students get into: a second copy of an app, a token kept in a file,
// Claude Code, settings with comments, mistyped options. Fake Canvas, throwaway home folder, and a stand-in `claude`.
// Nothing here may touch the real password store, so no test sets one up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';
import { APPS, entryFor, writeEntry, removeEntry, readEntry } from '../lib/apps.js';
import { doctor, nodeAdvice, parseArgs, prompter } from '../cli.js';
import { readStoredToken } from '../core/token-store.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';
const GOOD = 'good-token-123';

function run(args, { env = {}, input = '', cwd } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'index.js'), ...args], { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('exit', (code) => resolve({ code, out }));
    child.stdin.end(input);
  });
}

/** A `claude` command that only notes that it was run. Nothing may run it, because the token would be on its command line. */
function plantClaude(folder, dir) {
  const note = path.join(dir, 'claude-ran.txt');
  if (WIN) fs.writeFileSync(path.join(folder, 'claude.cmd'), `@echo %* >> "${note}"\r\n`);
  else fs.writeFileSync(path.join(folder, 'claude'), `#!/bin/sh\necho "$@" >> "${note}"\n`, { mode: 0o755 });
}

/** A home folder, a fake Canvas, and helpers. A stand-in for Claude Code's command is first on PATH. */
async function lab(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-commands-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const env = {
    HOME: dir, USERPROFILE: dir, APPDATA: path.join(dir, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(dir, 'AppData', 'Local'), XDG_CONFIG_HOME: path.join(dir, '.config'),
    CANVAS_API_TOKEN: '', CANVAS_BASE_URL: '', CANVAS_TOKEN_STORE: '', CANVAS_API_TOKEN_FILE: '', CANVAS_STATE_DIR: path.join(dir, 'state'), CODEX_HOME: undefined, CLAUDE_CONFIG_DIR: undefined, COPILOT_HOME: undefined,
    [pathKey]: `${bin}${path.delimiter}${process.env[pathKey]}`,
  };
  plantClaude(bin, dir);
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (![`Bearer ${GOOD}`, 'Bearer newer-token-456'].includes(req.headers.authorization)) { res.statusCode = 401; return res.end('{"errors":[{"message":"Invalid access token."}]}'); }
    if (req.url.startsWith('/api/v1/users/self')) return res.end('{"id":"5","name":"Alex Example"}');
    res.statusCode = 404;
    return res.end('{}');
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => {
    server.close();
    const ran = fs.existsSync(path.join(dir, 'claude-ran.txt'));
    fs.rmSync(dir, { recursive: true, force: true });
    assert.ok(!ran, 'the claude command was run');
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const cursor = path.join(dir, '.cursor', 'mcp.json');
  const put = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const entry = (extra = { CANVAS_API_TOKEN: GOOD }) => ({ command: 'npx', args: ['-y', 'canvas-lms-mcp-local'], env: { CANVAS_BASE_URL: url, ...extra } });
  const setup = (apps, ...more) => run(['setup', '--url', url, '--token-stdin', '--apps', apps, '--store', 'config', '--yes', ...more], { env, input: `${GOOD}\n` });
  return { dir, env, url, cursor, put, read, entry, setup, home: (...p) => path.join(dir, ...p) };
}

test('setup fills in every copy of Claude Desktop', { skip: !WIN && 'only Windows has two' }, async (t) => {
  const l = await lab(t);
  const usual = path.join(l.env.APPDATA, 'Claude', 'claude_desktop_config.json');
  const store = path.join(l.env.LOCALAPPDATA, 'Packages', 'Claude_abc123', 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json');
  l.put(usual, {}); l.put(store, {});
  const r = await l.setup('claude');
  assert.equal(r.code, 0, r.out);
  for (const f of [usual, store]) assert.equal(l.read(f).mcpServers.canvas.env.CANVAS_API_TOKEN, GOOD, f);
});

test('a --store name the server knows means the password store, and any other name stops setup', async (t) => {
  assert.match((await run(['print-config', 'cursor', '--store', 'keyring'])).out, /"CANVAS_TOKEN_STORE": "keychain"/);
  const l = await lab(t);
  const r = await run(['setup', '--url', l.url, '--token-stdin', '--apps', 'cursor', '--store', 'passwords', '--yes'], { env: l.env, input: `${GOOD}\n` });
  assert.equal(r.code, 1);
  assert.match(r.out, /"passwords".*keychain or config/s);
  assert.ok(!fs.existsSync(l.cursor));
});

test('doctor accepts a token kept in a file', async (t) => {
  const l = await lab(t);
  l.put(l.home('token.txt'), `${GOOD}\n`);
  l.put(l.cursor, { mcpServers: { canvas: l.entry({ CANVAS_API_TOKEN_FILE: l.home('token.txt') }) } });
  const r = await run(['doctor', '--quick'], { env: l.env });
  assert.match(r.out, /Cursor: signed in as Alex Example/);
  assert.doesNotMatch(r.out, /no Canvas token/);
});

test('doctor checks the token of someone who only uses Claude Code, quietly', async (t) => {
  const l = await lab(t);
  const s = await l.setup('claude-code', '--profile', 'study');
  assert.equal(s.code, 0, s.out);
  assert.equal(l.read(l.home('.claude.json')).mcpServers.canvas.env.CANVAS_PROFILE, 'study');
  const r = await run(['doctor', '--quick'], { env: l.env });
  assert.match(r.out, /Claude Code: signed in as Alex Example/);
  assert.doesNotMatch(s.out + r.out, /DEP0190|DeprecationWarning/);
});

test('Claude Code gets its entry in its own settings, and nothing else in there changes', async (t) => {
  const l = await lab(t);
  const file = l.home('.claude.json');
  const state = { numStartups: 41, userID: 'made-up', projects: { '/home/sam/essay': { history: ['a', 'b'], lastCost: 0.25 } }, mcpServers: { other: { command: 'x' }, canvas: l.entry({ CANVAS_API_TOKEN: 'older' }) }, tipsHistory: { 'new-user': 1 } };
  l.put(file, state);
  const project = l.home('downloaded project');
  fs.mkdirSync(project);
  plantClaude(project, l.dir); // Windows looks in the current folder first
  const r = await run(['setup', '--url', l.url, '--token-stdin', '--apps', 'claude-code', '--store', 'config', '--yes'], { env: l.env, input: `${GOOD}\n`, cwd: project });
  assert.equal(r.code, 0, r.out);
  const now = l.read(file);
  const { canvas } = now.mcpServers;
  assert.equal(canvas.env.CANVAS_API_TOKEN, GOOD);
  assert.equal(canvas.type, 'stdio');
  const without = (x) => JSON.stringify({ ...x, mcpServers: { ...x.mcpServers, canvas: 'here' } });
  assert.equal(without(now), without(state), 'the same values, in the same order');
  const backups = fs.readdirSync(l.dir).filter((f) => f.includes('.backup-'));
  assert.equal(backups.length, 1);
  assert.deepEqual(l.read(l.home(backups[0])), state);
  const printed = await run(['print-config', 'claude-code'], { env: l.env });
  assert.match(printed.out, /\.claude\.json/);
  assert.equal(JSON.parse(printed.out.slice(printed.out.indexOf('{'), printed.out.lastIndexOf('}') + 1)).mcpServers.canvas.type, 'stdio');
  assert.doesNotMatch(printed.out, /claude mcp/, 'nothing to type with a token in it');
});

test('a Claude Code that writes its settings at the same moment loses nothing, and Canvas still gets in', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-busy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, '.claude.json');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const env = { CANVAS_BASE_URL: 'https://canvas.example.edu', CANVAS_API_TOKEN: GOOD };
  const real = { writeFileSync: fs.writeFileSync, renameSync: fs.renameSync };
  /** Claude Code counts a start: while the new settings are being written, or right after, from what it read before. */
  const busy = (when, times, change) => {
    const count = (state) => { times--; real.writeFileSync(file, JSON.stringify({ ...state, numStartups: state.numStartups + 1 })); };
    if (when === 'during') fs.writeFileSync = (f, ...more) => { real.writeFileSync(f, ...more); if (times > 0 && String(f).includes('.tmp-')) count(read()); };
    else fs.renameSync = (from, to) => { const before = read(); real.renameSync(from, to); if (times > 0) count(before); };
    try { return change(); } finally { Object.assign(fs, real); }
  };
  for (const when of ['during', 'after']) {
    fs.writeFileSync(file, '{"numStartups":1,"mcpServers":{"other":{"command":"x"}}}');
    busy(when, 1, () => writeEntry('claude-code', env, { file }));
    assert.equal(read().numStartups, 2, `${when}: its own change is kept`);
    assert.deepEqual(Object.keys(read().mcpServers), ['other', 'canvas'], when);
    busy(when, 1, () => removeEntry('claude-code', { file }));
    assert.deepEqual(read(), { numStartups: 3, mcpServers: { other: { command: 'x' } } }, `${when}: also when Canvas goes`);
  }
  assert.throws(() => busy('after', 99, () => writeEntry('claude-code', env, { file })), /at the same moment.*Close Claude Code/s);
  assert.equal(read().mcpServers.other.command, 'x');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.includes('.tmp-')), [], 'no copy with the token stays behind');
});

test('settings only you could read stay that way, and a link stays a link', { skip: WIN && 'Windows has other rights, and needs a permission for links' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-rights-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const own = path.join(dir, 'dotfiles.json');
  const file = path.join(dir, '.claude.json');
  fs.writeFileSync(own, '{"userID":"made-up"}', { mode: 0o600 });
  fs.symlinkSync(own, file);
  writeEntry('claude-code', { CANVAS_BASE_URL: 'https://canvas.example.edu', CANVAS_TOKEN_STORE: 'keychain' }, { file });
  assert.ok(fs.lstatSync(file).isSymbolicLink());
  assert.ok(JSON.parse(fs.readFileSync(own, 'utf8')).mcpServers.canvas);
  assert.equal(fs.statSync(own).mode & 0o777, 0o600);
});

test('settings with comments are left alone, with the exact block to paste', async (t) => {
  const l = await lab(t);
  const text = `{\n  // my servers\n  "mcpServers": { "canvas": ${JSON.stringify(l.entry())}, "web": { "url": "https://a.example//b" }, },\n}\n`;
  l.put(l.cursor, text);
  const r = await l.setup('cursor');
  assert.equal(r.code, 1);
  assert.equal(fs.readFileSync(l.cursor, 'utf8'), text);
  assert.match(r.out, /comments/);
  assert.match(r.out, /"mcpServers": \{\s+"canvas"/);
  assert.doesNotMatch(r.out, /remove it/);
  assert.doesNotMatch(r.out, new RegExp(GOOD), 'the token isn\'t printed on the screen');
  assert.match((await run(['doctor', '--quick'], { env: l.env })).out, /Cursor: signed in as Alex Example/);
});

test('only the newest backup stays, and moving the token to the password store takes it out of there', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-backups-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'mcp.json');
  const backups = () => fs.readdirSync(dir).filter((f) => f.includes('.backup-'));
  const at = (s) => ({ file, now: new Date(Date.UTC(2026, 0, 1, 0, 0, s)) });
  fs.writeFileSync(file, '{"mcpServers":{"other":{"command":"x"}}}');
  fs.writeFileSync(path.join(dir, 'mcp.backup-mine.json'), 'my own copy');
  const env = { CANVAS_BASE_URL: 'https://canvas.example.edu', CANVAS_API_TOKEN: GOOD };
  for (const s of [1, 2, 3]) writeEntry('cursor', env, at(s));
  assert.deepEqual(backups().sort(), ['mcp.backup-20260101-000001.json', 'mcp.backup-20260101-000003.json', 'mcp.backup-mine.json'], 'the first has no token in it, so it can stay');
  writeEntry('cursor', { CANVAS_BASE_URL: 'https://canvas.example.edu', CANVAS_TOKEN_STORE: 'keychain' }, at(4));
  const kept = backups().find((f) => /000004/.test(f));
  assert.doesNotMatch(fs.readFileSync(path.join(dir, kept), 'utf8'), new RegExp(GOOD));
  assert.match(fs.readFileSync(path.join(dir, kept), 'utf8'), /"other"/);
});

test('mistakes in the command are named instead of ignored', async (t) => {
  const l = await lab(t);
  const no = async (args, want) => { const r = await run(args, { env: l.env, input: `${GOOD}\n` }); assert.equal(r.code, 1, r.out); assert.match(r.out, want); };
  await no(['setup', '--url', l.url, '--token-stdin', '--profile', 'full'], /--token-stdin needs --apps/);
  await no(['setup', '--token-stdin', '--apps', 'cursor'], /--token-stdin needs --url/);
  await no(['setup', '--url', l.url, '--token-stdin', '--apps', 'cursor', '--profil', 'study'], /--profil isn't an option/);
  assert.ok(!fs.existsSync(l.cursor));
  assert.equal(parseArgs(['--url=https://a.example/?x=1']).url, 'https://a.example/?x=1');
  const r = await l.setup('Cursor, LM-Studio');
  assert.match(r.out, /Cursor: Canvas added/);
  assert.match(r.out, /LM Studio: Canvas added/);
});

test('setup --file writes the same block into any other app\'s settings', async (t) => {
  const l = await lab(t);
  const file = l.home('other-app', 'servers.json');
  l.put(file, { mcpServers: { other: { command: 'x' } } });
  const r = await run(['setup', '--url', l.url, '--token-stdin', '--file', file, '--store', 'config'], { env: l.env, input: `${GOOD}\n` });
  assert.equal(r.code, 0, r.out);
  assert.equal(l.read(file).mcpServers.canvas.env.CANVAS_API_TOKEN, GOOD);
  assert.equal(l.read(file).mcpServers.other.command, 'x');
});

test('a Canvas entry written another way in config.toml is named, and the file isn\'t touched', async (t) => {
  const l = await lab(t);
  const file = l.home('.codex', 'config.toml');
  const text = 'model = "x"\n[mcp_servers]\ncanvas = { command = "npx" }\n';
  l.put(file, text);
  const r = await l.setup('chatgpt');
  assert.match(r.out, /already has a Canvas entry, written in another style/);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('moved settings folders are followed', async (t) => {
  const l = await lab(t);
  l.env.CODEX_HOME = l.home('codex elsewhere');
  fs.mkdirSync(l.env.CODEX_HOME);
  const r = await l.setup('chatgpt');
  assert.equal(r.code, 0, r.out);
  assert.ok(parseToml(fs.readFileSync(path.join(l.env.CODEX_HOME, 'config.toml'), 'utf8')).mcp_servers.canvas);
  assert.ok(!fs.existsSync(l.home('.codex')));
});

test('every entry runs the newest published version, from npm and not from the folder it starts in, and starts offline', () => {
  const env = { CANVAS_BASE_URL: 'https://canvas.example.edu' };
  for (const id of Object.keys(APPS)) for (const p of ['win32', 'darwin', 'linux']) {
    const node = { nodeDir: p === 'win32' ? 'C:\\Program Files\\nodejs' : '/opt/node/bin', exists: () => true };
    const e = entryFor(id, env, p, node);
    const line = [e.command, ...e.args].join(' ');
    assert.match(line, / -y --fetch-retries=0 canvas-lms-mcp-local@latest$/, `${id} on ${p}`);
    if (p === 'win32') assert.match(line, /C:\\Program Files\\nodejs\\npx\.cmd/, `${id}: the full path, so a planted npx.cmd in the project folder doesn't run`);
  }
});

test('ChatGPT asks before every tool that isn\'t read-only, and waits for slow ones', () => {
  const e = entryFor('chatgpt', {});
  assert.equal(e.default_tools_approval_mode, 'writes');
  assert.equal(e.tool_timeout_sec, 600);
});

test('Copilot, Zed and Antigravity get the block their docs show', () => {
  const at = (id) => path.basename(APPS[id].files()[0]);
  assert.equal(at('antigravity'), 'mcp_config.json');
  assert.equal(at('copilot'), 'mcp-config.json');
  assert.deepEqual(entryFor('copilot', {}).tools, ['*']);
  assert.equal(entryFor('copilot', {}).type, 'stdio');
  assert.equal(APPS.zed.key, 'context_servers');
  assert.equal(at('zed'), 'settings.json');
});

test('token replaces only the token, everywhere Canvas is set up', async (t) => {
  const l = await lab(t);
  await l.setup('cursor,chatgpt,claude-code', '--profile', 'study');
  const mine = l.read(l.cursor); mine.mcpServers.canvas.env.CANVAS_DOWNLOAD_DIR = 'D:/School'; l.put(l.cursor, mine);
  const bad = await run(['token', '--token-stdin'], { env: l.env, input: 'wrong\n' });
  assert.equal(bad.code, 1);
  assert.equal(l.read(l.cursor).mcpServers.canvas.env.CANVAS_API_TOKEN, GOOD, 'a token that doesn\'t work changes nothing');
  const r = await run(['token', '--token-stdin'], { env: l.env, input: 'newer-token-456\n' });
  assert.equal(r.code, 0, r.out);
  const env = l.read(l.cursor).mcpServers.canvas.env;
  assert.equal(env.CANVAS_API_TOKEN, 'newer-token-456');
  assert.equal(env.CANVAS_PROFILE, 'study');
  assert.equal(env.CANVAS_DOWNLOAD_DIR, 'D:/School');
  assert.equal(parseToml(fs.readFileSync(l.home('.codex', 'config.toml'), 'utf8')).mcp_servers.canvas.env.CANVAS_API_TOKEN, 'newer-token-456');
  assert.equal(l.read(l.home('.claude.json')).mcpServers.canvas.env.CANVAS_API_TOKEN, 'newer-token-456');
  assert.match(r.out, /Cursor/);
  assert.doesNotMatch(r.out, /newer-token-456/);
});

test('remove takes Canvas out of every app and out of the backups, and leaves the rest', async (t) => {
  const l = await lab(t);
  l.put(l.cursor, { mcpServers: { other: { command: 'x' } } });
  l.put(l.home('.codex', 'config.toml'), 'model = "x"\n');
  await l.setup('cursor,chatgpt,claude-code');
  await l.setup('cursor');
  const asked = await run(['remove'], { env: l.env, input: 'n\n' });
  assert.equal(asked.code, 1);
  assert.ok(l.read(l.cursor).mcpServers.canvas, 'nothing goes without a yes');
  const r = await run(['remove', '--yes'], { env: l.env });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(l.read(l.cursor), { mcpServers: { other: { command: 'x' } } });
  assert.equal(fs.readFileSync(l.home('.codex', 'config.toml'), 'utf8').trim(), 'model = "x"');
  assert.equal(l.read(l.home('.claude.json')).mcpServers.canvas, undefined);
  const left = fs.readdirSync(path.dirname(l.cursor)).map((f) => fs.readFileSync(path.join(path.dirname(l.cursor), f), 'utf8')).join('');
  assert.doesNotMatch(left, new RegExp(GOOD));
  assert.match(r.out, /delete the token in Canvas/i);
  assert.match((await run(['remove', '--yes'], { env: l.env })).out, /isn't set up in any app/);
});

test('doctor --report can be pasted in public', async (t) => {
  const l = await lab(t);
  await l.setup('cursor');
  const r = await run(['doctor', '--report', '--quick'], { env: l.env });
  assert.match(r.out, /Node/);
  assert.match(r.out, /signed in/);
  assert.doesNotMatch(r.out, /Alex Example|127\.0\.0\.1/);
  assert.ok(!r.out.includes(l.dir) && !r.out.includes(path.basename(l.dir)), r.out);
});

/** doctor in this process, so a test can choose what it asks the internet. */
async function doctorHere(l, options) {
  const lines = [];
  const real = console.log;
  const before = { ...process.env };
  for (const [k, v] of Object.entries(l.env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  console.log = (m) => lines.push(m);
  try { await doctor(options); } finally {
    console.log = real;
    for (const k of Object.keys(l.env)) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k];
  }
  return lines.join('\n');
}

test('doctor says when a newer version is out, and shows the last failures', async (t) => {
  const l = await lab(t);
  l.put(path.join(l.env.CANVAS_STATE_DIR, 'state.json'), { failures: [{ at: '2026-12-01T10:00:00.000Z', tool: 'get_all_grades', status: 500 }] });
  const out = await doctorHere(l, { quick: true, checkUpdates: true, fetchImpl: async () => new Response('{"version":"99.0.0"}') });
  assert.match(out, /Version 99\.0\.0 is out/);
  assert.match(out, /get_all_grades.*500/);
});

test('doctor starts the server the way the app does', async (t) => {
  const l = await lab(t);
  const own = { command: process.execPath, args: [path.join(ROOT, 'index.js')], env: { CANVAS_BASE_URL: l.url, CANVAS_API_TOKEN: GOOD, NOTE: 'canvas-lms-mcp-local' } };
  l.put(l.cursor, { mcpServers: { canvas: own } });
  const r = await doctorHere(l, { checkUpdates: false });
  assert.match(r, /Cursor: the server starts \(version \d+\.\d+\.\d+/);
  l.put(l.cursor, { mcpServers: { canvas: { ...own, command: 'no-such-program' } } });
  assert.match(await doctorHere(l, { checkUpdates: false }), /Cursor: the server didn't start/);
});

test('doctor says which Node versions are fine', () => {
  assert.match(nodeAdvice('16.1.0'), /too old/);
  assert.match(nodeAdvice('20.11.0'), /no security fixes any more.*22/);
  assert.equal(nodeAdvice('22.3.0'), null);
  assert.equal(nodeAdvice('26.0.0'), null);
});

test('an empty Windows password store reads as empty, whatever language Windows speaks', { skip: !WIN && 'Windows only' }, () => {
  assert.equal(readStoredToken({ service: 'canvas-lms-mcp-test-that-never-exists' }), '');
});

test('readEntry finds the Claude Code entry too', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-entry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, '.claude.json');
  fs.writeFileSync(file, '{"mcpServers":{"canvas":{"command":"npx"}}}');
  assert.equal(readEntry('claude-code', file).command, 'npx');
});

test('setup by answering its questions', async (t) => {
  const l = await lab(t);
  const answers = [[/address \(for example/, l.url], [/Paste your Canvas token/, 'wrong'], [/Paste your Canvas token/, GOOD], [/Numbers, separated/, String(Object.keys(APPS).indexOf('cursor') + 1)], [/for every app: /, 'nonsense'], [/for every app: /, ''], [/instead of in each app/, 'n']];
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js'), 'setup'], { env: { ...process.env, ...l.env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let all = '';
  let fresh = '';
  child.stdout.on('data', (d) => {
    all += d; fresh += d;
    if (answers.length && answers[0][0].test(fresh)) { fresh = ''; child.stdin.write(`${answers.shift()[1]}\n`); }
  });
  const code = await new Promise((r) => { child.on('exit', r); });
  assert.equal(code, 0, all);
  assert.match(all, /Canvas rejected the token/);
  assert.match(all, /"nonsense" isn't a tool profile/);
  assert.equal(l.read(l.cursor).mcpServers.canvas.env.CANVAS_PROFILE, 'essentials', 'Enter takes the suggestion for that app');
});

test('a second school gets its own entry next to the first, in every kind of app', async (t) => {
  const l = await lab(t);
  l.put(l.home('.codex', 'config.toml'), '');
  await l.setup('cursor,chatgpt,claude-code');
  const r = await l.setup('cursor,chatgpt,claude-code', '--name', 'College');
  assert.equal(r.code, 0, r.out);
  const toml = parseToml(fs.readFileSync(l.home('.codex', 'config.toml'), 'utf8')).mcp_servers;
  for (const servers of [l.read(l.cursor).mcpServers, l.read(l.home('.claude.json')).mcpServers, toml]) {
    assert.deepEqual(Object.keys(servers).sort(), ['canvas', 'canvas-college']);
    assert.equal(servers['canvas-college'].env.CANVAS_ACCOUNT, 'college');
    assert.equal(servers['canvas-college'].env.CANVAS_PROFILE, 'core', 'two full sets are too much for one app');
    assert.equal(servers.canvas.env.CANVAS_ACCOUNT, undefined);
  }
  const again = await l.setup('cursor,chatgpt,claude-code', '--name', 'canvas');
  assert.equal(again.code, 0, again.out);
  assert.deepEqual(Object.keys(l.read(l.cursor).mcpServers).sort(), ['canvas', 'canvas-college'], 'canvas is the first one, not canvas-canvas');
  assert.match((await l.setup('cursor', '--name', 'my school!')).out, /letters, numbers and dashes/);
});

test('with two schools, token and remove work on the one you name and never guess', async (t) => {
  const l = await lab(t);
  await l.setup('cursor');
  await l.setup('cursor', '--name', 'college');
  const token = (...more) => run(['token', '--token-stdin', ...more], { env: l.env, input: 'newer-token-456\n' });
  const tokens = () => Object.fromEntries(Object.entries(l.read(l.cursor).mcpServers).map(([k, v]) => [k, v.env.CANVAS_API_TOKEN]));
  const unsure = await token();
  assert.equal(unsure.code, 1);
  assert.match(unsure.out, /--name canvas.*--name college/s);
  assert.deepEqual(tokens(), { canvas: GOOD, 'canvas-college': GOOD });
  assert.equal((await token('--name', 'college')).code, 0);
  assert.deepEqual(tokens(), { canvas: GOOD, 'canvas-college': 'newer-token-456' });
  const gone = await run(['remove', '--yes', '--name', 'college'], { env: l.env });
  assert.equal(gone.code, 0, gone.out);
  assert.deepEqual(tokens(), { canvas: GOOD });
  await l.setup('cursor', '--name', 'college');
  assert.equal((await run(['remove', '--yes'], { env: l.env })).code, 0);
  assert.deepEqual(tokens(), {}, 'without a name, remove takes out all of them');
});

test('doctor looks at every school', async (t) => {
  const l = await lab(t);
  await l.setup('cursor');
  await l.setup('cursor', '--name', 'college');
  const file = l.read(l.cursor);
  file.mcpServers['canvas-college'].env.CANVAS_API_TOKEN = 'expired';
  l.put(l.cursor, file);
  const r = await run(['doctor', '--quick'], { env: l.env });
  assert.equal(r.code, 1);
  assert.match(r.out, /✔ Cursor: signed in as Alex/);
  assert.match(r.out, /✖ Cursor \(canvas-college\): Canvas rejected the token/);
  const shared = await run(['doctor', '--report', '--quick'], { env: l.env });
  assert.match(shared.out, /canvas-lms-mcp-local/);
  assert.doesNotMatch(shared.out, /college/i, 'the name you gave a school may say which school it is');
});

test('a pasted token never shows on the screen, not even with the up arrow at the next question', async () => {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} });
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 80 });
  let screen = '';
  output.on('data', (d) => { screen += d; });
  const io = prompter({ input, output });
  try {
    const type = (text) => setImmediate(() => input.write(text));
    const token = io.secret('Paste your token: ');
    type('made-up-token-1\r');
    assert.equal(await token, 'made-up-token-1');
    assert.match(screen, /Paste your token: /);
    assert.doesNotMatch(screen, /made|token-1/, JSON.stringify(screen));
    const name = io.ask('And your school? ');
    type('\x1b[A');
    type('my school\r');
    assert.equal(await name, 'my school');
    assert.match(screen, /And your school\? .*m.*y.* .*s/s, 'other answers are shown as they are typed');
    assert.doesNotMatch(screen, /made|token-1/, JSON.stringify(screen));
  } finally { io.close(); }
});
