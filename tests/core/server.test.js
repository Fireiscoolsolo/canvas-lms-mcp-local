// Starts the server the way an MCP client does (stdio) and checks it lists every tool with clean protocol output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './fake-canvas.js';

test('server starts over stdio and lists all tools', { timeout: 30000 }, async (t) => {
  const { rpc, init, noise } = await start(t, { CANVAS_API_TOKEN: 'test-token', CANVAS_BASE_URL: 'https://example.invalid' });
  assert.equal(init.result.serverInfo.name, 'canvas-lms');
  const { tools } = (await rpc('tools/list', {})).result;
  assert.ok(tools.length > 100, `only ${tools.length} tools`); // tool-count.test.js checks the exact number
  assert.deepEqual(noise, [], 'stdout must carry only protocol messages');
  for (const tool of tools) {
    assert.ok(tool.title, `${tool.name} has a title`);
    for (const [k, v] of Object.entries(tool.inputSchema.properties || {})) assert.ok(v.description, `${tool.name}.${k} has a description`);
  }
});

test('offline tools work before a token is set', { timeout: 30000 }, async (t) => {
  const { rpc } = await start(t, { CANVAS_API_TOKEN: '', CANVAS_BASE_URL: '' });
  for (const name of ['get_server_config', 'search_tools', 'get_rate_limit_status']) {
    const r = await rpc('tools/call', { name, arguments: {} });
    assert.ok(!r.result.isError, `${name} should not need a token`);
  }
  const online = await rpc('tools/call', { name: 'whoami', arguments: {} });
  assert.ok(online.result.isError, 'Canvas tools still require a token');
});

test('server offers prompts and attachable Canvas items', { timeout: 60000 }, async (t) => {
  const { rpc, init } = await start(t, { CANVAS_API_TOKEN: '', CANVAS_BASE_URL: '' });
  assert.ok(init.result.capabilities.prompts, 'prompts capability');
  assert.ok(init.result.capabilities.resources, 'resources capability');
  const prompts = await rpc('prompts/list', {});
  assert.deepEqual(prompts.result.prompts.map((p) => p.name).sort(), ['catch_up_on_course', 'check_my_draft', 'daily_briefing', 'dashboard', 'email_professor', 'exam_prep', 'feedback_review', 'grade_check', 'grade_recovery', 'group_project', 'help_me_reply', 'make_flashcards', 'on_track_to_pass', 'peer_review', 'plan_my_week', 'plan_study_blocks', 'quiz_me', 'remember_it', 'semester_wrap_up', 'start_assignment', 'start_of_term', 'summarize_lecture', 'summary_for_parent', 'weekly_review', 'what_did_i_miss', 'when_are_my_exams', 'where_do_i_start']);
  for (const p of prompts.result.prompts) assert.ok(p.title && p.description, `${p.name} has a title and description`);

  const exam = await rpc('prompts/get', { name: 'exam_prep', arguments: { course: 'Biology 101', exam: 'Midterm 2' } });
  const text = exam.result.messages[0].content.text;
  assert.match(text, /"Midterm 2" in Biology 101/);
  assert.match(text, /read_course_file/);

  const templates = await rpc('resources/templates/list', {});
  assert.deepEqual(templates.result.resourceTemplates.map((t) => t.uriTemplate).sort(), ['canvas://courses/{course_id}/announcements/{topic_id}', 'canvas://courses/{course_id}/assignments/{assignment_id}', 'canvas://courses/{course_id}/files/{file_id}', 'canvas://courses/{course_id}/pages/{page_url}', 'canvas://courses/{course_id}/syllabus']);
  const listed = await rpc('resources/list', {});
  assert.deepEqual(listed.result.resources, [], 'nothing to list before a token is set');
});
