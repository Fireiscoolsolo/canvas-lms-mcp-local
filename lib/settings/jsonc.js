// Settings files that may hold comments and trailing commas (VS Code and Zed allow both). parseJsonc reads them, and
// editJson changes one entry in the text itself, so everything else in the file stays byte for byte.

/** The same text with comments and trailing commas blanked out, so every position still matches the original. */
function plain(text) {
  const out = text.split('');
  let comma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      comma = -1;
    } else if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const line = text[i + 1] === '/';
      const at = text.indexOf(line ? '\n' : '*/', i + 2);
      const end = at < 0 ? text.length : at + (line ? 0 : 2);
      for (; i < end; i++) if (!/\s/.test(text[i])) out[i] = ' ';
      i--;
    } else if (c === ',') {
      comma = i;
    } else if (!/\s/.test(c)) {
      if ((c === '}' || c === ']') && comma >= 0) out[comma] = ' ';
      comma = -1;
    }
  }
  return out.join('');
}

export const parseJsonc = (text) => JSON.parse(plain(text));

// The helpers below walk text that JSON.parse has already accepted.

/** Where the value that starts at `i` ends. */
function valueEnd(t, i) {
  for (let depth = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '"') {
      for (i++; t[i] !== '"'; i++) if (t[i] === '\\') i++;
      if (!depth) return i + 1;
    } else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { if (!depth) return i; if (!--depth) return i + 1; }
    else if (!depth && /[\s,:]/.test(c)) return i;
  }
  return i;
}

/** The members of the object that opens at `open`: { key, start, value, end } positions. */
function members(t, open) {
  const out = [];
  const skip = (i, re) => { while (i < t.length && re.test(t[i])) i++; return i; };
  for (let i = skip(open + 1, /[\s,]/); t[i] === '"'; i = skip(i, /[\s,]/)) {
    const start = i;
    i = valueEnd(t, i);
    const key = JSON.parse(t.slice(start, i));
    const value = skip(i, /[\s:]/);
    i = valueEnd(t, value);
    out.push({ key, start, value, end: i });
  }
  return out;
}

/** The text with `value` at [group, name], or without that entry when `value` is undefined. */
export function editJson(text, [group, name], value) {
  const src = text.trim() ? text : '{}\n';
  const t = plain(src);
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const find = (open, key) => members(t, open).filter((m) => m.key === key).pop(); // JSON.parse keeps the last one too
  const show = (v, depth) => JSON.stringify(v, null, 2).replace(/\n/g, eol + '  '.repeat(depth));
  const insert = (open, key, v, depth) => {
    const pad = eol + '  '.repeat(depth);
    const rest = src.slice(open + 1);
    const added = `${src.slice(0, open + 1)}${pad}${JSON.stringify(key)}: ${show(v, depth)}`;
    return members(t, open).length ? `${added},${rest}` : `${added}${eol}${'  '.repeat(depth - 1)}${rest.trimStart()}`;
  };

  const root = t.indexOf('{');
  const g = find(root, group);
  if (!g || t[g.value] !== '{') {
    if (value === undefined) return src;
    return g ? src.slice(0, g.value) + show({ [name]: value }, 1) + src.slice(g.end) : insert(root, group, { [name]: value }, 1);
  }
  const m = find(g.value, name);
  if (value !== undefined) return m ? src.slice(0, m.value) + show(value, 2) + src.slice(m.end) : insert(g.value, name, value, 2);
  if (!m) return src;

  // Take out the entry with the comma after it, or the one before it when it was the last.
  let after = m.end;
  while (/\s/.test(t[after])) after++;
  let before = m.start - 1;
  while (/\s/.test(t[before])) before--;
  let head = src.slice(0, m.start);
  let tail = src.slice(m.end);
  if (t[after] === ',') tail = src.slice(m.end, after) + src.slice(after + 1);
  else if (t[before] === ',') head = src.slice(0, before) + src.slice(before + 1, m.start);
  // Its line goes too when nothing else is left on it.
  if (/^[ \t]*\r?\n/.test(tail)) head = head.replace(/\r?\n[ \t]*$/, '');
  return head + tail;
}
