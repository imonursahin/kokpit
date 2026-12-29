<h1 align="center">Kokpit</h1>

<p align="center">
  A macOS desktop app for everything you do with <a href="https://claude.com/claude-code">Claude Code</a>.
</p>

<p align="center">
  <img src="build/icon.png" width="96" height="96" alt="Kokpit" />
</p>

Kokpit puts your Claude Code sessions, Jira tasks, pull requests and today's meetings in one window. See which session needs you, read what Claude did, answer it or start a new one, continue it on your phone, and edit your CLAUDE.md, skills, agents, commands, hooks, memory and MCP servers without opening a terminal. A menu bar panel shows the same state when the window is closed.

Built with Electron, React, TypeScript and the Claude Agent SDK. It uses your existing Claude Code login and settings.

![Kokpit overview](docs/screenshots/overview.png)

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Install](#install)
- [Development](#development)
- [Releasing](#releasing)
- [What it reads and writes](#what-it-reads-and-writes)

---

## Features

The sidebar has five places: **Overview**, **Sessions**, **Workstation** (Jira, pull requests, calendar), **Schedules** and **Context** (CLAUDE.md, memory, skills, agents, commands, hooks, MCP servers, plugins). Below them, running and unread sessions sit in one list, with your 5-hour plan limit, keep-awake, theme and Settings at the bottom.

### Overview
- Usage at a glance: sessions active today, today's and last 7 days' cost, a cost-per-day chart, and your plan limits with the time each one resets
- Recent and pinned sessions in two tabs

### Sessions
- Every Claude Code session on this Mac, read from your transcripts, filtered by state (needs you, running, error, done), Jira task and tag
- Grouped by date (pinned, today, yesterday, this week, earlier); search by title, repository or branch
- Archive a session from its row and find it again in the Archived view, or restore it
- Tags with colours to group sessions; pin sessions to the top and drag to reorder them
- Jira and pull request chips on each row; hover one to see the task status or the PR's checks and reviews
- Unread dot on sessions that changed since you last looked
- Keyboard first: arrows to move, Enter to open, Y to allow, G W to jump to the next waiting session

### Session detail and chat
- The conversation as the Claude Code CLI shows it: your messages and Claude's answers in the open, tools and thinking grouped in collapsible work blocks
- Approvals (plan approval included, with the plan in the card), questions, retries, errors and notes behave like the CLI
- Subagents, workflow runs and background jobs open live, and a dock lists the agents still running; read a background shell's log or stop a single job
- Skill and workflow calls stay visible when a work block is collapsed
- When a review gate stops a run with questions, a card lists each finding with its answers; one click puts the answer in the message box
- The header shows context use, time and cost. Past 80% context a **Compact now** button frees space. The More menu holds Continue on phone, Restart session and Delete
- One button sets model, effort and permission mode; slash commands and @ files autocomplete
- Quick replies: ready messages you drop into the message box from the button next to the paperclip, managed in Settings
- Each quick reply is also a `/kokpit:<name>` command (the title in lowercase with dashes, like `/kokpit:devam-et`), so you can send it where Kokpit's button is not shown, like Remote Control. A command or skill of yours with the same name wins
- Paste images, or drag a file into the message box to insert its path
- Messages sent while Claude works are queued; take one back before it runs, and Esc puts an unanswered message back in the box
- A banner tells you when the plan limit stops the session and when it resets
- Side panel with a terminal in the session's folder and the session's activity

### Diff viewer
- **Show diff** in the session header opens every change in a large window: the file list on the left, the diff on the right
- Changes come from Claude's edits, or from the folder's uncommitted changes when Claude edited through the shell
- **Full file** shows the whole file with the changes highlighted, like an editor; long lines wrap to the window
- **Open in VS Code** opens the file at the first change; ⌘-click a line to open it at that line
- Comment on a line or a file, then add the comments, with the lines around them, to your message to Claude
- Hide or include test files, and revert a file

### Quick prompt
- Press **⌥⌘K** in any app: pick an area of the screen, and a small box opens with the screenshot attached
- Write your message and send it to a new session (pick the repository) or to one you already have (search by title, repository or branch)
- Enter sends, ⌘Enter sends and opens the session in Kokpit, Esc closes; add more screenshots from the box
- Works while Kokpit runs, with its window closed too. Change the shortcut (up to three keys) or turn it off in Settings

### Continue on your phone
- One click hands a session to Claude Code's Remote Control, so you can pick it up in the Claude app on your phone
- A QR code and link to open it; a phone icon marks the session in every list
- "Bring back to Kokpit" returns the session here; Kokpit's message box stays locked while it is on the phone
- From the phone, ask a session that is already on Remote Control to move another one, for example one waiting for an approval: Kokpit stops it, opens it with Remote Control and tells it to continue, so the approval shows up in the Claude app

### Phone access
- Use Kokpit from your phone's browser: the session list with tags, then the same session screen as on the Mac, with the message box, images from the phone's photos or camera, quick replies, model, effort and mode, session tags, approvals and questions, the session's changes as a file list and diff, Restart session and new sessions
- Sessions stay in Kokpit while you use them from the phone, so the Mac and the phone show the same conversation live
- Off by default. Turn it on in Settings → Phone access and scan the code with your phone's camera. For a Home Screen app on iPhone, add the page to the Home Screen, open it and paste the link copied from the same settings screen
- Needs [Tailscale](https://tailscale.com/download) on the Mac and the phone, signed in to the same account. Kokpit listens only on the Mac's Tailscale address, never on your Wi-Fi or the internet
- Only paired phones can connect. New code in the same settings screen signs every paired phone out
- A paired phone can do what you can do in a session: start Claude in any folder, in any mode, and Claude can run commands on the Mac. Treat the code like a password
- Not on the phone: attaching files from the Mac, the side panel, commenting on or reverting changes, `!` shell commands, deleting sessions and the other Kokpit pages

### New session
- Pick a repository, an optional title and prompt, model, effort and mode, then start (⌘N, or + next to search)
- From a Jira task, Kokpit offers the task's existing sessions before starting a new one
- Leave the prompt empty to open the session and write the first message there

### Schedules
- Run a message in a repository on chosen days, every few hours, at an interval or once
- Continue in the same session on every run, or open a fresh one each time
- Look for new items first: a shell command (for example `gh search prs --review-requested=@me`) or a quick, read-only Claude check through your MCP servers lists what is there, and Claude gets only the items it has not seen, added to your message. An item that leaves the list and comes back, like a pull request whose author asks for review again, counts as new. With the same session on, the new items go to one session as one message; with it off, each item opens its own session and the schedule lists them all. A command check can run every 30 seconds, a Claude check every minute
- Scheduled sessions stay out of the session lists unless they need you; the Schedules icon counts new results, and Back from one of them returns to Schedules
- Pause, run now, see recent runs and the last check; deleting a schedule deletes the sessions it opened
- Runs while Kokpit is open and the Mac is awake; a missed run starts once when Kokpit opens again

### Workstation
- **Jira**: your tasks in the active sprint, grouped by status, with linked sessions and pull requests; start a session for a task or copy its link
- **Pull requests**: your open pull requests and the ones waiting for your review, with CI checks (latest run per check) and reviews; copy a PR's link from its row
- **Calendar**: today's meetings or the whole week from Google Calendar. The meeting in progress is marked, the next one shows the minutes left, and Join opens Google Meet, Zoom or Teams
- The sidebar shows a live meeting, the minutes to the next one and the number of reviews waiting for you

### Context
- **CLAUDE.md**: edit the global and per-repo instructions
- **Memory**: browse and clean up Claude's memory files (⇧⌘M)
- **Skills, agents, commands**: create, edit, upload and delete them, with frontmatter fields and a Markdown preview
- **Skill folders**: see and create the files inside a skill, such as `references/*.md`
- **Commands with arguments**: declare one or more arguments; Kokpit fills in `$ARGUMENTS` or `$0`, `$1`…
- **Hooks**: see and edit the hooks Claude Code runs
- **MCP servers**: global and per-project servers in one list; add one with a form (command, URL, environment variables, headers) or as JSON, or import the servers you set up in Claude Desktop
- **Plugins**: installed plugins with their settings, a Discover tab to install new ones, and the marketplaces they come from

### Menu bar
- Plan usage and the number of sessions waiting, right in the menu bar; the icon turns orange when a session waits and blue when one finished unread
- The meeting in progress or the next one within the hour, with the minutes left; the icon turns green when a meeting is on or about to start
- A panel with waiting, running and unread sessions and today's meetings; click a meeting to join it

### Notifications
- macOS notifications when a session needs you, finishes or stops with an error
- When CI fails on your pull request, someone requests changes, or someone asks for your review
- Before a meeting starts, and when a new Kokpit version is out
- Each event can be turned on or off; click a notification to jump to that session, PR or meeting

### Settings
- **Connections**: GitHub, Jira and Google Calendar accounts, and how often GitHub is checked
- **Quick replies** and **Quick prompt** shortcut
- **Backup**: export every setting, the theme and your quick replies to a JSON file, and import it on another Mac. Connections stay out of the file; values that do not fit the new Mac are skipped and listed
- Defaults for new sessions, notifications, where sessions are read from, phone access, Doctor and About

### Everywhere
- Search across sessions, skills, agents and rules (⌘K)
- Doctor: checks Claude Code, your login, Remote Control, git, node, python and connections, from the header or Settings
- Keep-awake toggle so your Mac doesn't sleep during long runs
- Right-click menu with copy, paste and link actions
- Light, dark or system theme
- Update check with the notes of every release you skipped, and the update run in a terminal inside the app

---

## Screenshots

**Overview**: usage, plan limits and recent sessions.

![Overview](docs/screenshots/overview.png)

The same screen in dark mode.

![Overview, dark](docs/screenshots/overview-dark.png)

**Sessions**: every Claude Code session, filtered by state, Jira task and tag.

![Sessions](docs/screenshots/sessions.png)

**Session detail**: the conversation and work blocks.

![Session detail](docs/screenshots/session.png)

**Changes**: the session's diff, file by file. Click a line to leave a note for Claude, or pick files to add to your message.

![Changes](docs/screenshots/diff.png)

**Continue on your phone**: the session runs through Remote Control and Kokpit shows where it is.

![Continue on your phone](docs/screenshots/phone.png)

**New session**: repository, title, prompt, model and effort.

![New session](docs/screenshots/new-session.png)

**Search** across sessions, skills, agents and rules.

![Search](docs/screenshots/search.png)

**Quick prompt**: a global shortcut picks an area of the screen from any app and opens a box with it attached. Send it with a message to a new session or one you already have, pinned sessions first.

<p align="center">
  <img src="docs/screenshots/quick-prompt.png" width="760" alt="Quick prompt" />
</p>

**Jira tasks** in the active sprint, with linked sessions and pull requests.

![Jira tasks](docs/screenshots/jira.png)

**Pull requests** with CI checks and reviews.

![Pull requests](docs/screenshots/pull-requests.png)

**Calendar**: today's meetings from Google Calendar, with the one in progress marked.

![Calendar](docs/screenshots/calendar.png)

The whole week.

![Calendar, this week](docs/screenshots/calendar-week.png)

**Schedules**: messages that run on their own, with the last check and the next run.

![Schedules](docs/screenshots/schedules.png)

A schedule that checks for review requests every minute and sends the new pull requests to Claude.

![Edit a schedule](docs/screenshots/schedule-edit.png)

**CLAUDE.md**: global and per-repo instructions.

![CLAUDE.md](docs/screenshots/claude-md.png)

**Skills**, with the files inside a skill folder.

![Skills](docs/screenshots/skills.png)

**Agents**

![Agents](docs/screenshots/agents.png)

**Commands**, with arguments.

![Commands](docs/screenshots/commands.png)

**Hooks**

![Hooks](docs/screenshots/hooks.png)

**Memory**

![Memory](docs/screenshots/memory.png)

**MCP servers**

![MCP servers](docs/screenshots/mcp.png)

**Plugins**: installed plugins with their state and updates.

![Plugins](docs/screenshots/plugins.png)

Discover plugins from your marketplaces.

![Discover plugins](docs/screenshots/plugins-discover.png)

**Connections**: GitHub, Jira and Google Calendar accounts, and how often GitHub is checked.

![Connections](docs/screenshots/connections.png)

**Menu bar panel**: plan usage, waiting, running and unread sessions, and today's meetings.

<p align="center">
  <img src="docs/screenshots/menu-bar.png" width="380" alt="Menu bar panel" />
</p>

**Settings**

| | |
|---|---|
| General ![General](docs/screenshots/settings-general.png) | Claude ![Claude](docs/screenshots/settings-claude.png) |
| Notifications ![Notifications](docs/screenshots/settings-notifications.png) | Phone access ![Phone access](docs/screenshots/settings-phone.png) |
| Sessions ![Sessions](docs/screenshots/settings-sessions.png) | Doctor ![Doctor](docs/screenshots/settings-doctor.png) |
| Quick replies ![Quick replies](docs/screenshots/settings-quick-replies.png) | Quick prompt ![Quick prompt](docs/screenshots/settings-quick-prompt.png) |
| About ![About](docs/screenshots/settings-about.png) | |

All screenshots use demo data.

---

## Install

### Homebrew (recommended)

```bash
brew update
brew install --cask imonursahin/tap/kokpit
```

Opens with no extra steps. The cask clears the quarantine flag on install.

To update later, use **Settings → About → Check for updates**, or run:

```bash
brew upgrade --cask kokpit
```

### Manual

Download the latest release from the [Releases](https://github.com/imonursahin/kokpit/releases) page and drag **Kokpit** into Applications. The app is unsigned, so the first launch needs **right-click → Open**, then confirm.

If macOS says **"Kokpit is damaged and can't be opened"**, Gatekeeper has quarantined the unsigned download. The app is fine. Clear the flag once, then open it:

```bash
xattr -cr /Applications/Kokpit.app
```

### Build from source

```bash
git clone https://github.com/imonursahin/kokpit.git && cd kokpit
npm install
npm run dist
```

This writes `dist/mac-arm64/Kokpit.app`, ad-hoc signed for this Mac. Drag it into Applications.

### Requirements

- macOS on Apple Silicon (arm64)
- A Claude Code login on this Mac. Claude Code ships inside the app; Settings → Claude can point Kokpit at another `claude` binary.
- To build from source: Node 20+ (arm64 build)

---

## Development

```bash
npm install      # install deps and set the dev app name
npm run dev      # start the app with hot reload
npm test         # unit tests (vitest)
npm run typecheck
npm run build    # build into out/
npm run dist     # build the .dmg and .zip into dist/
```

No API keys are needed to build or run. Jira, GitHub and Google Calendar are connected from the Connections page.

---

## Releasing

Releases are automatic. Every push to `main` that changes more than the README or `docs/` starts the [Release workflow](.github/workflows/release.yml). It takes the latest release, bumps the patch version (0.1.0 → 0.1.1), tests and builds the app, publishes the `.dmg` and `.zip` as a GitHub Release, and updates the cask in [imonursahin/homebrew-tap](https://github.com/imonursahin/homebrew-tap). The version in `package.json` is not used for this and does not need to be changed.

For a minor or major version, run the workflow from the Actions tab and enter the version, e.g. `0.2.0`.

Installed apps check for a new version 10 seconds after launch and every 4 hours, show a notification, and update through Homebrew in one click.

The workflow needs one repository secret, `TAP_DEPLOY_KEY`: a deploy key with write access to the tap.

---

## What it reads and writes

- **Sessions**: `~/.claude/projects/**/*.jsonl`, read only. An index is cached in the app's data folder.
- **Skills, agents, commands, hooks, CLAUDE.md**: `~/.claude/` and the `.claude/` folder and `CLAUDE.md` of every repo your sessions worked in. Saving writes the file.
- **Kokpit's own assistant**: `~/Kokpit` (its CLAUDE.md, skills, agents and memory).
- **Jira, GitHub and Google Calendar tokens**: encrypted with the macOS Keychain in the app's data folder. They never leave this Mac. Google Calendar is read only.
- **Continue on your phone**: runs `claude --resume <session> --remote-control` in the session's folder. The session then goes through Claude Code's Remote Control, the same as starting it from a terminal.
- **Moving a session to the phone from another session**: Kokpit listens on a socket in its data folder (`control/kokpit.sock`) that only your user account can open. A session calls it with `curl` and the session id. Other user accounts on the Mac cannot reach it; a program running as you can, the same way it could run `claude` itself.
- **Plan usage**: read from your Claude Code login through the Claude Agent SDK.
- **Diff viewer**: runs `git diff` in the session's repository, read only. Revert and Open in VS Code only touch the file you pick, and only inside that repository.
- **Quick prompt**: the screenshot is taken with macOS `screencapture` into a temporary file that is deleted right after. macOS asks for Screen Recording permission the first time.
- **Phone access**: when it is on, an HTTP server listens on port 47821 of the Mac's Tailscale address only. The pairing token is stored in `mobile-token` in the app's data folder (readable only by you) and travels in the QR link's `#` part, which browsers never send to a server. Every API call needs it. The phone reaches only session actions (no terminal, settings or file picker), but those include starting Claude in any folder and mode, so the token is as powerful as your Mac account. Tailscale encrypts the traffic between your devices.
- **Settings backup**: Export writes a JSON file where you choose. Import reads the file you pick and changes only Kokpit's settings, theme and quick replies.
