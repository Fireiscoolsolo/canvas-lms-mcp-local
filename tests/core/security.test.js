// What must never happen, whatever a tool is asked to do. Text in Canvas can reach the model, so every check here
// assumes the arguments were chosen by someone hostile. No network and no real token.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, confirmed, connect, sampleArgs, text, tokenIn } from './fake-canvas.js';
import { onAnotherComputer } from '../../core/shared.js';

const CANVAS_HOST = new URL(BASE).host;
const offCanvas = (calls) => calls.filter((c) => new URL(c.url).host !== CANVAS_HOST);
const withToken = (calls) => calls.filter((c) => c.auth);

// ---------------------------------------------------------------------------------------------------------------
// The token only goes to Canvas
// ---------------------------------------------------------------------------------------------------------------

test('a full address outside Canvas is refused, in any spelling, and the token never leaves', async (t) => {
  const hostile = [
    'https://evil.example/x', 'http://evil.example/x', 'HTTPS://evil.example/x', 'hTtP://evil.example/x',
    `https://${CANVAS_HOST}@evil.example/x`, `https://${CANVAS_HOST}.evil.example/x`, `http://${CANVAS_HOST}/api/v1/users/self`,
  ];
  for (const p of hostile) {
    const calls = [];
    const { client } = await connect(t, { calls });
    const r = await client.callTool({ name: 'raw_canvas_request', arguments: { method: 'GET', path: p } });
    assert.equal(r.isError, true, `${p} should be refused`);
    assert.match(text(r), /Refused/);
    assert.deepEqual(calls, [], `${p} must not be requested at all`);
  }
});

test('spellings that only look like another host stay on Canvas', async (t) => {
  for (const p of ['//evil.example/x', '@evil.example/x', '/@evil.example/x', 'http:/evil.example/x', 'http:evil.example/x', 'ftp://evil.example/x']) {
    const calls = [];
    const { client } = await connect(t, { calls });
    await client.callTool({ name: 'raw_canvas_request', arguments: { method: 'GET', path: p } });
    assert.deepEqual(offCanvas(calls), [], `${p} must stay on Canvas`);
  }
});

test('a full Canvas address still works, because it cannot leak anything', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const r = await client.callTool({ name: 'raw_canvas_request', arguments: { method: 'GET', path: `${BASE}/api/v1/users/self` } });
  assert.ok(!r.isError);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/users/self');
});

test('download_submission_attachment only fetches from Canvas', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const r = await client.callTool({ name: 'download_submission_attachment', arguments: { url: 'https://evil.example/stolen.txt' } });
  assert.equal(r.isError, true);
  assert.deepEqual(calls, []);
  const fine = await client.callTool({ name: 'download_submission_attachment', arguments: { url: `${BASE}/files/1/download` } });
  assert.ok(!fine.isError, text(fine));
  assert.deepEqual(withToken(calls).map((c) => new URL(c.url).origin), [BASE, BASE], 'its name, then the file');
  const blocked = await client.callTool({ name: 'download_submission_attachment', arguments: { url: `${BASE}/api/v1/login/session_token` } });
  assert.equal(blocked.isError, true);
});

test('a next-page link that leaves Canvas is not followed', async (t) => {
  const calls = [];
  const override = (_m, p) => (p === '/paged' ? { body: [{ id: '1' }], headers: { link: '<https://evil.example/page2>; rel="next"' } } : null);
  const { client } = await connect(t, { calls, override });
  const r = await client.callTool({ name: 'raw_canvas_request', arguments: { method: 'GET', path: '/paged', paginate: true } });
  assert.equal(r.isError, true);
  assert.deepEqual(offCanvas(calls), []);
});

test('a file address from Canvas that points elsewhere is fetched without the token', async (t) => {
  const calls = [];
  const override = (_m, p) => {
    if (/^\/files\/7$/.test(p)) return { body: { id: '7', display_name: 'notes.txt', 'content-type': 'text/plain', size: 5, url: 'https://cdn.example.net/signed/notes.txt' } };
    if (/\/media_tracks$/.test(p)) return { body: [{ id: '1', locale: 'en', url: 'https://cdn.example.net/track.vtt' }] };
    return null;
  };
  const { client } = await connect(t, { calls, override });
  await client.callTool({ name: 'read_course_file', arguments: { file_id: '7' } });
  await client.callTool({ name: 'download_media_captions', arguments: { media_id: 'm1' } });
  const away = offCanvas(calls);
  assert.equal(away.length, 2, 'both files are fetched');
  assert.deepEqual(withToken(away), [], 'neither carries the token');
});

test('the upload confirm step never sends the token off Canvas, and follows a Canvas location', async (t) => {
  for (const [location, works] of [['https://evil.example/confirm', false], [`${BASE}/api/v1/files/55`, true]]) {
    const calls = [];
    const override = (method, p, u) => {
      if (method === 'POST' && p === '/users/self/files') return { body: { upload_url: 'https://storage.example.net/up', upload_params: {} } };
      if (method === 'POST' && u.host === 'storage.example.net') return { status: 201, body: {}, headers: { location } };
      return null;
    };
    const { client, dir } = await connect(t, { calls, override });
    const file = path.join(dir, 'notes.txt');
    fs.writeFileSync(file, 'hi');
    const r = await confirmed(client, 'upload_to_my_files', { file_path: file });
    assert.deepEqual(withToken(offCanvas(calls)), [], 'no token off Canvas');
    assert.equal(calls.some((c) => c.url.startsWith('https://evil.example')), false, 'nothing goes to the other host');
    if (works) assert.ok(!r.isError, text(r));
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Blocked Canvas endpoints stay blocked, however they are spelled and whichever tool asks
// ---------------------------------------------------------------------------------------------------------------

const QUIZ_SPELLINGS = [
  '/courses/1/quizzes/12/submissions', '/quiz_submissions/5/questions', '/courses/1/quizzes/12/submissions/5/complete',
  '/courses/1/quizzes/12/./submissions', '/courses/1/quizzes/12/x/../submissions', '/courses/1/quizzes/12\\submissions',
  '/courses/1/quizzes/12/sub\tmissions', '/courses/1/quizzes/12/sub\nmissions', '/courses/1/quizzes/12/sub\rmissions',
  '/courses/1/quizzes/./12/submissions', '/courses/1/quizzes/12//submissions', '/courses/1/quizzes/%31%32/submissions',
  '/courses/1/quizzes/12/%73ubmissions', '/courses/1/QUIZZES/12/submissions', '/courses/1/quizzes/sis_quiz_id:12/submissions',
  '/quiz%5Fsubmissions/5/complete', '/quiz_\tsubmissions/5/complete', '/courses/1/quizzes/12/submissions.json',
  '/courses/1/quizzes/12%2fsubmissions', '/courses/1/quizzes/12/%2e/submissions', '/quiz%255Fsubmissions/5/complete',
];

test('quiz-taking endpoints are refused in every spelling', async (t) => {
  for (const p of QUIZ_SPELLINGS) {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const calls = [];
      const { client } = await connect(t, { calls });
      const r = await client.callTool({ name: 'raw_canvas_request', arguments: { method, path: p, confirm: true, body: {} } });
      assert.equal(r.isError, true, `${method} ${JSON.stringify(p)} should be refused`);
      assert.deepEqual(calls, [], `${method} ${JSON.stringify(p)} must not be sent`);
    }
  }
});

test('the quiz block is in the Canvas client, so no tool can get around it', async (t) => {
  const calls = [];
  const { built } = await connect(t, { calls });
  await assert.rejects(built.canvas.post('/courses/1/quizzes/12/submissions', {}), /Refused/);
  await assert.rejects(built.canvas.put('/quiz_submissions/5/complete', {}), /Refused/);
  assert.deepEqual(calls, []);
});

test('reading your quiz attempts still works', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const r = await client.callTool({ name: 'list_my_quiz_submissions', arguments: { course_id: '1', quiz_id: '12' } });
  assert.ok(!r.isError, text(r));
  assert.equal(calls[0].path, '/courses/1/quizzes/12/submissions');
});

test('a request cannot leave the API or reach endpoints that hand out sign-ins', async (t) => {
  const refused = [
    ['POST', '/../graphql'], ['GET', '/../../login/session_token'], ['GET', '/login/session_token'], ['GET', '/%2e%2e/%2e%2e/login'],
    ['POST', '/users/self/tokens'], ['GET', '/users/self/tokens'], ['DELETE', '/users/5/tokens/9'], ['GET', '/users%2fself/tokens'],
    ['POST', '/users/self/communication_channels'], ['DELETE', '/users/self/communication_channels/9'],
    ['POST', '/users/self/tokens.json'], ['POST', '/users/self/tokens/'], ['GET', '/login/session_token.json'], ['DELETE', '/users/5/tokens/9.json'],
    ['POST', '/users/self/communication_channels.json'], ['POST', '/users/self/communication_channels/'], ['POST', '/users/self/communication_channels.json/'], ['POST', '/users/self/communication_channels%2ejson'], ['DELETE', '/users/self/communication_channels/9.json'],
    ['POST', '/jwts'], ['POST', '/jwts.json'], ['POST', '/jwts/refresh'], ['POST', '/inst_access_tokens'], ['POST', '/inst_access_tokens/'], ['POST', '/users/self/observer_pairing_codes'], ['POST', '/users/self/observer_pairing_codes.json'],
  ];
  for (const [method, p] of refused) {
    const calls = [];
    const { client } = await connect(t, { calls });
    const r = await client.callTool({ name: 'raw_canvas_request', arguments: { method, path: p, confirm: true, body: {} } });
    assert.equal(r.isError, true, `${method} ${p} should be refused`);
    assert.deepEqual(calls, [], `${method} ${p} must not be sent`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// An ID can only be an ID. Built from the tool list, so a new tool is covered without anyone remembering to add it.
// ---------------------------------------------------------------------------------------------------------------

const isIdParam = (name, prop) => (name === 'id' || name.endsWith('_id')) && prop.type === 'string';

test('no tool lets an ID point the request somewhere else', { timeout: 120000 }, async (t) => {
  const calls = [];
  const { client, dir } = await connect(t, { calls });
  const { tools } = await client.listTools();
  let checked = 0;
  for (const t of tools) {
    for (const [name, prop] of Object.entries(t.inputSchema.properties || {})) {
      if (!isIdParam(name, prop)) continue;
      for (const value of ['1/discussion_topics/5/entries?x=', '../conversations/123?x=', '1?x=', '1#x', '1%2fcanary', '1\\canary', '..', '.', '1\ncanary']) {
        calls.length = 0;
        const r = await client.callTool({ name: t.name, arguments: { ...sampleArgs(t.inputSchema, dir), [name]: value, confirm: true } });
        assert.equal(r.isError, true, `${t.name}.${name} should refuse ${JSON.stringify(value)}`);
        assert.deepEqual(calls, [], `${t.name}.${name} must send nothing for ${JSON.stringify(value)}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 1000, `expected a broad check, did ${checked}`);
});

test('a list of IDs is checked too', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const r = await client.callTool({ name: 'export_all_courses', arguments: { course_ids: ['1', '2/discussion_topics/5/entries?x='], confirm: true } });
  assert.equal(r.isError, true, text(r));
  assert.deepEqual(calls, []);
});

test('real Canvas IDs still work', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  for (const id of ['123', 'self', 'sis_course_id:BIO-101', 'sis_course_id:BIO 101', '1234~5678', 'uuid:abc-123', 'hex:sis_course_id:414243', '9007199254740993']) {
    const r = await client.callTool({ name: 'get_course', arguments: { course_id: id } });
    assert.ok(!r.isError, `${id}: ${text(r)}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// A setting that restricts something never fails open
// ---------------------------------------------------------------------------------------------------------------

async function toolsWith(env) {
  const { built, client, close } = await connect(null, { env });
  const config = JSON.parse(text(await client.callTool({ name: 'get_server_config', arguments: {} })));
  const whoami = await client.callTool({ name: 'search_tools', arguments: { query: 'whoami' } });
  const canvasTool = built.registry.some((t) => t.name === 'whoami') ? await client.callTool({ name: 'whoami', arguments: {} }) : null;
  await close();
  return { tools: built.registry.length, writes: built.registry.filter((t) => t.write).length, config, whoami, canvasTool };
}

test('every spelling of "no writes" turns writes off, and every spelling of "yes" leaves them on', async () => {
  for (const v of ['false', 'FALSE', 'False', '0', 'no', 'No', 'off', ' false', 'false ']) {
    const r = await toolsWith({ CANVAS_ALLOW_WRITES: v });
    assert.equal(r.writes, 0, `${JSON.stringify(v)} must turn writes off`);
    assert.equal(r.config.settings_problem, undefined);
    assert.ok(!r.canvasTool.isError);
  }
  for (const v of [undefined, '', '   ', 'true', 'TRUE', '1', 'yes', 'on', '${user_config.allow_writes}']) {
    const r = await toolsWith(v === undefined ? {} : { CANVAS_ALLOW_WRITES: v });
    assert.equal(r.writes, 65, `${JSON.stringify(v)} must leave writes on`);
    assert.equal(r.tools, 242);
  }
});

test('a value nobody can read fails closed and says why', async () => {
  for (const v of ['flase', 'nope', '2', 'disabled']) {
    const r = await toolsWith({ CANVAS_ALLOW_WRITES: v });
    assert.equal(r.writes, 0, `${v} must not leave writes on`);
    assert.match(r.config.settings_problem, /CANVAS_ALLOW_WRITES/);
    assert.equal(r.canvasTool.isError, true);
    assert.match(text(r.canvasTool), /CANVAS_ALLOW_WRITES/);
  }
});

test('the profile setting is trimmed, and an unknown one means the smaller set', async () => {
  for (const v of ['core', 'CORE', 'Core ', ' core']) assert.equal((await toolsWith({ CANVAS_PROFILE: v })).tools, 51, JSON.stringify(v));
  for (const v of [undefined, 'full', ' FULL ', '${user_config.profile}']) assert.equal((await toolsWith(v === undefined ? {} : { CANVAS_PROFILE: v })).tools, 242, JSON.stringify(v));
  for (const v of ['cor', 'minimal']) {
    const r = await toolsWith({ CANVAS_PROFILE: v });
    assert.equal(r.tools, 51, `${v} must not serve everything`);
    assert.match(r.config.settings_problem, /CANVAS_PROFILE/);
  }
});

test('a name in the tool lists that matches nothing is reported, not silently ignored', async () => {
  const typo = await toolsWith({ CANVAS_DISABLE_TOOLS: 'raw_canvas_requests,inbox' });
  assert.deepEqual(typo.config.unknown_tool_names, ['raw_canvas_requests']);
  const fine = await toolsWith({ CANVAS_DISABLE_TOOLS: 'raw_canvas_request,inbox' });
  assert.equal(fine.config.unknown_tool_names, undefined);
});

// ---------------------------------------------------------------------------------------------------------------
// The server's disk: downloads stay in the download folder, nothing is overwritten, private files are never uploaded
// ---------------------------------------------------------------------------------------------------------------

const fileRecord = (_m, p) => (/^\/files\/1$/.test(p) ? { body: { id: '1', display_name: 'Run Me.bat', 'content-type': 'text/plain', size: 5, url: `${BASE}/files/1/download` } } : null);

test('downloads cannot leave the download folder', async (t) => {
  const { client, dir } = await connect(t, { override: fileRecord });
  const outside = path.join(dir, 'pretend-startup-folder');
  for (const destDir of [outside, '../pretend-startup-folder', '..', path.join(dir, 'downloads', '..', 'pretend-startup-folder')]) {
    for (const [name, args] of [['download_file', { file_id: '1' }], ['download_media_captions', { media_id: 'm1' }], ['download_all_course_files', { course_id: '1' }], ['export_course_archive', { course_id: '1', timeout_seconds: 1 }]]) {
      const r = await client.callTool({ name, arguments: { ...args, dest_dir: destDir, confirm: true } });
      assert.equal(r.isError, true, `${name} must refuse ${destDir}: ${text(r)}`);
      assert.match(text(r), /download folder/);
    }
  }
  assert.equal(fs.existsSync(outside), false);
});

test('a link inside the download folder cannot lead out of it', async (t) => {
  const { client, dir } = await connect(t, { override: fileRecord });
  const downloads = path.join(dir, 'downloads');
  const outside = path.join(dir, 'outside');
  fs.mkdirSync(downloads, { recursive: true });
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(downloads, 'link'), 'junction');
  const r = await client.callTool({ name: 'download_file', arguments: { file_id: '1', dest_dir: 'link' } });
  assert.equal(r.isError, true, text(r));
  assert.deepEqual(fs.readdirSync(outside), []);
  const deeper = await client.callTool({ name: 'download_file', arguments: { file_id: '1', dest_dir: path.join('link', 'new', 'folder') } });
  assert.equal(deeper.isError, true, text(deeper));
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('a folder inside the download folder works, by name or by full path', async (t) => {
  const { client, dir } = await connect(t, { override: fileRecord });
  await client.callTool({ name: 'download_file', arguments: { file_id: '1', dest_dir: 'week1' } });
  await client.callTool({ name: 'download_file', arguments: { file_id: '1', dest_dir: path.join(dir, 'downloads', 'week2') } });
  assert.ok(fs.existsSync(path.join(dir, 'downloads', 'week1', 'Run Me.bat')));
  assert.ok(fs.existsSync(path.join(dir, 'downloads', 'week2', 'Run Me.bat')));
});

test('a relative download folder is not nested inside itself', async (t) => {
  const { client, dir } = await connect(t, { override: fileRecord, env: { CANVAS_DOWNLOAD_DIR: 'relative' } });
  await client.callTool({ name: 'download_all_course_files', arguments: { course_id: '1' } });
  assert.ok(fs.existsSync(path.join(dir, 'relative', 'BIO-101')), 'saved under the folder itself');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'relative')), ['BIO-101'], 'and not in a copy of it');
});

test('a download never replaces a different file, and the same file is not saved twice', async (t) => {
  const { client, dir } = await connect(t, { override: fileRecord });
  const folder = path.join(dir, 'downloads');
  const first = path.join(folder, 'Run Me.bat');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(first, 'my own work');
  const r = await client.callTool({ name: 'download_file', arguments: { file_id: '1' } });
  assert.equal(fs.readFileSync(first, 'utf8'), 'my own work', 'the existing file is untouched');
  assert.match(text(r), /Run Me \(1\)\.bat/);
  await client.callTool({ name: 'download_file', arguments: { file_id: '1' } });
  assert.equal(fs.existsSync(path.join(folder, 'Run Me (2).bat')), false, 'identical bytes are not saved again');
});

const uploadHandshake = (method, p, u) => {
  if (method === 'POST' && u.host === 'storage.example.net') return { status: 201, body: { id: '55', display_name: 'x', size: 2 } };
  if (method === 'POST' && /\/files$/.test(p)) return { body: { upload_url: 'https://storage.example.net/up', upload_params: {} } };
  return null;
};
const UPLOAD_TOOLS = [['upload_to_my_files', {}], ['upload_submission_file', { course_id: '1', assignment_id: '1' }], ['upload_comment_attachment', { course_id: '1', assignment_id: '1' }], ['submit_assignment_file', { course_id: '1', assignment_id: '1' }]];

test('private files are never uploaded, whichever tool asks', async (t) => {
  const calls = [];
  const { client, dir } = await connect(t, { calls, override: uploadHandshake });
  const names = ['.env', '.env.local', '.env.backup-20260101-000000', 'oauth-store.json', 'oauth-store.json.tmp', 'oauth-store.json.last-good', 'oauth-store.json.damaged-2026-12-26', 'login-history.json', 'id_rsa', 'id_ed25519', 'server.pem', 'cert.pfx', '.npmrc', '.git-credentials', 'claude_desktop_config.json', 'ngrok.yml', '.claude.json', '.claude.json.backup', '.claude.backup-20260101-000000.json'];
  const folders = [['.ssh', 'notes.txt'], ['.aws', 'config'], ['AppData', 'Roaming', 'Claude', 'notes.txt'], ['AppData', 'Local', 'Google', 'Chrome', 'User Data', 'notes.txt'], ['Library', 'Application Support', 'Google', 'Chrome', 'notes.txt'], ['state', 'notes.txt']];
  const files = [...names.map((n) => path.join(dir, n)), ...folders.map((f) => path.join(dir, ...f))];
  for (const f of files) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'pretend secret');
    for (const [name, args] of UPLOAD_TOOLS) {
      calls.length = 0;
      const r = await client.callTool({ name, arguments: { ...args, file_path: f, confirm: true } });
      assert.equal(r.isError, true, `${name} must refuse ${f}: ${text(r)}`);
      assert.equal(calls.filter((c) => c.method === 'POST').length, 0, `${name} must not start an upload for ${f}`);
    }
  }
});

test('only the computer your own folders are on counts as yours', () => {
  const home = ['C:\\Users\\sam', undefined, ''];
  for (const p of ['\\\\other\\share\\essay.docx', '\\\\other@SSL\\x\\essay.docx', '\\\\?\\UNC\\other\\share\\essay.docx', '\\\\.\\UNC\\other\\share\\essay.docx', '\\\\.\\pipe\\x', '\\\\?\\C:\\essay.docx']) {
    assert.equal(onAnotherComputer(p, home), true, p);
    assert.equal(onAnotherComputer(p, ['\\\\school\\homes$\\sam', '\\\\?\\UNC\\school\\homes$\\sam']), true, `${p}, from a home folder on the network`);
  }
  for (const p of ['C:\\Users\\sam\\essay.docx', 'H:\\essay.docx', '/Users/sam/essay.docx']) assert.equal(onAnotherComputer(p, home), false, p);
  assert.equal(onAnotherComputer('\\\\School\\Homes$\\sam\\essay.docx', ['\\\\school\\homes$\\sam']), false, 'some schools keep home folders on a server');
});

test('a file on another computer is refused before anything is opened', { skip: process.platform !== 'win32' && 'only Windows has such paths' }, async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls, override: uploadHandshake });
  const real = Object.fromEntries(Object.entries(fs).filter(([n]) => /^(open|stat|lstat|access|exists|realpath|readFile|readdir|readlink|mkdir|writeFile|copyFile)(Sync)?$/.test(n)));
  const touched = [];
  for (const name of Object.keys(real)) {
    fs[name] = Object.assign((p, ...rest) => { if (/127\.0\.0\.9|pipe/.test(String(p))) touched.push(`${name} ${p}`); return real[name](p, ...rest); }, real[name]);
  }
  try {
    for (const where of ['\\\\127.0.0.9\\share', '//127.0.0.9/share', '/\\127.0.0.9/share', '\\\\?\\UNC\\127.0.0.9\\share', '\\\\.\\UNC\\127.0.0.9\\share', '\\\\.\\pipe']) {
      for (const [name, args] of UPLOAD_TOOLS) {
        const r = await client.callTool({ name, arguments: { ...args, file_path: `${where}\\essay.docx` } });
        assert.equal(r.isError, true, `${name} ${where}`);
        assert.match(text(r), /Copy the file to this computer first/, `${name} ${where}`);
      }
      const r = await client.callTool({ name: 'download_file', arguments: { file_id: '1', dest_dir: `${where}\\x` } });
      assert.match(text(r), /download folder/, where);
    }
    assert.deepEqual(touched, [], 'it is not even looked at');
    assert.ok(!calls.some((c) => c.method === 'POST'));
  } finally {
    Object.assign(fs, real);
  }
});

test('a link to a private file is refused too', async (t) => {
  const { client, dir } = await connect(t, { override: uploadHandshake });
  const secret = path.join(dir, '.env');
  const innocent = path.join(dir, 'essay.txt');
  fs.writeFileSync(secret, 'pretend secret');
  try { fs.symlinkSync(secret, innocent, 'file'); } catch { return t.skip('links are not allowed here'); } // Windows needs a permission for file links
  const r = await client.callTool({ name: 'upload_to_my_files', arguments: { file_path: innocent, confirm: true } });
  assert.equal(r.isError, true);
});

test('a private file is refused under every name Windows has for it', { skip: process.platform !== 'win32' && 'only Windows has such names' }, async (t) => {
  const env = (d) => { fs.writeFileSync(path.join(d, 'mytoken.txt'), 'made-up-token-98765'); return { CANVAS_API_TOKEN: '', CANVAS_API_TOKEN_FILE: path.join(d, 'mytoken.txt') }; };
  const { client, dir } = await connect(t, { override: uploadHandshake, env });
  fs.writeFileSync(path.join(dir, '.env'), 'pretend secret');
  fs.writeFileSync(path.join(dir, 'essay.txt'), 'my essay');
  for (const name of ['.env', '.ENV', '.env::$DATA', 'ENV~1', 'mytoken.txt', 'MyToken.TXT', 'mytoken.txt::$DATA']) {
    if (!fs.existsSync(path.join(dir, name))) continue; // short names can be switched off
    const r = await client.callTool({ name: 'upload_to_my_files', arguments: { file_path: path.join(dir, name) } });
    assert.match(text(r), /private file/, name);
  }
  const fine = await client.callTool({ name: 'upload_to_my_files', arguments: { file_path: path.join(dir, 'ESSAY.txt') } });
  assert.match(text(fine), /DRY RUN/);
});

test('a file with the token in it is refused, whatever it is called', async (t) => {
  const { client, dir } = await connect(t, { override: uploadHandshake });
  const settings = (token) => JSON.stringify({ mcpServers: { canvas: { env: { CANVAS_API_TOKEN: token } } } });
  const other = `1234~${'AbCd1234'.repeat(8)}`; // the shape of a Canvas token, for another school or account
  const held = { 'settings (copy).json': settings('test-token-123456'), 'other school.txt': settings(other), 'from PowerShell.txt': Buffer.from(`\ufeff${settings(other)}`, 'utf16le'), 'homework.py': `TOKEN = "${other}"` };
  const fine = { 'homework.py': 'token = os.environ["CANVAS_API_TOKEN"]  # course 1234~5678', 'essay.txt': 'The test token was 123456.' };
  for (const [files, want] of [[held, /has a Canvas token in it/], [fine, /DRY RUN/]]) {
    for (const [name, body] of Object.entries(files)) {
      const f = path.join(dir, name);
      fs.writeFileSync(f, body);
      for (const [tool, args] of UPLOAD_TOOLS) assert.match(text(await client.callTool({ name: tool, arguments: { ...args, file_path: f } })), want, `${tool}: ${name}`);
    }
  }
});

test('ordinary schoolwork still uploads, from any folder', async (t) => {
  const { client, dir } = await connect(t, { override: uploadHandshake });
  for (const rel of [['Documents', 'essay.docx'], ['OneDrive', 'School', 'deck.key'], ['Desktop', 'environment.pdf'], ['Downloads', 'env-notes.txt']]) {
    const f = path.join(dir, ...rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'hi');
    const r = await client.callTool({ name: 'upload_submission_file', arguments: { course_id: '1', assignment_id: '1', file_path: f, confirm: true } });
    assert.doesNotMatch(text(r), /Refused/, rel.join('/'));
  }
});

test('a file in a download folder inside the settings folder can still be uploaded', async (t) => {
  const { client, dir } = await connect(t, { override: uploadHandshake, env: (d) => ({ CANVAS_DOWNLOAD_DIR: path.join(d, 'state', 'canvas-downloads') }) });
  const saved = path.join(dir, 'state', 'canvas-downloads', 'notes.txt');
  const settings = path.join(dir, 'state', 'notes.txt');
  fs.mkdirSync(path.dirname(saved), { recursive: true });
  fs.writeFileSync(saved, 'hi');
  fs.writeFileSync(settings, 'hi');
  const fine = await client.callTool({ name: 'upload_to_my_files', arguments: { file_path: saved, confirm: true } });
  assert.doesNotMatch(text(fine), /Refused/);
  const refused = await client.callTool({ name: 'upload_to_my_files', arguments: { file_path: settings, confirm: true } });
  assert.match(text(refused), /Refused/);
});

test('a settings folder inside the download folder, as in the Docker image, stays private', async (t) => {
  const { client, dir } = await connect(t, { override: uploadHandshake, env: (d) => ({ CANVAS_DOWNLOAD_DIR: d }) });
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true });
  for (const [rel, want] of [[['state', 'state.json'], /private file/], [['state', 'notes.txt'], /private file/], [['BIO-101', 'state.json'], /DRY RUN/]]) {
    const f = path.join(dir, ...rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '{}');
    assert.match(text(await client.callTool({ name: 'upload_to_my_files', arguments: { file_path: f } })), want, rel.join('/'));
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Confirmation. The model can set any argument, so nothing it sends may stand in for a person saying yes.
// ---------------------------------------------------------------------------------------------------------------

const MESSAGE = { recipients: ['5'], subject: 'Lab 4', body: 'Could I have an extension?' };
const sent = (calls, p = '/conversations') => calls.filter((c) => c.method === 'POST' && c.path === p).length;

test('confirm=true never skips the question when the app can ask', async (t) => {
  for (const [answer, expected] of [[{ action: 'decline' }, 0], [{ action: 'accept', content: {} }, 1]]) {
    const calls = [];
    let asked = 0;
    const { client } = await connect(t, { calls, clientCapabilities: { elicitation: {} }, onElicit: () => { asked++; return answer; } });
    await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true } });
    assert.equal(asked, 1, 'the person was asked');
    assert.equal(sent(calls), expected);
  }
});

test('a made-up token does not skip the question either', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls, clientCapabilities: { elicitation: {} }, onElicit: () => ({ action: 'decline' }) });
  await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: 'made-up' } });
  assert.equal(sent(calls), 0);
});

test('confirm=true alone does nothing when the app cannot ask', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const r = await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true } });
  assert.match(text(r), /DRY RUN/);
  assert.ok(tokenIn(r), 'the preview hands back a token');
  assert.equal(sent(calls), 0);
});

test('a token works once, for that exact request', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const token = tokenIn(await client.callTool({ name: 'send_message', arguments: MESSAGE }));
  const swapped = await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, body: 'Something else', confirm: true, confirm_token: token } });
  assert.equal(sent(calls), 0, 'a changed message is not sent');
  assert.match(text(swapped), /nothing was sent/i);
  const otherTool = await client.callTool({ name: 'reply_to_conversation', arguments: { conversation_id: '1', body: 'x', confirm: true, confirm_token: token } });
  assert.equal(sent(calls, '/conversations/1/add_message'), 0, 'it does not work on another tool');
  assert.match(text(otherTool), /nothing was sent/i);
  const wrong = await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: 'x'.repeat(22) } });
  assert.equal(sent(calls), 0, 'a wrong token does nothing');
  assert.match(text(wrong), /nothing was sent/i);
  await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: token } });
  assert.equal(sent(calls), 0, 'a newer preview replaces the older token');
  const latest = tokenIn(await client.callTool({ name: 'send_message', arguments: MESSAGE }));
  await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: latest } });
  assert.equal(sent(calls), 1, 'the latest token works');
  await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: latest } });
  assert.equal(sent(calls), 1, 'and only once');
});

test('a token expires after five minutes', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const realNow = Date.now;
  try {
    const token = tokenIn(await client.callTool({ name: 'send_message', arguments: MESSAGE }));
    Date.now = () => realNow() + 5 * 60000 + 1000;
    await client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: token } });
    assert.equal(sent(calls), 0);
  } finally {
    Date.now = realNow;
  }
});

test('two requests racing with one token send one message', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const token = tokenIn(await client.callTool({ name: 'send_message', arguments: MESSAGE }));
  const go = () => client.callTool({ name: 'send_message', arguments: { ...MESSAGE, confirm: true, confirm_token: token } });
  await Promise.all([go(), go(), go()]);
  assert.equal(sent(calls), 1);
});

test('a submission is refused if the assignment changed after the preview', async (t) => {
  const args = { course_id: '1', assignment_id: '1', body: '<p>My essay</p>' };
  for (const change of [{ attempt: 1, submitted_at: '2026-11-01T00:00:00Z' }, { due_at: '2026-12-01T00:00:00Z' }]) {
    const calls = [];
    let state = { attempt: 0, submitted_at: null, due_at: '2026-11-20T00:00:00Z' };
    const override = (method, p) => (method === 'GET' && p === '/courses/1/assignments/1'
      ? { body: { id: '1', name: 'Essay', due_at: state.due_at, points_possible: 10, submission_types: ['online_text_entry'], submission: { attempt: state.attempt, submitted_at: state.submitted_at } } } : null);
    const { client } = await connect(t, { calls, override });
    const token = tokenIn(await client.callTool({ name: 'submit_assignment_text', arguments: args }));
    state = { ...state, ...change };
    const r = await client.callTool({ name: 'submit_assignment_text', arguments: { ...args, confirm: true, confirm_token: token } });
    assert.equal(sent(calls, '/courses/1/assignments/1/submissions'), 0, `must not submit after ${JSON.stringify(change)}`);
    assert.match(text(r), /changed/);
    assert.ok(tokenIn(r), 'the new details come with a new token');
  }
});

test('a file submission is refused if the file changed after the preview, even at the same size', async (t) => {
  const calls = [];
  const { client, dir } = await connect(t, { calls, override: uploadHandshake });
  const file = path.join(dir, 'essay.txt');
  fs.writeFileSync(file, 'first draft');
  const args = { course_id: '1', assignment_id: '1', file_path: file };
  const token = tokenIn(await client.callTool({ name: 'submit_assignment_file', arguments: args }));
  fs.writeFileSync(file, 'other draft');
  const r = await client.callTool({ name: 'submit_assignment_file', arguments: { ...args, confirm: true, confirm_token: token } });
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  assert.match(text(r), /changed/);
});

test('what changes while the app\'s question is open is shown again before anything is sent', async (t) => {
  const uploaded = [];
  const asked = [];
  let file, answers;
  const wrapFetch = (base) => async (url, opts) => { if (opts.body instanceof FormData) uploaded.push(await opts.body.get('file').text()); return base(url, opts); };
  const onElicit = (req) => { asked.push(req.params.message); return answers.shift()(); };
  const yes = () => ({ action: 'accept', content: {} });
  const { client, dir, close } = await connect(t, { override: uploadHandshake, clientCapabilities: { elicitation: {} }, onElicit, wrapFetch });
  file = path.join(dir, 'essay.txt');
  const upload = async (...list) => {
    fs.writeFileSync(file, 'the whole essay');
    answers = list;
    asked.length = uploaded.length = 0;
    return client.callTool({ name: 'upload_to_my_files', arguments: { file_path: file } });
  };
  const edited = () => { fs.writeFileSync(file, 'the half essay!'); return yes(); };
  await upload(yes);
  assert.deepEqual([asked.length, uploaded], [1, ['the whole essay']], 'nothing changed, so one question is enough');
  const no = await upload(edited, () => ({ action: 'decline' }));
  assert.deepEqual([asked.length, uploaded], [2, []]);
  assert.match(asked[1], /changed while this question was open/);
  assert.notEqual(/sha256: (\w+)/.exec(asked[0])[1], /sha256: (\w+)/.exec(asked[1])[1]);
  assert.match(text(no), /Nothing was sent to Canvas/);
  await upload(edited, yes);
  assert.deepEqual([asked.length, uploaded], [2, ['the half essay!']], 'the second yes is for the new file');
  const gone = await upload(() => { fs.rmSync(file); return yes(); });
  assert.equal(gone.isError, true);
  assert.deepEqual(uploaded, []);
  let due = '2026-11-20T00:00:00Z';
  const calls = [];
  const essay = (method, p) => (method === 'GET' && p === '/courses/1/assignments/1' ? { body: { id: '1', name: 'Essay', due_at: due, submission_types: ['online_text_entry'], submission: { attempt: 0 } } } : null);
  const other = await connect(t, { calls, override: essay, clientCapabilities: { elicitation: {} }, onElicit: () => { if (due.startsWith('2026-12')) return { action: 'decline' }; due = '2026-12-01T00:00:00Z'; return yes(); } });
  await other.client.callTool({ name: 'submit_assignment_text', arguments: { course_id: '1', assignment_id: '1', body: 'My essay' } });
  assert.equal(sent(calls, '/courses/1/assignments/1/submissions'), 0, 'a new due date is asked about too');
});

test('a delete is refused if what it would delete changed after the preview', async (t) => {
  const cases = [
    ['delete_my_file', { file_id: '7' }, '/files/7', 'updated_at'], ['delete_conversation', { conversation_id: '7' }, '/conversations/7', 'last_message_at'],
    ['delete_calendar_event', { event_id: '7' }, '/calendar_events/7', 'updated_at'], ['delete_planner_note', { note_id: '7' }, '/planner_notes/7', 'updated_at'],
  ];
  for (const [name, args, target, field] of cases) {
    const calls = [];
    let stamp = '2026-11-01T00:00:00Z';
    const { client } = await connect(t, { calls, override: (method, p) => (method === 'GET' && p === target ? { body: { id: '7', title: 'x', [field]: stamp } } : null) });
    const token = tokenIn(await client.callTool({ name, arguments: args }));
    stamp = '2026-11-02T00:00:00Z';
    await client.callTool({ name, arguments: { ...args, confirm: true, confirm_token: token } });
    assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, `${name} must not delete after a change`);
  }
});

test('raw_canvas_request writes need the same confirmation, and reads do not', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  const args = { method: 'PUT', path: '/users/self/settings', body: { a: 1 } };
  const r = await client.callTool({ name: 'raw_canvas_request', arguments: { ...args, confirm: true } });
  assert.match(text(r), /DRY RUN/);
  assert.equal(calls.filter((c) => c.method === 'PUT').length, 0);
  await client.callTool({ name: 'raw_canvas_request', arguments: { ...args, confirm: true, confirm_token: tokenIn(r) } });
  assert.equal(calls.filter((c) => c.method === 'PUT').length, 1);
  const read = await client.callTool({ name: 'raw_canvas_request', arguments: { method: 'GET', path: '/users/self' } });
  assert.ok(!read.isError);
  assert.doesNotMatch(text(read), /DRY RUN/);
});

test('with writes off, raw_canvas_request refuses a write outright', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls, env: { CANVAS_ALLOW_WRITES: 'false' } });
  const r = await client.callTool({ name: 'raw_canvas_request', arguments: { method: 'POST', path: '/x', confirm: true } });
  assert.equal(r.isError, true);
  assert.deepEqual(calls, []);
});

test('no confirm-gated tool changes anything on the model\'s word alone', { timeout: 120000 }, async (t) => {
  const calls = [];
  const { client, built, dir } = await connect(t, { calls });
  const { tools } = await client.listTools();
  const gated = built.registry.filter((t) => t.confirm).map((t) => t.name);
  assert.ok(gated.length >= 37, `expected at least 37 gated tools, got ${gated.length}`);
  for (const name of ['upload_to_my_files', 'upload_submission_file', 'upload_comment_attachment', 'delete_planner_note', 'delete_bookmark', 'update_planner_note', 'update_calendar_event', 'rate_entry', 'export_course_archive', 'create_content_export', 'raw_canvas_request']) {
    assert.ok(gated.includes(name), `${name} should need confirmation`);
  }
  for (const t of tools.filter((x) => gated.includes(x.name))) {
    calls.length = 0;
    const extra = t.name === 'raw_canvas_request' ? { method: 'POST' } : {};
    await client.callTool({ name: t.name, arguments: { ...sampleArgs(t.inputSchema, dir), ...extra, confirm: true } });
    assert.deepEqual(calls.filter((c) => c.method !== 'GET'), [], `${t.name} must not write without a token`);
  }
});

test('harmless writes stay one step', async (t) => {
  const calls = [];
  const { client } = await connect(t, { calls });
  for (const [name, args] of [['mark_announcement_read', { course_id: '1', announcement_id: '2' }], ['star_conversation', { conversation_id: '1' }], ['add_favorite_course', { course_id: '1' }], ['create_planner_note', { title: 'Read chapter 3', todo_date: '2026-11-20' }]]) {
    calls.length = 0;
    const r = await client.callTool({ name, arguments: args });
    assert.doesNotMatch(text(r), /DRY RUN/, name);
    assert.ok(calls.some((c) => c.method !== 'GET'), `${name} runs straight away`);
  }
});

test('the endpoints this server needs are not caught by the blocks', async (t) => {
  const calls = [];
  const { built } = await connect(t, { calls });
  await built.canvas.get('/users/self/user_generated_tokens', null, { ttl: 0 });
  await built.canvas.get('/users/self/communication_channels', null, { ttl: 0 });
  await built.canvas.put('/users/self/communication_channels/9/notification_preference_categories/grading', {});
  await built.canvas.get('/courses/1/pages/week-1..2', null, { ttl: 0 });
  await built.canvas.get('/courses/1/files?search_term=a..b', null, { ttl: 0 });
  await built.canvas.get('/courses/1/pages/jwts', null, { ttl: 0 });
  await built.canvas.get('/courses/1/pages/tokens.json', null, { ttl: 0 });
  assert.equal(calls.length, 7);
});

// Only on GitHub's own computers: a person's real password store is never touched by a test.
test('the token is saved, read back and removed in the real password store', { skip: !process.env.GITHUB_ACTIONS || process.platform === 'linux' }, async () => {
  const { deleteStoredToken, readStoredToken, saveStoredToken } = await import('../../core/token-store.js');
  const where = { service: `canvas-lms-mcp-test-${process.pid}` };
  assert.equal(readStoredToken(where), '');
  saveStoredToken('1234~first', where);
  saveStoredToken('1234~second', where);
  assert.equal(readStoredToken(where), '1234~second');
  assert.equal(deleteStoredToken(where), true);
  assert.equal(readStoredToken(where), '');
});
