# @konata9/dsh-terminal-toggle

用 **⌘/Ctrl+J** 切换 DeepSeek Harness 的终端，效果类似 VS Code 的面板开关。可选择终端的
展开位置：**右侧栏**（默认），或浮出为铺满宽度、贴住**窗口底部**的面板。

[English](README.md) · MIT · DSH `0.3.x`

## 功能

DSH 自带右侧栏终端，其「新建终端」命令默认绑定 `Ctrl+\``。本插件新增一个独立的
**切换终端**命令，绑定 `⌘/Ctrl+J`：显示或隐藏终端，而不是每按一次就新建一个。隐藏时
shell 继续运行。

| 展开位置 | 按下 `⌘/Ctrl+J` |
| --- | --- |
| **右侧栏**（默认） | 终端正在侧栏显示 → 收起侧栏。终端未显示 → 展开并聚焦。没有终端 → 新建一个。 |
| **窗口底部** | 终端已浮在底部 → 向下滑出并原地隐藏（进程保留，右侧栏不受影响）。终端未浮出 → 浮出为贴底、铺满宽度的面板。没有终端 → 新建并浮出。 |

内置的 `Ctrl+\``（新建终端）不受影响。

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

打开 **插件 → dsh-terminal-toggle → Configure**，选择 **右侧栏** 或 **窗口底部**，然后 **保存**。
可以同时开启 **预热终端**，并在 **语言** 中选择 **跟随 DSH / 中文 / English**。
**恢复默认** 会清除所有自定义值。

该配置是 Host 的 volatile 字段，保存后即时生效，无需重启。也可以在 profile 的
`cordis.patch.yml` 中设置：

```yaml
- id: terminal-toggle
  config:
    position: bottom   # 或 right
    prewarm: true      # 默认 false
    language: auto     # auto | zh | en
```

profile 中的补丁会整段替换该行的 `config`，需要保留的字段要一并写出；只写
`position` 时 `prewarm` 会回到默认值。

## 性能

首次打开在三个方面比 DSH 原生流程更快：

- 新建终端由插件直接按面板的网格尺寸创建，标签打开时就已经绑定到该终端；首屏按最终尺寸渲染，光标保持在可视区。
- 这条路径省掉了内置终端新建时做的两次完整 shell 探测（创建前一次，创建内又一次）。终端指南记住的 shell（`dsh.terminal.shell`）仍会使用；没有则用执行环境的默认 shell。
- **预热终端**（默认关闭）在当前会话上屏后空闲一小段时间，预先启动一个隐藏终端，首次 `⌘/Ctrl+J` 只需附着而不是创建。会话切走、关闭该开关、或出现终端标签时会关闭它。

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

- 底部面板是**浮层**：浮在对话区之上，不会把对话区往上推。可拖动、缩放；上次矩形会被
  记住，下次显示时恢复。
- 关闭底部面板时会把它向下滑出底边，然后原地隐藏（不可见、不可聚焦）。右侧栏、它的标签
  以及展开/收起状态都不会被改动，切换也不会结束 shell 进程。系统开启"减少动态效果"时
  跳过滑动。
- 隐藏状态按会话记在浏览器的 localStorage 中，刷新页面后仍保持隐藏。把位置切回**右侧栏**
  时面板会收回侧栏。
- 在右侧栏（或**新建终端**）里已有的终端使用侧栏的网格尺寸；把它显示到底部时会重新 fit，
  不响应 resize 的程序可能要等 shell 重绘或手动滚动一下。底部模式新建的终端按面板尺寸创建。
- 有多个终端标签时，优先上次活动的那个，否则取第一个；不轮换。
- 预热会在当前会话保留一个隐藏 shell，占用一个终端名额；若在使用前刷新页面，由 DSH 的空闲回收处理。
- 插件依赖 DSH 客户端服务（`ctx.shortcuts`、`ctx.sidebarRight`、`ctx.webTerminals`、
  terminal Remote）与 `plugins.row.config` 插槽，均为内部 API。`engines.dsh` 锁定为
  `^0.3.0-rc.2`；更新的 DSH 可能拒绝加载，需核对后放宽范围。
- 底部面板的"原地隐藏"依赖 dockkit 浮窗的 DOM 标记（`[data-dockkit-float]` 与标签标题上的
  `[data-sidebar-right-tab]`），以及写入该面板的内联样式。这些属于 DSH 内部实现；若 DSH
  更新后改变它们，隐藏会失效，需要同步更新本插件。

## 兼容性

已在 DeepSeek Harness Desktop `0.3.0-rc.2`（macOS）验证。快捷键默认值仅声明
Desktop 的 macOS/Windows/Linux。

## 开发

纯 JavaScript，无构建步骤。

```sh
node --test
```

## 许可证

MIT © Konata9
