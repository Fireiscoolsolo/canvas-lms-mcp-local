// What a release still misses, and whether the app's update files name real files with the right checksums. The
// answers of npm, GitHub and the MCP Registry are made up here; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { feedProblems, releaseProblems } from '../scripts/release-status.mjs';

const SHA = 'a'.repeat(64);
const URL_ = 'https://github.com/Fireiscoolsolo/canvas-lms-mcp-local/releases/download/v1.4.0/App-Setup-1.0.0.exe';
const API = 'https://api.github.com/repos/Fireiscoolsolo/canvas-lms-mcp-local';
const answers = (list) => async (url) => {
  const body = list[url];
  return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body };
};
const release = (digest = `sha256:${SHA}`) => ({ [`${API}/releases/tags/v1.4.0`]: { assets: [{ name: 'App-Setup-1.0.0.exe', browser_download_url: URL_, digest }] } });

test('an update file passes only when every link exists with that checksum', async () => {
  const feed = { version: '1.0.0', url: URL_, sha256: SHA, platforms: { darwin: { version: '1.0.0', url: URL_, sha256: SHA, dmg: URL_, dmgSha256: SHA } } };
  assert.deepEqual(await feedProblems(feed, { fetchImpl: answers(release()) }), []);
  assert.match((await feedProblems({ ...feed, sha256: 'b'.repeat(64) }, { fetchImpl: answers(release()) }))[0], /App-Setup-1\.0\.0\.exe.*checksum/);
  assert.match((await feedProblems(feed, { fetchImpl: answers({ [`${API}/releases/tags/v1.4.0`]: { assets: [] } }) }))[0], /isn't attached to v1\.4\.0/);
  await assert.rejects(feedProblems(feed, { fetchImpl: answers({}) }), /GitHub answered 404/);
});

test('a release is finished when npm, the registry, the tag and the GitHub release all have the version', async () => {
  const project = { name: 'canvas-lms-mcp-local', server: 'io.github.Fireiscoolsolo/canvas-lms-mcp-local', repo: 'Fireiscoolsolo/canvas-lms-mcp-local', version: '1.4.0', extension: true };
  const all = {
    'https://registry.npmjs.org/canvas-lms-mcp-local/1.4.0': {},
    'https://registry.modelcontextprotocol.io/v0/servers/io.github.Fireiscoolsolo%2Fcanvas-lms-mcp-local/versions/1.4.0': {},
    [`${API}/git/ref/tags/v1.4.0`]: {},
    [`${API}/releases/tags/v1.4.0`]: { assets: [{ name: 'canvas-lms.mcpb' }] },
  };
  assert.deepEqual(await releaseProblems(project, { fetchImpl: answers(all) }), []);
  const missing = await releaseProblems(project, { fetchImpl: answers({ [`${API}/git/ref/tags/v1.4.0`]: {} }) });
  assert.deepEqual(missing, ['npm has no canvas-lms-mcp-local 1.4.0', 'the MCP Registry has no 1.4.0', 'there is no GitHub release v1.4.0']);
  const noFile = await releaseProblems(project, { fetchImpl: answers({ ...all, [`${API}/releases/tags/v1.4.0`]: { assets: [] } }) });
  assert.deepEqual(noFile, ['the GitHub release v1.4.0 has no canvas-lms.mcpb']);
});
