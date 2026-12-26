// What a release still misses, read from public addresses without signing in: npm, the MCP Registry, the tag and the
// GitHub release of both editions, and whether every link in the app's update files works and has that checksum.
//   node scripts/release-status.mjs          everything; exits with 1 when something is missing
//   node scripts/release-status.mjs --feed   only this folder's update files, before they go live (CI runs this)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FEEDS = ['latest.json', 'latest-beta.json'];
const SITE = 'https://fireiscoolsolo.github.io/canvas-lms-mcp-local/setup-app/';

/** The answer as JSON, or null when there is nothing at that address. */
async function get(url, fetchImpl) {
  const headers = url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(20000) });
  if (res.ok) return res.json();
  if (res.status === 404) return null;
  throw new Error(`${new URL(url).hostname} answered ${res.status}`);
}

/** Links in one update file that don't exist, or whose file has another checksum. */
export async function feedProblems(feed, { fetchImpl = fetch } = {}) {
  const files = [feed, ...Object.values(feed.platforms || {})].flatMap((e) => [[e.url, e.sha256], [e.dmg, e.dmgSha256]]).filter(([url]) => url);
  const problems = new Set();
  for (const [url, sha] of new Map(files.map((f) => [f.join(), f])).values()) {
    const [, repo, tag, name] = url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\/([^/]+)\/([^/]+)$/) || [];
    if (!name) { problems.add(`${url} isn't a file on a GitHub release`); continue; }
    const release = await get(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, fetchImpl);
    if (!release) throw new Error(`GitHub answered 404 for the release ${tag} of ${repo}`);
    const asset = release.assets.find((a) => a.name === name);
    if (!asset) problems.add(`${name} isn't attached to ${tag}`);
    else if (asset.digest !== `sha256:${sha}`) problems.add(`${name} has another checksum than the update file says`);
  }
  return [...problems];
}

/** Where one edition's version is still missing. */
export async function releaseProblems({ name, server, repo, version, extension }, { fetchImpl = fetch } = {}) {
  const api = `https://api.github.com/repos/${repo}`;
  const [npm, registry, tag, release] = await Promise.all([
    get(`https://registry.npmjs.org/${name}/${version}`, fetchImpl),
    get(`https://registry.modelcontextprotocol.io/v0/servers/${encodeURIComponent(server)}/versions/${version}`, fetchImpl),
    get(`${api}/git/ref/tags/v${version}`, fetchImpl),
    get(`${api}/releases/tags/v${version}`, fetchImpl),
  ]);
  return [
    !npm && `npm has no ${name} ${version}`,
    !registry && `the MCP Registry has no ${version}`,
    !tag && `there is no tag v${version}`,
    !release && `there is no GitHub release v${version}`,
    release && extension && !release.assets.some((a) => a.name === 'canvas-lms.mcpb') && `the GitHub release v${version} has no canvas-lms.mcpb`,
  ].filter(Boolean);
}

async function main() {
  const checks = [];
  const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.argv.includes('--feed')) {
    for (const f of FEEDS) checks.push([`docs/setup-app/${f}`, () => feedProblems(json(path.join(ROOT, 'docs', 'setup-app', f)))]);
  } else {
    for (const dir of [ROOT, path.join(ROOT, '..', 'canvas-lms-mcp-server')]) {
      if (!fs.existsSync(path.join(dir, 'server.json'))) continue;
      const pkg = json(path.join(dir, 'package.json'));
      const project = { name: pkg.name, version: pkg.version, server: json(path.join(dir, 'server.json')).name, repo: pkg.repository.url.match(/github\.com\/(.+)\.git$/)[1], extension: fs.existsSync(path.join(dir, 'mcpb')) };
      checks.push([`${pkg.name} ${pkg.version}`, () => releaseProblems(project)]);
    }
    for (const f of FEEDS) checks.push([`the live ${f}`, async () => feedProblems(await get(SITE + f, fetch))]);
  }
  let bad = 0;
  for (const [what, run] of checks) {
    const problems = await run().catch((e) => [`couldn't be checked: ${e.message}`]);
    bad += problems.length;
    console.log(`${problems.length ? 'MISSING' : 'ok     '} ${what}${problems.map((p) => `\n          ${p}`).join('')}`);
  }
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
