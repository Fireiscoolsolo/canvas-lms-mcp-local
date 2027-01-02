// What `npx canvas-lms-mcp-local setup`, `doctor`, `token`, `remove` and `print-config` (cli.js) need to know about the AI
// apps. Where each keeps its settings, how its entry looks and how a file is changed is in lib/settings/, which the setup
// app uses too.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { entryToToml } from './settings/toml.js';
import { readSettings, saveEntry } from './settings/entries.js';
import { APPS as PLACES, buildEntry, canvasNames, CLAUDE_FILE, claudeFolders, NAME, settingsFiles } from './settings/places.js';
import { backupsOf, readText } from './settings/save.js';

export { NAME, NPX_ARGS, PACKAGE } from './settings/places.js';

/** What a second school or account is called in an app: "college" is canvas-college. */
export function entryName(name) {
  const said = String(name ?? '').trim().toLowerCase().replace(/^canvas-?/, '');
  if (name === true || !/^([a-z0-9][a-z0-9-]{0,30})?$/.test(said)) throw new Error('--name needs a short name with only letters, numbers and dashes, like college.');
  return said ? `${NAME}-${said}` : NAME;
}

/** This computer, the way lib/settings/places.js asks for it. */
const here = () => ({ env: process.env, platform: process.platform, home: os.homedir() });
const filesOf = (id) => (id === 'claude' ? claudeFolders(here()).map((c) => path.join(c.dir, CLAUDE_FILE)) : [settingsFiles(here())[id]]);

/**
 * What setup adds to each app of lib/settings/places.js, in the order it lists them. Claude Code has a command for adding
 * a server too, but that would show the token to every program that can list command lines.
 *   suggest  the tool profile setup suggests for it (core/profiles.js)
 *   limit    the most tools the app can use, where its docs give a hard number; doctor warns above it
 * The limits and suggestions come from each app's docs, listed in the README's "Tool profiles" section.
 */
const SETUP = {
  claude: { suggest: 'full', restart: { win32: 'Quit Claude Desktop completely (tray icon > Quit) and open it again.', darwin: 'Quit Claude Desktop with ⌘Q and open it again.', other: 'Quit Claude Desktop completely and open it again.' } },
  chatgpt: { suggest: 'full', restart: 'Quit the ChatGPT desktop app completely and open it again.' },
  'claude-code': { suggest: 'full', restart: 'Start a new Claude Code session.' },
  cursor: { suggest: 'essentials', restart: 'Restart Cursor, or open Settings > MCP and refresh.' },
  vscode: { suggest: 'core', limit: 128, restart: 'Restart VS Code, then turn on the canvas server in the Copilot chat tools menu.' },
  windsurf: { suggest: 'core', limit: 100, restart: 'Restart Devin Desktop.' },
  gemini: { suggest: 'full', restart: 'Start a new Gemini CLI session.' },
  lmstudio: { suggest: 'essentials', restart: 'Restart LM Studio.' },
  antigravity: { suggest: 'core', restart: 'Restart Antigravity, or refresh its MCP servers.' },
  copilot: { suggest: 'core', limit: 128, restart: 'Start a new Copilot session.' },
  zed: { suggest: 'core', restart: 'Restart Zed.' },
};
export const APPS = Object.fromEntries(Object.entries(SETUP).map(([id, own]) => [id, { ...PLACES[id], ...own, files: () => filesOf(id) }]));

/** An app counts as installed when its settings folder exists. Claude Code's is the home folder, so its file or its command counts. */
export function detect(id) {
  const files = APPS[id].files();
  if (id === 'claude-code') return { installed: fs.existsSync(files[0]) || hasCommand('claude'), files };
  const existing = files.filter((f) => fs.existsSync(path.dirname(f)));
  return { installed: existing.length > 0, files: existing.length ? existing : files.slice(0, 1) };
}

export function hasCommand(cmd) {
  // By its full path on Windows, which looks in the current folder first: that may be a project folder somebody else made.
  const r = spawnSync(process.platform === 'win32' ? `${process.env.SystemRoot || 'C:\\Windows'}\\System32\\where.exe` : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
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

/**
 * The npx to start the server with. On Windows, npx.cmd next to this Node: Claude Desktop needs the full path, and in
 * other apps a plain name would run an npx.cmd that a project folder brought along. On macOS and Linux, the npx next to
 * this Node, because an AI app opened from the Dock or a menu starts with a short PATH that may not have it (Node from
 * nvm, Volta or the nodejs.org installer).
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

/** The Local server entry for one app. */
export const entryFor = (id, env, platform = process.platform, node = thisNode()) => buildEntry(id, env, { platform, npx: npxCommand(platform, node), nodeDir: node.nodeDir });

const withoutToken = (text) => text.replace(/("?CANVAS_API_TOKEN"?\s*[:=]\s*")[^"]*"/g, '$1removed"');

/** Take the Canvas token out of every backup of this file but `keep`, also the ones the setup app made. */
function clearBackups(file, keep) {
  for (const b of backupsOf(file)) {
    const text = b === keep ? '' : readText(b);
    if (withoutToken(text) !== text) fs.writeFileSync(b, withoutToken(text));
  }
}

function read(id, file) {
  const r = readSettings({ ...APPS[id], file });
  if (!r.ok) throw new Error(`${r.error} Open ${file} and fix that spot.`);
  return r.data[APPS[id].key];
}

/** Every Canvas entry in an app's settings, by name. */
export function readEntries(id, file) {
  const servers = read(id, file);
  return Object.fromEntries(canvasNames(servers).map((name) => [name, servers[name]]));
}
/** The Canvas entry called `name` in an app's settings, or null. */
export const readEntry = (id, file, name = NAME) => read(id, file)?.[name] || null;

/** Add (or replace) the Canvas entry in one app. Returns { file, backup } or throws a readable error. */
export const writeEntry = (id, env, options = {}) => putEntry(id, entryFor(id, env, options.platform), options);

/** Put this exact entry in one app's settings. Only the newest backup may hold the token, and only while the settings do. */
export function putEntry(id, entry, { file = detect(id).files[0], name = NAME, now = new Date() } = {}) {
  const backup = saveEntry({ ...APPS[id], file }, name, entry, { now });
  const text = readText(file);
  clearBackups(file, withoutToken(text) === text ? null : backup);
  return { file, backup };
}

/** Take the Canvas entry out of one app, and its token out of the backups. */
export function removeEntry(id, { file, name = NAME } = {}) {
  saveEntry({ ...APPS[id], file }, name, undefined);
  clearBackups(file);
}

/** A ready-to-paste snippet for one app, with placeholders unless real values are given. */
export function snippet(id, env, platform = process.platform, name = NAME) {
  const entry = entryFor(id, env, platform);
  return APPS[id].toml ? entryToToml(entry, name).trimEnd() : JSON.stringify({ [APPS[id].key]: { [name]: entry } }, null, 2);
}
