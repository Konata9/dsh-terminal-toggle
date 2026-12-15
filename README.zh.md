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
| **窗口底部** | 终端已浮在底部 → 收回侧栏并收起（隐藏，进程保留）。终端未浮出 → 浮出为贴底、铺满宽度的面板。没有终端 → 新建并浮出。 |

内置的 `Ctrl+\``（新建终端）不受影响。

## 安装

从 GitHub 安装（无构建脚本，无需授权构建）：

```sh
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle#v0.1.0
```

或从本地目录安装：

```sh
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle
```

也可以在 Desktop 的 **插件 → 添加插件** 中粘贴 Git 地址或本地目录。

## 配置展开位置

打开 **插件 → 终端切换 → Configure**，选择 **右侧栏** 或 **窗口底部**，然后 **保存**。
**恢复默认** 会清除自定义值。

该配置是 Host 的 volatile 字段，保存后即时生效，无需重启。也可以在 profile 的
`cordis.patch.yml` 中设置：

```yaml
- id: terminal-toggle
  config:
    position: bottom   # 或 right
```

## 语言

插件跟随 DSH 的界面语言，命令名称、配置页和插件页描述都提供完整的中文（`zh`）与英文（`en`）文案。DSH 默认使用系统语言，找不到时回退到英文；可在 **设置 → 通用 → 语言** 中修改，插件即时生效，无需重启。

## 修改快捷键

**设置 → 通用 → 编辑快捷键**（或 `⌘/Ctrl+/`），找到 **切换终端**，录制新的组合键。
Web 端该命令默认无快捷键（浏览器不允许 `Mod+J`），可手动绑定一个允许的组合。

## 限制

- 底部面板是**浮层**：浮在对话区之上，不会把对话区往上推。可拖动、缩放；上次矩形会被
  记住，下次显示时恢复。
- 隐藏底部面板会把它收回右侧栏并收起该栏。若侧栏当时还显示着别的标签，会一并收起。
  切换不会结束 shell 进程。
- 有多个终端标签时，优先上次活动的那个，否则取第一个；不轮换。
- 插件依赖 DSH 客户端服务（`ctx.shortcuts`、`ctx.sidebarRight`）与 `plugins.row.config`
  插槽，均为内部 API。`engines.dsh` 锁定为 `^0.3.0-rc.2`；更新的 DSH 可能拒绝加载，
  需核对后放宽范围。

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
