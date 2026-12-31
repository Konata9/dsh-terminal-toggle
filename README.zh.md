# @konata9/dsh-terminal-toggle

[![npm version](https://img.shields.io/npm/v/@konata9/dsh-terminal-toggle)](https://www.npmjs.com/package/@konata9/dsh-terminal-toggle)
[![npm downloads](https://img.shields.io/npm/dm/@konata9/dsh-terminal-toggle)](https://www.npmjs.com/package/@konata9/dsh-terminal-toggle)
[![license](https://img.shields.io/npm/l/@konata9/dsh-terminal-toggle)](./LICENSE)

用 **⌘/Ctrl+J** 把 DeepSeek Harness 的终端切换为贴在窗口底部、与对话栏同宽的悬浮面板。面板内每个终端一个标签，可左右分屏，标签名跟随 shell 的当前目录。

[English](README.md) · [npm](https://www.npmjs.com/package/@konata9/dsh-terminal-toggle) · MIT · 需要 DSH 0.4.x

**能力分类**：界面与体验（interface）

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

本插件优先适配 Desktop 应用，快捷键默认值只在 Desktop 生效。

## 演示

![切换终端、新建标签和切换分屏的 GIF 演示](docs/screenshots/demo.gif)

演示依次用 **⌘/Ctrl+J** 展开和隐藏底部面板，用 **Ctrl+Shift+`** 新建终端标签，用 **Ctrl+Shift+5** 切换左右分屏。

## 截图

| 亮色                                                                        | 暗色                                                                       |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![亮色模式下打开的底部终端面板](docs/screenshots/terminal-window-light.png) | ![暗色模式下打开的底部终端面板](docs/screenshots/terminal-window-dark.png) |

标签与分屏：

| 亮色                                                             | 暗色                                                            |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| ![亮色模式下的标签栏](docs/screenshots/terminal-panel-light.png) | ![暗色模式下的标签栏](docs/screenshots/terminal-panel-dark.png) |
| ![亮色模式下的分屏](docs/screenshots/terminal-split-light.png)   | ![暗色模式下的分屏](docs/screenshots/terminal-split-dark.png)   |

## 功能

- **切换终端**（`⌘/Ctrl+J`）：显示或隐藏底部面板，隐藏时 shell 继续运行。
- 标签栏右侧的 **▾** 按钮也可以隐藏底部面板，效果与快捷键一致。
- **新建终端标签**（`` Ctrl+Shift+` ``）：打开面板并新建一个终端。
- **切换终端分屏**（`Ctrl+Shift+5`）：把当前标签和下一个终端左右并排。
- 标签显示终端当前目录的最后一级名称，`cd` 之后自动更新；重名时先补父目录，仍相同才补序号。
- 双击标签或按 F2 就地重命名，自定义标题优先于目录名。
- 面板状态按会话记住，刷新页面后恢复。

## 快捷键

| 操作         | macOS     | Windows / Linux    |
| ------------ | --------- | ------------------ |
| 切换终端     | `⌘J`      | `Ctrl+J`           |
| 新建终端标签 | `` ⌃⇧` `` | `` Ctrl+Shift+` `` |
| 切换终端分屏 | `⌃⇧5`     | `Ctrl+Shift+5`     |

macOS 上后两个快捷键使用 Control，以避开系统截图快捷键和 DSH 自带的 `` Ctrl+` ``、`Cmd/Ctrl+\`。这些默认值仅用于 Desktop；Web 端三个命令默认无绑定。

## 标签与分屏

- 点击标签切换终端；标签栏的 **+** 新建终端；标签上的 × 关闭该终端（会结束对应 shell）；右侧的 **▾** 隐藏面板（shell 继续运行）。
- 分屏按钮把当前标签和下一个终端并排，只有一个终端时先新建第二个。分屏时点击标签会把它放到左侧当前位，再按分屏按钮收回为一个窗格（搭档仍保留为标签）。
- 标签默认显示当前目录的最后一级名称。目录来自 shell 在提示符前发出的 OSC 7（oh-my-zsh、iTerm2 shell integration 等默认支持）；shell 不上报时显示打开时的目录。
- 双击标签名或选中后按 F2 重命名，Enter 或失焦保存，Escape 取消。名称保存在 DSH 的终端对象上，与原生界面同步；改回 shell 默认名（如 `zsh`）即恢复按目录命名。
- 面板只管理自己打开或接管的终端，不改动 DSH 右侧栏。

## 安装

本插件优先适配 Desktop 应用。浏览器（`dsh web`）下可以正常安装使用，但三个命令默认无绑定，需要在 **设置 → 通用 → 编辑快捷键** 中自行绑定。

```sh
# npm（Desktop 应用，推荐）
dsh plugin --profile desktop add @konata9/dsh-terminal-toggle

# GitHub
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle

# 本地目录
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle

# npm（浏览器 / dsh web）
dsh plugin --profile web add @konata9/dsh-terminal-toggle
```

也可以在 Desktop 的 **插件 → 添加插件** 中粘贴包名、Git 地址或本地目录。

npm 页面：<https://www.npmjs.com/package/@konata9/dsh-terminal-toggle>

## 配置

打开 **插件 → dsh-terminal-toggle → Configure**：

- **预热终端**（默认关闭）：为当前会话预先启动一个隐藏终端，首次打开更快。
- **语言**：跟随 DSH / 中文 / English。

保存后即时生效，无需重启。也可以在 profile 的 `cordis.patch.yml` 中设置：

```yaml
- id: terminal-toggle
  config:
    prewarm: true # 默认 false
    language: auto # auto | zh | en
```

## 修改快捷键

**设置 → 通用 → 编辑快捷键**（或 `⌘/Ctrl+/`），找到 **切换终端**、**新建终端标签** 或 **切换终端分屏**，录制新的组合键。

## 权限与数据

- 不联网、无遥测、不依赖任何外部服务：全部通过 DSH 的终端接口在本机完成。
- 面板通过 DSH 的终端接口创建和结束本机 shell；点标签上的 × 会结束对应 shell。
- 面板状态保存在浏览器 localStorage，自定义标签名保存在 DSH 终端对象上，`prewarm` 与 `language` 偏好保存在 profile 配置里。

## 已知限制

- 面板是浮层：浮在对话区之上，不会把对话区往上推；宽度跟随对话栏，高度固定为窗口的 35%（最低 160px），不可拖拽或缩放。
- 关闭面板只是隐藏，shell 不会结束；要结束某个终端请点它标签上的 ×。
- 实时目录依赖 shell 的 OSC 7 上报；不追踪前台进程名，SSH 或全屏程序期间保持上一次本地目录。
- 面板状态（是否打开、标签、当前标签、分屏搭档）按会话保存在浏览器 localStorage 中。
- 面板还没有记录时，会接管已有的悬浮终端标签或一个运行中的右侧栏终端；已退出的终端不会被接管。
- 需要 DeepSeek Harness 0.4.x（`engines.dsh: ^0.4.0-rc.1`）。

## 许可证

MIT © Konata9
