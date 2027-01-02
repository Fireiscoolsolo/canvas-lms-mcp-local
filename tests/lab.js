// The command line in a throwaway home folder with a fake Canvas, for the tests of setup, doctor, token and remove. No
// real app settings or Canvas account are touched.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WIN = process.platform === 'win32';
export const GOOD = 'good-token-123';

/** Run the command line, and give back its exit code and everything it printed. */
export function run(args, { env = {}, input = '', cwd } = {}) {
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
export function plantClaude(folder, dir) {
  const note = path.join(dir, 'claude-ran.txt');
  if (WIN) fs.writeFileSync(path.join(folder, 'claude.cmd'), `@echo %* >> "${note}"\r\n`);
  else fs.writeFileSync(path.join(folder, 'claude'), `#!/bin/sh\necho "$@" >> "${note}"\n`, { mode: 0o755 });
}

/** A home folder, a fake Canvas, and helpers. A stand-in for Claude Code's command is first on PATH. */
export async function lab(t) {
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
    if (req.url.startsWith('/api/v1/users/5/user_generated_tokens')) return res.end(JSON.stringify([{ id: '1', token_hint: 'good-', expires_at: new Date(Date.now() + 39.5 * 86400000).toISOString() }]));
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
