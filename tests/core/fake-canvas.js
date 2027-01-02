// A stand-in for the Canvas API: a fetch() that answers any path with plausible, made-up data (no real names,
// tokens or schools), an in-memory MCP client connected to a server built on it, and a client for the real server over
// stdin. Used by the core tests.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createCanvasServer } from '../../core/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASE = 'https://canvas.example.edu';
const STARTED = Date.now(); // fixed, so a record reads the same on every request, as it does in Canvas
const soon = (h) => new Date(STARTED + h * 3600000).toISOString();

/** One made-up record with the fields many endpoints share, so tools that read any of them find something. */
export function sample(id = '1') {
  return {
    id, name: `Sample ${id}`, title: `Sample ${id}`, display_name: `notes-${id}.txt`, filename: `notes-${id}.txt`,
    'content-type': 'text/plain', size: 12, url: `${BASE}/files/${id}/download`, html_url: `/courses/1/assignments/${id}`,
    course_id: '1', course_code: 'BIO-101', workflow_state: 'active', due_at: soon(30), start_at: soon(20), end_at: soon(21),
    created_at: soon(-5), updated_at: soon(-1), posted_at: soon(-2), points_possible: 10, submission_types: ['online_text_entry', 'online_upload', 'online_url', 'student_annotation'],
    message: '<p>Hello <b>class</b></p>', body: '<p>Body</p>', description: '<p>Do the <a href="/courses/1/files/7">reading</a>.</p>',
    syllabus_body: '<p>Office hours: Mon 2-3pm, room 101.</p>', comment: 'Nice work',
    plannable_type: 'assignment', plannable_id: id, plannable: { title: `Item ${id}`, due_at: soon(26), points_possible: 10 },
    submissions: { submitted: false }, read_state: 'unread', unread_count: 1, type: 'Announcement',
    enrollments: [{ type: 'student', computed_current_score: 88.5, computed_current_grade: 'B+', computed_final_score: 80, computed_final_grade: 'B-' }],
    submission: { id, score: 9, workflow_state: 'graded', attempt: 1 },
    assignments: [{ id, name: 'HW', points_possible: 10, submission: { score: 9, workflow_state: 'graded' } }, { id: `${id}0`, name: 'Exam', points_possible: 100 }],
    group_weight: 50, participants: [{ id: '5', display_name: 'Alex Example' }], messages: [], view: [], appointments: [],
    calendar: { ics: `${BASE}/feeds/calendars/user_abc.ics` }, unread_conversations: 0,
  };
}

const SINGULAR = /\/(self|profile|settings|quota|summary|todo_item_count|unread_count|late_policy|permissions|progress|course_pacing|syllabus|public_url|time|view|submission|whoami|smartsearch|module_item_sequence|sessionless_launch|custom_data|course_nicknames\/\d+)$|\/\d+$|\/submissions\/self$/;

const KNOWN = /^\/(courses|users|files|folders|groups|accounts|conversations|calendar_events|appointment_groups|planner|planner_notes|announcements|submissions|media_objects|sections|outcomes|outcome_groups|polls|search|progress|content_exports|brand_variables|dashboard|feeds|audit|group_categories|quiz_submissions|smartsearch|error_reports|comm_messages|media_tracks|new_user_tutorial_statuses|features|external_tools|epub_exports)(\/|$|\?)/;
const ASK_FOR = [['syllabus_body', 'syllabus_body'], ['submission', 'submission'], ['assignments', 'assignments']];
const TEACHERS = /^\/courses\/[^/]+\/(late_policy|rubrics(\/[^/]+)?|group_categories|course_pacing(\/.*)?|blackout_dates|quizzes\/[^/]+\/ip_filters|assignments\/[^/]+\/submission_summary)$/;

/**
 * fetch() replacement. `calls` collects every request as { method, path, body } so tests can check what was sent.
 * `override(method, pathname)` may return a { status, body } to change the answer for one path, or { error } to fail
 * the way a lost connection does. `teacher` opens the lists only teachers may read.
 */
export function fakeFetch({ calls = [], override, teacher = false } = {}) {
  return async (url, opts = {}) => {
    const u = new URL(url);
    const method = (opts.method || 'GET').toUpperCase();
    const p = u.pathname.replace(/^\/api\/v1/, '');
    calls.push({ method, path: p, query: u.search, body: opts.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : '[form]') : undefined, url: u.href, auth: opts.headers?.Authorization });
    const custom = override?.(method, p, u);
    if (custom?.error) throw custom.error;
    if (custom) return new Response(typeof custom.body === 'string' ? custom.body : JSON.stringify(custom.body), { status: custom.status || 200, headers: { 'content-type': 'application/json', ...(custom.headers || {}) } });
    // What the real Canvas refuses: addresses it doesn't have, and lists only teachers may read.
    if (method === 'GET' && (/\/quizzes\/[^/]+\/(extensions|items)$|^\/api\/quiz\//.test(p) || !KNOWN.test(p))) return new Response(JSON.stringify({ errors: [{ message: 'The specified resource does not exist.' }] }), { status: 404, headers: { 'content-type': 'application/json' } });
    if (method === 'GET' && !teacher && TEACHERS.test(p)) return new Response(JSON.stringify({ errors: [{ message: 'user not authorized to perform that action' }] }), { status: 403, headers: { 'content-type': 'application/json' } });
    if (/\/files\/\d+\/download$|\.ics$/.test(p)) return new Response('Hello from a file', { status: 200, headers: { 'content-type': 'text/plain' } });
    if (method !== 'GET') return new Response(JSON.stringify({ ...sample('99'), marked_complete: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (/content_exports\/\d+$/.test(p)) return new Response(JSON.stringify({ id: '3', workflow_state: 'exported', attachment: { url: `${BASE}/files/3/download`, filename: 'course.imscc' } }), { status: 200 });
    if (/user_generated_tokens$/.test(p)) return new Response(JSON.stringify([{ id: '9', token_hint: 'test-', expires_at: soon(24 * 3), workflow_state: 'active' }]), { status: 200 });
    if (/unread_count$/.test(p)) return new Response(JSON.stringify({ unread_count: '2' }), { status: 200 });
    let body = SINGULAR.test(p) ? sample('1') : [sample('1'), sample('2')];
    // Canvas only adds these when they are asked for, and only gives planner items inside the dates.
    const asked = u.searchParams.getAll('include[]');
    const bare = (x) => { const o = { ...x }; for (const [field, include] of ASK_FOR) if (!asked.includes(include)) delete o[field]; return o; };
    if (/^\/courses(\/[^/]+)?$|\/assignments(\/\d+)?$|\/assignment_groups$/.test(p)) body = Array.isArray(body) ? body.map(bare) : bare(body);
    if (p === '/planner/items') body = body.filter((x) => Date.parse(x.plannable.due_at) >= Date.parse(u.searchParams.get('start_date') || 0) && Date.parse(x.plannable.due_at) <= Date.parse(u.searchParams.get('end_date') || '2999-01-01'));
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', 'x-rate-limit-remaining': '650' } });
  };
}

/** A server on the fake Canvas plus a connected in-memory client, both gone when the test `t` ends. Without a test, call close(). */
export async function connect(t, { env = {}, calls = [], override, clientCapabilities = {}, elicitation = true, onElicit, log, wrapFetch = (f) => f, teacher, serverOptions = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-mcp-test-'));
  const built = createCanvasServer({
    env: { CANVAS_API_TOKEN: 'test-token-123456', CANVAS_BASE_URL: BASE, CANVAS_DOWNLOAD_DIR: path.join(dir, 'downloads'), CANVAS_TIMEZONE: 'America/New_York', ...(typeof env === 'function' ? env(dir) : env) },
    version: 'test', defaultDownloadDir: path.join(dir, 'downloads'), stateDir: path.join(dir, 'state'),
    fetchImpl: wrapFetch(fakeFetch({ calls, override, teacher })), elicitation, ...(log ? { log } : {}), ...serverOptions,
  });
  const client = new Client({ name: 'test', version: '0' }, { capabilities: clientCapabilities });
  if (onElicit) {
    const { ElicitRequestSchema } = await import('@modelcontextprotocol/sdk/types.js');
    client.setRequestHandler(ElicitRequestSchema, onElicit);
  }
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([built.server.connect(a), client.connect(b)]);
  const close = async () => { await client.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  t?.after(close);
  return { client, built, calls, dir, close };
}

/**
 * The server as an app starts it, over stdin, with a small client. It gets a folder of its own (`dir`) as home and to
 * start in, so a .env in the repo is never read. `noise` is what it prints that isn't protocol, and `from` the
 * environment it starts with.
 */
export async function start(t, env, { node = process.execPath, file = path.join(ROOT, 'index.js'), from = process.env } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-stdio-'));
  const child = spawn(node, [file], { cwd: dir, env: { ...from, HOME: dir, USERPROFILE: dir, CANVAS_STATE_DIR: dir, CANVAS_MCP_TRANSPORT: 'stdio', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const gone = new Promise((r) => { child.once('exit', r); });
  t.after(async () => { child.kill(); await gone; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  let buf = '';
  let id = 0;
  const noise = [];
  const pending = new Map();
  child.stderr.resume();
  child.stdout.on('data', (d) => {
    buf += d;
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines.filter((l) => l.trim())) {
      try { const m = JSON.parse(line); pending.get(m.id)?.(m); } catch { noise.push(line); }
    }
  });
  const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  const rpc = (method, params) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); send({ id: i, method, params }); });
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  send({ method: 'notifications/initialized' });
  return { child, dir, rpc, init, noise };
}

/** All the text in a tool's answer. */
export const text = (r) => (r.content || []).map((c) => c.text || '').join('\n');

/** The data in a tool's answer, without the sentences that can stand above it. */
export const json = (r) => JSON.parse(text(r).slice(text(r).search(/^[[{]/m)));

/** One tool on a server of its own. `look` gets the server and the answer before it closes; the rest are options of connect(). */
export async function run(override, name, args, { look = () => {}, ...options } = {}) {
  const c = await connect(null, { override, ...options });
  try { const r = await c.client.callTool({ name, arguments: args }); await look(c, r); return r; } finally { await c.close(); }
}

/** A valid PDF from its objects, with correct cross-reference offsets. */
export function pdfOf(objects) {
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

/** The token a dry run hands back, for apps that can't ask the user themselves. */
export const tokenIn = (result) => /confirm_token="([^"]+)"/.exec(result.content?.[0]?.text || '')?.[1];

/** Run a confirm-gated tool the way an app without a dialog must: preview first, then confirm with the token. */
export async function confirmed(client, name, args) {
  const first = await client.callTool({ name, arguments: args });
  const token = tokenIn(first);
  return token ? client.callTool({ name, arguments: { ...args, confirm: true, confirm_token: token } }) : first;
}

/** Minimal valid arguments for a tool, from its JSON input schema: required fields only. */
export function sampleArgs(schema, dir) {
  const args = {};
  for (const key of schema.required || []) {
    const prop = schema.properties[key] || {};
    if (prop.enum) args[key] = prop.enum[0];
    else if (prop.type === 'number' || prop.type === 'integer') args[key] = prop.minimum > 1 ? prop.minimum : 1;
    else if (prop.type === 'boolean') args[key] = false;
    else if (prop.type === 'array') args[key] = key === 'blocks' ? [{ title: 'Study: HW', start: soon(5), end: soon(6) }] : (prop.items?.type === 'number' ? [90] : ['1']);
    else if (prop.type === 'object') args[key] = { a: 1 };
    else if (key === 'file_path') { const f = path.join(dir, 'upload.txt'); fs.writeFileSync(f, 'hi'); args[key] = f; }
    else if (key === 'url') args[key] = `${BASE}/files/1/download`;
    else if (/date|_at$|since/.test(key)) args[key] = soon(1);
    else args[key] = '1';
  }
  return args;
}
