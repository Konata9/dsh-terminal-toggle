# @konata9/dsh-terminal-toggle

用 **⌘/Ctrl+J** 把 DeepSeek Harness 的终端切换为贴在**窗口底部**、与对话栏同宽的悬浮面板，
效果类似 VS Code 的面板开关。面板内每个终端各占一个标签，并可左右并排显示两个终端。
**本插件只提供这个底部面板，不新增右侧栏功能。** 右侧栏及其终端是 DSH 原生界面，本插件
不会改动它。

[English](README.md) · MIT · DSH `0.3.x`

![DeepSeek Harness 新会话中打开的底部悬浮终端面板](docs/screenshots/terminal-window.png)

_新会话中打开的终端面板。_

## 功能

本插件新增三个独立命令：**切换终端**（`⌘/Ctrl+J`）在底部显示或隐藏悬浮终端面板，而不是
每按一次就新建一个终端；**新建终端标签**（`` Ctrl+Shift+` ``）打开面板并新建一个终端；
**切换终端分屏**（`Ctrl+Shift+5`）打开面板并进入分屏或切换分屏。面板隐藏时 shell 继续运行。
DSH 右侧栏及其终端、标签、按钮和快捷键均由 DSH 原生提供，不属于本插件，也不会被本插件改动。

| 终端状态                   | 按下 `⌘/Ctrl+J`                                      |
| -------------------------- | ---------------------------------------------------- |
| 面板已打开                 | 向下滑出并原地隐藏面板（进程保留，右侧栏不受影响）。 |
| 面板关闭、已记住标签       | 按记住的当前标签和分屏状态重新显示面板。             |
| 首次打开且存在运行中的终端 | 将该终端浮出，作为面板的第一个标签。                 |
| 没有可用终端               | 新建一个按面板尺寸创建的终端并浮出。                 |

DSH 原生的 `` Ctrl+` ``（新建终端）以及右侧栏快捷键均属于 DSH，不会被本插件改动。

## 快捷键

| 操作         | macOS     | Windows / Linux    |
| ------------ | --------- | ------------------ |
| 切换终端     | `⌘J`      | `Ctrl+J`           |
| 新建终端标签 | `` ⌃⇧` `` | `` Ctrl+Shift+` `` |
| 切换终端分屏 | `⌃⇧5`     | `Ctrl+Shift+5`     |

两个新快捷键在 macOS 上都使用 **Control**，因为 `⌘⇧5` 是系统截图快捷键；它们也避开了 DSH
自带的 `` Ctrl+` ``（新建终端）和 `Cmd/Ctrl+\`（分屏窗格）。这些默认值仅用于 Desktop 应用；
Web 端三个命令都不默认绑定，可在设置中绑定 DSH 允许的组合。

## 标签与分屏

面板的标签栏只列出它自己管理的终端。每个终端一个标签，点击标签切换；标签栏的 **+**
（或 **新建终端标签** 快捷键）新建一个终端并设为当前，标签上的 × 关闭该终端（会结束对应
shell，与用 `⌘/Ctrl+J` 隐藏面板不同）。分屏按钮（或 **切换终端分屏** 快捷键）会把当前
标签和标签列表中的下一个终端左右并排；只有一个终端时会先新建第二个。分屏状态下点击标签
会把它放到左侧当前位，点击当前分屏搭档会交换左右，再次点击分屏按钮则收回为一个窗格，
搭档仍保留为标签。

标签默认显示终端所在目录的最后一级名称，并会跟随 shell 的当前目录实时变化；目录相同或重名时，
会先用最新路径的父目录区分，仍无法区分才补序号。当前目录来自 shell 在提示符前发出的 OSC 7
（oh-my-zsh、iTerm2 shell integration 等默认支持）；shell 没有上报时，标签仍显示打开时的目录。
用户或 Agent 为终端设置的自定义标题优先显示。双击标签名或选中标签后按 F2 可就地重命名，Enter
或失焦保存，Escape 取消；名称保存在 DSH 的终端对象上，标签栏和原生界面会同步。实时目录按终端
记住，页面刷新后先沿用上次的值；仍不追踪前台进程名，SSH 或其他程序占用提示符期间保持上一次
本地目录。

![带两个终端标签和命令输出的底部悬浮终端面板](docs/screenshots/terminal-panel.png)

_细节：标签栏里的目录名标签，以及就地重命名为 “Build logs” 的第二个标签。_

![底部面板中左右并排的两个终端](docs/screenshots/terminal-split.png)

_分屏视图：按目录命名的标签，旁边是就地重命名为 “Build logs” 的标签。_

新建终端快捷键在面板关闭时也会打开面板：有保存的记录就追加到记录里，否则直接新建面板，
不会接管已有终端。分屏快捷键在面板关闭时会打开面板并保持分屏开启（即使记录里已有分屏），
面板保持打开时再次按下则切换分屏开关。

面板只管理它打开的终端：面板还没有记录时，用 `⌘/Ctrl+J` 或 **切换终端分屏** 打开会接管
已有的悬浮终端标签，或一个正在运行的右侧栏终端；之后的新终端由 **+**、新建终端快捷键创建，
分屏快捷键在只有一个终端时也会新建第二个。被接管的标签都会浮出；DSH 右侧栏的其他终端标签
保留自己的快捷键和布局。标签 id、当前标签、分屏搭档以及面板是否打开都会按会话保存，页面
刷新后能与 DSH 恢复的悬浮布局重新接上。

## 安装

从 npm 安装：

```sh
dsh plugin --profile desktop add @konata9/dsh-terminal-toggle
```

从 GitHub 安装（无构建脚本，无需授权构建）：

```sh
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle
```

发布 tag 后可以改用 `#v0.1.0` 固定版本。

或从本地目录安装：

```sh
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle
```

也可以在 Desktop 的 **插件 → 添加插件** 中粘贴包名、Git 地址或本地目录。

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

**设置 → 通用 → 编辑快捷键**（或 `⌘/Ctrl+/`），找到 **切换终端**、**新建终端标签** 或
**切换终端分屏**，录制新的组合键。Web 端三个命令默认都无快捷键（浏览器会拒绝或拦截这些
桌面组合），可手动绑定一个允许的组合。

## 限制

- 底部面板是**浮层**：浮在对话区之上，不会把对话区往上推。宽度跟随中间对话区，左右菜单栏
  不会被遮挡。高度固定为窗口高度的 35%（最低 160px）；标签栏不可拖动，也没有缩放握把。
- 每个受管窗格都会隐藏 dockkit 自带的标题栏与右下角缩放握把，改用插件自己的标签栏；
  因此无法从标题栏缩放或收回侧栏。关闭某个终端请点其标签上的 ×。
- 面板每次打开（包括从隐藏状态恢复）都会重新测量宽度，因此隐藏期间开合左右菜单栏会在下次
  打开时生效；面板保持打开时，窗口尺寸变化会跟随，其他布局变化可能要等到下一次切换才会反映。
- 面板还没有记录时，右侧栏中 shell 已退出的终端不会被 **切换终端** 或 **切换终端分屏**
  接管：这两个动作会使用运行中的终端或新建一个，已退出的标签保持打开，它的输出仍然保留。
  这两个动作会按原样接管已经悬浮的终端标签。
- 关闭底部面板时，标签栏与终端窗格会一起向下滑出底边，然后原地隐藏窗格（不可见、不可聚焦）
  并移除标签栏。右侧栏的展开/收起状态及其他标签都不会被改动；本插件不新增也不修改 DSH
  原生右侧栏。切换不会结束 shell 进程。系统开启"减少动态效果"时跳过滑动。
- 面板是否打开、标签 id、当前标签与分屏搭档都会按会话记在浏览器的 localStorage 中，
  因此刷新页面后隐藏状态仍保持隐藏，打开的面板与分屏也会重新接上。
- 在右侧栏（或 DSH 的**新建终端**）里已有的终端使用侧栏的网格尺寸；把它显示到底部时会重新 fit，
  不响应 resize 的程序可能要等 shell 重绘或手动滚动一下。为面板新建的终端按面板尺寸创建。
- 预热会在当前会话保留一个隐藏 shell，占用一个终端名额；若在使用前刷新页面，由 DSH 的空闲回收处理。
- 插件使用 DSH 客户端服务（`ctx.shortcuts`、`ctx.sidebarRight`、`ctx.webTerminals`、
  `ctx.locale`、`ctx.slots`、`ctx.timer`、terminal Remote）、`plugins.row.config` 与
  `shell.overlay` 插槽，均为内部 API。
  `ctx.sidebarRight` 只用来复用 DSH 已有的终端浮窗机制；本插件不新增任何右侧栏功能。
  `engines.dsh` 锁定为 `^0.3.0-rc.2`；更新的 DSH 可能拒绝加载，需核对后放宽范围。
- 底部面板的"原地隐藏"依赖 dockkit 浮窗的 DOM 标记（`[data-dockkit-float]` 与标签标题上的
  `[data-sidebar-right-tab]`），以及写入该面板的内联样式；标签栏会替换 dockkit 自带标题栏，
  会话标记 `[data-sidebar-right-session]` 用于区分"布局还在加载"和"布局确实为空"。面板宽度
  则读取对话区自身的元素（`[data-conversation-content]`）。这些属于 DSH 内部实现；若 DSH
  更新后改变它们，隐藏、会话隔离、标签布局或宽度跟随会失效，需要同步更新本插件。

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
npm run setup        # 安装 Husky 钩子（npm install 后执行一次）
```

格式由 Prettier（`.prettierrc.json`）负责，正确性规则由 ESLint
（`eslint.config.js`，配合 `eslint-config-prettier`）负责；`.editorconfig`
保持编辑器一致。

包内不含安装脚本，安装时不会执行项目脚本，也不需要构建授权。`npm install` 后执行一次
`npm run setup` 安装 Husky 钩子；`.husky/pre-commit` 通过 `lint-staged`
只对本次暂存的文件执行格式化与自动修复。GitHub Actions
（`.github/workflows/ci.yml`）在推送到 `main` 和每个 Pull Request 上，用
Node 20 与 22 运行 `npm run check`。

### 发布

发布由 GitHub Actions 通过 npm trusted publishing（OIDC）执行，仓库中不保存
npm token。Trusted publishing 只能为已经在 npm 上存在的包配置，因此首次发布请
先在已登录 npm 的本地终端执行一次（按提示输入 2FA 验证码）：

```sh
npm publish --access public
```

然后在 npmjs.com 打开发布后的包，进入 **Settings → Trusted Publishing →
Add GitHub Actions**，填写：

- Organization or user：`Konata9`
- Repository：`dsh-terminal-toggle`
- Workflow filename：`publish.yml`
- Environment name：留空
- Allowed actions：勾选 **npm publish**

保存后请在两天内发布下一个版本；未使用的 trusted publisher 配置会过期。
过期后删除并重新添加即可。

发布新版本时，先更新 `package.json` 的 `version`，运行 `npm run check`，提交并
推送 `main`，再推送对应的 tag：

```sh
git tag v0.1.1
git push origin v0.1.1
```

`v*` tag 会触发 `.github/workflows/publish.yml`：检查 tag 是否正好是 `v` 加
`package.json` 的版本号，运行完整检查，并按 npm provenance 发布。它通过
GitHub 的 OIDC token（`id-token: write`）认证，因此需要 npm CLI 11.5.1 或更高，
不需要仓库 secret。

## 许可证

MIT © Konata9
