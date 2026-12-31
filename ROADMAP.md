# 会话总览 · 更新计划（Roadmap）

目标：把「会话总览」从当前的 DSH + WorkBuddy 双来源只读列表，演进为**可覆盖国内主流 AI 助手、再逐步扩展到市面各类 AI 助手**的统一会话入口。

原则（不变）：**只读、仅本机回环、不修改任何应用数据库、不上传聊天内容、不收集账号密码、无安装期脚本**；云端缓存仅在用户显式授权后可读取，某一家读取失败不影响其他来源。

---

## 现状（v1.6.1，已完成）

| 项目 | 状态 |
| --- | --- |
| DSH 会话（`~/.dsh/storages/session_projcache/sessions/*.json`） | 已接入 |
| WorkBuddy 会话（`~/.workbuddy/workbuddy.db` + `-wal`/`-shm`，临时副本只读） | 已接入 |
| 通义千问 Qwen Work（`%APPDATA%\QwenWorkCN\data\agents.db`，`chats`/`messages`） | 已接入 |
| 豆包（IndexedDB LevelDB 云端会话列表本机缓存） | 已接入（基础解析，需账号授权） |
| Kimi（IndexedDB LevelDB 云端会话列表本机缓存） | 已接入（基础解析，需账号授权） |
| Codex（`~/.codex/state_*.sqlite` 与 `~/.codex/sqlite/codex.db` 的本地线程） | 已接入（v1.5.0；不展示 ChatGPT 账号同步的云端线程） |
| 通义千问云端缓存 | 需账号授权后可见 |
| 彩色来源徽标、筛选、搜索、排序、刷新、复制 ID、云端缓存标签 | 已实现 |
| 可插拔适配器 `adapters/` + 纯 JS 只读 LevelDB 扫描器 | 已实现 |
| 兼容旧客户端路由 `/plugin-dsh-workbuddy-session-overview/sessions` | 已实现 |
| 官方登录 + 本机确认的账号授权（授权弹窗 + DSH 授权流程，可撤销） | 已实现 |
| 未授权时跳过云端 LevelDB 快照/扫描；适配器并发读取 + 8s 内存缓存 | 已实现 |
| Kimi 结构化克隆时间戳解析（createdAt/updatedAt/ts）、临时 ID 去重合并、奇数长度 UTF-16LE 解码防崩溃 | 已实现 |
| 来源多选筛选、按来源分组 / 按时间混排切换 | 已实现（v1.3.3） |
| 大列表分页（每页 50 条 + 加载更多，筛选/排序后重置） | 已实现（v1.4.0） |
| 大列表虚拟滚动（时间混排 >200 条自动窗口化，动态测量行高） | 已实现（v1.6.0） |
| 通义千问秒/毫秒时间戳统一归一化为毫秒，修复 1970 日期与排序沉底；客户端兜底转换 | 已修复（v1.6.1） |
| 复制工作区路径、经 Host 校验后调用系统文件管理器打开目录 | 已实现（v1.4.0） |
| locale 元数据（中/英）与当前六项来源、授权和新交互同步 | 已实现（v1.6.0） |
| 单元测试（`node:test`，9 项：时间戳、UTF-16 解码、DSH 样例夹具、未授权云端缓存跳过、Codex 本地目录合并、通义千问时间戳归一化） | 已实现（v1.6.1） |
| GitHub 仓库 | `niukakak1047529849-bit/dsh-workbuddy-session-overview` |
| 市场目录 PR | 待提交 `catalog-entry.yml` |

当前架构：`index.js`（Host 薄调度层 + 授权流程/凭据读写）+ `adapters/`（各助手只读适配器）+ `client.js`（Client 侧边栏页面 + 授权弹窗 + 虚拟列表）。本机实测 90 条会话（DSH 27 / WorkBuddy 45 / 通义千问 9 / 豆包 1 / Kimi 6 / Codex 2），`errors=[]`；后续会话增长到 92 条时虚拟滚动阈值测试通过。

**云端会话目标的实现路径**：豆包、Kimi 等桌面客户端登录后会把自己云端会话列表缓存到本机 IndexedDB；用户在官方客户端/网页登录后于 DSH 点击「已完成登录，确认授权」，插件把 `grant` 记录写入 DSH credentials，只读取该本机缓存并随时可撤销。不收集账号密码，也不代登录；仅有云端且无本地缓存的会话仍需后续 opt-in 云端通道。

---

## 下一版 v1.1：兼容更多国内 AI 助手（重点：豆包、Kimi、通义千问）

### 1. 先做架构改造：可插拔适配器（Adapter）

把 `readDshSessions` / `readWorkBuddySessions` 抽成统一接口，避免每加一家就往主文件里堆 if/else：

```js
// 归一化后的会话记录，UI 只认这一种结构
{ id, source, title, preview, cwd, createdAt, updatedAt, turns, status, mode, model }

// 每个适配器实现
{ id, label, icon, color, detect(), read(home) }
```

- `index.js` 变为薄调度层：遍历已启用适配器 → 各自 `try/catch` → 汇总 `{ generatedAt, sources, sessions, errors }`，同时保留新旧两条路由。
- 保留旧响应字段 `dsh` / `workbuddy`，确保已加载的旧客户端不报错。
- 每个适配器独立超时（建议 1.5s）与错误字段，单家失败只显示该家错误徽标。

### 2. 按存储形态分三批接入（本机已实地探明路径）

**A 批 · SQLite 直读（零新增依赖，复用 `node:sqlite` + 临时副本只读，优先级最高）**

| 助手 | 本机实测路径 | 关键表 / 字段 | 备注 |
| --- | --- | --- | --- |
| 通义千问 / Qwen Work | `%APPDATA%\QwenWorkCN\data\agents.db` | `chats(id, name, created_at, updated_at, deleted_at)`、`sub_chats`、`messages(searchable_text)`；本机实测 `chats=9`、`messages=20` | 与 WorkBuddy 同构，最易落地 |
| Trae CN / VS Code 系 | `%APPDATA%\Trae CN\User\globalStorage\state.vscdb` | 会话索引 JSON 字段 | 需核对具体版本 schema |
| CodeBuddy / Codex / Claude Code | `~/.codebuddy`、`~/.codex`、`~/.claude` | JSONL / SQLite 会话记录 | 按实际安装情况补测 |

**B 批 · Chromium/Electron IndexedDB（豆包、Kimi 的主要历史所在地）**

| 助手 | 本机实测路径 | 说明 |
| --- | --- | --- |
| 豆包 | `%LOCALAPPDATA%\Doubao\User Data\Default\IndexedDB\chrome_doubao-chat_0.indexeddb.leveldb`、`...\DoubaoStorage\Aida`、`...\saman_shell_db_storage` | LevelDB 格式，需只读快照读取器；运行时可能被占用 |
| Kimi 桌面版 | `%APPDATA%\kimi-desktop\IndexedDB\https_www.kimi.com_0.indexeddb.leveldb`、`...\bridge-store\` | 同上，且部分会话可能只在云端 |

实现策略：为 IndexedDB/LevelDB 做**只读快照 + 可选适配器包**（不写回、不修改原库；解析失败时优雅降级并提示「该应用仅云端保存或格式暂不支持」），保持核心包零依赖、无安装脚本。若解析依赖无法静态打包，则作为用户可选安装的辅助适配器，核心插件仍正常工作。

**C 批 · 本机桥接（替代直接读库的补充通道）**

- Kimi webbridge 守护进程本机监听 `127.0.0.1:10086`（见 `~/.kimi-webbridge/logs/desktop-daemon.log`）；豆包也有 `DoubaoLinkRouter`。
- 仅在用户开启「本机桥接」时探测固定 loopback 端口，不发起任何外网请求、不读取凭据。

### 3. UI 与体验升级

- 顶部来源徽标改为**彩色图标 + 名称**（如 `DSH`、`WorkBuddy`、`豆包`、`Kimi`、`通义千问`），一眼区分。
- 来源筛选从单选改为**多选标签**，并支持「按来源分组 / 按时间混排」切换。
- 每家独立计数与错误提示；某家暂不支持时显示原因，而不是整页报错。
- 轻量缓存（约 5s TTL）与加载态，避免频繁复制大数据库。
- 语言包补齐 `locale/zh-CN.json`、`locale/en-US.json`；更新 README 支持矩阵与截图。

### 4. v1.1 验收标准

- [x] 至少接入 **DSH + WorkBuddy + 通义千问 Qwen + 豆包 / Kimi**（5 家，含 LevelDB 来源）
- [x] 适配器独立 try/catch；关闭任一家后列表正常
- [x] 新旧两条 session 路由均返回 200，旧客户端无 404
- [x] 任一来源读取异常时其余来源仍正常展示，页面给出可读错误
- [x] 全程无外部网络请求、无数据库写操作；账号授权仅在用户确认后写入 DSH 本机 `grant` 凭据并可撤销
- [x] Kimi 标题与时间戳解码（`createdAt`/`updatedAt`/`ts` 结构化克隆字段 + 临时 ID 合并去重）
- [ ] 豆包标题与时间戳的完整解码（仍为启发式提取，部分标题可能退化为占位）
- [ ] `npm pack --dry-run` 与 DSH 插件加载通过；更新市场目录条目

---

## 再下一步 v2.0：接入市面所有 AI 助手（可持续扩展）

「所有」无法靠硬编码穷举（各家的加密/云端/版本差异很大），因此 v2.0 的目标定为：**主流全覆盖 + 声明式扩展机制，让新助手无需改核心代码即可加入**。

### 1. 适配器注册表与社区扩展

- 建立 `adapters/registry.json` 与标准适配器包规范（目录约定 + 归一化输出 + 最小测试夹具）。
- 内置通用模板：SQLite 表映射、JSON/JSONL 目录扫描、IndexedDB/LevelDB 快照、本机 HTTP 桥接、官方导出文件（JSON/JSONL/Markdown）导入。
- 新增一个助手 ≈ 写一份声明式配置 + 一份样例数据测试，核心 `index.js` 不动。

### 2. 覆盖波次

| 波次 | 范围 |
| --- | --- |
| Wave 1 · 国内桌面/IDE | 豆包、Kimi、通义千问、腾讯元宝、Trae CN、CodeBuddy、智谱清言、文心一言/Comate、夸克、纳米 AI |
| Wave 2 · 国际桌面/IDE | ChatGPT Desktop、Claude Desktop、Cursor、Windsurf、GitHub Copilot、Gemini、Perplexity、Open WebUI |
| Wave 3 · CLI / Agent 运行时 | Claude Code、Codex CLI、Gemini CLI、Aider、Cline、Roo Code、OpenCode、Dify/本地模型前端 |

### 3. 隐私、性能与兼容

- 坚持只读 + loopback；如需云端会话（官方 API / 用户导出），必须**单独 opt-in**、不默认开启、不落盘凭据。
- 大列表分页/虚拟滚动、增量索引缓存、只读快照避免 WAL 锁冲突、单源超时保护。
- 适配各应用版本 schema 漂移：探测失败时报告「已安装但当前版本格式未识别」，便于快速补适配器。
- 统一测试矩阵：Windows / macOS / Linux，中文与含空格用户名路径。

### 4. 发布节奏

每完成一个波次发布一个 minor 版本，同步更新 README 支持矩阵、市场目录条目与截图；适配器和核心包解耦，避免某家应用改版拖累整体可靠性。

---

## 需要你确认的优先级（建议）

1. **先做 A 批（Qwen Work SQLite）+ 适配器重构**：成本低、见效快，可与现有 DSH/WorkBuddy 一起立刻验证多来源架构。
2. **再做 B 批（豆包 / Kimi）**：需解决 LevelDB 只读解析与「仅云端会话」的边界，工作量最大，但正好对应你点名的两家。
3. **v2.0 扩展机制**：等 ≥5 家接入后抽象注册表，避免过早设计。

风险提示：豆包与 Kimi 的部分对话可能只保存在云端且本地无明文库，离线只读方案对此类会话无能为力；届时会明确标注「仅支持本地可见会话」，或由你决定是否另行开启需授权的云端通道。
