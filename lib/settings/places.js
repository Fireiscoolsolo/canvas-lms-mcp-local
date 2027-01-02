// The AI apps that can run the Local server: where each keeps its settings, and how the Canvas entry looks in there.
// Everything that depends on the computer is passed in, so tests never look at real settings by accident.
import fs from 'node:fs';
import path from 'node:path';

export const PACKAGE = 'canvas-lms-mcp-local';
/** What the Canvas entry is called in an app's settings. */
export const NAME = 'canvas';
// @latest makes npx use npm's copy, never one that a project folder brought along (it would get the Canvas token).
// --fetch-retries=0 lets it start its saved copy within seconds when there is no internet, instead of a minute.
export const NPX_ARGS = ['-y', '--fetch-retries=0', `${PACKAGE}@latest`];

/**
 * label   what people call the app
 * key     what holds the servers in its settings file
 * toml    the file is TOML, not JSON
 * strict  the app can't read comments in its JSON, so a file with comments counts as broken
 * extra   what its entry needs besides the command. ChatGPT asks before every tool that isn't read-only, gives the first
 *         start time to download the server, and waits ten minutes for uploads and exports instead of one.
 */
export const APPS = {
  claude: { label: 'Claude Desktop', key: 'mcpServers', strict: true },
  chatgpt: { label: 'ChatGPT desktop app', key: 'mcp_servers', toml: true, extra: { startup_timeout_sec: 120, tool_timeout_sec: 600, default_tools_approval_mode: 'writes' } },
  cursor: { label: 'Cursor', key: 'mcpServers' },
  vscode: { label: 'VS Code (Copilot)', key: 'servers', extra: { type: 'stdio' } },
  windsurf: { label: 'Devin Desktop (was Windsurf)', key: 'mcpServers' },
  lmstudio: { label: 'LM Studio', key: 'mcpServers' },
  antigravity: { label: 'Google Antigravity', key: 'mcpServers' },
  copilot: { label: 'GitHub Copilot CLI', key: 'mcpServers', extra: { type: 'stdio', tools: ['*'] } },
  zed: { label: 'Zed', key: 'context_servers' },
  gemini: { label: 'Gemini CLI (paid API key only)', key: 'mcpServers' },
  'claude-code': { label: 'Claude Code', key: 'mcpServers', extra: { type: 'stdio' } },
};

/** Where programs keep their settings on this system: AppData on Windows, Library on a Mac, .config on Linux. */
function settingsRoot({ env, platform, home }) {
  if (platform === 'win32') return env.APPDATA || path.join(home, 'AppData', 'Roaming');
  return platform === 'darwin' ? path.posix.join(home, 'Library', 'Application Support') : env.XDG_CONFIG_HOME || path.posix.join(home, '.config');
}

/** The settings file of every app except Claude Desktop, by app. The variables are the ones with which an app can be told to use another folder. */
export function settingsFiles({ env, platform, home }) {
  const p = platform === 'win32' ? path : path.posix;
  const root = settingsRoot({ env, platform, home });
  // Programs from Linux keep to .config on a Mac too.
  const config = platform === 'darwin' ? p.join(home, '.config') : root;
  // Windsurf became Devin Desktop, which still reads the old file. Only without that one does its own folder count.
  const windsurf = p.join(home, '.codeium', 'windsurf');
  const devin = p.join(platform === 'win32' ? root : p.join(home, '.config'), 'devin');
  return {
    chatgpt: p.join(env.CODEX_HOME || p.join(home, '.codex'), 'config.toml'),
    cursor: p.join(home, '.cursor', 'mcp.json'),
    vscode: p.join(root, 'Code', 'User', 'mcp.json'),
    windsurf: p.join(fs.existsSync(windsurf) ? windsurf : devin, 'mcp_config.json'),
    lmstudio: p.join(home, '.lmstudio', 'mcp.json'),
    antigravity: p.join(home, '.gemini', 'config', 'mcp_config.json'),
    copilot: p.join(env.COPILOT_HOME || p.join(home, '.copilot'), 'mcp-config.json'),
    zed: p.join(config, platform === 'win32' ? 'Zed' : 'zed', 'settings.json'),
    gemini: p.join(home, '.gemini', 'settings.json'),
    'claude-code': p.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json'),
  };
}

export const CLAUDE_FILE = 'claude_desktop_config.json';

/**
 * Every folder Claude Desktop may keep its settings in, the usual one first: { kind, dir }. On Windows the version from
 * the Microsoft Store has its own copy inside its package folder. Without APPDATA and without `home` there is no usual one there.
 */
export function claudeFolders({ env, platform, home }) {
  if (platform !== 'win32') return [{ kind: 'standard', dir: path.posix.join(settingsRoot({ env, platform, home }), 'Claude') }];
  const roaming = env.APPDATA || (home && path.join(home, 'AppData', 'Roaming'));
  const packages = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Packages') : null;
  let names = [];
  try { names = packages ? fs.readdirSync(packages) : []; } catch { /* no Packages folder */ }
  return [
    ...(roaming ? [{ kind: 'standard', dir: path.join(roaming, 'Claude') }] : []),
    ...names.filter((n) => /^Claude_/i.test(n)).map((n) => ({ kind: 'store', dir: path.join(packages, n, 'LocalCache', 'Roaming', 'Claude') })),
  ];
}

/**
 * The Local server entry for one app. `npx` is its full path when that is known. On Windows, Claude Desktop runs it as it
 * is and the other apps through cmd; a plain name there would run an npx.cmd that the open project folder brought along.
 * On a Mac and Linux an app opened from the Dock or a menu has a short PATH, so the entry also gives `nodeDir`, the
 * folder Node is in, and then it starts whatever PATH the app was opened with.
 */
export function buildEntry(id, env, { platform, npx, nodeDir = npx && path.posix.isAbsolute(npx) ? path.posix.dirname(npx) : null }) {
  const extra = APPS[id].extra || {};
  if (platform !== 'win32') return { ...extra, command: npx || 'npx', args: NPX_ARGS, env: nodeDir ? { ...env, PATH: `${nodeDir}:/usr/bin:/bin:/usr/sbin:/sbin` } : env };
  if (id === 'claude') return { ...extra, command: npx || 'npx', args: NPX_ARGS, env };
  return { ...extra, command: 'cmd', args: ['/c', npx || 'npx', ...NPX_ARGS], env };
}

/**
 * The names of our entries in an app's servers, canvas first. `setup --name college` calls a second school
 * canvas-college. Anything else that starts with canvas belongs to somebody else.
 */
export function canvasNames(servers) {
  return Object.entries(servers && typeof servers === 'object' ? servers : {})
    .filter(([name, entry]) => entry && (name === NAME || (name.startsWith(`${NAME}-`) && /canvas-lms-mcp-local|CANVAS_ACCOUNT/.test(JSON.stringify(entry)))))
    .map(([name]) => name).sort((a, b) => (b === NAME) - (a === NAME));
}
