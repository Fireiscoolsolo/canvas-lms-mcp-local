// Reading an AI app's settings file, and changing one server in it. Everything else in the file stays as it was written.
// `app` is { file, key, label, toml, strict }: an app from places.js with the file to use.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse as parseToml } from 'smol-toml';
import { editJson, parseJsonc } from './jsonc.js';
import { readText, saveFile } from './save.js';
import { entryToToml, removeEntryText, replaceEntryText } from './toml.js';

const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const plain = (v) => v && JSON.parse(JSON.stringify(v));

function parse(text, { toml, strict }) {
  const body = text.replace(/^\ufeff/, '');
  if (!body.trim()) return {};
  const data = toml ? parseToml(body) : strict ? JSON.parse(body) : parseJsonc(body);
  if (!isMap(data)) throw new Error('the top level is not an object');
  return data;
}

/** The settings: { ok, existed, text, data }, and for a file that doesn't parse an error and no data. No file, or an empty one, is no settings. */
export function readSettings(app) {
  const existed = fs.existsSync(app.file);
  const text = readText(app.file);
  try { return { ok: true, existed, text, data: parse(text, app) }; } catch (e) {
    const why = `(${String(e.message).split('\n')[0]}).`;
    return { ok: false, existed, text, error: `${path.basename(app.file)} ${app.toml ? 'has a mistake' : "isn't valid JSON"} ${why}` };
  }
}

/**
 * Put `entry` in as the server called `name`, or take that one out when `entry` is undefined. The new text is read back
 * before it is saved: it has to hold this entry, and everything else as before. Returns the backup's path, or null without
 * a file. `fresh` starts a new file in place of one that doesn't parse.
 */
export function saveEntry(app, name, entry, { now = new Date(), fresh = false } = {}) {
  const { file, key, label } = app;
  const wanted = plain(entry);
  const split = ({ [key]: map, ...rest }) => { const { [name]: ours, ...others } = isMap(map) ? map : {}; return [plain(ours), others, rest]; };
  // An app that runs may save its settings at the same moment, as Claude Code often does. Then the entry goes into what is
  // there now, and never the other way round.
  for (let tries = 0; tries < 3; tries++) {
    const was = readSettings(app);
    if (!was.ok && !fresh) throw new Error(`${was.error} Open ${file} in a text editor and fix it, then try again.`);
    const text = was.ok ? was.text.replace(/^\ufeff/, '') : '';
    const next = !app.toml ? editJson(text, [key, name], wanted)
      : wanted ? replaceEntryText(text, entryToToml(wanted, name, text.includes('\r\n') ? '\r\n' : '\n'), name) : removeEntryText(text, name);
    const [had, ...around] = split(was.data || {});
    let good = false;
    try { good = isDeepStrictEqual(split(parse(next, app)), [wanted, ...around]); } catch { /* the entry is there in a style that can't be replaced */ }
    if (!good) {
      const lines = `the lines about "${name}" under ${key}`;
      throw new Error(!wanted ? `Canvas can't be taken out of ${label} safely, so nothing was changed. Open ${file} and delete ${lines} yourself.`
        : had ? `${label} already has a Canvas entry, written in another style, so it wasn't changed. Open ${file}, delete ${lines}, then try again.`
          : `Canvas can't be added to ${file} safely, so it wasn't changed.`);
    }
    let backup;
    try { backup = saveFile(file, next, { now, seen: was.text }); } catch (e) { if (e.code === 'CHANGED') continue; throw e; }
    const after = readSettings(app);
    if (after.ok && isDeepStrictEqual(split(after.data)[0], wanted)) return backup;
  }
  throw new Error(`Another program kept changing ${file} at the same moment, so Canvas wasn't changed there. Close ${label} and try again.`);
}
