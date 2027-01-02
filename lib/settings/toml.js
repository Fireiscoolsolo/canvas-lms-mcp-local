// Changing one [mcp_servers.<name>] entry in the text of a TOML file (the ChatGPT desktop app's config.toml). Every other
// byte of the file is left as it was written.

/** A TOML basic string, with quotes, backslashes and control characters escaped. */
export function tomlString(value) {
  const named = { '\\': '\\\\', '"': '\\"', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r' };
  return `"${String(value).replace(/[\\"\u0000-\u001f\u007f]/g, (c) => named[c] || `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}"`;
}

function tomlKey(key) {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : tomlString(key);
}

function tomlValue(v) {
  if (Array.isArray(v)) return `[${v.map(tomlValue).join(', ')}]`;
  if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${tomlKey(k)} = ${tomlValue(x)}`).join(', ')} }`;
  if (typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean') return String(v);
  return tomlString(v);
}

const isTable = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/**
 * [mcp_servers.<name>] and its sub-tables ([mcp_servers.<name>.env], [mcp_servers.<name>.http_headers]), laid out
 * the way the app's own form writes them.
 */
export function entryToToml(entry, name, eol = '\n') {
  const head = `mcp_servers.${tomlKey(name)}`;
  const lines = [`[${head}]`];
  for (const [k, v] of Object.entries(entry)) if (!isTable(v)) lines.push(`${tomlKey(k)} = ${tomlValue(v)}`);
  for (const [k, v] of Object.entries(entry)) {
    if (!isTable(v)) continue;
    lines.push('', `[${head}.${tomlKey(k)}]`);
    for (const [key, x] of Object.entries(v)) lines.push(`${tomlKey(key)} = ${tomlValue(x)}`);
  }
  return lines.join(eol) + eol;
}

/** Split a table header's key path ("mcp_servers.\"canvas\".env") into its parts. */
function keyPath(header) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (const c of header) {
    if (quote) { if (c === quote) quote = null; else cur += c; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '.') { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur.trim());
  return parts;
}

/**
 * Where each table header starts, skipping anything inside strings, comments and multi-line arrays or inline tables,
 * so a line like `  ["a"],` inside an array is never mistaken for a header. Returns [{ start, path }] in file order.
 */
export function tableHeaders(text) {
  const out = [];
  let depth = 0;
  let lineStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') { lineStart = true; continue; }
    if (lineStart && (c === ' ' || c === '\t' || c === '\r')) continue;
    const atLineStart = lineStart;
    lineStart = false;
    if (c === '#') { while (i < text.length && text[i] !== '\n') i++; i--; continue; }
    if (c === '"' || c === "'") {
      const triple = text.startsWith(c.repeat(3), i);
      const close = triple ? c.repeat(3) : c;
      i += close.length;
      while (i < text.length) {
        if (c === '"' && text[i] === '\\') { i += 2; continue; }
        if (text.startsWith(close, i)) {
          // A multi-line string may end with up to two extra quotes before the closing three.
          if (triple) while (text[i + 3] === c) i++;
          i += close.length - 1;
          break;
        }
        if (!triple && text[i] === '\n') break;
        i++;
      }
      continue;
    }
    if (c === '[' && atLineStart && depth === 0) {
      const array = text[i + 1] === '[';
      const end = text.indexOf(array ? ']]' : ']', i);
      if (end < 0) break;
      out.push({ start: text.lastIndexOf('\n', i) + 1, path: keyPath(text.slice(i + (array ? 2 : 1), end)) });
      i = end + (array ? 1 : 0);
      continue;
    }
    if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && depth > 0) depth--;
  }
  return out;
}

/**
 * Where our tables start and end. Blank lines and comments right above someone else's table belong to that one.
 */
function ourSpans(text, name) {
  const headers = tableHeaders(text);
  const ours = (h) => h && h.path[0] === 'mcp_servers' && h.path[1] === name;
  return headers.flatMap((h, i) => {
    if (!ours(h)) return [];
    const end = i + 1 < headers.length ? headers[i + 1].start : text.length;
    return [[h.start, ours(headers[i + 1]) ? end : h.start + text.slice(h.start, end).replace(/(\n)(?:[ \t]*(?:#[^\n]*)?(?:\n|$))+$/, '$1').length]];
  });
}

/**
 * The file text with the canvas tables replaced by `block` (or `block` added at the end when there were none).
 * Text outside the old canvas tables is kept byte for byte.
 */
export function replaceEntryText(text, block, name) {
  const spans = ourSpans(text, name);
  const eol = block.endsWith('\r\n') ? '\r\n' : '\n';
  if (!spans.length) {
    const sep = !text ? '' : text.endsWith('\n') ? eol : eol + eol;
    return text + sep + block;
  }
  let out = '';
  let pos = 0;
  spans.forEach(([s, e], i) => {
    out += text.slice(pos, s);
    if (i === 0) out += block + (spans.length === 1 && e < text.length && !/^\s*\n/.test(text.slice(e)) ? eol : '');
    pos = e;
  });
  return out + text.slice(pos);
}

/** The file text without the `name` tables. Text outside them is kept byte for byte, apart from a blank line left at the very end. */
export function removeEntryText(text, name) {
  let out = '';
  let pos = 0;
  for (const [start, end] of ourSpans(text, name)) {
    out += text.slice(pos, start);
    pos = end;
  }
  out += text.slice(pos);
  return pos > 0 && !text.slice(pos).trim() ? out.replace(/(\r?\n)(?:[ \t]*\r?\n)+$/, '$1') : out;
}
