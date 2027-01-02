# Changelog

All notable changes to `canvas-lms-mcp-local`. The tools are shared with the Remote Edition
([canvas-lms-mcp-remote](https://github.com/Fireiscoolsolo/canvas-lms-mcp-server)), so most tool changes appear in both changelogs.

## Unreleased

### New
- **Two new tools:** `list_open_work` (everything you still owe, in every course) and `read_module` (a whole module in one go). `list_eportfolios` and `get_eportfolio_pages` are gone, because Canvas ended ePortfolios on December 30, 2026, so there are still 242 in all.
- **Courses by name.** "Biology" or "BIO 101" works wherever a tool asks for a course.
- **More to read.** Scans and photos come through as pictures. Notebooks, spreadsheets, RTF, OpenDocument and e-books are read, captions become a transcript with times, and Word and PowerPoint keep their tables, notes, equations and slide order.
- **Twelve new prompts**, among them exams, flashcards, summarizing a lecture, catching up when you're behind, start of term, group projects, peer reviews and bringing a grade back up.
- **Grades and planning.** Several pretend scores at once, GPA with earlier terms and your school's own points, and study plans that make time for missing work and replace the blocks they made before.
- **Hand in several files at once,** with files already in Canvas, and get a receipt back.
- **Pages, files and announcements** can be attached from your AI app's attach menu.
- **Keep a finished course.** `download_all_course_files` with `include_coursework` also saves your own work, scores and comments as one readable page.
- `CANVAS_ALLOW_WRITES=personal` allows only the changes nobody else sees.
- **Two schools side by side.** `setup --name college` adds a second Canvas next to the first. `token`, `remove` and `print-config` take `--name` too.
- **New commands.** `token` replaces only the token, everywhere Canvas is set up. `remove` takes Canvas out of every app and out of the backups. `doctor --report` makes a report you can paste in public.
- **`setup` knows more apps and cases:** GitHub Copilot, Zed and Antigravity, a second copy of Claude Desktop, tokens in files, and settings with comments, which keep them and their layout.
- Devin Desktop, which used to be Windsurf, is found in its new folder.
- A `Dockerfile`, for people who prefer that.
- **Node.js 22 is now the oldest version this is made for,** because older ones get no security fixes any more. The server still starts on those and says so once.

### Fixed
- **Grades the way Canvas counts them:** group weights, dropped scores, extra credit, excused work and pass/fail courses.
- **Dates in your own time zone.** Today ends at 11:59 PM, also when the clocks change. Work that is excused, graded or checked off isn't planned or counted, and announcements aren't "due".
- **A clear note when Canvas refuses something.** A part that couldn't be read is named and its number left out, and a refused token is an error, never "nothing due".
- "What's new" reads on until your last check, and says when it had to stop.
- An assignment you attach shows letter grades, and says when your teacher asked you to redo it.
- Teacher text keeps its question numbers, powers, code and lists. Files in any alphabet are read.
- Search finds words in any order and the words students use, covers the syllabus and modules, and says what it couldn't read.
- A group discussion post goes to your own group, and the note to your teacher arrives where Canvas shows it.
- A file you handed in is saved under its own name, not as "download".
- Group pages and discussions work like a course's, and files are found when a course hides its Files page or a folder above them.
- Several courses are read side by side, a file is downloaded once, and the tool list is about a tenth shorter.
- Every app starts the newest version from npm, never a copy a project folder brought along, and starts offline too.
- The server ends when the app closes. A read Canvas never answers doesn't hold up the others, and neither does a broken or very long web page, table or text file. A small spreadsheet that would fill the memory is refused with a clear note.
- `setup`, `token` and `remove` change only the Canvas part of an app's settings. Everything else keeps its layout.

### Security
- **Text other people wrote is marked for the AI in every answer,** also in previews, after a change and in `raw_canvas_request`. The markers carry a code that is new at every start.
- **The question before a change shows everything:** the whole message, every person, the group and the course. A question that fails, times out or is answered after Stop sends nothing. If the file or the due date changed while it was open, it asks again.
- Work Canvas wouldn't count is refused before anything is uploaded.
- The token never shows up in an error, on the screen when you paste it into `setup` or `token`, or on a command line: `setup` writes Claude Code's settings itself, with a backup. Files that hold a Canvas token or other sign-ins are never uploaded, whatever they are called.
- On a shared Mac or Linux computer, only you can read what the server remembers between runs.
- No tool can reach the Canvas addresses that hand out sign-ins or tokens, or the codes parents use to follow your grades.
- A file on another computer in the network isn't opened: copy it to this computer first. A home folder your school keeps on its server still works.
- Ticking off a module item asks first, because the teacher can see it.
- `cross-spawn` and `hono` are updated.
- ChatGPT asks before every tool that isn't read-only.
- Only the newest backup of a settings file can hold your token, and none does once it is in the password store or you used `remove`. The same goes for backups the setup app made.
- The Claude extension comes with GitHub's signed proof of where it was built.

## 1.4.0

### New
- **Tool profiles.** Pick which tools your AI app sees with `CANVAS_PROFILE`, by name or number: 1 `essentials` (24 tools), 2 `core` (49, as before), 3 `study` (38), 4 `grades` (31), 5 `readonly` (177) or 6 `full` (all 242, still the default). `essentials` and `readonly` never change anything in Canvas, even with `CANVAS_ALLOW_WRITES=true`. `CANVAS_TOOLS` and `CANVAS_DISABLE_TOOLS` still narrow any profile. A value the server can't read still means `core`, and every tool says what to fix.
- **Your AI knows which profile is on.** `search_tools` lists matching tools the profile left out and how to turn them on, `get_server_config` lists every profile with its tool count, and a prompt only shows up when every tool it uses is on.
- **Five new tools, 242 in all:** `recent_feedback` (grades and teacher comments from the last few days, across courses), `next_module_items` (what's next in each course's modules and what's locked), `find_exams` (upcoming exams, midterms and finals, with why each was picked), `list_recent_history` (the Canvas pages you opened lately) and `get_change_log` (what the server changed in Canvas).
- **A record of what changed.** Every change the server makes in Canvas is noted in `changes.jsonl` in its settings folder: when, which tool, the course and item IDs, and how you confirmed it. Never message text or anything Canvas sent back. `CANVAS_CHANGE_LOG=off` turns it off.
- **Four new prompts:** *Quiz me*, *Check my draft*, *Weekly review* and *What does my feedback say?*
- `setup --profile` and `print-config --profile`. When `setup` asks questions, it suggests a profile for each app. `doctor` shows each app's profile and warns when VS Code or Windsurf is set to more tools than it can use.
- The Claude Desktop extension has a "Which tools to turn on" setting.

### Fixed
- **Works when an app on a Mac starts it.** An AI app opened from the Dock has a short `PATH`, so `setup` now writes the full path to `npx` and a `PATH` that includes Node. Setups on Windows are unchanged.
- When macOS blocks Desktop, Documents or Downloads, tools say how to allow it in System Settings instead of "File not found".
- The README and website give the right count for each tool group, and a test keeps them right.
- A changelog sentence that a text replace had broken.

### Security
- On macOS and Linux, AI app settings that hold your token, and their backups, are readable only by you.
- Uploads refuse the change log, and the folders where Cursor, Windsurf, ngrok, Brave, Arc and Safari keep their data on a Mac.
- A token with a quote, backslash or line break is refused before it's saved to the macOS Keychain.

### Upgrade
Profile names other than `full` and `core` need this version. `npx` can keep running an old saved copy, so use **Auto update** in the Installer Assistant, or see "Tool profiles" in the README.

## 1.3.0

### Security
- **A file name can't disguise what it is.** Downloads drop invisible and right-to-left characters, which could make `notes.exe` look like `notes.pdf`, and never use a name Windows keeps for devices, such as `CONIN$` or `COM¹`. A long name is shortened without losing its extension.
- **Files can't be bigger than they look.** A Word or PowerPoint file is read only up to 64 MB of text inside, so a small crafted file that expands to gigabytes is refused instead of taking the server down, even when it lies about its size. `read_course_file` stops at 25 MB as the file arrives, whatever Canvas says its size is. Downloads are now written to disk as they arrive instead of being held in memory, up to 4 GB, and a failed one leaves nothing half-written.
- **The token is never sent unencrypted.** A school address written with `http://` is now used with `https://`, and the log says so. Only a Canvas running on the same computer keeps `http://`.
- **Your Canvas token only goes to Canvas.** Every request now passes one check, so no tool can send the token to another address, whether that address came from the model, a next-page link, a file record or an upload. Files stored on another host are fetched without it. `download_submission_attachment` only takes addresses on your Canvas. If your school uses a second address for Canvas, use that one in `CANVAS_BASE_URL`.
- **The quiz block can't be spelled around.** It now runs on the final address, for every tool and every write method.
- **Requests stay inside the Canvas API.** A path can't climb out of `/api/v1`, and endpoints that hand out sign-in links or tokens, or add a contact method to your account, are refused.
- **An ID can only be an ID.** A value with `/`, `\`, `?`, `#` or `%` in it is refused, so it can't turn a harmless tool into a request to a different endpoint. Canvas's own forms such as `self` and `sis_course_id:BIO-101` still work.
- **Settings that restrict the server can't fail open.** `CANVAS_ALLOW_WRITES` now understands `false`, `0`, `no` and `off` in any case, and `CANVAS_PROFILE` ignores stray spaces. A value it can't read now means the safe choice, and every Canvas tool says what to fix instead of carrying on with everything switched on.
- A name in `CANVAS_TOOLS` or `CANVAS_DISABLE_TOOLS` that matches nothing is now reported in the log and in `get_server_config`.
- **Downloads stay in your download folder.** `dest_dir` can only be `CANVAS_DOWNLOAD_DIR` or a folder inside it, even through links. To save somewhere else, change `CANVAS_DOWNLOAD_DIR`.
- **A download never replaces a file.** A different file with the same name is saved as `name (1).pdf`, and the same file isn't saved twice.
- **Private files are never uploaded.** Uploads refuse `.env` files, keys, sign-in files, this server's settings folder, and the folders that browsers and AI apps keep their data in. Schoolwork still uploads from any other folder.
- **Confirmation can't be skipped.** When your AI app can ask you, it now always does: `confirm=true` no longer gets around the question. Apps that can't ask get a preview with a one-time token, tied to that tool and those exact details, for 5 minutes. A submission, delete or upload is refused if the assignment, item or file changed after the preview. The token stops stale or swapped requests. It doesn't prove a person said yes, so your AI app's own approval step still matters.
- **More actions ask first:** `upload_to_my_files`, `upload_submission_file`, `upload_comment_attachment`, `delete_planner_note`, `delete_bookmark`, `update_planner_note`, `update_calendar_event`, `rate_entry`, `create_content_export`, `export_course_archive`, and every write through `raw_canvas_request`.
- **Fences around other people's text are harder to break.** A fake end marker is now caught in any case, with invisible characters, in full-width or look-alike brackets, or with two brackets instead of three. Text that only starts like a fence is fenced like anything else. Every tool that passes Canvas text straight through now fences the longer fields (descriptions, bodies, messages, captions, rubric and outcome text, quiz items, planner notes) wherever they appear, and text sent to Canvas is refused if it carries any spelling of a marker.

### Fixed
- **The activity stream fits in one answer.** On a real Canvas one page of it was about 200,000 characters, twice the size of an answer, because items about a grade carry the whole assignment, course and student record. The activity stream tools now keep what says what happened: the title, message, score, grade, comments, link and dates.
- **Long lists say when they were cut short.** When a tool reads as many items as it allows and Canvas has more, the answer now starts with a heads-up, instead of silently treating the first ones as everything. A structured answer is also kept within the size limit: its longest list keeps as many items as fit, and the answer says so.
- **A tool the app stops waiting for stops asking Canvas.** When your AI app cancels a call or the connection drops, a tool that only reads stops before its next Canvas request instead of running to the end. Anything that changes Canvas always finishes, so a submission never stops half way. A read that runs for 20 minutes is stopped and says so.

### Releases
- **A publish from GitHub checks itself first.** Every file that names the version has to agree, the changelog needs a section for it, and the shared tools have to match the other edition. The actions it uses are pinned to exact versions, and the MCP Registry publisher is a fixed release checked against its published checksum. Every test run now also fails if the shared tools differ between the two editions.
- The number of tools written in the README, the website and the package listings is now checked against what the server registers, so it can't drift again.

## 1.2.1

### Fixed
- **A slow DNS lookup no longer breaks new connections.** On some computers the system's lookup takes longer than the 10 seconds Node allows for a new connection, every time. If it hasn't answered within a second, the server now asks the DNS server directly too and uses the first answer.
- **A lost connection no longer fails a submission or upload.** When a connection never opened, nothing reached Canvas, so every request is now tried again, not only reads. Requests that may have reached Canvas are still never repeated, so nothing is submitted twice.
- **Uploads and downloads retry.** The upload slot request, the storage upload and file downloads now retry lost connections. The storage upload also has a time limit now.
- **Errors say what failed.** Upload errors name the step, the host and the error code, and the school-address hint only appears for the school's own address. Signed upload addresses are never shown.
- **Tool failures are logged**, with the time, tool, step, host and error code, so they can be traced afterwards. The token and signed addresses are left out.
- A missing file's error names the computer running the server. If a submission fails after its upload, the error says to check `get_my_submission` first.

### New
- `doctor` has a **Network** section: how long DNS takes, and whether a new secure connection opens to each of the school's addresses.
- `CANVAS_IP_FAMILY=4` (or `6`) uses only that kind of address.

## 1.2.0

### New tools (237 in total, up from 211)
- **Planner:** `list_planner_items`, `list_planner_notes`, `create_planner_note`, `update_planner_note`, `delete_planner_note`,
  `mark_planner_item_done` and `dismiss_planner_item`, which check items off your Canvas To Do list.
- **Calendars:** `get_calendar_feed_url` (subscribe in Google, Apple or Outlook) and `export_deadlines_ics` (an .ics file of deadlines with reminders).
- **Daily briefing:** `daily_briefing`: today's classes, what's due today and tomorrow, missing work, new grades, unread announcements and messages.
- **Study plans:** `study_plan` proposes study blocks before each deadline around your calendar; `schedule_study_plan` adds them to your Canvas calendar or planner.
- **Assignments and grades:** `assignment_brief` (instructions, rubric, late policy, linked files and status in one call) and
  `final_grade_scenarios` (projected final grade and the average you need for each letter, with group weights and the course's own cutoffs).
- **Courses:** `course_contacts` (teachers and TAs, office hours from the syllabus, sign-up slots).
- **End of term:** `semester_wrap_up` and `export_all_courses`.
- **Canvas features:** `list_global_announcements`, `dismiss_global_announcement`, `mark_announcement_read`, `mark_all_announcements_read`,
  `list_notification_categories`, `update_notification_preference`, `list_eportfolios`, `get_eportfolio_pages` and `submit_annotation_assignment`.
- `list_announcements` can show only unread ones.
- `diff_since_last_check` remembers when you last asked, so "what's new?" works without a date.

### Better answers
- Canvas pages, assignment instructions and announcements come back as clean text that keeps headings, links, lists and tables.
- Dates read like "Fri, Nov 7, 11:59 PM (in 2 days)" in your time zone.
- Long lists come one page at a time (`limit` and `page`) and say when there is more; very long answers are trimmed with a note.
- Canvas errors are explained in plain English with the fix, for example an expired token versus a feature your school turned off.
- In the token's last week, answers carry a heads-up so the assistant can tell you before Canvas stops working.
- The client slows down as Canvas's rate limit runs low, retries safely (writes are never sent twice), and gives up after 60 seconds instead of hanging.

### Works better with AI apps
- Apps that support it ask you directly before anything is posted, submitted or sent. Others still get the dry run, then `confirm=true`.
- Long tools (bulk downloads, course exports, the semester snapshot, searching every course) report progress.
- `get_all_grades`, `list_upcoming_assignments` and `daily_briefing` return structured data as well as text.
- Downloaded files come back as links the app can open.
- Tool hints were reviewed for every tool (read-only, destructive, repeatable).
- Six new prompts: Daily briefing, Plan my study blocks, Start this assignment, Am I on track to pass?, Draft an email to my professor, and Semester wrap-up.
- `CANVAS_TOOLS` and `CANVAS_DISABLE_TOOLS` pick which tool groups or tools are served, for apps that struggle with many tools.

### Setup
- **One-click Claude Desktop extension** (`canvas-lms.mcpb` on the releases page): open it, then enter your school address and token.
- **`npx canvas-lms-mcp-local setup`** sets Canvas up in Claude Desktop, the ChatGPT desktop app, Claude Code, Cursor, VS Code, Windsurf,
  Gemini CLI and LM Studio, on Windows, macOS and Linux. Old settings are backed up first.
- **`npx canvas-lms-mcp-local doctor`** checks Node, each app's settings and the token, and says how to fix problems.
- **`npx canvas-lms-mcp-local print-config <app>`** prints a snippet to paste.
- The token can live in Windows Credential Manager, the macOS Keychain or the Linux keyring (`CANVAS_TOKEN_STORE=keychain`),
  or in a file (`CANVAS_API_TOKEN_FILE`), instead of in each app's settings.
- `--version` and `--help`.
- Downloads now go to Downloads/Canvas in your home folder instead of inside npx's cache.
- The PDF and Office readers load the first time a file needs them, so the server starts as quickly as before (about 0.2 s) despite 26 more tools.

### Safety
- File names from Canvas are cleaned before saving, so a file can never be written outside the download folder.
- Submission comments, rubric comments, profile bios and inbox previews are fenced as text other people wrote.
- Tokens and other secrets are removed from log lines.

### For maintainers
- The tools live in `core/`, shared with the Remote Edition through `npm run sync-core`.
- Tests run every tool against a fake Canvas, with no token needed, on Windows and Linux with Node 18 to 24, plus a dependency audit.
- `.github/workflows/publish.yml` can publish to npm with provenance and to the MCP Registry from GitHub Actions.

## 1.1.3
- README: setting up the ChatGPT desktop app.

## 1.1.2
- README links the Remote Edition website.

## 1.1.1
- Points Windows users to the free setup app; website link in the MCP Registry entry.

## 1.1.0
- Read course files (PDF, Word, PowerPoint, text), GPA calculator, prompts and attachable Canvas items.

## 1.0.0 to 1.0.3
- First releases: 211 student tools over stdio.
