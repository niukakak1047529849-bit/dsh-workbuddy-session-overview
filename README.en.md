# Session Overview

[中文说明](README.md)

A DeepSeek Harness (DSH) bundle that adds a **Session Overview** entry to the sidebar. It merges sessions from multiple local AI assistants into one read-only list with colored source badges, multi-select source filters, a grouped-by-source / mixed-timeline view switch, keyword search, sorting, pagination, refresh, copy-ID / copy workspace path and open-folder actions.

![Two local session sources merged into one badge-labeled sidebar list](docs/preview.png)

Supported sources: **DSH, WorkBuddy, Qwen Work, Doubao, Kimi and Codex**. DSH, WorkBuddy and Codex local sessions appear immediately. Cloud conversation-list caches from Doubao, Kimi and Qwen Work are hidden until you explicitly sign in with the official client/web page and confirm **Account authorization** (top-right button), and can be revoked at any time. See [ROADMAP.md](ROADMAP.md) for what comes next.

## Install

From DSH **Plugins → Add plugin**, install `dsh-workbuddy-session-overview`, or run:

```sh
dsh plugin --profile <profile> add dsh-workbuddy-session-overview
```

Requires DSH `^0.4.0-rc.1` and Node `>=22.19.0` (for `node:sqlite`). No third-party runtime dependencies, no install scripts.

## Usage

Click **Session Overview** in the left sidebar. The page loads on demand and offers:

- Total / shown (rows currently rendered on this page) / per-source count chips with colored dots
- Source tabs are multi-select: All / DSH / WorkBuddy / Qwen / Doubao / Kimi / Codex; pick any combination of sources (click All to show every source again); search across title, preview, directory, status, model and ID
- View switch: **Timeline** (all selected sources mixed together by the chosen sort order) or **Group by source** (one section per source with its badge and count, sorted by the same rule)
- Sort by last activity, creation time, or title
- Pagination: 50 rows per page with a `Showing X of Y` footer and a `Load more` button; changing filters, search, sort or view resets to the first page
- Virtual scrolling: automatically enabled in Timeline view when more than 200 rows match (renders only the visible window with measured row heights, marked `Virtual scrolling active` in the footer); smaller lists and Group by source keep pagination
- Per-row actions: copy session ID; when a row has a workspace directory, `Copy path` and `Open folder` (opens that folder in the OS file manager)
- Cloud-cached rows carry a `Cloud cache` tag; refresh; **Back to conversation** returns to the chat panel
- **Account authorization**: opens a dialog (also registered in DSH Settings → Authorizations) with **Open official sign-in**, **Signed in, confirm authorization**, and **Revoke** for Doubao / Kimi / Qwen Work. Unauthorized cloud caches are marked `pending auth` and are never copied or scanned.

## Data access and limitations

The Host aggregates sources concurrently through pluggable read-only adapters under `adapters/`. A failure in one source never blocks the others; the page shows a readable warning. SQLite and IndexedDB/LevelDB stores are always copied asynchronously to a temporary directory before read-only queries, so an app holding an exclusive lock cannot conflict. Temporary copies are deleted immediately after reading. Results are cached in memory for ~8 seconds and invalidated immediately on authorization or revocation.

| Source | Local store | Notes |
| --- | --- | --- |
| DSH | `~/.dsh/storages/session_projcache/sessions/*.json` | Local sessions |
| WorkBuddy | `~/.workbuddy/workbuddy.db` (+ `-wal`/`-shm`) | Local workspace sessions |
| Qwen Work | `%APPDATA%\QwenWorkCN\data\agents.db` (`chats` / `messages`) | Local workspace sessions |
| Doubao | `%LOCALAPPDATA%\Doubao\User Data\Default\IndexedDB\chrome_doubao-chat_0.indexeddb.leveldb` | Local mirror of the cloud conversation list (requires account authorization + signed-in desktop app) |
| Kimi | `%APPDATA%\kimi-desktop\IndexedDB\https_www.kimi.com_0.indexeddb.leveldb` | Local mirror of the cloud conversation list (requires account authorization + signed-in desktop app) |
| Codex | `~/.codex/sqlite/codex.db` → `local_thread_catalog` (`host_kind = local`) and `~/.codex/state_*.sqlite` → `threads` | Local Codex desktop / CLI sessions: merges full thread titles from the state DB with the local catalog and strips the Windows `\\?\` path prefix; only locally hosted threads are read — ChatGPT-synced cloud threads in the catalog are never shown |

Authorization records are stored as `grant` credentials in DSH's credential store (key `dsh-workbuddy-session-overview/<source>`) solely to gate reading the local cloud cache. The plugin **never collects usernames, passwords or tokens** and never signs in on your behalf; revoking immediately hides those sessions again. The flows are also registered with `ctx.authorization` so they appear in DSH's authorization settings.

- IndexedDB/LevelDB scanning uses the built-in pure-JS read-only reader `adapters/leveldb.js` (including Snappy decompression); no native bindings, no writes.
- The Kimi adapter decodes structured-clone `createdAt`/`updatedAt`/`ts` millisecond timestamps, merges temporary conversation records by canonical ID, and always decodes UTF-16LE from even-length buffers (avoiding a Node 24.19 heap-corruption crash).
- The locally mirrored Doubao conversation list exposes bot metadata such as the bot name but no conversation title, so Doubao titles and timestamps remain heuristic and may fall back to placeholder titles or `—`.
- The Codex adapter reads `~/.codex/state_N.sqlite` (highest version number, selecting only the columns that exist) and `~/.codex/sqlite/codex.db`, merging only rows with `host_kind = 'local'`. Subagent threads get `mode = subagent`; archived threads get `status = archived`. Threads synced from a ChatGPT account into the Codex catalog are intentionally out of scope.
- Host routes `/plugins/dsh-workbuddy-session-overview/sessions` and `/plugin-dsh-workbuddy-session-overview/sessions` (legacy compatibility) accept loopback-only `GET` requests; authorization grant/revoke routes accept loopback-only `POST` requests. No remote requests or install scripts.
- The `Open folder` route `/plugins/dsh-workbuddy-session-overview/open-directory` accepts only loopback same-origin `POST` requests and only opens local directories that actually appeared in the collected session list (checked to exist and be a directory), handing them to the system file manager (`explorer.exe` on Windows / `open` on macOS / `xdg-open` on Linux). The plugin writes no files itself.
- **Read-only**: the plugin never modifies, migrates or resumes sessions; listed sessions are for overview only.
- **Cloud boundary**: cloud sessions are visible only when explicitly authorized and the corresponding desktop app is signed in and has mirrored its conversation list locally. A cloud-only conversation with no local cache cannot be read offline.

## Development & tests

No third-party dependencies. Node's built-in test runner covers structured-clone timestamps, UTF-16 title decoding, a DSH fixture, the unauthorized-cloud-cache skip logic, Codex local catalog merging (including skipping synced cloud threads) and Qwen second/millisecond timestamp normalization:

```sh
npm test
```

Tests live in `test/adapters.test.js` (not included in the npm tarball).

## Publishing checklist (maintainers)

1. Confirm the GitHub repository `niukakak1047529849-bit/dsh-workbuddy-session-overview` contains this bundle (optional: add the `dsh-plugin` topic). `repository`, `homepage`, and `bugs` in `package.json` already point to it.
2. Run `npm pack --dry-run` and confirm the tarball contains `index.js`, `client.js`, `adapters/*.js`, `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `docs`, `screenshots.json`, READMEs and `LICENSE`.
3. Add `data/plugins/niukakak1047529849-bit__dsh-workbuddy-session-overview.yml` to [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) and open a PR (npm publish is optional for catalog listing).
4. Publish to npm (`npm publish --access public`) if name-based install and download counts are desired.

## License

MIT
