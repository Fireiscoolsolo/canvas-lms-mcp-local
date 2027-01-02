// Command-line side of the Local server: setup, doctor, print-config, --version and --help. index.js sends any
// command-line arguments here; with none it runs the MCP server, which is what AI apps do.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import os from 'node:os';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { APPS, NAME, PACKAGE, entryName, detect, hasCommand, serverEnv, writeEntry, putEntry, removeEntry, readEntry, readEntries, snippet, restartFor } from './lib/apps.js';
import { normalizeBase } from './core/canvas-client.js';
import { accountName, saveStoredToken, readStoredToken, deleteStoredToken, storeName } from './core/token-store.js';
import { matchToken, daysLeft } from './core/token-watch.js';
import { ipFamilyFrom, resolveToken, STORE_NAMES } from './core/config.js';
import { createStateStore, defaultStateDir } from './core/state.js';
import { applyNetworkSettings, reportConnections } from './core/network.js';
import { PROFILES, resolveProfile, profileIncludes, profileChoices, isUnset } from './core/profiles.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(DIR, 'package.json'), 'utf8')).version;
const GUIDE = 'https://fireiscoolsolo.github.io/canvas-lms-mcp-local/';

const HELP = `canvas-lms-mcp-local ${VERSION}: Canvas LMS tools for your AI app

  npx canvas-lms-mcp-local setup                Set it up in your AI apps (asks for your Canvas token)
  npx canvas-lms-mcp-local token                Put a new Canvas token in every app that has Canvas (when the old one expires)
  npx canvas-lms-mcp-local doctor               Check your setup and say how to fix problems
  npx canvas-lms-mcp-local doctor --report      The same without your name, school or token, safe to post in a question
  npx canvas-lms-mcp-local remove               Take Canvas out of your apps again
  npx canvas-lms-mcp-local print-config [app]   Print a snippet to paste into an app's settings
  npx canvas-lms-mcp-local --version
  npx canvas-lms-mcp-local                      Run the server (AI apps start it this way)

setup options, to answer the questions up front:
  --url <school address>      e.g. yourschool.instructure.com
  --token-stdin               read the token from standard input instead of asking
  --apps <list>               comma-separated, e.g. claude,chatgpt,cursor
  --store keychain|config     keep the token in ${storeName()} (keychain) or in each app's settings (config)
  --profile <name or number>  which tools to turn on: ${profileChoices()} (default: full)
  --file <path>               add it to another app's settings file (one that uses "mcpServers")
  --name <short name>         a second school or account next to the first, e.g. college (also for token, remove and print-config)
  --yes                       replace existing Canvas entries without asking

Apps: ${Object.keys(APPS).join(', ')}
Guide: ${GUIDE}`;

const FLAGS = ['yes', 'tokenStdin', 'help', 'version', 'report', 'quick'];
const OPTIONS = new Set([...FLAGS, 'url', 'apps', 'store', 'profile', 'file', 'name', '_']);
const camel = (k) => k.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());

/** --name value / --flag parsing. Positional words come back in `_`. */
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const [, k, inline] = /^--([^=]*)(?:=(.*))?$/s.exec(a);
    const key = camel(k);
    if (inline !== undefined) out[key] = inline;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--') && !FLAGS.includes(key)) out[key] = argv[++i];
    else out[key] = true;
  }
  return out;
}

/** Ask Canvas who the token belongs to, and when it expires. Never throws. */
export async function checkToken(base, token, fetchImpl = fetch) {
  const get = (p) => fetchImpl(`${base}/api/v1${p}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  try {
    const res = await get('/users/self');
    if (res.status === 401) return { ok: false, message: 'Canvas rejected the token: it expired, was deleted, or was copied wrong.', fix: `Make a new one at ${base}/profile/settings (Approved Integrations, + New Access Token).` };
    if (!res.ok) return { ok: false, message: `Canvas answered with HTTP ${res.status}.`, fix: 'Check the school address; it should look like https://yourschool.instructure.com.' };
    let me;
    try { me = await res.json(); } catch { return { ok: false, message: 'That address answered with a web page, not Canvas data.', fix: 'Use the address you see in your browser when you are in Canvas, e.g. https://yourschool.instructure.com.' }; }
    let expires = null;
    try {
      const t = await get(`/users/${me.id}/user_generated_tokens?per_page=100`);
      if (t.ok) expires = matchToken(await t.json(), token)?.expires_at || null;
    } catch { /* some schools hide the token list */ }
    return { ok: true, name: me.name, expires };
  } catch (e) {
    return { ok: false, message: `Couldn't reach ${base} (${e.cause?.code || e.message}).`, fix: 'Check your internet connection and the school address.' };
  }
}

/** Questions in the terminal. Tests pass a made-up one. */
export function prompter({ input = process.stdin, output = process.stdout } = {}) {
  let muted = false;
  // readline itself shows what is typed, so it writes through this. No history, or the up arrow would bring the token back.
  const screen = new Writable({ write(chunk, _encoding, done) { if (!muted) output.write(chunk); done(); } });
  Object.defineProperty(screen, 'columns', { get: () => output.columns });
  const rl = readline.createInterface({ input, output: screen, terminal: Boolean(input.isTTY), historySize: 0 });
  return {
    ask: (q) => rl.question(q),
    async secret(q) {
      const p = rl.question(q);
      muted = Boolean(input.isTTY);
      const answer = await p;
      if (muted) output.write('\n');
      muted = false;
      return answer.trim();
    },
    close: () => rl.close(),
  };
}

const readStdin = async () => { let s = ''; for await (const chunk of process.stdin) s += chunk; return s.trim(); };

/** The profile a --profile value names, or a readable error that lists the choices. */
function pickProfile(value) {
  const chosen = value === true || isUnset(value) ? null : resolveProfile(value);
  if (!chosen) throw new Error(`"${value === true ? '' : value}" isn't a tool profile. Use one name or number: ${profileChoices()}.`);
  return chosen;
}

let counted = null;
/** How many tools each profile turns on, counted from the real server. Keeps CANVAS_IP_FAMILY as it was. */
async function profileCounts() {
  if (counted) return counted;
  const { createCanvasServer } = await import('./core/index.js');
  const built = createCanvasServer({ env: { CANVAS_IP_FAMILY: process.env.CANVAS_IP_FAMILY || '' }, version: VERSION });
  const all = [...built.registry, ...built.leftOut];
  counted = Object.fromEntries(PROFILES.map((p) => [p.id, all.filter((t) => profileIncludes(p, t)).length]));
  return counted;
}
/** Whether to use the password store: true, false, or undefined when nobody said. Any name the server reads will do. */
function pickStore(value) {
  if (value === undefined) return undefined;
  if (STORE_NAMES.test(value)) return true;
  if (value === 'config') return false;
  throw new Error(`--store "${value === true ? '' : value}" isn't a place setup knows. Use keychain or config.`);
}

const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The apps in a comma-separated list, by short name or full name, however they are written. */
function pickApps(value) {
  const wanted = String(value).split(',').map((s) => s.trim()).filter(Boolean);
  const found = wanted.map((w) => Object.keys(APPS).find((id) => plain(id) === plain(w) || plain(APPS[id].label) === plain(w)));
  const unknown = wanted.filter((_w, i) => !found[i]);
  if (unknown.length || value === true) throw new Error(`Unknown app: ${unknown.join(', ') || '(none given)'}. Choose from ${Object.keys(APPS).join(', ')}.`);
  return [...new Set(found)];
}

const shortName = (name) => name.slice(NAME.length + 1) || NAME;
/** An app's name in messages, with the entry's name when it isn't the first school. */
const labelOf = (id, name) => `${APPS[id].label}${name === NAME ? '' : ` (${name})`}`;

const accountOf = (entry) => accountName(entry.env?.CANVAS_ACCOUNT);

/** Every Canvas entry of this server in the apps on this computer: { id, name, label, file, entry }. */
function ourEntries(onProblem = () => {}) {
  const out = [];
  for (const [id, app] of Object.entries(APPS)) for (const file of app.files()) {
    let entries = {};
    try { entries = readEntries(id, file); } catch (e) { onProblem(`${app.label}: ${e.message}`); }
    for (const [name, entry] of Object.entries(entries)) if (JSON.stringify(entry).includes(PACKAGE)) out.push({ id, name, label: labelOf(id, name), file, entry });
  }
  return out;
}

const storeUsable = () => process.platform === 'win32' || (process.platform === 'darwin' ? hasCommand('security') : hasCommand('secret-tool'));

export async function setup(opts) {
  // Checked before anything else, so a profile nobody can read stops setup before it asks or writes anything.
  const fixed = opts.profile !== undefined ? pickProfile(opts.profile) : null;
  const store = pickStore(opts.store);
  const name = entryName(opts.name);
  const named = opts.apps !== undefined ? pickApps(opts.apps) : null;
  if (opts.file === true) throw new Error('--file needs the path of a settings file.');
  // Standard input holds the token then, so nothing can be asked.
  if (opts.tokenStdin && !opts.url) throw new Error('--token-stdin needs --url too.');
  if (opts.tokenStdin && !named && !opts.file) throw new Error('--token-stdin needs --apps (or --file) too.');
  const io = opts.tokenStdin ? null : prompter();
  try {
    console.log(`Canvas LMS setup (${PACKAGE} ${VERSION})\n`);
    const base = normalizeBase(opts.url || await io.ask('Your school\'s Canvas address (for example yourschool.instructure.com): '));
    try { new URL(base); } catch { throw new Error(`"${opts.url || base}" isn't a web address.`); }

    let token = opts.tokenStdin ? await readStdin() : '';
    let me;
    for (let tries = 0; ; tries++) {
      if (!token) {
        console.log(`\nMake a Canvas token: open ${base}/profile/settings, scroll to Approved Integrations, click + New Access Token, then copy it.`);
        token = await io.secret('Paste your Canvas token (it stays hidden): ');
      }
      me = await checkToken(base, token);
      if (me.ok) break;
      console.log(`✖ ${me.message} ${me.fix || ''}`);
      if (opts.tokenStdin || tries >= 2) throw new Error('Setup stopped because the token did not work.');
      token = '';
    }
    console.log(`✔ Signed in to Canvas as ${me.name}.${me.expires ? ` This token expires ${new Date(me.expires).toDateString()}.` : ''}`);

    const ids = Object.keys(APPS);
    const found = ids.filter((id) => detect(id).installed);
    let chosen;
    if (named || opts.file) chosen = named || [];
    else {
      console.log('\nWhich apps should get Canvas?');
      ids.forEach((id, i) => console.log(`  ${i + 1}. ${APPS[id].label}${found.includes(id) ? '' : ' (not found on this computer)'}`));
      const def = found.map((id) => ids.indexOf(id) + 1).join(',') || '1';
      const answer = (await io.ask(`Numbers, separated by commas [${def}]: `)).trim() || def;
      chosen = [...new Set(answer.split(/[\s,]+/).map((n) => ids[Number(n) - 1]).filter(Boolean))];
      if (!chosen.length) throw new Error('No apps picked.');
    }

    // Which tools each app gets. Scripted runs keep every tool unless --profile says otherwise.
    // Two full sets are more than most apps can use, so a second school starts with fewer tools.
    let profileFor = () => fixed?.id || (name === NAME ? 'full' : 'core');
    const suggested = (id) => (name === NAME ? APPS[id].suggest || 'full' : 'core');
    if (!fixed && io) {
      const counts = await profileCounts();
      console.log('\nWhich tools should Canvas turn on? Fewer tools help some apps pick the right one. You can change this later.');
      for (const p of PROFILES) console.log(`  ${p.number}. ${p.id.padEnd(10)} ${String(counts[p.id]).padStart(3)} tools  ${p.summary}`);
      console.log(`Suggested: ${chosen.map((id) => `${APPS[id].label}: ${suggested(id)}`).join(', ')}`);
      for (let tries = 0; ; tries++) {
        const answer = (await io.ask('Press Enter for the suggestions, or type one name or number for every app: ')).trim();
        if (!answer) { profileFor = suggested; break; }
        const p = resolveProfile(answer);
        if (p) { profileFor = () => p.id; break; }
        console.log(`"${answer}" isn't a tool profile. Use one name or number: ${profileChoices()}.`);
        if (tries >= 2) throw new Error('Setup stopped because no tool profile was picked.');
      }
    }

    let useStore = Boolean(store);
    if (store === undefined && io && storeUsable()) {
      useStore = !/^n/i.test((await io.ask(`\nKeep the token in ${storeName()} instead of in each app's settings file? It's safer. [Y/n]: `)).trim());
    }
    if (useStore) {
      saveStoredToken(token, { account: name });
      if (readStoredToken({ account: name }) !== token) throw new Error(`The token didn't save in ${storeName()}. Run setup again and answer "n" to keep it in the app settings instead.`);
      console.log(`✔ Token saved in ${storeName()}.`);
    }
    const envFor = (id) => serverEnv({ baseUrl: base, token, useStore, profile: profileFor(id), name });

    console.log('');
    const done = [];
    // Another app's file gets the plain block most apps use, the one Cursor has.
    const targets = [...chosen.map((id) => ({ id, label: labelOf(id, name), files: detect(id).files })), ...(opts.file ? [{ id: 'cursor', label: path.resolve(opts.file), files: [path.resolve(opts.file)] }] : [])];
    for (const { id, label, files } of targets) {
      try {
        const existing = files.some((f) => { try { return readEntry(id, f, name); } catch { return false; /* writeEntry reports a broken file */ } });
        if (existing && !opts.yes && io && /^n/i.test((await io.ask(`${label} already has a Canvas entry. Replace it? [Y/n]: `)).trim())) {
          console.log(`- ${label}: left as it was.`);
          continue;
        }
        const backups = files.map((file) => writeEntry(id, envFor(id), { file, name }).backup).filter(Boolean);
        console.log(`✔ ${label}: Canvas added with the ${profileFor(id)} tools${backups.length ? ` (old settings backed up to ${backups.join(' and ')})` : ''}.`);
        done.push({ id, label });
      } catch (e) {
        console.log(`✖ ${label}: ${e.message}`);
        if (e.comments) console.log(`  Add this to it yourself${useStore ? '' : ', with your token in place of paste-your-canvas-token-here'}:\n\n${snippet(id, { ...envFor(id), ...(useStore ? {} : { CANVAS_API_TOKEN: PLACEHOLDER }) }, undefined, name)}\n`);
      }
    }
    if (!done.length) return 1;
    console.log('\nNext:');
    for (const { id, label } of done) console.log(`  - ${label}: ${label === labelOf(id, name) ? restartFor(id) : 'Restart the app that uses it.'}`);
    console.log('  Then ask your AI: "What\'s due this week?"');
    if (done.some((d) => d.id === 'chatgpt')) console.log('  In the ChatGPT app, Canvas works in Codex chats.');
    return 0;
  } finally {
    io?.close();
  }
}

const PLACEHOLDER = 'paste-your-canvas-token-here';

/** Replace the token everywhere Canvas is set up, and nothing else. */
export async function replaceToken(opts) {
  const found = ourEntries((m) => console.log(`! ${m}`));
  const names = [...new Set(found.map((e) => e.name))];
  if (opts.name === undefined && names.length > 1) throw new Error(`You have more than one school. Say which one the new token is for:\n${names.map((n) => `  npx ${PACKAGE} token --name ${shortName(n)}`).join('\n')}`);
  const all = opts.name === undefined ? found : found.filter((e) => e.name === entryName(opts.name));
  if (!all.length) { console.log(`${opts.name === undefined ? 'Canvas' : entryName(opts.name)} isn't set up in any app yet. Run: npx ${PACKAGE} setup`); return 1; }
  const io = opts.tokenStdin ? null : prompter();
  try {
    const schools = [...new Set(all.map((e) => normalizeBase(e.entry.env?.CANVAS_BASE_URL)).filter(Boolean))];
    if (io) console.log(`Make a new Canvas token: open ${schools[0]}/profile/settings, scroll to Approved Integrations, click + New Access Token, then copy it.`);
    const token = io ? await io.secret('Paste the new token (it stays hidden): ') : await readStdin();
    const works = new Set();
    for (const base of schools) {
      const me = await checkToken(base, token);
      if (me.ok) { works.add(base); console.log(`✔ Signed in to ${base} as ${me.name}.${me.expires ? ` This token expires ${new Date(me.expires).toDateString()}.` : ''}`); } else console.log(`✖ ${base}: ${me.message}`);
    }
    let failed = 0;
    let stored = false;
    for (const { id, name, label, file, entry } of all) {
      if (!works.has(normalizeBase(entry.env?.CANVAS_BASE_URL))) { failed++; console.log(`- ${label}: left as it was.`); continue; }
      try {
        if (entry.env.CANVAS_API_TOKEN) putEntry(id, { ...entry, env: { ...entry.env, CANVAS_API_TOKEN: token } }, { file, name });
        else if (entry.env.CANVAS_API_TOKEN_FILE) fs.writeFileSync(entry.env.CANVAS_API_TOKEN_FILE, `${token}\n`, { mode: 0o600 });
        else if (!stored) { saveStoredToken(token, { account: accountOf(entry) }); stored = true; }
        console.log(`✔ ${label}: new token saved. ${restartFor(id)}`);
      } catch (e) { failed++; console.log(`✖ ${label}: ${e.message}`); }
    }
    return failed ? 1 : 0;
  } finally { io?.close(); }
}

/** Take Canvas out of every app, the token out of the backups, and the token out of the password store. */
export async function remove(opts) {
  const wanted = opts.name === undefined ? null : entryName(opts.name);
  const every = ourEntries((m) => console.log(`! ${m}`));
  const all = every.filter((e) => !wanted || e.name === wanted);
  if (!all.length) { console.log(`${wanted || 'Canvas'} isn't set up in any app on this computer.`); return 0; }
  console.log(`Canvas is set up in:\n${all.map((e) => `  - ${e.label} (${e.file})`).join('\n')}\n`);
  if (!opts.yes) {
    const io = prompter();
    const yes = /^y/i.test((await io.ask('Take it out of all of them? Your other settings stay. [y/N]: ')).trim());
    io.close();
    if (!yes) { console.log('Nothing was changed.'); return 1; }
  }
  let failed = 0;
  for (const { id, name, label, file } of all) {
    try { removeEntry(id, { file, name }); console.log(`✔ ${label}: Canvas removed.`); } catch (e) { failed++; console.log(`✖ ${label}: ${e.message}`); }
  }
  const stored = (list) => new Set(list.filter((e) => STORE_NAMES.test(e.entry.env?.CANVAS_TOKEN_STORE)).map((e) => accountOf(e.entry)));
  const inUse = stored(every.filter((e) => !all.includes(e)));
  for (const account of stored(all)) if (!failed && !inUse.has(account)) console.log(deleteStoredToken({ account }) ? `✔ Token removed from ${storeName()}.` : `- No token was in ${storeName()}.`);
  for (const f of new Set(all.map((e) => e.entry.env?.CANVAS_API_TOKEN_FILE).filter(Boolean))) console.log(`- Your token is still in ${f}. Delete that file yourself.`);
  console.log(`\nLast step: delete the token in Canvas too, at ${[...new Set(all.map((e) => `${normalizeBase(e.entry.env?.CANVAS_BASE_URL)}/profile/settings`))].join(' and ')} (Approved Integrations).\nThe list of changes this server made in Canvas is still in ${defaultStateDir()}, and files you downloaded are where they were.`);
  return failed ? 1 : 0;
}

/** What to say about this Node version, or null when everything works with it. */
export function nodeAdvice(version) {
  const major = Number(version.split('.')[0]);
  if (major < 18) return `Node.js ${version} is too old`;
  return major < 22 ? `Node.js ${version} still works, but it gets no security fixes any more and can't read PDFs here. Install 22 or newer` : null;
}

const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

/** Start the server with an app's own command and ask its version. Throws a short reason when it doesn't answer. */
async function startOnce(entry) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport, getDefaultEnvironment } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const client = new Client({ name: 'canvas-doctor', version: VERSION });
  try {
    await client.connect(new StdioClientTransport({ command: entry.command, args: entry.args || [], env: { ...getDefaultEnvironment(), ...entry.env }, stderr: 'ignore' }), { timeout: 90000 });
    return client.getServerVersion()?.version;
  } finally { await client.close().catch(() => {}); }
}

/**
 * quick skips starting the server and looking for a newer version. report hides the name, the school, the home folder
 * and anything else that says who this is, so the text can be posted in public.
 */
export async function doctor({ fetchImpl = fetch, quick = false, report = false, checkUpdates = !quick } = {}) {
  let problems = 0;
  const secrets = new Map([[os.homedir(), '~'], [path.basename(os.homedir()), '[user]']]);
  const hide = (value, as) => { if (String(value || '').length > 2) secrets.set(String(value), as); };
  const say = (m) => console.log(report ? [...secrets].sort((a, b) => b[0].length - a[0].length).reduce((t, [value, as]) => t.split(value).join(as), m) : m);
  const good = (m) => say(`  ✔ ${m}`);
  const bad = (m, fix) => { problems++; say(`  ✖ ${m}${fix ? `\n      Fix: ${fix}` : ''}`); };
  const note = (m) => say(`  - ${m}`);
  const warn = (m) => say(`  ! ${m}`);
  say(`Canvas MCP doctor (${PACKAGE} ${VERSION})\n\nThis computer:`);
  if (report) note(`${os.type()} ${os.release()} ${os.arch()}`);
  const advice = nodeAdvice(process.versions.node);
  if (!advice) good(`Node.js ${process.versions.node}`);
  else if (/too old/.test(advice)) bad(advice, 'Install the newest LTS version from https://nodejs.org');
  else warn(`${advice}. Get it from https://nodejs.org`);
  if (checkUpdates) {
    const latest = await fetchImpl(`https://registry.npmjs.org/${PACKAGE}/latest`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).then((j) => j.version, () => null);
    if (/^\d+\.\d+\.\d+$/.test(latest) && newer(latest, VERSION)) note(`Version ${latest} is out. Apps that start Canvas through npx get it when you restart them; for the Claude extension or a copy of the source, download it again.`);
  }
  if (hasCommand('npx')) good('npx is available'); else bad('npx was not found', 'Install Node.js from https://nodejs.org (it includes npx), then restart your apps.');

  say('\nAI apps:');
  const sources = [];
  const commands = new Map();
  for (const [id, app] of Object.entries(APPS)) {
    const d = detect(id);
    if (!d.installed) { note(`${app.label}: not installed`); continue; }
    const names = [...new Set([NAME, ...d.files.flatMap((f) => { try { return Object.keys(readEntries(id, f)); } catch { return []; /* said below */ } })])];
    for (const name of names) {
      const label = labelOf(id, name);
      const flag = name === NAME ? '' : ` --name ${shortName(name)}`;
      let entry = null;
      let where = null;
      const without = [];
      for (const f of d.files) {
        let here = null;
        try { here = readEntry(id, f, name); } catch (e) { bad(`${label}: ${e.message}`); }
        if (!here) without.push(f);
        else if (!entry) { entry = here; where = f; }
      }
      if (!entry) { if (names.length === 1) note(`${label}: installed, Canvas not set up (npx ${PACKAGE} setup --apps ${id})`); continue; }
      if (flag) hide(shortName(name), '[name]');
      if (without.length) bad(`${label}: there is a second copy of this app without Canvas (${without.join(', ')})`, `Run: npx ${PACKAGE} setup --apps ${id}${flag}`);
      hide(/\/\/([^/:]+)/.exec(normalizeBase(entry.env?.CANVAS_BASE_URL))?.[1], '[school]');
      const ours = JSON.stringify(entry).includes(PACKAGE);
      good(`${label}: Canvas is set up${ours ? '' : ' (with a different Canvas server)'} in ${where}`);
      if (ours) {
        sources.push({ label, env: entry.env || {} });
        const line = JSON.stringify([entry.command, entry.args]);
        if (entry.command) commands.set(line, { entry, label: commands.has(line) ? `${commands.get(line).label}, ${label}` : label });
        const set = entry.env?.CANVAS_PROFILE;
        const profile = resolveProfile(set);
        const count = (await profileCounts())[profile?.id];
        if (!profile) bad(`${label}: CANVAS_PROFILE is "${set}", which this version can't read, so its Canvas tools stop`, `Use one name or number: ${profileChoices()}, or run: npx ${PACKAGE} setup --apps ${id}${flag}`);
        else note(`${label}: tools: ${profile.title} (${count} tools)`);
        if (profile && app.limit && count > app.limit) {
          problems++;
          warn(`${label} can only use ${app.limit} tools, so ${count} is too many. Pick a smaller profile: npx ${PACKAGE} setup --apps ${id} --profile ${app.suggest}${flag}`);
        }
      }
    }
  }
  if (process.env.CANVAS_API_TOKEN || process.env.CANVAS_BASE_URL) sources.push({ label: 'environment variables', env: process.env });

  if (!quick && commands.size) {
    say('\nStarting the server the way each app does (this can take a minute):');
    for (const { entry, label } of commands.values()) {
      try { good(`${label}: the server starts (version ${await startOnce(entry)})`); } catch (e) { bad(`${label}: the server didn't start (${e.message.split('\n')[0]})`, `Run: npx ${PACKAGE} setup`); }
    }
  }

  say('\nCanvas:');
  if (!sources.length) bad('No Canvas settings found in any app', `Run: npx ${PACKAGE} setup`);
  const seen = new Set();
  for (const s of sources) {
    const base = normalizeBase(s.env.CANVAS_BASE_URL);
    const { token, tokenError } = resolveToken(s.env);
    if (tokenError) { bad(`${s.label}: ${tokenError}`, `Run: npx ${PACKAGE} token`); continue; }
    if (!base) { bad(`${s.label}: no school address (CANVAS_BASE_URL)`, `Run: npx ${PACKAGE} setup`); continue; }
    if (!token) { bad(`${s.label}: no Canvas token`, `Run: npx ${PACKAGE} setup`); continue; }
    const key = `${base}|${token}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = await checkToken(base, token, fetchImpl);
    if (!r.ok) { bad(`${s.label}: ${r.message}`, r.fix); continue; }
    hide(r.name, '[name]');
    good(`${s.label}: signed in as ${r.name} at ${base}`);
    const d = daysLeft(r.expires);
    if (d !== null && d <= 7) { problems++; warn(`The token expires in ${Math.max(0, Math.ceil(d))} day(s). Make a new one at ${base}/profile/settings, then run: npx ${PACKAGE} token`); }
    else if (d !== null) note(`The token expires ${new Date(r.expires).toDateString()} (${Math.ceil(d)} days).`);
  }

  const schools = [...new Set(sources.map((s) => normalizeBase(s.env.CANVAS_BASE_URL)))].filter((b) => b.startsWith('https:'));
  if (schools.length) say('\nNetwork:');
  for (const school of schools) await reportConnections(school, { good, bad });

  const failures = createStateStore(defaultStateDir()).get('failures');
  if (Array.isArray(failures) && failures.length) {
    say('\nLast things that failed (times are UTC):');
    for (const f of failures.slice(-5)) note(`${String(f.at).slice(0, 16).replace('T', ' ')} ${f.tool}: ${f.status ? `Canvas answered ${f.status}` : f.code || 'error'}`);
  }

  say(problems ? `\n${problems} problem${problems === 1 ? '' : 's'} found.` : '\nEverything looks good.');
  return problems ? 1 : 0;
}

export function printConfig(opts) {
  const id = opts._[1] || 'claude';
  if (!APPS[id]) { console.error(`Unknown app: ${id}. Choose from ${Object.keys(APPS).join(', ')}.`); return 1; }
  const profile = opts.profile !== undefined ? pickProfile(opts.profile).id : 'full';
  const useStore = Boolean(pickStore(opts.store));
  const name = entryName(opts.name);
  const env = serverEnv({ name, baseUrl: opts.url ? normalizeBase(opts.url) : 'https://yourschool.instructure.com', token: PLACEHOLDER, useStore, profile });
  const app = APPS[id];
  const where = app.kind === 'cli' ? 'Run this in a terminal:' : `Add this to ${detect(id).files[0]}${app.kind === 'json' ? ' (merge it with what is already there)' : ''}:`;
  console.log(`${app.label}. ${where}\n\n${snippet(id, env, undefined, name)}\n`);
  if (!useStore) console.log(`Replace the placeholder values, or run "npx ${PACKAGE} setup" to fill them in for you.`);
  return 0;
}

export async function runCli(argv) {
  const opts = parseArgs(argv);
  const cmd = opts._[0];
  if (opts.version || cmd === 'version' || argv.includes('-v')) { console.log(VERSION); return 0; }
  if (opts.help || cmd === 'help' || argv.includes('-h') || !cmd) { console.log(HELP); return 0; }
  applyNetworkSettings({ ipFamily: ipFamilyFrom() });
  try {
    const unknown = Object.keys(opts).find((k) => !OPTIONS.has(k));
    if (unknown) throw new Error(`${argv.find((a) => a.startsWith('--') && camel(a.slice(2).split('=')[0]) === unknown).split('=')[0]} isn't an option. Run "npx ${PACKAGE} --help" to see them all.`);
    if (cmd === 'setup') return await setup(opts);
    if (cmd === 'token') return await replaceToken(opts);
    if (cmd === 'remove') return await remove(opts);
    if (cmd === 'doctor') return await doctor(opts);
    if (cmd === 'print-config') return printConfig(opts);
  } catch (e) {
    console.error(`\n${e.message}`);
    return 1;
  }
  console.error(`Unknown command: ${cmd}\n\n${HELP}`);
  return 1;
}
