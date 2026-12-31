# 会话总览

[English](README.en.md)

一个 DeepSeek Harness（DSH）插件包：在左侧栏新增「会话总览」入口，把本机多个 AI 助手的会话合并到同一张只读列表里，按来源用彩色徽标区分，支持来源多选筛选、按来源分组 / 按时间混排切换、关键词搜索、排序、分页、复制 ID / 工作区路径与打开目录。

![两个本地会话来源合并为带来源标识的侧边栏列表](docs/preview.png)

目前已接入 **DSH、WorkBuddy、通义千问（Qwen Work）、豆包、Kimi、Codex** 六个来源。DSH、WorkBuddy 与 Codex 的本地会话安装即可见；豆包、Kimi 以及通义千问的云端会话列表缓存受**账号授权**保护，默认隐藏，需在页面右上角「账号授权」中先登录对应官方客户端/网页，再确认授权后才会显示，并可随时撤销。后续计划见 [ROADMAP.md](ROADMAP.md)。

## 安装

在 DSH 的 **插件 → 添加插件** 中安装 `dsh-workbuddy-session-overview`，或执行：

```sh
dsh plugin --profile <profile> add dsh-workbuddy-session-overview
```

要求 DSH `^0.4.0-rc.1`、Node `>=22.19.0`（使用内置 `node:sqlite`）。无第三方运行时依赖、无安装期脚本。

## 使用

点击左侧栏的「会话总览」打开页面，按需加载并支持：

- 顶部统计：全部会话、当前显示（当前分页下实际渲染的条数）、各来源数量（彩色圆点）
- 来源筛选：`全部 / DSH / WorkBuddy / 通义千问 / 豆包 / Kimi / Codex` 多选标签，可同时勾选多家（点击「全部」恢复显示所有来源）；可搜索标题、预览、目录、状态、模型或 ID
- 视图切换：**按时间混排**（所有选中来源按所选排序规则混在一起）或 **按来源分组**（每组带来源徽标与条数，组内仍按所选排序规则排列）
- 排序：最近活动、创建时间、标题
- 分页：每页 50 条，底部显示「已显示 X / 共 Y 条」与「加载更多」按钮；切换筛选、搜索词、排序或视图后自动回到第一页
- 虚拟滚动：按时间混排且筛选结果超过 200 条时自动启用虚拟列表（按可视区域渲染并动态测量行高，底部标注「虚拟滚动已启用」）；200 条以内以及按来源分组视图仍使用分页
- 每行操作：复制会话 ID；若该会话带工作区目录，还会显示「复制路径」与「打开目录」（调用系统文件管理器打开该文件夹）
- 云端缓存来源带「云端缓存」小标签；刷新；「返回对话」回到聊天面板
- **账号授权**：点击「账号授权」打开弹窗（DSH 设置 → 授权流程中也有对应条目）。对豆包 / Kimi / 通义千问分别提供「打开官方登录」「已完成登录，确认授权」「撤销授权」；未授权时，顶部来源统计会标注「待授权」，且不会读取或复制对应云端缓存目录

## 读取的数据与限制

Host 通过 `adapters/` 下的可插拔只读适配器并发汇总各来源；单个来源读取失败不影响其他来源，页面会给出可读错误提示。所有 SQLite / IndexedDB 数据都先异步复制到临时目录再只读查询，读完立即删除临时副本，避免应用运行时独占锁冲突；结果有约 8 秒内存缓存，授权/撤销时立即失效。

| 来源 | 本机存储 | 说明 |
| --- | --- | --- |
| DSH | `~/.dsh/storages/session_projcache/sessions/*.json` | 本地会话 |
| WorkBuddy | `~/.workbuddy/workbuddy.db`（含 `-wal` / `-shm`） | 本地工作区会话 |
| 通义千问 | `%APPDATA%\QwenWorkCN\data\agents.db` → `chats` / `messages` | 本地工作区会话 |
| 豆包 | `%LOCALAPPDATA%\Doubao\User Data\Default\IndexedDB\chrome_doubao-chat_0.indexeddb.leveldb` | 云端会话列表在本机的只读缓存（需账号授权 + 客户端已登录并同步） |
| Kimi | `%APPDATA%\kimi-desktop\IndexedDB\https_www.kimi.com_0.indexeddb.leveldb` | 云端会话列表在本机的只读缓存（需账号授权 + 桌面版已登录并同步） |
| Codex | `~/.codex/sqlite/codex.db` → `local_thread_catalog`（`host_kind = local`）与 `~/.codex/state_*.sqlite` → `threads` | 本机 Codex 桌面 / CLI 会话：合并线程完整标题与本地目录，自动去掉 Windows `\\?\` 路径前缀；仅读取本地宿主线程，不同步、不展示目录中来自 ChatGPT 账号的云端线程 |

账号授权记录以 `grant` 凭据保存在 DSH 的 credentials 存储中（key 为 `dsh-workbuddy-session-overview/<source>`），仅用于决定本机云端缓存是否可读；插件**不收集账号、密码或令牌**，不代替登录，撤销后云端缓存会话立即重新隐藏。授权流程同样注册在 `ctx.authorization`，可在 DSH 的授权设置里使用。

- IndexedDB/LevelDB 解析由 `adapters/leveldb.js` 内置纯 JS 只读扫描器完成（含 Snappy 解压），不依赖原生模块、不写回。
- Kimi 适配器解析结构化克隆中的 `createdAt`/`updatedAt`/`ts` 毫秒时间戳、按 canonical ID 合并临时会话记录，并避免对奇数长度缓冲区做 UTF-16LE 解码（规避 Node 24.19 的堆损坏崩溃）。
- 豆包本机会话列表缓存中可见的只有机器人名称等字段、未见会话标题，因此豆包会话的标题与时间仍为启发式提取，个别条目可能显示为占位标题或「—」。
- Codex 适配器读取 `~/.codex/state_N.sqlite`（取版本号最大的状态库，按实际存在的列查询）与 `~/.codex/sqlite/codex.db`，仅合并 `host_kind = 'local'` 的本地线程；子代理线程的 `mode` 标为 `subagent`，归档线程的 `status` 标为 `archived`。从 ChatGPT 账号同步到 Codex 目录的云端线程不在读取范围内。
- Host 接口 `/plugins/dsh-workbuddy-session-overview/sessions`（及兼容旧客户端的 `/plugin-dsh-workbuddy-session-overview/sessions`）仅允许本机回环地址的 `GET` 请求；授权写入/撤销接口仅允许回环 `POST`；不发起外部网络请求、不含安装期脚本。
- 「打开目录」接口 `/plugins/dsh-workbuddy-session-overview/open-directory` 仅接受回环同源 `POST`，且只允许打开本次会话结果中实际出现过的本机目录（校验存在且为文件夹），再调用系统文件管理器（Windows `explorer.exe` / macOS `open` / Linux `xdg-open`）；插件本身不写入任何文件。
- **只读**：不会修改、迁移或恢复任一侧的会话数据；列出的会话仅作总览展示，无法在 DSH 中直接继续。
- **云端边界**：能否看到云端会话取决于是否已显式授权、对应桌面客户端是否已登录并把会话列表缓存到本机；若该应用只保留云端数据而没有本地缓存，离线只读插件无法获取。

## 开发与测试

无第三方依赖；使用 Node 内置测试运行器覆盖结构化克隆时间戳/UTF-16 标题解码、DSH 样例夹具、未授权云端缓存跳过逻辑、Codex 本地目录合并（含跳过云端同步线程）与通义千问秒/毫秒时间戳归一化：

```sh
npm test
```

测试文件位于 `test/adapters.test.js`（不随 npm 包发布）。

## 发布到插件市场（维护者）

1. 确认 GitHub 仓库 `niukakak1047529849-bit/dsh-workbuddy-session-overview` 已创建并推送本目录（建议加 `dsh-plugin` topic）。`package.json` 中的 `repository`、`homepage`、`bugs` 已指向该仓库。
2. 执行 `npm pack --dry-run`，确认压缩包包含 `index.js`、`client.js`、`adapters/*.js`、`cordis.patch.yml`、`locale/*.json`、`icon.svg`、`docs`、`screenshots.json`、README 与 `LICENSE`。
3. Fork [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)，新增 `data/plugins/niukakak1047529849-bit__dsh-workbuddy-session-overview.yml` 并提交 PR（该目录已确认 npm 发布非上架必需）。
4. 如需按包名安装与下载量统计，再按需执行 `npm publish --access public`。

## 许可证

MIT
