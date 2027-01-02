# dsh-agent-blackbox

[English](README.en.md) · 中文

DeepSeek Harness 插件：在侧栏打开 [agent-blackbox](https://github.com/JasperPengC/agent-blackbox)
仪表盘，检查会话重试与可靠性证据，回放工具耗时和时间轴，并查看跨会话成本总览。宿主进程内挂载，不额外起进程或端口。

[![npm](https://img.shields.io/npm/v/dsh-agent-blackbox?label=npm&color=4f7cff)](https://www.npmjs.com/package/dsh-agent-blackbox)
[![ci](https://github.com/JasperPengC/dsh-agent-blackbox/actions/workflows/ci.yml/badge.svg)](https://github.com/JasperPengC/dsh-agent-blackbox/actions/workflows/ci.yml)
![license](https://img.shields.io/badge/license-MIT-green)

![面板回放](https://raw.githubusercontent.com/JasperPengC/agent-blackbox/main/docs/playback-dark.gif)

<sub>共享仪表盘渲染器 · 合成多 agent 会话 · [亮色录屏](https://raw.githubusercontent.com/JasperPengC/agent-blackbox/main/docs/playback-light.gif) · [亮色重试证据截图](https://raw.githubusercontent.com/JasperPengC/dsh-agent-blackbox/main/docs/panel-light.png) · [可靠性页面截图](https://raw.githubusercontent.com/JasperPengC/dsh-agent-blackbox/main/docs/reliability-dark.png)</sub>

## 安装

**0.4.0** 内置核心 **agent-blackbox-core@0.4.0**，并包含重试证据、可靠性扫描与
快照比较、可信工具结果统计、解析诊断、失败导航和可调整面板。下面的命令从 npm 安装此插件。

```bash
dsh plugin --profile desktop add dsh-agent-blackbox
```

重启 DSH 后，侧栏出现「黑匣子」▣，主区可打开整屏面板。也可以在 DSH 的
「设置 → 插件市场」里搜索 `agent-blackbox` 安装。dshmarket 目录也有收录：[awesome-dsh-plugin.com](https://awesome-dsh-plugin.com/p/JasperPengC/dsh-agent-blackbox/)。

发布包已内置编译后的核心（`core/`）与前端（`web/`），不需要另外安装
agent-blackbox，也不用本地构建。

开发时用 link 安装：

```bash
git clone https://github.com/JasperPengC/dsh-agent-blackbox.git
cd dsh-agent-blackbox
dsh plugin --profile desktop add link:$PWD
npm test
```

## 能看什么

- **实时**：正在写入的会话自动增量刷新
- **回放**：时间轴缩放 / 框选、工具瀑布、事件检查器
- **布局**：拖动可见把手调整左右栏与底部时间线；窄屏抽屉可拖左边缘调宽，手机宽度下顶部指标栏可拖底边调高；支持键盘微调，尺寸保存在本机
- **排障**：明确成功、明确失败、已返回但成败未记录、等待返回分别统计；解析问题可追溯，失败事件可逐一定位
- **重试与可靠性**：查看 DSH 重试阶段和后续活动证据；扫描本机日志中的可靠性模式并导出或比较匿名快照
- **归因**：每个 agent 的工具、token、成本与阻塞关系
- **总览**：跨会话成本排行，按 runtime / 项目分组

## 工作原理

插件把核心的 HTTP 路由挂到 DSH 自己的 webServer 的 `/blackbox` 前缀下，与宿主
同源，不需要额外端口。宿主半边（`lib/index.js`）在宿主进程内挂载路由，浏览器
半边（`lib/client.js`）注册侧栏与面板；两侧复用 agent-blackbox 同一份渲染器。
所有数据都在本机，只读本地会话文件，无网络请求。

可靠性 coverage 会显式计入无法安全解释的 DSH raw。插件只把经过严格 schema 校验的
事件投影为脱敏 type/seq 标记，不保留 compaction 错误、session ID、团队或消息内容；
`compaction/prune`、`goal/change`、`subagent/descriptor` 和 `team/task` 现在也有
闭合 schema 投影：prune 还必须通过当前 surface span、紧邻 replace 和 source seq
引用校验；嵌套结构、状态枚举或关联不符合已验证形状时，该事件类型仍保留为
opaque coverage。因此不完整扫描不会显示成“没有问题”。真实生产日志尚无合格的
retry-positive 正例；隔离 DSH runtime 的受控正例不能代替生产证据。

工具结果没有明确的成功/失败标记时，界面会显示“已返回（成败未记录）”，不会把它当成解析错误或推断为成功。工具瀑布和时间轴按工具类别着色；只有明确失败使用红色，等待返回单独显示。

可靠性扫描在独立 worker 中运行，并会全量读取 DSH 会话；只有文件快照前后一致、
读取器到达扫描开始时捕获的 EOF，且没有截断或未消费的前导数据时，才把该会话记为
完整覆盖。扫描期间仍在增长或未稳定读到 EOF 的文件会暴露为源完整性/解码问题，
并阻止完整性结论。普通会话浏览仍遵守 24 MB 阈值：更大的会话只读取尾部 8 MB；
因此扫描和浏览的覆盖范围不同。

## 开发

```bash
npm test                                          # 宿主冒烟测试
node scripts/sync-core.mjs --from /path/to/agent-blackbox   # 同步 core/web
```

`core/` 与 `web/` 来自主仓库的构建产物，不要手改。

## 要求与限制

- Node.js `>=22.19`
- 安装兼容声明采用开放下限 `engines.dsh: >=0.2.0-rc.2` 和可选 `peerDependencies: *`：DSH runtime 由宿主提供，npm 安装时不应再从 registry 拉取。该声明不代表所有未来 runtime 都已通过验收。已测版本：DSH NEXT `0.3.0-rc.3` 桌面；官方 `0.4.0-rc.2` CLI/Web 与隔离桌面；最新 `0.4.1-alpha.2` 的隔离 Web profile。alpha.2 使用当前 `dsh-agent-blackbox@0.4.0` tarball 实测，侧栏、iframe、overview/compare/reliability 路由、页面与控制台错误、独立页面分隔条键盘调节均通过；embed 模式按设计隐藏分隔条。主题按钮保持“跟随宿主”，动态宿主切换由既有主题回归覆盖。alpha 桌面实例未单独验收。
- 普通会话浏览超过 24 MB 时只加载尾部 8 MB；DSH 专项可靠性扫描在 worker 中全量读取，并以稳定 EOF 校验完整覆盖
- 成本依赖本地价格表；未知模型不计入合计
- 升级插件后需要重启 DSH
- 插件默认跟随 DSH 主题，独立页面保存的手动主题不会影响插件
- `0.4.0-rc.2` 已通过隔离 CLI/Web profile 安装和 1280×720 页面渲染；在隔离 Harness Dev `0.4.0-rc.2-29eaced` 中，本机动态 Codex 会话在约 520 CSS px 宽的 Blackbox 面板内显示了非空工具瀑布和时间线，root/body 没有页面级横向溢出。桌面宿主明暗主题跟随也已验收；隔离桌面中的受控 retry-positive 会话显示了 1/1 条卡片。生产日志目前仍没有真实 retry-positive 样本。当前 DSH NEXT `2.0.29-next` / runtime `0.3.0-rc.3` 有独立桌面实测；每项证据只适用于对应 runtime。
- 可靠性对比会在 opaque raw、解码问题、源文件完整性问题或未读 tail 仍存在时阻断结论。审批、image offload 和 compaction prune 只在稳定完整源上通过关系校验后投影；其他 DSH marker 也必须通过严格嵌套 schema 校验。已废弃 team roster/mailbox 记录仅保留脱敏 type 与原生 seq，不保留正文，也不推断 queued/delivered 配对。没有生产 retry-positive 记录不代表生产重试已被证明正确。

## 相关仓库

- [agent-blackbox](https://github.com/JasperPengC/agent-blackbox) — 主项目：会话事件模型、仪表盘、CLI 与 HTTP API

## 社区

本项目在 [LINUX DO](https://linux.do) 社区推广。

## 链接

- npm：https://www.npmjs.com/package/dsh-agent-blackbox
- 问题反馈：https://github.com/JasperPengC/dsh-agent-blackbox/issues
