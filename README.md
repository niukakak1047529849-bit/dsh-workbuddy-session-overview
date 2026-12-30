# 会话总览

[English](README.en.md)

一个 DeepSeek Harness（DSH）插件包：在左侧栏新增「会话总览」入口，把本机多个 AI 助手的会话合并到同一张只读列表里，按来源用彩色徽标区分，支持来源筛选、关键词搜索、排序、刷新与复制 ID。

![两个本地会话来源合并为带来源标识的侧边栏列表](docs/preview.png)

目前已接入 **DSH、WorkBuddy、通义千问（Qwen Work）、豆包、Kimi** 五个来源；其中豆包、Kimi 读取的是桌面客户端登录后在本机保留的**云端会话列表缓存**，因此无需插件单独登录即可看到云端对话。后续计划见 [ROADMAP.md](ROADMAP.md)。

## 安装

在 DSH 的 **插件 → 添加插件** 中安装 `dsh-workbuddy-session-overview`，或执行：

```sh
dsh plugin --profile <profile> add dsh-workbuddy-session-overview
```

要求 DSH `^0.4.0-rc.1`、Node `>=22.19.0`（使用内置 `node:sqlite`）。无第三方运行时依赖、无安装期脚本。

## 使用

点击左侧栏的「会话总览」打开页面，按需加载并支持：

- 顶部统计：全部会话、当前显示、各来源数量（彩色圆点）
- 来源筛选：`全部 / DSH / WorkBuddy / 通义千问 / 豆包 / Kimi`；可搜索标题、预览、目录、状态、模型或 ID
- 排序：最近活动、创建时间、标题
- 云端缓存来源带「云端缓存」小标签；刷新、复制会话 ID；「返回对话」回到聊天面板

## 读取的数据与限制

Host 通过 `adapters/` 下的可插拔只读适配器汇总各来源；单个来源读取失败不影响其他来源，页面会给出可读错误提示。所有 SQLite / IndexedDB 数据都先复制到临时目录再只读查询，读完立即删除临时副本，避免应用运行时独占锁冲突。

| 来源 | 本机存储 | 说明 |
| --- | --- | --- |
| DSH | `~/.dsh/storages/session_projcache/sessions/*.json` | 本地会话 |
| WorkBuddy | `~/.workbuddy/workbuddy.db`（含 `-wal` / `-shm`） | 本地工作区会话 |
| 通义千问 | `%APPDATA%\QwenWorkCN\data\agents.db` → `chats` / `messages` | 本地工作区会话 |
| 豆包 | `%LOCALAPPDATA%\Doubao\User Data\Default\IndexedDB\chrome_doubao-chat_0.indexeddb.leveldb` | 云端会话列表在本机的只读缓存（需豆包客户端已登录并同步） |
| Kimi | `%APPDATA%\kimi-desktop\IndexedDB\https_www.kimi.com_0.indexeddb.leveldb` | 云端会话列表在本机的只读缓存（需 Kimi 桌面版已登录并同步） |

- IndexedDB/LevelDB 解析由 `adapters/leveldb.js` 内置纯 JS 只读扫描器完成（含 Snappy 解压），不依赖原生模块、不写回。
- Host 接口 `/plugins/dsh-workbuddy-session-overview/sessions`（及兼容旧客户端的 `/plugin-dsh-workbuddy-session-overview/sessions`）仅允许本机回环地址的 `GET` 请求；不使用凭据、不发起外部网络请求、不含安装期脚本。
- **只读**：不会修改、迁移或恢复任一侧的会话数据；列出的会话仅作总览展示，无法在 DSH 中直接继续。
- **云端边界**：能否看到云端会话取决于对应桌面客户端是否已登录、并把会话列表缓存到本机；若该应用只保留云端数据而没有本地缓存，离线只读插件无法获取，后续可在用户显式授权下扩展云端通道。

## 发布到插件市场（维护者）

1. 确认 GitHub 仓库 `niukakak1047529849-bit/dsh-workbuddy-session-overview` 已创建并推送本目录（建议加 `dsh-plugin` topic）。`package.json` 中的 `repository`、`homepage`、`bugs` 已指向该仓库。
2. 执行 `npm pack --dry-run`，确认压缩包包含 `index.js`、`client.js`、`adapters/*.js`、`cordis.patch.yml`、`locale/*.json`、`icon.svg`、`docs`、`screenshots.json`、README 与 `LICENSE`。
3. Fork [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)，新增 `data/plugins/niukakak1047529849-bit__dsh-workbuddy-session-overview.yml` 并提交 PR（该目录已确认 npm 发布非上架必需）。
4. 如需按包名安装与下载量统计，再按需执行 `npm publish --access public`。

## 许可证

MIT
