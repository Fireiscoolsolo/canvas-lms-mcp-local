// Saving a settings file, the same way for every app: a dated backup next to it, then the new text through a temporary
// file, so a crash can't leave it half written. These files hold the Canvas token.
import fs from 'node:fs';
import path from 'node:path';

const KEEP = 5; // backups per file: each can hold a token or password, so they don't pile up for years

/** The time in a backup's name, in local time. (Names with a date in one piece, like 20261030, are older ones in UTC.) */
export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const STAMP = /\.backup-(\d{4})(-?)(\d{2})-?(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(\d+))?(?=\.[^.]*$|$)/;

/** When a backup was made: from its name, or from the file when the name doesn't say. */
export function backupTime(file) {
  const m = STAMP.exec(path.basename(file));
  if (m) {
    const parts = [m[1], m[3] - 1, m[4], m[5], m[6], m[7]].map(Number);
    const d = new Date(m[2] ? new Date(...parts) : Date.UTC(...parts));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  try { return fs.statSync(file).mtime.toISOString(); } catch { return null; }
}

/** Do a file operation, trying again for two seconds: antivirus and OneDrive hold a file for a moment. */
export function patiently(fn, forMs = 2000) {
  const end = Date.now() + forMs;
  for (;;) {
    try { return fn(); } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || Date.now() > end) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); // the savers aren't async, so wait here
    }
  }
}

/** The text of a settings file, or '' without one. Some editors, and PowerShell's `>`, save UTF-16. */
export function readText(file) {
  if (!fs.existsSync(file)) return '';
  const b = fs.readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le').slice(1);
  if (b[0] === 0xfe && b[1] === 0xff) return b.subarray(0, b.length & ~1).swap16().toString('utf16le').slice(1);
  return b.toString('utf8');
}

/** The dated backups of one settings file, newest first. Copies people made themselves have other names. */
export function backupsOf(file) {
  const dir = path.dirname(file);
  const ext = path.extname(file);
  const start = `${path.basename(file, ext)}.backup-`;
  const age = (f) => [Date.parse(backupTime(path.join(dir, f))), Number(STAMP.exec(f)[8] || 1)];
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* no folder */ }
  return names.filter((f) => f.startsWith(start) && f.endsWith(ext) && STAMP.test(f))
    .sort((a, b) => age(b)[0] - age(a)[0] || age(b)[1] - age(a)[1]).map((f) => path.join(dir, f));
}

/** Copy a file to <name>.backup-<time>, never over another backup. Returns its path, or null without a file. */
function copyAside(file, now, secret) {
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(file);
  const start = path.join(path.dirname(file), `${path.basename(file, ext)}.backup-${stamp(now)}`);
  let backup = `${start}${ext}`;
  for (let n = 2; fs.existsSync(backup); n++) backup = `${start}-${n}${ext}`;
  patiently(() => fs.copyFileSync(file, backup));
  if (secret) fs.chmodSync(backup, 0o600);
  return backup;
}

/** Drop all backups of a file but the newest few, and never the one that was just made. */
function dropOld(file, backup) {
  for (const old of backupsOf(file).slice(KEEP)) if (old !== backup) fs.rmSync(old, { force: true });
}

/** Back up a file without changing it. Returns the backup's path, or null without a file. */
export function backUp(file, now = new Date(), secret = process.platform !== 'win32') {
  const backup = copyAside(file, now, secret);
  dropOld(file, backup);
  return backup;
}

// What was saved since startJournal, so the setup app can undo a job: each file's bytes before it (null without a file)
// and what the job left.
let journal = new Map();
export const startJournal = () => (journal = new Map());

/** Put every file of a job back. Stops before the first one if any of them changed since. Returns the files. */
export function undoJournal(done) {
  const files = [...done.keys()];
  const changed = files.filter((f) => { try { return !fs.readFileSync(f).equals(done.get(f).after); } catch { return true; } });
  if (changed.length) throw new Error(`${changed.map((f) => path.basename(f)).join(' and ')} changed since, so nothing was undone. The Backups page has the earlier versions.`);
  for (const f of files) {
    const { before } = done.get(f);
    if (before) saveFile(f, before);
    else fs.rmSync(f);
  }
  return files;
}

/**
 * Back up a file and replace its text. Returns the backup's path, or null when there was no file. On a Mac and on Linux
 * others can read files by default, so there it becomes readable only by you. With `seen`, the text this change was made
 * from: when another program changed the file since, nothing is saved and the error has the code CHANGED.
 */
export function saveFile(file, text, { now = new Date(), secret = process.platform !== 'win32', seen } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const existed = fs.existsSync(file);
  const target = existed ? fs.realpathSync(file) : file; // a link to a file kept elsewhere stays a link
  const before = journal.has(file) ? journal.get(file).before : existed ? fs.readFileSync(file) : null;
  const backup = copyAside(file, now, secret);
  const tmp = `${target}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmp, text, secret ? { mode: 0o600 } : undefined);
    if (secret) fs.chmodSync(tmp, 0o600);
    if (seen !== undefined && readText(file) !== seen) throw Object.assign(new Error(`Another program changed ${file} at the same moment.`), { code: 'CHANGED' });
    patiently(() => fs.renameSync(tmp, target));
  } catch (e) {
    for (const f of [tmp, backup]) if (f) fs.rmSync(f, { force: true });
    throw e;
  }
  journal.set(file, { before, after: Buffer.from(text) });
  dropOld(file, backup);
  return backup;
}
