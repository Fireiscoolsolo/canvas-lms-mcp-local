// Where each AI app keeps its MCP settings, and safe edits to them: every write is backed up first, written
// through a temp file, read back and checked, and a broken file is reported rather than overwritten.
// Used by `npx canvas-lms-mcp-local setup`, `doctor` and `print-config` (cli.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parse as parseToml } from 'smol-toml';

export const PACKAGE = 'canvas-lms-mcp-local';
export const NAME = 'canvas';
/** What a second school or account is called in an app: "college" is canvas-college. */
export function entryName(name) {
  const said = String(name ?? '').trim().toLowerCase().replace(/^canvas-?/, '');
  if (name === true || !/^([a-z0-9][a-z0-9-]{0,30})?$/.test(said)) throw new Error('--name needs a short name with only letters, numbers and dashes, like college.');
  return said ? `${NAME}-${said}` : NAME;
}
// @latest makes npx use npm's copy, never one that a project folder brought along (it would get the Canvas token).
// --fetch-retries=0 lets it start its saved copy within seconds when there is no internet, instead of a minute.
export const NPX_ARGS = ['-y', '--fetch-retries=0', `${PACKAGE}@latest`];

const home = () => os.homedir();
const appData = () => process.env.APPDATA || path.join(home(), 'AppData', 'Roaming');
const configHome = () => process.env.XDG_CONFIG_HOME || path.join(home(), '.config');

/** Every place Claude Desktop might keep its config, including the Microsoft Store copy on Windows. */
function claudeFiles(platform = process.platform) {
  if (platform === 'darwin') return [path.join(home(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')];
  if (platform !== 'win32') return [path.join(configHome(), 'Claude', 'claude_desktop_config.json')];
  const out = [path.join(appData(), 'Claude', 'claude_desktop_config.json')];
  const pkgs = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Packages') : null;
  let names = [];
  try { names = pkgs ? fs.readdirSync(pkgs) : []; } catch { /* no Packages folder */ }
  for (const n of names) if (/^Claude_/i.test(n)) out.push(path.join(pkgs, n, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'));
  return out;
}

const zedFile = () => (process.platform === 'win32' ? path.join(appData(), 'Zed', 'settings.json') : path.join(configHome(), 'zed', 'settings.json'));

// Windsurf became Devin Desktop, which still reads the old file. Only without that one does its own folder count.
function devinFile() {
  const old = path.join(home(), '.codeium', 'windsurf', 'mcp_config.json');
  return fs.existsSync(path.dirname(old)) ? old : path.join(process.platform === 'win32' ? appData() : path.join(home(), '.config'), 'devin', 'mcp_config.json');
}

function vscodeFile(platform = process.platform) {
  if (platform === 'win32') return path.join(appData(), 'Code', 'User', 'mcp.json');
  if (platform === 'darwin') return path.join(home(), 'Library', 'Application Support', 'Code', 'User', 'mcp.json');
  return path.join(configHome(), 'Code', 'User', 'mcp.json');
}

/**
 * The apps setup knows. kind: json (an mcpServers-style map), toml (the ChatGPT desktop app's config.toml) or
 * cli (Claude Code, set up through its own `claude mcp add` command).
 *   suggest  the tool profile setup suggests for it (core/profiles.js)
 *   limit    the most tools the app can use, where its docs give a hard number; doctor warns above it
 * The limits and suggestions come from each app's docs, listed in the README's "Tool profiles" section.
 */
export const APPS = {
  claude: { label: 'Claude Desktop', kind: 'json', key: 'mcpServers', files: claudeFiles, suggest: 'full', restart: { win32: 'Quit Claude Desktop completely (tray icon > Quit) and open it again.', darwin: 'Quit Claude Desktop with ⌘Q and open it again.', other: 'Quit Claude Desktop completely and open it again.' } },
  chatgpt: { label: 'ChatGPT desktop app', kind: 'toml', files: () => [path.join(process.env.CODEX_HOME || path.join(home(), '.codex'), 'config.toml')], suggest: 'full', restart: 'Quit the ChatGPT desktop app completely and open it again.' },
  'claude-code': { label: 'Claude Code', kind: 'cli', key: 'mcpServers', files: () => [path.join(process.env.CLAUDE_CONFIG_DIR || home(), '.claude.json')], suggest: 'full', restart: 'Start a new Claude Code session.' },
  cursor: { label: 'Cursor', kind: 'json', key: 'mcpServers', files: () => [path.join(home(), '.cursor', 'mcp.json')], suggest: 'essentials', restart: 'Restart Cursor, or open Settings > MCP and refresh.' },
  vscode: { label: 'VS Code (Copilot)', kind: 'json', key: 'servers', extra: { type: 'stdio' }, files: () => [vscodeFile()], suggest: 'core', limit: 128, restart: 'Restart VS Code, then turn on the canvas server in the Copilot chat tools menu.' },
  windsurf: { label: 'Devin Desktop (was Windsurf)', kind: 'json', key: 'mcpServers', files: () => [devinFile()], suggest: 'core', limit: 100, restart: 'Restart Devin Desktop.' },
  gemini: { label: 'Gemini CLI (paid API key only)', kind: 'json', key: 'mcpServers', files: () => [path.join(home(), '.gemini', 'settings.json')], suggest: 'full', restart: 'Start a new Gemini CLI session.' },
  lmstudio: { label: 'LM Studio', kind: 'json', key: 'mcpServers', files: () => [path.join(home(), '.lmstudio', 'mcp.json')], suggest: 'essentials', restart: 'Restart LM Studio.' },
  antigravity: { label: 'Google Antigravity', kind: 'json', key: 'mcpServers', files: () => [path.join(home(), '.gemini', 'config', 'mcp_config.json')], suggest: 'core', restart: 'Restart Antigravity, or refresh its MCP servers.' },
  copilot: { label: 'GitHub Copilot CLI', kind: 'json', key: 'mcpServers', extra: { type: 'stdio', tools: ['*'] }, files: () => [path.join(process.env.COPILOT_HOME || path.join(home(), '.copilot'), 'mcp-config.json')], suggest: 'core', limit: 128, restart: 'Start a new Copilot session.' },
  zed: { label: 'Zed', kind: 'json', key: 'context_servers', files: () => [zedFile()], suggest: 'core', restart: 'Restart Zed.' },
};

/** An app counts as installed when its settings folder exists (or, for Claude Code, its command does). */
export function detect(id) {
  const app = APPS[id];
  if (app.kind === 'cli') return { installed: hasCommand('claude'), files: app.files() };
  const files = app.files();
  const existing = files.filter((f) => fs.existsSync(path.dirname(f)));
  return { installed: existing.length > 0, files: existing.length ? existing : files.slice(0, 1) };
}

export function hasCommand(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
  return r.status === 0;
}

/** What to tell the student after setup, in the words their system uses. */
export function restartFor(id, platform = process.platform) {
  const r = APPS[id].restart;
  return typeof r === 'string' ? r : r[platform] || r.other;
}

// Where this Node is, so an app can find it. Tests pass made-up folders. fnm runs Node through a folder that is gone when
// the terminal closes, so there the real one is used.
const thisNode = () => ({ nodeDir: path.dirname(/fnm_multishells/.test(process.execPath) ? fs.realpathSync(process.execPath) : process.execPath), exists: fs.existsSync });
// What a Mac or Linux app started from the Dock or a menu usually has on PATH, and nothing more.
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';

/**
 * The npx to start the server with. On Windows, npx.cmd next to this Node: Claude Desktop needs the full path, and in
 * other apps a plain name would run an npx.cmd that a project folder brought along. On macOS and Linux, the npx next to this Node, because an AI app opened from the Dock or a menu starts
 * with a short PATH that may not have it (Node from nvm, Volta or the nodejs.org installer).
 */
export function npxCommand(platform = process.platform, { nodeDir, exists } = thisNode()) {
  const beside = platform === 'win32' ? path.win32.join(nodeDir, 'npx.cmd') : path.posix.join(nodeDir, 'npx');
  return exists(beside) ? beside : 'npx';
}

/** Environment for the server: the token itself, or a pointer to the password store, and the tool profile unless it's full. */
export function serverEnv({ baseUrl, token, useStore, profile, name = NAME }) {
  const env = { CANVAS_BASE_URL: baseUrl, ...(useStore ? { CANVAS_TOKEN_STORE: 'keychain' } : { CANVAS_API_TOKEN: token }), ...(name === NAME ? {} : { CANVAS_ACCOUNT: name.slice(NAME.length + 1) }) };
  return profile && profile !== 'full' ? { ...env, CANVAS_PROFILE: profile } : env;
}

/**
 * The Local server entry for one app. On macOS and Linux it names npx in full and gives the server a PATH that starts
 * with Node's folder, so it starts whatever PATH the app was opened with. ChatGPT gets two extras: it asks before every
 * tool that isn't read-only, and it waits ten minutes for uploads and exports instead of one.
 */
export function entryFor(id, env, platform = process.platform, node = thisNode()) {
  const app = APPS[id];
  const npx = npxCommand(platform, node);
  const extra = app.kind === 'toml' ? { startup_timeout_sec: 120, tool_timeout_sec: 600, default_tools_approval_mode: 'writes' } : app.extra || {};
  if (platform !== 'win32') return { ...extra, command: npx, args: NPX_ARGS, env: { ...env, PATH: `${node.nodeDir}:${SYSTEM_PATH}` } };
  return id === 'claude' ? { ...extra, command: npx, args: NPX_ARGS, env } : { ...extra, command: 'cmd', args: ['/c', npx, ...NPX_ARGS], env };
}

export const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/** Through a temp file, so a crash never leaves half a file. */
function writeSafely(file, text, platform, secret = platform !== 'win32') {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text, secret ? { mode: 0o600 } : undefined);
  if (secret) fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

const TOKEN_VALUE = /("?CANVAS_API_TOKEN"?\s*[:=]\s*")(?!removed")[^"]*"/g;
const hasToken = (text) => new RegExp(TOKEN_VALUE.source).test(text);

/** The dated backups made of one settings file, oldest first. Copies people made themselves have other names. */
function backupsOf(file) {
  const ext = path.extname(file);
  const start = `${path.basename(file, ext)}.backup-`;
  let names = [];
  try { names = fs.readdirSync(path.dirname(file)); } catch { /* no folder */ }
  return names.filter((n) => n.startsWith(start) && n.endsWith(ext) && /^\d{8}-\d{6}$/.test(n.slice(start.length, n.length - ext.length))).sort().map((n) => path.join(path.dirname(file), n));
}

/** Take the Canvas token out of every backup of this file. */
export function clearBackups(file) {
  for (const b of backupsOf(file)) {
    const text = fs.readFileSync(b, 'utf8');
    if (hasToken(text)) fs.writeFileSync(b, text.replace(TOKEN_VALUE, '$1removed"'));
  }
}

/**
 * Back up the file, then write it through a temp file. Of the backups that hold the token only the newest stays, and
 * none does once the token isn't in the settings any more. On macOS and Linux a file that holds the Canvas token, and its
 * backup, are made readable only by you, since other accounts on the computer can read files by default there.
 */
function backupAndWrite(file, text, now, platform = process.platform) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const secret = platform !== 'win32' && [text, before].some((t) => t && t.includes('CANVAS_API_TOKEN'));
  let backup = null;
  if (before !== null) {
    const ext = path.extname(file);
    backup = path.join(path.dirname(file), `${path.basename(file, ext)}.backup-${stamp(now)}${ext}`);
    fs.copyFileSync(file, backup);
    if (secret) fs.chmodSync(backup, 0o600);
  }
  writeSafely(file, text, platform, secret);
  for (const old of backupsOf(file)) if (old !== backup && hasToken(fs.readFileSync(old, 'utf8'))) fs.rmSync(old);
  if (!hasToken(text)) clearBackups(file);
  return backup;
}

const STRING_OR = (rest) => new RegExp(`("(?:[^"\\\\]|\\\\.)*")|${rest}`, 'g');
/** JSON that also has // comments and commas before a closing bracket, as VS Code and Zed allow. */
const parseLoosely = (raw) => JSON.parse(raw
  .replace(STRING_OR('\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'), (_m, s) => s || '')
  .replace(STRING_OR(',(?=\\s*[}\\]])'), (_m, s) => s || ''));

/**
 * Read an app's JSON config: missing or empty is {}, broken JSON throws (never overwritten). A file with comments can be
 * read (`loose`), but writing it back would lose them, so without `loose` it throws an error marked `comments`.
 */
export function readJson(file, { loose = false } = {}) {
  if (!fs.existsSync(file)) return {};
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch (e) {
    let lenient = null;
    try { lenient = parseLoosely(raw); } catch { /* really broken */ }
    if (lenient && loose) return lenient;
    if (lenient) throw Object.assign(new Error(`${file} has comments or an extra comma, which would be lost, so it wasn't changed.`), { comments: true });
    throw new Error(`${file} isn't valid JSON (${e.message}), so it wasn't changed. Open it, fix that spot, then try again.`);
  }
}

/** Every Canvas entry in an app's config, by name. */
export function readEntries(id, file) {
  const app = APPS[id];
  if (!fs.existsSync(file)) return {};
  const servers = app.kind === 'toml' ? parseToml(fs.readFileSync(file, 'utf8'))?.mcp_servers : readJson(file, { loose: true })?.[app.key];
  return Object.fromEntries(Object.entries(servers || {}).filter(([k, v]) => v && (k === NAME || k.startsWith(`${NAME}-`))));
}
/** Current Canvas entry in an app's config, or null. */
export const readEntry = (id, file, name = NAME) => readEntries(id, file)[name] || null;

/** Replace the [mcp_servers.canvas] table (and its sub-tables) in TOML text, keeping everything else as written. */
export function spliceTomlTable(text, block, name = NAME) {
  const lines = String(text || '').split(/\r?\n/);
  const ours = new RegExp(`^\\s*\\[\\s*mcp_servers\\s*\\.\\s*"?${name}"?\\s*(\\.[^\\]]*)?\\]\\s*(#.*)?$`);
  const isOurs = (l) => ours.test(l);
  const out = [];
  let skipping = false;
  for (const l of lines) {
    if (/^\s*\[/.test(l)) skipping = isOurs(l);
    if (!skipping) out.push(l);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return [out.join('\n'), block].filter(Boolean).join('\n\n') + '\n';
}

const tomlValue = (v) => (Array.isArray(v) ? `[${v.map(tomlValue).join(', ')}]` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(String(v)));

const isTable = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const tomlKey = (k) => (/^[\w-]+$/.test(k) ? k : JSON.stringify(k));

export function tomlBlock(entry, name = `mcp_servers.${NAME}`) {
  const all = Object.entries(entry);
  return [
    `[${name}]`, ...all.filter(([, v]) => !isTable(v)).map(([k, v]) => `${tomlKey(k)} = ${tomlValue(v)}`),
    ...all.filter(([, v]) => isTable(v)).flatMap(([k, v]) => ['', tomlBlock(v, `${name}.${tomlKey(k)}`)]),
  ].join('\n');
}

/** The claude command as one line for the Windows shell, which claude.cmd needs. */
export function commandLine(args) {
  if (args.some((a) => /["\r\n]/.test(a))) throw new Error('One of the values has a quote or a line break in it, so it can\'t be passed to Claude Code.');
  return ['claude', ...args.map((a) => (/^[\w.:/=@~+\\-]+$/.test(a) ? a : `"${a.replace(/\\+$/, '$&$&')}"`))].join(' ');
}

/** Run Claude Code's own command. It gets 20 seconds, so one that hangs can't hang setup too. */
function claudeCode(args, platform) {
  const options = { encoding: 'utf8', windowsHide: true, timeout: 20000 };
  return platform === 'win32' ? spawnSync(commandLine(args), { ...options, shell: true }) : spawnSync('claude', args, options);
}

/** Add (or replace) the Canvas entry in one app. Returns { file, backup } or throws a readable error. */
export function writeEntry(id, env, options = {}) {
  const entry = APPS[id].kind === 'cli' ? { command: 'npx', args: NPX_ARGS, env } : entryFor(id, env, options.platform);
  return putEntry(id, entry, options);
}

/** Put this exact entry in one app's settings. */
export function putEntry(id, entry, { file, name = NAME, now = new Date(), platform = process.platform } = {}) {
  const app = APPS[id];
  const target = file || detect(id).files[0];
  if (app.kind === 'cli') {
    const old = readEntry(id, target, name);
    const args = ['mcp', 'add', name, '--scope', 'user', ...Object.entries(entry.env || {}).flatMap(([k, v]) => ['-e', `${k}=${v}`]), '--', entry.command, ...(entry.args || [])];
    if (platform === 'win32') commandLine(args); // refuses before the old entry is gone
    claudeCode(['mcp', 'remove', name, '--scope', 'user'], platform);
    const r = claudeCode(args, platform);
    if (r.status !== 0) {
      if (old && !readEntry(id, target, name)) {
        const config = readJson(target);
        config[app.key] = { ...config[app.key], [name]: old };
        writeSafely(target, JSON.stringify(config, null, 2), platform);
      }
      throw new Error(`claude mcp add failed: ${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n')[0] || `exit ${r.status}`}${old ? '. The Canvas entry it had is still there.' : ''}`);
    }
    return { file: 'Claude Code user settings', backup: null };
  }
  if (app.kind === 'toml') {
    const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    const text = spliceTomlTable(before, tomlBlock(entry, `mcp_servers.${name}`), name);
    checkToml(target, before, text, name);
    const backup = backupAndWrite(target, text, now, platform);
    return { file: target, backup };
  }
  const config = readJson(target);
  config[app.key] = { ...(config[app.key] || {}), [name]: entry };
  const backup = backupAndWrite(target, `${JSON.stringify(config, null, 2)}\n`, now, platform);
  if (!readJson(target)?.[app.key]?.[name]) {
    if (backup) fs.copyFileSync(backup, target);
    throw new Error(`Writing ${target} didn't stick; your old settings were put back.`);
  }
  return { file: target, backup };
}

/** Take the Canvas entry out of one app, and its token out of the backups. */
export function removeEntry(id, { file, name = NAME, platform = process.platform } = {}) {
  const app = APPS[id];
  if (app.kind === 'cli') {
    const r = claudeCode(['mcp', 'remove', name, '--scope', 'user'], platform);
    if (readEntry(id, file, name)) throw new Error(`claude mcp remove failed: ${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n')[0]}`);
    return;
  }
  if (app.kind === 'toml') {
    const before = fs.readFileSync(file, 'utf8');
    const text = spliceTomlTable(before, '', name);
    checkToml(file, before, text, name, false);
    backupAndWrite(file, text, new Date(), platform);
  } else {
    const config = readJson(file);
    delete config[app.key][name];
    backupAndWrite(file, `${JSON.stringify(config, null, 2)}\n`, new Date(), platform);
  }
  clearBackups(file);
}

/** Throws unless the new text is good TOML that has (or no longer has) the Canvas entry. */
function checkToml(file, before, text, name, wanted = true) {
  let had;
  try { had = parseToml(before)?.mcp_servers?.[name]; } catch (e) { throw new Error(`${file} isn't valid TOML (${e.message.split('\n')[0]}), so it wasn't changed. Open it, fix that spot, then try again.`); }
  let has = !wanted;
  try { has = Boolean(parseToml(text)?.mcp_servers?.[name]); } catch { /* the entry is there in a style that can't be replaced */ }
  if (has === wanted) return;
  throw new Error(had ? `${file} already has a Canvas entry, written in another style, so it wasn't changed. Open it, delete the lines about "${name}" under mcp_servers, then try again.` : `Could not add the Canvas entry to ${file}.`);
}

/** A ready-to-paste snippet for one app, with placeholders unless real values are given. */
export function snippet(id, env, platform = process.platform, name = NAME) {
  const app = APPS[id];
  const entry = entryFor(id, env, platform);
  if (app.kind === 'toml') return tomlBlock(entry, `mcp_servers.${name}`);
  if (app.kind === 'cli') return `claude mcp add ${name} --scope user ${Object.entries(env).map(([k, v]) => `-e ${k}=${v}`).join(' ')} -- npx ${NPX_ARGS.join(' ')}`;
  return JSON.stringify({ [app.key]: { [name]: entry } }, null, 2);
}
