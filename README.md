<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://fireiscoolsolo.github.io/canvas-lms-mcp-local/logo-dark.png">
  <img src="https://fireiscoolsolo.github.io/canvas-lms-mcp-local/logo.png" width="128" alt="Canvas LMS MCP: Local Edition logo">
</picture>

# Canvas LMS MCP: Local Edition

**Use Canvas from your AI assistant on your own computer. No tunnel, no passwords, no background service.**

242 tools · One-command setup · Nothing exposed to the internet

[![npm](https://img.shields.io/npm/v/canvas-lms-mcp-local?logo=npm&color=CB3837)](https://www.npmjs.com/package/canvas-lms-mcp-local)
[![Tests](https://github.com/Fireiscoolsolo/canvas-lms-mcp-local/actions/workflows/test.yml/badge.svg)](https://github.com/Fireiscoolsolo/canvas-lms-mcp-local/actions/workflows/test.yml)
[![Glama score](https://glama.ai/mcp/servers/Fireiscoolsolo/canvas-lms-mcp-local/badges/score.svg)](https://glama.ai/mcp/servers/Fireiscoolsolo/canvas-lms-mcp-local)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Website](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/) · [Quick start](#quick-start) · [Configuration](#configuration) · [Tools](#tools) · [Troubleshooting](#troubleshooting) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

</div>

> [!TIP]
> **Want it on your phone, on the web, or across several computers?** Go to the **[Remote Edition →](https://github.com/Fireiscoolsolo/canvas-lms-mcp-server)** ([website](https://fireiscoolsolo.github.io/canvas-lms-mcp-server/)). It has the same 242 tools, served over a password-protected tunnel with a status page, phone alerts and automatic failover between computers.

> [!IMPORTANT]
> **Check this first.** In Canvas, open **Account → Settings** and look for **+ New Access Token**. No button? Then your school has turned it off for students, and this won't work for you.

> [!TIP]
> **Only use Claude Desktop?** The free [one-click extension](#2-add-it-to-your-ai-app) is the quickest way: no Node.js and no terminal.
>
> **Skip the terminal.** The free **[Canvas MCP Installer Assistant](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/app/)** sets this up in Claude Desktop, the ChatGPT desktop app and other AI apps with pictures and a check after every step, or does every step for you. For Windows, and for Mac as a beta. **[Download for Windows](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/download/?os=windows)** · **[Download for Mac](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/download/?os=mac)**

<p align="center"><img src="https://fireiscoolsolo.github.io/canvas-lms-mcp-local/demo.svg" width="760" alt="Example chat: asking what score is needed on the final and what's due this week (sample data)"></p>

---

## Local or Remote?

| | **Local** (this repo) | [**Remote**](https://github.com/Fireiscoolsolo/canvas-lms-mcp-server) |
|---|---|---|
| Works with | Claude Desktop, the ChatGPT desktop app, Claude Code, Cursor, VS Code and other MCP clients **on this computer** | Any MCP client that supports remote servers, **on any device** |
| When it runs | Only while your AI app is open, because the app starts it | In the background, while one of your computers is on and online |
| You need | Node.js and a Canvas token | Node.js, a Canvas token, an ngrok or Cloudflare account and a password |
| Internet exposure | **None**: no port is opened | Public HTTPS address, password-protected |
| Multiple computers | Install it separately on each one | Built-in automatic failover between computers |
| Setup time | About 5 minutes | About 20 minutes, plus about 10 per extra computer |

**New to this? Start with Local.** Add Remote later if you miss it on your phone.

## Highlights

- **Your day and week**: `daily_briefing`, `get_week_ahead`, `semester_snapshot`, cross-course missing work in one call
- **Planner**: add your own to-do notes, check items off your Canvas To Do list, export deadlines to Google, Apple or Outlook calendars
- **Study plans**: `study_plan` spreads study time before each deadline around your calendar; `schedule_study_plan` puts it on your Canvas calendar
- **Grade intelligence**: `final_grade_scenarios` (what you need for each letter, with group weights), `what_if_grade`, `grade_impact_ranking`, `calculate_gpa`
- **Assignments**: `assignment_brief` gives the instructions, rubric, linked files and what the syllabus says about late work in one call
- **Submissions, discussions and inbox**: submit, post and message, with a preview first. Apps that can ask you directly always do; in others, the AI is told to ask you
- **Content**: read lecture PDFs, Word docs and slides with `read_course_file`, plus pages, modules, captions and full course export
- **Prompts and attachments**: one-click prompts like *Daily briefing*, *Start this assignment* and *Am I on track to pass?*, and attach a syllabus or assignment to a chat

## How it works

```
 Your AI app (MCP client)      ──stdio──►  node index.js  ──HTTPS──►  your school's Canvas API
        (starts the server)              (242 tools, runs only
                                          while your app is open)
```

No web server, no ports, nothing to keep running. Your AI app starts the server when it opens and stops it when it closes.

## Quick start

> [!NOTE]
> **Rather click than type?** Download the **[Canvas MCP Installer Assistant](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/download/)** for Windows or Mac. It walks you through these steps with pictures and checks each one as you go, for both the Local and Remote editions. [See screenshots](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/app/).
>
> Windows may show "Windows protected your PC" because the app isn't code-signed yet. Click **More info**, then **Run anyway**. The Mac version is a beta and isn't signed by Apple yet: the first time you open it, click **Done**, then **Open Anyway** in **System Settings → Privacy & Security**.

**You need:** a Canvas account that lets you make a token, and for every way but the Claude extension, [Node.js 22 or newer](https://nodejs.org).

### 1. Create a Canvas access token
In Canvas, go to **Account → Settings → Approved Integrations → + New Access Token**. Canvas only shows the token once, so copy it right away. Canvas makes student tokens stop working after about a month and emails you a week before. Then make a new one and run `npx canvas-lms-mcp-local token`: it puts the new token in every app that has Canvas.

### 2. Add it to your AI app

<details open>
<summary><b>Easiest: the one-click extension for Claude Desktop</b></summary>

1. Download **[canvas-lms.mcpb](https://github.com/Fireiscoolsolo/canvas-lms-mcp-local/releases/latest/download/canvas-lms.mcpb)**.
2. Open it. If nothing happens, in Claude go to **Settings → Desktop app**, click **Manage** next to Extensions, then **Advanced settings → Install Extension…** and pick the file. In older versions it's **Settings → Extensions**.
3. Click **Install**, then enter your school's Canvas address and your token when Claude asks.

It's free, and you don't need Node.js or a terminal.
</details>

<details open>
<summary><b>Any app: one command (Windows, macOS and Linux)</b></summary>

```bash
npx canvas-lms-mcp-local setup
```

Type the whole name, with `-local` at the end: `canvas-lms-mcp` without it is somebody else's project.

It asks for your school's Canvas address and your token, checks they work, then adds Canvas to the apps you pick: **Claude Desktop, the ChatGPT desktop app, Claude Code, Cursor (now Grok Build), VS Code, Devin Desktop (Windsurf), LM Studio, Google Antigravity, GitHub Copilot CLI, Zed and Gemini CLI**. For another app that uses an `mcpServers` file, add `--file <path>`. Your old settings are backed up first. It can also keep the token in Windows Credential Manager, the macOS Keychain or the Linux keyring instead of in each app's settings file.

Afterwards, fully quit and reopen your app (the command tells you how for each one).
</details>

<details>
<summary><b>Desktop apps, by hand</b></summary>

1. Open your app's MCP config file. It's usually under **Settings → Developer** or **Settings → MCP servers**, and most apps use an `mcpServers` JSON block. `npx canvas-lms-mcp-local print-config <app>` prints the exact snippet for each app.
2. Add this `canvas` entry with your token and school address (also in [`mcp_config.example.json`](mcp_config.example.json)):

   ```json
   {
     "mcpServers": {
       "canvas": {
         "command": "npx",
         "args": ["-y", "canvas-lms-mcp-local@latest"],
         "env": {
           "CANVAS_API_TOKEN": "your_token_here",
           "CANVAS_BASE_URL": "https://yourschool.instructure.com"
         }
       }
     }
   }
   ```

   **On a Mac**, an app opened from the Dock may not find `npx`. Open Terminal and run `which npx`. Use what it prints as `"command"` (for example `"/opt/homebrew/bin/npx"`), and add `"PATH": "/opt/homebrew/bin:/usr/bin:/bin"` inside `"env"`, with the folder from `which npx` first. `setup` and `print-config` do this for you.

3. **Fully quit the app**: on Windows, right-click the tray icon and choose **Quit**; on macOS, press ⌘Q. Then reopen it. Closing the window isn't enough.
</details>

<details>
<summary><b>ChatGPT desktop app, by hand</b></summary>

1. Open **Settings → Plugins**, go to the **MCPs** tab, then click **Add → Add MCP server**.
2. Choose **STDIO** and fill in the form. On Windows, each argument goes in its own box:

   | Field | Value |
   |---|---|
   | Name | `canvas` |
   | Command to launch | `cmd` |
   | Arguments | `/c`, `npx`, `-y`, `canvas-lms-mcp-local@latest` |
   | Environment variables | `CANVAS_API_TOKEN` = your token<br>`CANVAS_BASE_URL` = `https://yourschool.instructure.com` |

3. Click **Save**, then start a **new chat**. Chats that were already open don't pick up new tools. If a normal chat doesn't show Canvas, try a **Codex** chat in the same app.
</details>

<details>
<summary><b>Command-line clients</b></summary>

Register this command as a **stdio** MCP server named `canvas`, with `CANVAS_API_TOKEN` and `CANVAS_BASE_URL` set in its environment:

```bash
npx -y canvas-lms-mcp-local@latest
```

For Claude Code, `npx canvas-lms-mcp-local setup --apps claude-code` does it for you. Then check your client's MCP status to confirm it's connected.
</details>

<details>
<summary><b>Two schools, or two accounts</b></summary>

Give the second one a short name of its own:

```bash
npx canvas-lms-mcp-local setup --name college
```

Your apps then have `canvas` and `canvas-college` next to each other, each with its own token. Say which school you mean when you ask. The second one starts with the `core` tools, because two full sets are more than most apps handle well. `token` and `remove` take the same `--name`.
</details>

<details>
<summary><b>Docker, without Node.js</b></summary>

```bash
docker build -t canvas-lms-mcp-local https://github.com/Fireiscoolsolo/canvas-lms-mcp-local.git
```

Then use this entry in your AI app:

```json
{
  "mcpServers": {
    "canvas": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "CANVAS_API_TOKEN", "-e", "CANVAS_BASE_URL", "-v", "canvas-files:/data", "canvas-lms-mcp-local"],
      "env": {
        "CANVAS_API_TOKEN": "your_token_here",
        "CANVAS_BASE_URL": "https://yourschool.instructure.com"
      }
    }
  }
}
```

To get downloaded files in a folder you can open, put its path in place of `canvas-files`. Your computer's password store and `setup` don't work from inside a container.
</details>

### 3. Try it
Ask your assistant: **"What's due this week?"** If it can't find Canvas, ask it to **run test_connection**. That checks your identity, courses, planner, inbox and missing submissions, and reports any features your school has disabled.

Then try: *"Give me my daily briefing"*, *"What do I need on the rest of Biology to get a B?"*, *"Plan my study time for the next two weeks"* or *"Explain the Lab 4 assignment and its rubric."*

If something isn't working, run **`npx canvas-lms-mcp-local doctor`**. It checks Node, each app's settings and your token, starts the server the way your app does, and says how to fix what it finds. `doctor --report` prints the same without your name, school or token, so you can paste it in a question.

To take Canvas out again, see [Uninstall](#uninstall).

<details>
<summary><b>Prefer running from source?</b></summary>

```bash
git clone https://github.com/Fireiscoolsolo/canvas-lms-mcp-local.git
cd canvas-lms-mcp-local
npm install
```

Copy `.env.example` to `.env` **in the same folder as `index.js`**, fill in your token and school address, then point your config at the file instead of npx:

```json
{ "mcpServers": { "canvas": { "command": "node", "args": ["C:/Users/YOUR-NAME/Documents/canvas-lms-mcp-local/index.js"] } } }
```

Forward slashes work on Windows. On macOS, the path looks like `/Users/you/canvas-lms-mcp-local/index.js`. On Windows, make sure the file is named `.env`, not `.env.txt`. To check, turn on *View → File name extensions* in File Explorer.

The tools live in `core/`, which is shared with the Remote Edition: change them here, then run `npm run sync-core` to copy them across. `npm test` runs every tool against a fake Canvas, so no token is needed.
</details>

## Configuration

Put settings in the `env` block of your config, as in step 2. If you run from source, you can use `.env` next to `index.js` instead.

| Variable | Required | Default | Description |
|---|:-:|---|---|
| `CANVAS_API_TOKEN` | Yes* | — | Your Canvas personal access token |
| `CANVAS_API_TOKEN_FILE` | | — | *Or* the path of a file that holds only the token |
| `CANVAS_TOKEN_STORE` | | — | *Or* `keychain`: read the token from Windows Credential Manager, the macOS Keychain or the Linux keyring (`setup` saves it there) |
| `CANVAS_BASE_URL` | Yes | — | e.g. `https://yourschool.instructure.com` |
| `CANVAS_ALLOW_WRITES` | | `true` | `personal` = only changes nobody else sees, such as planner notes and marking as read. `false` (or `0`, `no`, `off`) = nothing in Canvas can change. A value it can't read counts as `false`, and tools say so |
| `CANVAS_PROFILE` | | `full` | Which tools to turn on, by name or number: see [Tool profiles](#tool-profiles). A value it can't read counts as `core`, and tools say what to fix |
| `CANVAS_TOOLS` | | all | Only these tool groups or tools, e.g. `grades,planner,whoami` (for apps that struggle with many tools) |
| `CANVAS_DISABLE_TOOLS` | | — | Leave out these tool groups or tools, e.g. `inbox,groups` |
| `CANVAS_CACHE_TTL` | | `60` | Response cache time in seconds |
| `CANVAS_TIMEZONE` | | system | IANA time zone for dates |
| `CANVAS_DOWNLOAD_DIR` | | `Downloads/Canvas` in your home folder | Where download tools save files. They can't save anywhere outside it |
| `CANVAS_MAX_RESPONSE_CHARS` | | `100000` | Longest answer before it is trimmed |
| `CANVAS_CHANGE_LOG` | | `on` | `off` stops keeping the list of what the server changed in Canvas (`get_change_log`). It keeps IDs only, never what you wrote |
| `CANVAS_STATE_DIR` | | your settings folder | Where the server keeps the list of changes and when "what's new" was last checked |
| `CANVAS_IP_FAMILY` | | both | `4` or `6` uses only that kind of address. Worth trying if new connections time out |

\* One of `CANVAS_API_TOKEN`, `CANVAS_API_TOKEN_FILE` or `CANVAS_TOKEN_STORE`.

### Tool profiles

Some AI apps can only handle so many tools, and small local models do better with fewer. A profile turns on just the tools for one kind of work. Put its name or number in the `env` block, such as `"CANVAS_PROFILE": "study"` or `"CANVAS_PROFILE": "3"`, then restart your AI app. `setup --profile study` does it for you.

<!-- profiles:start -->
| Number | Name | What it's for | Tools |
|:-:|---|---|:-:|
| 1 | `essentials` | The daily basics: what's due, your grades, announcements, your calendar and reading an assignment. Nothing here changes Canvas. Best for small local models. | 25 |
| 2 | `core` | A bit of everything, including turning in work and sending messages. | 51 |
| 3 | `study` | Planning your week and studying: planner, calendar, study plans, course files and pages. | 40 |
| 4 | `grades` | Grades and feedback: scores, what-if, what you need on the final, rubrics and comments. | 32 |
| 5 | `readonly` | Everything that only looks. Nothing in Canvas can change. | 177 |
| 6 | `full` | Every tool. The default. | 242 |
<!-- profiles:end -->

- Not set means `full`: every tool, as before.
- `CANVAS_TOOLS` and `CANVAS_DISABLE_TOOLS` narrow any profile further. They never add a tool the profile leaves out.
- `essentials` and `readonly` never change anything in Canvas, even with `CANVAS_ALLOW_WRITES=true`. `CANVAS_ALLOW_WRITES=false` turns changes off in every profile.
- Ask your AI app "which Canvas tools are switched off?": `search_tools` and `get_server_config` show the profile and how to switch.
- Names other than `full` and `core` need version 1.4.0 or newer. An older version can't read them, so its tools stop and say what to fix. If a new name doesn't work, restart your AI app: `npx` then gets the newest version.

**Change which tools are on, app by app.** Use the name of the set you want in place of `study`, then restart the app.

- **Claude Desktop, Cursor, VS Code, Devin Desktop (Windsurf), LM Studio and most others:** add `"CANVAS_PROFILE": "study"` inside `"env"` in the `canvas` entry.
- **ChatGPT desktop app:** add `CANVAS_PROFILE = "study"` under `[mcp_servers.canvas.env]` in `config.toml`, or in the app: **Settings → Plugins → MCPs**, edit **canvas**, **+ Add environment variable**.
- **Claude Code:** `npx canvas-lms-mcp-local setup --apps claude-code --profile study`.
- **Claude Desktop extension:** in Claude, **Settings → Desktop app → Manage** next to Extensions (**Settings → Extensions** in older versions), then **Canvas MCP** (**Canvas LMS** in older versions) **→ Which tools to turn on**.
- **Remote server:** `CANVAS_PROFILE=study` in `.env`, then `canvas-lms-mcp-remote restart`. Or `canvas-lms-mcp-remote profile study`.

**Which profile for which app.** These limits were checked in November 2026 and can change.

| AI app | Limit on tools | Suggested profile |
|---|---|---|
| VS Code with Copilot | 128 in one chat request ([VS Code docs](https://code.visualstudio.com/docs/agents/run/tools)) | `core` |
| Devin Desktop (Windsurf) | 100 in total, as its docs have long said ([docs](https://docs.devin.ai/desktop/cascade/mcp)) | `core` |
| Cursor | Older docs said only the first 40 reach the agent ([forum](https://forum.cursor.com/t/tools-limited-to-40-total/67976)) | `essentials` |
| LM Studio | No number, but small local models run out of room with many tools ([LM Studio docs](https://lmstudio.ai/docs/app/mcp)) | `essentials` |
| Claude Code | No fixed limit: tool search loads tools only when needed ([docs](https://code.claude.com/docs/en/mcp)) | `full` |
| Claude Desktop, ChatGPT app, Gemini CLI | No documented limit | `full` |

## Tools

| Group | Count | Highlights |
|---|:-:|---|
| Identity | 28 | `list_recent_history`, `check_token_expiry`, notification preferences, custom-data storage |
| Courses | 17 | `course_contacts` (teachers, TAs, office hours), permissions, nicknames |
| Assignments | 13 | `assignment_brief`, `list_missing_submissions`, `get_late_policy` |
| Submissions | 18 | `recent_feedback`, text, URL, file and annotation submission, comments, rubric assessments |
| Grades | 15 | `final_grade_scenarios`, `what_if_grade`, `compute_needed_score`, `grade_impact_ranking`, `calculate_gpa` |
| Quizzes | 12 | read-only: dates, attempts, reviews |
| Discussions | 21 | `get_full_topic_view`, replies, school-wide announcements, mark announcements read |
| Inbox | 14 | messaging, `find_recipients`, threads |
| Calendar | 11 | events, office-hours booking |
| Content | 36 | `read_module`, `next_module_items`, files, pages, modules, captions, `read_course_file` for PDF, Office, OpenDocument, e-books, notebooks and captions, course export |
| Groups | 11 | group workspaces |
| Rubrics | 11 | peer reviews |
| Search | 3 | `smart_search` with keyword fallback |
| Planner | 12 | `daily_briefing`, planner notes, `mark_planner_item_done`, `study_plan`, `export_deadlines_ics`, calendar feed |
| Planning | 15 | `list_open_work`, `find_exams`, `get_week_ahead`, `semester_snapshot`, `study_priority_ranking`, `semester_wrap_up`, `export_all_courses` |
| Meta | 5 | `get_change_log`, `raw_canvas_request` for any endpoint not listed above |

Long lists come one page at a time (`limit` and `page`), dates read like "Fri, Nov 7, 11:59 PM (in 2 days)", and Canvas errors are explained with the fix. In your token's last week, answers carry a heads-up so the assistant can remind you to renew it.

How the grade tools count, and when to trust Canvas instead: [how grades are calculated](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/grades/).

### Students, teachers and parents

Everything is made for a student's own account.

- **Teachers and TAs** can connect too, but the tools show their own account and don't grade. Canvas usually gives only teachers an answer to these: `get_course_pace`, `get_late_policy`, `get_quiz_ip_filters`, `get_rubric`, `get_submission_summary`, `list_blackout_dates`, `list_group_categories`, `list_rubrics`.
- **Parents and mentors** (observer accounts) can list their students with `list_my_observees`. The other tools look at the parent's own account, so they show no grades or missing work.

### Prompts and attachments

The server also adds these to your AI app's menus. They don't count as tools.

- **Prompts**: *Daily briefing*, *Plan my week*, *Plan my study blocks*, *What did I miss?*, *Start this assignment*, *Prep me for an exam*, *How are my grades?*, *Am I on track to pass?*, *Catch me up on a course*, *Draft an email to my professor*, *Semester wrap-up*, *Quiz me*, *Check my draft*, *Weekly review*, *What does my feedback say?*, *When are my exams?*, *Make flashcards*, *Summarize a lecture*, *Help me reply in a discussion*, *I'm behind. Where do I start?*, *Start of term*, *Plan our group project*, *Do a peer review*, *Weekly summary for a parent*, *Draw my dashboard*, *Remember it for good* and *Bring my grade back up*. Each one tells the assistant which tools to use, and course names autocomplete. A prompt shows up when the [tool profile](#tool-profiles) has the tools it can't do without, and leaves out the steps that need others.
- **Attachments**: attach a course syllabus, an assignment due in the next 14 days, or a page, file or announcement from the last weeks to a chat the same way you'd attach a file.

Apps that support MCP prompts and resources, such as Claude Desktop, show them in the **+** menu.

## Security

- **Nothing is exposed:** the server doesn't listen on any port. Only the app that started it can talk to it, through a private pipe.
- **Confirmation gate:** tools that send, submit, post, upload or delete need confirmation. Apps that can ask you directly always do, and nothing the AI sends can skip that. Other apps get a preview and a one-time token that only works for that exact request, for 5 minutes. The token can't prove you agreed, so keep your AI app's own "ask before running" setting on for these tools.
- **Prompt-injection fencing:** text other people wrote (posts, messages, comments, rubric notes) is wrapped in `<<<CANVAS_CONTENT>>>` markers, with a code that is new at every start, and labelled as untrusted.
- **Your token stays private:** every request is checked, so it can only go to your school's Canvas. It's never written to logs, and can live in your system's password store instead of a config file.
- **Your AI app sees what you ask about:** your grades, assignments and messages go to the company behind your AI app, such as Anthropic or OpenAI. Your token doesn't. The [privacy page](https://fireiscoolsolo.github.io/canvas-lms-mcp-local/privacy/) lists who gets what.
- **Safe downloads:** files only go in your download folder, never replace another file, and have their names cleaned.
- **Private files stay private:** uploads refuse files with a Canvas token in them, `.env` files, keys, sign-in files, and the folders where browsers and AI apps keep their data.
- **No quiz-taking:** quiz attempt endpoints are deliberately not included, and writes to them are refused for every tool, however the address is written.

> **Never commit** `.env`. It's already listed in `.gitignore`. See [SECURITY.md](SECURITY.md).

## Responsible use

This is a study and organization tool. It helps you see deadlines, understand your grades and plan your week. It never takes quizzes, and submitting, posting, messaging, uploading and deleting show a preview first.

- **AI can be wrong.** Check grades and deadlines in Canvas before you rely on them.
- It's for college students, 18 and over: Claude is for adults only, and ChatGPT needs a parent's OK if you're under 18.
- Instructure, the company behind Canvas, hasn't approved this project, and has [its own rules for tools that use Canvas](https://www.instructure.com/policies/canvas-api-policy).
- Follow your school's academic integrity and acceptable-use policies. Some schools restrict personal API tokens or third-party tools.
- Want to be sure nothing in Canvas changes? Set `CANVAS_ALLOW_WRITES=false` for read-only mode. Downloads still work, into your download folder.

## Troubleshooting

Start with **`npx canvas-lms-mcp-local doctor`**: it checks everything below and says what to fix.

| Symptom | Fix |
|---|---|
| Canvas tools don't appear in your app | Check that the config is valid JSON, then **fully quit** and reopen the app. `setup` writes it for you |
| `spawn npx ENOENT` / "npx" not found | Install [Node.js](https://nodejs.org), then restart the app. On a Mac, run `npx canvas-lms-mcp-local setup` again: it writes the full path to `npx` and a `PATH` the app can use. If it still fails, use the full path as `command`, e.g. `"C:/Program Files/nodejs/npx.cmd"` on Windows or the output of `which npx` on a Mac, or use the Claude Desktop extension, which needs no Node.js |
| The first start is slow | `npx` downloads the package the first time. Later starts are fast |
| "CANVAS_API_TOKEN is not set" | Add it to the `env` block of the `canvas` entry in your config, or run `setup`. If you run from source, check that `.env` sits next to `index.js` and isn't named `.env.txt` |
| "Your Canvas token was rejected" | Your token expired. Create a new one (step 1) and run `npx canvas-lms-mcp-local token` |
| Your app struggles with so many tools | Pick a smaller [tool profile](#tool-profiles), e.g. `CANVAS_PROFILE=essentials` (or `1`). `CANVAS_TOOLS` narrows it further, e.g. `grades,planner,assignments` |
| "macOS didn't let this server open…" | macOS asks before an app may open Desktop, Documents or Downloads. Open **System Settings → Privacy & Security → Files and Folders**, find your AI app and turn that folder on, or set `CANVAS_DOWNLOAD_DIR` to another folder |
| Reading works but uploads or new connections time out | `doctor`'s Network section times DNS and tests every connection. The server works around a slow DNS lookup by itself, so if a connection still fails, look for a VPN, proxy or firewall |
| "The security certificate that came back isn't the real one" | Your school's network or an antivirus program inspects traffic. On Node.js 22.19 or newer the server trusts what Windows or macOS trusts, so update Node.js first. If it still fails, use another network, such as your phone's |
| Your network needs a proxy | On Node.js 24 or newer, add `"NODE_USE_ENV_PROXY": "1"` and `"HTTPS_PROXY": "http://address:port"` to the `env` block |
| Changes to the code don't take effect | Restart your AI app, because tool lists are loaded when it connects |
| Where are the logs? | `doctor` shows the last things that failed. Claude Desktop keeps the full log in `%APPDATA%\Claude\logs\mcp-server-canvas.log` on Windows and `~/Library/Logs/Claude/mcp-server-canvas.log` on a Mac. Every line from this server starts with `[canvas-mcp]` |

**Known limits:** a student token can't reach admin endpoints, gradebook history, course analytics or quiz statistics. `smart_search` uses a Canvas beta feature that many schools don't have, and searches by keyword there.

## Uninstall

```bash
npx canvas-lms-mcp-local remove
```

It takes Canvas out of every app, and your token out of the backups and your computer's password store. Your other settings stay. Then delete the token in Canvas too: **Account → Settings → Approved Integrations**.

By hand: delete the `canvas` entry from your AI app's settings, and the files named `….backup-…` next to them, because those can hold your token. For the Claude extension, remove it in **Settings → Desktop app → Extensions**. The list of changes stays in `%APPDATA%\canvas-lms-mcp` on Windows, `~/Library/Application Support/canvas-lms-mcp` on a Mac and `~/.config/canvas-lms-mcp` on Linux.

## License

[MIT](LICENSE). Not affiliated with Instructure, Anthropic or OpenAI. Canvas is a trademark of Instructure, Inc.
