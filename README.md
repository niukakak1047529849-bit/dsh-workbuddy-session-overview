# 会话总览

[English](README.en.md)

一个 DeepSeek Harness（DSH）插件包：在左侧栏新增「会话总览」入口，把本机 DSH 与 WorkBuddy 工作区会话合并到同一张只读列表里。每条记录带来源标识（`DSH` / `WorkBuddy`），支持来源筛选、关键词搜索、排序、刷新与复制 ID。

![两个本地会话来源合并为带来源标识的侧边栏列表](docs/preview.png)

后续版本计划（兼容豆包、Kimi、通义千问等国内助手，逐步扩展到市面各类 AI 助手）见 [ROADMAP.md](ROADMAP.md)。

## 安装

在 DSH 的 **插件 → 添加插件** 中安装 `dsh-workbuddy-session-overview`，或执行：

```sh
dsh plugin --profile <profile> add dsh-workbuddy-session-overview
```

要求 DSH `^0.4.0-rc.1`、Node `>=22.19.0`（使用内置 `node:sqlite`）。

## 使用

点击左侧栏的「会话总览」打开页面，按需加载并支持：

- 顶部统计：DSH 数量、WorkBuddy 数量、当前显示数量
- 来源筛选：全部 / DSH / WorkBuddy；可搜索标题、目录、状态、模型或 ID
- 排序：最近活动、创建时间、标题
- 刷新、复制会话 ID；「返回对话」回到聊天面板

## 读取的数据与限制

- DSH 会话：读取 `~/.dsh/storages/session_projcache/sessions/*.json`。
- WorkBuddy 会话：读取 `~/.workbuddy/workbuddy.db`（含 `-wal` / `-shm`）。由于 WorkBuddy 运行时可能独占锁定数据库，插件会先复制到临时目录再只读查询，读完立即删除临时副本。
- Host 接口 `/plugins/dsh-workbuddy-session-overview/sessions` 仅允许本机回环地址的 `GET` 请求；不使用凭据、不发起外部网络请求、不含安装期脚本。
- **只读**：不会修改、迁移或恢复任一侧的会话数据；WorkBuddy 会话仅作展示，无法在 DSH 中直接继续。
- 若某一侧数据缺失或读取失败，页面仍显示另一侧，并给出错误提示。

## 发布到插件市场（维护者）

1. 确认 GitHub 仓库 `niukakak1047529849-bit/dsh-workbuddy-session-overview` 已创建并推送本目录（建议加 `dsh-plugin` topic）。`package.json` 中的 `repository`、`homepage`、`bugs` 已指向该仓库。
2. 执行 `npm pack --dry-run`，确认压缩包包含 `index.js`、`client.js`、`cordis.patch.yml`、`locale/*.json`、`icon.svg`、`docs`、`screenshots.json`、README 与 `LICENSE`。
3. 执行 `npm publish --access public`。
4. Fork [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)，新增 `data/plugins/niukakak1047529849-bit__dsh-workbuddy-session-overview.yml` 并提交 PR。
5. 新发布的 npm 版本可能有一段发布等待期，部分安装器会延迟放行。

## 许可证

MIT
