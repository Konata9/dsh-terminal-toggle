# @konata9/dsh-terminal-toggle

用 **⌘/Ctrl+J** 把 DeepSeek Harness 的终端切换为贴在**窗口底部**、与对话栏同宽的悬浮面板，
效果类似 VS Code 的面板开关。**本插件只提供这个底部面板，不新增右侧栏功能。** 右侧栏及其
终端是 DSH 原生界面，本插件不会改动它。

[English](README.md) · MIT · DSH `0.3.x`

## 功能

本插件只新增一个独立的 **切换终端**命令，绑定 `⌘/Ctrl+J`：在底部显示或隐藏悬浮终端面板，
而不是每按一次就新建一个终端。面板隐藏时 shell 继续运行。DSH 右侧栏及其终端、标签、按钮
和快捷键均由 DSH 原生提供，不属于本插件，也不会被本插件改动。

| 终端状态     | 按下 `⌘/Ctrl+J`                                      |
| ------------ | ---------------------------------------------------- |
| 已浮在底部   | 向下滑出并原地隐藏面板（进程保留，右侧栏不受影响）。 |
| 已有终端标签 | 浮入贴底、与对话栏同宽的悬浮面板。                   |
| 没有终端标签 | 新建一个按面板尺寸创建的终端并浮出。                 |

DSH 原生的 `Ctrl+\``（新建终端）以及右侧栏快捷键均属于 DSH，不会被本插件改动。

## 安装

从 GitHub 安装（无构建脚本，无需授权构建）：

```sh
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle
```

发布 tag 后可以改用 `#v0.1.0` 固定版本。

或从本地目录安装：

```sh
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle
```

也可以在 Desktop 的 **插件 → 添加插件** 中粘贴 Git 地址或本地目录。

## 配置

打开 **插件 → dsh-terminal-toggle → Configure**，可以开启 **预热终端**，并在 **语言** 中
选择 **跟随 DSH / 中文 / English**，然后 **保存**。**恢复默认** 会清除这些自定义值。

这些配置是 Host 的 volatile 字段，保存后即时生效，无需重启。也可以在 profile 的
`cordis.patch.yml` 中设置：

```yaml
- id: terminal-toggle
  config:
    prewarm: true # 默认 false
    language: auto # auto | zh | en
```

profile 中的补丁会整段替换该行的 `config`，需要保留的字段要一并写出。

## 性能

首次打开在三个方面比 DSH 原生流程更快：

- 新建终端由插件直接按面板的网格尺寸创建，标签打开时就已经绑定到该终端；首屏按最终尺寸渲染，光标保持在可视区。
- 这条路径省掉了内置终端新建时做的两次完整 shell 探测（创建前一次，创建内又一次）。终端指南记住的 shell（`dsh.terminal.shell`）仍会使用；没有则用执行环境的默认 shell。
- **预热终端**（默认关闭）在当前会话上屏后空闲一小段时间，按底部面板尺寸预先启动一个隐藏终端，首次 `⌘/Ctrl+J` 只需附着而不是创建。会话切走、关闭该开关、或出现终端标签时会关闭它。

xterm 渲染器的懒加载与 shell 进程本身仍是 DSH 的成本，所以页面加载后第一次打开终端仍可能有一小段等待。

## 语言

插件的命令名称与配置页提供完整的中文（`zh`）与英文（`en`）文案。默认跟随 DSH 的界面语言（DSH 默认使用系统语言，找不到时回退到英文；可在 **设置 → 通用 → 语言** 中修改）。

若要单独覆盖本插件的语言，打开 **插件 → dsh-terminal-toggle → 配置 → 语言**，选择 **跟随 DSH**、**中文** 或 **English**，然后 **保存**。命令名称与配置页即时生效，无需重启。

插件列表里显示的名称为 `dsh-terminal-toggle`。包内提供英文（`locale/en.json`）与中文
（`locale/zh.json`）元数据；其他 DSH 界面语言回退到英文。

## 修改快捷键

**设置 → 通用 → 编辑快捷键**（或 `⌘/Ctrl+/`），找到 **切换终端**，录制新的组合键。
Web 端该命令默认无快捷键（浏览器不允许 `Mod+J`），可手动绑定一个允许的组合。

## 限制

- 底部面板是**浮层**：浮在对话区之上，不会把对话区往上推。宽度跟随中间对话区，左右菜单栏
  不会被遮挡；仍可按住标题栏拖动，上次留下的垂直位置会在下次显示时恢复。
- 面板移除了 dockkit 的「收回侧栏」按钮与右下角缩放握把：它是固定的底部浮层，不提供缩放，
  也无法从标题栏收回侧栏；需要移除时请关闭该标签。
- 面板每次打开（包括从隐藏状态恢复）都会重新测量宽度，因此隐藏期间开合左右菜单栏会在下次
  打开时生效；面板保持打开时，菜单变化要等到下一次切换才会跟随。
- shell 已退出的终端不会被切回来：按下快捷键会新开一个终端，已退出的标签保持打开，
  它的输出仍然保留。
- 关闭底部面板时会把它向下滑出底边，然后原地隐藏（不可见、不可聚焦）。本插件不新增也不修改
  DSH 原生右侧栏；切换不会结束 shell 进程。系统开启"减少动态效果"时跳过滑动。
- 隐藏状态按会话记在浏览器的 localStorage 中，刷新页面后仍保持隐藏；同一会话的多个隐藏面板会分别记录。
- DSH 原生界面（例如右侧栏或**新建终端**）里已有的终端标签使用原生网格尺寸；把它显示在
  底部面板时会重新 fit，不响应 resize 的程序可能要等 shell 重绘或手动滚动一下。为面板
  新建的终端按面板尺寸创建。
- 有多个终端标签时，优先上次浮出的那个；没有本次运行时的位置记录时（例如刷新后），优先最近记录的隐藏终端，否则取当前活动的终端，否则取第一个；不轮换。
- 预热会在当前会话保留一个隐藏 shell，占用一个终端名额；若在使用前刷新页面，由 DSH 的空闲回收处理。
- 插件使用 DSH 客户端服务（`ctx.shortcuts`、`ctx.sidebarRight`、`ctx.webTerminals`、
  terminal Remote）与 `plugins.row.config` 插槽承载底部面板。`ctx.sidebarRight` 只用来复用
  DSH 已有的浮窗机制；本插件没有新增任何右侧栏功能。`engines.dsh` 锁定为
  `^0.3.0-rc.2`；更新的 DSH 可能拒绝加载，需核对后放宽范围。
- 底部面板的"原地隐藏"依赖 DSH 已有的 sidebar-right 与 dockkit DOM 标记
  （`[data-sidebar-right-session]`、`[data-dockkit-float]` 与标签标题上的
  `[data-sidebar-right-tab]`），以及写入该浮窗的内联样式；面板宽度则读取对话区自身的元素
  （`[data-conversation-content]`）。这些属于 DSH 内部实现；若 DSH 更新后改变它们，隐藏、
  会话隔离或宽度跟随会失效，需要同步更新本插件。

## 兼容性

面向 DeepSeek Harness `0.3.x`。API 与 DOM 标记的用法已对照 DeepSeek Harness Desktop
`0.3.0-rc.3` 源码核对；测试使用桩替身，不驱动真实桌面窗口。快捷键默认值仅声明
Desktop 的 macOS/Windows/Linux。

## 开发

纯 JavaScript，无构建步骤。

```sh
node --test          # 单元测试
npm run lint         # ESLint（flat config）
npm run format:check # Prettier 检查
npm run format       # 用 Prettier 重写
npm run check        # lint + 格式检查 + 测试
```

格式由 Prettier（`.prettierrc.json`）负责，正确性规则由 ESLint
（`eslint.config.js`，配合 `eslint-config-prettier`）负责；`.editorconfig`
保持编辑器一致。

`npm install` 会安装 Husky 钩子；`.husky/pre-commit` 通过 `lint-staged`
只对本次暂存的文件执行格式化与自动修复。GitHub Actions
（`.github/workflows/ci.yml`）在推送到 `main` 和每个 Pull Request 上，用
Node 20 与 22 运行 `npm run check`。

## 许可证

MIT © Konata9
