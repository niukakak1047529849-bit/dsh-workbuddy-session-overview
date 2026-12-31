# Session Overview

A sidebar entry in DeepSeek Harness that gathers sessions from several local AI assistants into one read-only list.

![Two local session sources merged into one badge-labeled sidebar list](preview.svg)

## Highlights

- **Sources**: DSH, WorkBuddy, Qwen Work, Doubao, Kimi and Codex. Each row carries a colored source badge; cloud-cached rows add a `Cloud cache` tag.
- **Filter & search**: multi-select source tabs, keyword search across title, preview, directory, status, model and ID.
- **Views**: Timeline (all selected sources mixed by the chosen sort order) or Group by source (one section per source with its count). Sort by last activity, created time or title.
- **Pagination**: 50 rows per page with a Load more button; the Shown counter reflects the rows currently rendered.
- **Virtual scrolling**: timeline view switches to a measured, windowed list above 200 matching rows so very long histories stay responsive.
- **Workspace actions**: copy session ID, copy workspace path, and open a workspace folder in the OS file manager (only directories that appear in the collected session list are accepted).
- **Account authorization**: cloud conversation-list caches from Doubao, Kimi and Qwen Work are hidden until you sign in with the official app and confirm authorization; grants can be revoked at any time.
- **Codex local sessions**: reads local Codex desktop / CLI threads from the Codex catalog and state database, showing the full thread title, workspace directory, model provider and status; threads synced from a ChatGPT account stay hidden.

Read-only: the plugin never modifies, migrates or resumes sessions. See the repository READMEs for the full data-access notes and limitations.
