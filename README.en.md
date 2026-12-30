# Session Overview

[中文说明](README.md)

A DeepSeek Harness (DSH) bundle that adds a **Session Overview** entry to the sidebar. It merges sessions from multiple local AI assistants into one read-only list with colored source badges, source tabs, keyword search, sorting, refresh, and copy-ID.

![Two local session sources merged into one badge-labeled sidebar list](docs/preview.png)

Supported sources: **DSH, WorkBuddy, Qwen Work, Doubao, Kimi**. Doubao and Kimi entries are read from the cloud conversation-list cache that their desktop apps keep locally after sign-in, so no separate plugin login is required. See [ROADMAP.md](ROADMAP.md) for what comes next.

## Install

From DSH **Plugins → Add plugin**, install `dsh-workbuddy-session-overview`, or run:

```sh
dsh plugin --profile <profile> add dsh-workbuddy-session-overview
```

Requires DSH `^0.4.0-rc.1` and Node `>=22.19.0` (for `node:sqlite`). No third-party runtime dependencies, no install scripts.

## Usage

Click **Session Overview** in the left sidebar. The page loads on demand and offers:

- Total / shown / per-source count chips with colored dots
- Source tabs: All / DSH / WorkBuddy / Qwen / Doubao / Kimi; search across title, preview, directory, status, model and ID
- Sort by last activity, creation time, or title
- Cloud-cached rows carry a `Cloud cache` tag; refresh and copy session ID; **Back to conversation** returns to the chat panel

## Data access and limitations

The Host aggregates sources through pluggable read-only adapters under `adapters/`. A failure in one source never blocks the others; the page shows a readable warning. SQLite and IndexedDB/LevelDB stores are always copied to a temporary directory before read-only queries, so an app holding an exclusive lock cannot conflict. Temporary copies are deleted immediately after reading.

| Source | Local store | Notes |
| --- | --- | --- |
| DSH | `~/.dsh/storages/session_projcache/sessions/*.json` | Local sessions |
| WorkBuddy | `~/.workbuddy/workbuddy.db` (+ `-wal`/`-shm`) | Local workspace sessions |
| Qwen Work | `%APPDATA%\QwenWorkCN\data\agents.db` (`chats` / `messages`) | Local workspace sessions |
| Doubao | `%LOCALAPPDATA%\Doubao\User Data\Default\IndexedDB\chrome_doubao-chat_0.indexeddb.leveldb` | Local mirror of the cloud conversation list (requires signed-in desktop app) |
| Kimi | `%APPDATA%\kimi-desktop\IndexedDB\https_www.kimi.com_0.indexeddb.leveldb` | Local mirror of the cloud conversation list (requires signed-in desktop app) |

- IndexedDB/LevelDB scanning uses the built-in pure-JS read-only reader `adapters/leveldb.js` (including Snappy decompression); no native bindings, no writes.
- Host routes `/plugins/dsh-workbuddy-session-overview/sessions` and `/plugin-dsh-workbuddy-session-overview/sessions` (legacy compatibility) accept loopback-only `GET` requests. No credentials, remote requests, or install scripts.
- **Read-only**: the plugin never modifies, migrates or resumes sessions; listed sessions are for overview only.
- **Cloud boundary**: cloud sessions are visible only when the corresponding desktop app is signed in and has mirrored its conversation list locally. A cloud-only conversation with no local cache cannot be read offline; an opt-in cloud channel is a possible future extension.

## Publishing checklist (maintainers)

1. Confirm the GitHub repository `niukakak1047529849-bit/dsh-workbuddy-session-overview` contains this bundle (optional: add the `dsh-plugin` topic). `repository`, `homepage`, and `bugs` in `package.json` already point to it.
2. Run `npm pack --dry-run` and confirm the tarball contains `index.js`, `client.js`, `adapters/*.js`, `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `docs`, `screenshots.json`, READMEs and `LICENSE`.
3. Add `data/plugins/niukakak1047529849-bit__dsh-workbuddy-session-overview.yml` to [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) and open a PR (npm publish is optional for catalog listing).
4. Publish to npm (`npm publish --access public`) if name-based install and download counts are desired.

## License

MIT
