// Starts the server the way an MCP client does (stdio) and checks it lists every tool with clean protocol output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_TOOLS = 242;

test('server starts over stdio and lists all tools', { timeout: 30000 }, async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
    cwd: ROOT,
    env: { ...process.env, CANVAS_STATE_DIR: path.join(ROOT, 'tests', '.state'), CANVAS_API_TOKEN: 'test-token', CANVAS_BASE_URL: 'https://example.invalid', CANVAS_MCP_TRANSPORT: 'stdio' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '', nonJson = 0, id = 0;
  const pending = new Map();
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch { nonJson++; continue; }
      if (m.id != null && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    }
  });
  const rpc = (method, params) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });

  try {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.serverInfo.name, 'canvas-lms');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await rpc('tools/list', {});
    assert.equal(list.result.tools.length, EXPECTED_TOOLS);
    assert.equal(nonJson, 0, 'stdout must carry only protocol messages');
    for (const t of list.result.tools) {
      assert.ok(t.title, `${t.name} has a title`);
      for (const [k, v] of Object.entries(t.inputSchema.properties || {})) assert.ok(v.description, `${t.name}.${k} has a description`);
    }
  } finally {
    child.kill();
  }
});

test('offline tools work before a token is set', { timeout: 30000 }, async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
    cwd: ROOT,
    env: { ...process.env, CANVAS_STATE_DIR: path.join(ROOT, 'tests', '.state'), CANVAS_API_TOKEN: '', CANVAS_BASE_URL: '', CANVAS_MCP_TRANSPORT: 'stdio' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '', id = 0;
  const pending = new Map();
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      const m = JSON.parse(line);
      if (m.id != null && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    }
  });
  const rpc = (method, params) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });

  try {
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    for (const name of ['get_server_config', 'search_tools', 'get_rate_limit_status']) {
      const r = await rpc('tools/call', { name, arguments: {} });
      assert.ok(!r.result.isError, `${name} should not need a token`);
    }
    const online = await rpc('tools/call', { name: 'whoami', arguments: {} });
    assert.ok(online.result.isError, 'Canvas tools still require a token');
  } finally {
    child.kill();
  }
});

test('server offers prompts and attachable Canvas items', { timeout: 60000 }, async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
    cwd: ROOT,
    env: { ...process.env, CANVAS_STATE_DIR: path.join(ROOT, 'tests', '.state'), CANVAS_API_TOKEN: '', CANVAS_BASE_URL: '', CANVAS_MCP_TRANSPORT: 'stdio' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '', id = 0;
  const pending = new Map();
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      const m = JSON.parse(line);
      if (m.id != null && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    }
  });
  const rpc = (method, params) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });

  try {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.ok(init.result.capabilities.prompts, 'prompts capability');
    assert.ok(init.result.capabilities.resources, 'resources capability');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const prompts = await rpc('prompts/list', {});
    assert.deepEqual(prompts.result.prompts.map((p) => p.name).sort(), ['catch_up_on_course', 'check_my_draft', 'daily_briefing', 'email_professor', 'exam_prep', 'feedback_review', 'grade_check', 'on_track_to_pass', 'plan_my_week', 'plan_study_blocks', 'quiz_me', 'semester_wrap_up', 'start_assignment', 'weekly_review', 'what_did_i_miss']);
    for (const p of prompts.result.prompts) assert.ok(p.title && p.description, `${p.name} has a title and description`);

    const exam = await rpc('prompts/get', { name: 'exam_prep', arguments: { course: 'Biology 101', exam: 'Midterm 2' } });
    const text = exam.result.messages[0].content.text;
    assert.match(text, /"Midterm 2" in Biology 101/);
    assert.match(text, /read_course_file/);

    const templates = await rpc('resources/templates/list', {});
    assert.deepEqual(templates.result.resourceTemplates.map((t) => t.uriTemplate).sort(), ['canvas://courses/{course_id}/assignments/{assignment_id}', 'canvas://courses/{course_id}/syllabus']);
    const listed = await rpc('resources/list', {});
    assert.deepEqual(listed.result.resources, [], 'nothing to list before a token is set');
  } finally {
    child.kill();
  }
});

/** The server as an app starts it, with a small client. `home` stands in for the student's home folder. */
function start(env, home = os.tmpdir()) {
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], { cwd: ROOT, env: { ...process.env, HOME: home, USERPROFILE: home, CANVAS_STATE_DIR: path.join(home, 'state'), CANVAS_API_TOKEN: 'fake', CANVAS_DOWNLOAD_DIR: '', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; });
  const answer = async (id) => { for (;;) { const m = buf.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } }).find((x) => x.id === id); if (m) return m; await new Promise((r) => { setTimeout(r, 30); }); } };
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } });
  send({ method: 'notifications/initialized' });
  return { child, answer, call: (id, name, args = {}) => send({ id, method: 'tools/call', params: { name, arguments: args } }) };
}

test('the server ends when the app closes during a question', { timeout: 30000 }, async () => {
  let asked;
  const reached = new Promise((r) => { asked = r; });
  const canvas = http.createServer((q, res) => { if (q.url.includes('/courses')) asked(); setTimeout(() => res.end('[]'), 1000); }).listen(0, '127.0.0.1');
  await new Promise((r) => { canvas.once('listening', r); });
  const { child, answer, call } = start({ CANVAS_BASE_URL: `http://127.0.0.1:${canvas.address().port}` });
  try {
    await answer(1);
    call(2, 'list_courses');
    await reached;
    const ended = new Promise((r) => { child.once('exit', () => r(true)); setTimeout(() => r(false), 12000).unref(); });
    for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe.destroy();
    assert.equal(await ended, true, 'still running 12 seconds after the app closed');
  } finally { child.kill(); canvas.closeAllConnections(); canvas.close(); }
});

test('without a Downloads folder, files are saved in the home folder and not inside the package', { timeout: 30000 }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-home-'));
  const { child, answer, call } = start({ CANVAS_BASE_URL: 'http://127.0.0.1:9' }, home);
  try {
    call(2, 'get_server_config');
    const shown = JSON.parse((await answer(2)).result.content[0].text);
    assert.equal(shown.download_dir, path.join(home, 'Canvas downloads'));
  } finally { child.kill(); await new Promise((r) => { child.once('exit', r); }); fs.rmSync(home, { recursive: true, force: true }); }
});
