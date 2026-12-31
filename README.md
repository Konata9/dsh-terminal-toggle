# @konata9/dsh-terminal-toggle

[![npm version](https://img.shields.io/npm/v/@konata9/dsh-terminal-toggle)](https://www.npmjs.com/package/@konata9/dsh-terminal-toggle)
[![npm downloads](https://img.shields.io/npm/dm/@konata9/dsh-terminal-toggle)](https://www.npmjs.com/package/@konata9/dsh-terminal-toggle)
[![license](https://img.shields.io/npm/l/@konata9/dsh-terminal-toggle)](./LICENSE)

Toggle the DeepSeek Harness terminal with **Cmd/Ctrl+J** as a floating panel at the bottom of the window, spanning the conversation column. The panel keeps one tab per terminal, can show two side by side, and names each tab after the shell's current directory.

[中文](README.zh.md) · [npm](https://www.npmjs.com/package/@konata9/dsh-terminal-toggle) · MIT · Requires DSH 0.4.x

**Category:** UI & Experience (interface)

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to index this repository and show its plugin information on that site.

The Desktop app is the primary target: the default shortcuts only apply there.

## Demo

![Toggling the terminal, opening a second tab, and toggling split view](docs/screenshots/demo.gif)

The recording runs through **Cmd/Ctrl+J** to toggle the bottom panel, **Ctrl+Shift+`** to add a terminal tab, and **Ctrl+Shift+5** to toggle split view.

## Screenshots

| Light                                                                                  | Dark                                                                                 |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![The bottom terminal panel in light mode](docs/screenshots/terminal-window-light.png) | ![The bottom terminal panel in dark mode](docs/screenshots/terminal-window-dark.png) |

Tabs and split view:

| Light                                                                   | Dark                                                                  |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![The tab bar in light mode](docs/screenshots/terminal-panel-light.png) | ![The tab bar in dark mode](docs/screenshots/terminal-panel-dark.png) |
| ![Split view in light mode](docs/screenshots/terminal-split-light.png)  | ![Split view in dark mode](docs/screenshots/terminal-split-dark.png)  |

## Features

- **Toggle terminal** (`Cmd/Ctrl+J`) shows or hides the bottom panel; shells keep running while it is hidden.
- The **▾** button at the right of the tab bar hides the bottom panel too.
- **New terminal tab** (`` Ctrl+Shift+` ``) opens the panel and adds a terminal.
- **Toggle terminal split** (`Ctrl+Shift+5`) shows the active tab and the next terminal side by side.
- Each tab shows the last segment of the terminal's current directory and follows `cd`; duplicates get a parent folder first, then a number.
- Double-click a tab or press F2 to rename it in place; a custom title wins over the directory name.
- The panel state is remembered per session and restored after a page reload.

## Keyboard shortcuts

| Action                | macOS     | Windows / Linux    |
| --------------------- | --------- | ------------------ |
| Toggle terminal       | `⌘J`      | `Ctrl+J`           |
| New terminal tab      | `` ⌃⇧` `` | `` Ctrl+Shift+` `` |
| Toggle terminal split | `⌃⇧5`     | `Ctrl+Shift+5`     |

The last two use **Control** on macOS to avoid the system screenshot shortcut and DSH's own `` Ctrl+` `` and `Cmd/Ctrl+\`. These defaults are for the Desktop app only; on Web all three commands ship unbound.

## Tabs and split view

- Click a tab to switch terminals, **+** to create one, × on a tab to close that terminal (which ends its shell), or **▾** at the right to hide the panel while its shells keep running.
- The split button shows the active tab and the next terminal side by side, creating a second terminal when only one exists. While split, clicking a tab makes it the active left pane; pressing the split button again returns to one pane and keeps the partner as a tab.
- A tab shows the last segment of the current directory. The directory comes from OSC 7 that the shell reports before its prompt (supported by oh-my-zsh, iTerm2 shell integration, and others); without that report the tab keeps the launch directory.
- Double-click a tab name, or focus a tab and press F2, to rename it. Enter or leaving the field saves, Escape cancels, and the name lives on the DSH terminal object, so native views stay in sync. Renaming it back to the shell's default name (such as `zsh`) restores directory naming.
- The panel manages only the terminals it opens or adopts and leaves DSH's right sidebar untouched.

## Install

This plugin is built for the Desktop app first. In a browser (`dsh web`) it installs and works, but the three commands ship unbound, so bind them in **Settings → General → Edit shortcuts**.

```sh
# npm (Desktop app, recommended)
dsh plugin --profile desktop add @konata9/dsh-terminal-toggle

# GitHub
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle

# local directory
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle

# npm (browser / dsh web)
dsh plugin --profile web add @konata9/dsh-terminal-toggle
```

In the Desktop app you can also use **Plugins → Add plugin** and paste the package name, Git address, or local directory.

npm page: <https://www.npmjs.com/package/@konata9/dsh-terminal-toggle>

## Configure

Open **Plugins → dsh-terminal-toggle → Configure**:

- **Prewarm terminal** (off by default) starts one hidden terminal for the current session so the first open is faster.
- **Language**: Follow DSH / 中文 / English.

Changes apply immediately, with no restart. You can also set them in your profile's `cordis.patch.yml`:

```yaml
- id: terminal-toggle
  config:
    prewarm: true # default false
    language: auto # auto | zh | en
```

## Rebind the shortcuts

Open **Settings → General → Edit shortcuts** (or `Cmd/Ctrl+/`), find **Toggle terminal**, **New terminal tab**, or **Toggle terminal split**, and record a new combination.

## Permissions and data

- No network access, no telemetry, and no external services: everything runs locally through DSH's terminal API.
- The panel creates and closes local shells through DSH's terminal controller; the × on a tab ends that shell.
- The panel state lives in the browser's local storage, custom tab names are stored on the DSH terminal objects, and the `prewarm` and `language` preferences are stored in your profile configuration.

## Known limitations

- The panel is a floating overlay: it sits above the conversation and does not push it up. Its width follows the conversation column, its height is fixed at 35% of the window (minimum 160px), and it cannot be dragged or resized.
- Hiding the panel does not end any shell; close a terminal with the × on its tab.
- The live directory depends on the shell reporting OSC 7. The plugin does not track foreground process names and keeps the last local directory while SSH or a full-screen program owns the prompt.
- The panel state (open, tabs, active tab, split partner) is stored per session in the browser's local storage.
- When the panel has no record yet, it adopts existing floating terminal tabs or one running right-sidebar terminal; exited terminals are not adopted.
- Requires DeepSeek Harness 0.4.x (`engines.dsh: ^0.4.0-rc.1`).

## License

MIT © Konata9
