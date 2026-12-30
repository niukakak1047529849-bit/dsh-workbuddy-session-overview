# Session Overview

[中文说明](README.md)

A DeepSeek Harness (DSH) bundle that adds a **Session Overview** entry to the sidebar. It merges local DSH and WorkBuddy workspace sessions into a single read-only list, with a source badge (`DSH` / `WorkBuddy`) on every row, source tabs, keyword search, sorting, refresh, and copy-ID.

![Two local session sources merged into one badge-labeled sidebar list](docs/preview.png)

## Install

From DSH **Plugins → Add plugin**, install `dsh-workbuddy-session-overview`, or run:

```sh
dsh plugin --profile <profile> add dsh-workbuddy-session-overview
```

Requires DSH `^0.4.0-rc.1` and Node `>=22.19.0` (for `node:sqlite`).

## Usage

Click **Session Overview** in the left sidebar. The page loads on demand and offers:

- Count chips for DSH, WorkBuddy, and currently shown sessions
- Source filter: All / DSH / WorkBuddy; search across title, directory, status, model and ID
- Sort by last activity, creation time, or title
- Refresh and copy session ID; **Back to conversation** returns to the chat panel

## Data access and limitations

- DSH sessions: reads `~/.dsh/storages/session_projcache/sessions/*.json`.
- WorkBuddy sessions: reads `~/.workbuddy/workbuddy.db` (plus `-wal`/`-shm`) by copying it to a temporary directory first, because WorkBuddy may hold an exclusive lock on the live database. Temporary copies are deleted after reading.
- The Host route `/plugins/dsh-workbuddy-session-overview/sessions` is loopback-only and accepts `GET` only. No credentials, remote requests, or install scripts are used.
- **Read-only**: the plugin does not modify, migrate, or resume sessions from either product. WorkBuddy sessions are listed for reference only.
- If either store is missing or unreadable, the page still shows the other source and displays a warning with the read error.

## Publishing checklist (maintainers)

1. Create the GitHub repository `niukakak1047529849-bit/dsh-workbuddy-session-overview` and push this bundle (optional: add the `dsh-plugin` topic). `repository`, `homepage`, and `bugs` in `package.json` already point to it.
2. Run `npm pack --dry-run` and confirm the tarball contains `index.js`, `client.js`, `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `docs`, `screenshots.json`, READMEs and `LICENSE`.
3. `npm publish --access public`.
4. Add `data/plugins/niukakak1047529849-bit__dsh-workbuddy-session-overview.yml` to [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) and open a PR.
5. Note that freshly published npm versions may be subject to a short release-age wait before some installers allow installation.

## License

MIT
