# @konata9/dsh-terminal-toggle

Toggle the DeepSeek Harness terminal with **Cmd/Ctrl+J** as a floating panel at
the **bottom of the window**, spanning the conversation column like the VS Code
panel toggle. The panel keeps one tab per terminal and can show two terminals
side by side. **This plugin provides only that bottom panel.** The right sidebar
and its terminal are DSH's native UI; this plugin adds no right-sidebar feature
and makes no changes to it.

[中文](README.zh.md) · MIT · DSH `0.3.x`

![DeepSeek Harness in a new session with the floating terminal panel open at the bottom](docs/screenshots/terminal-window.png)

_The plugin's terminal panel open in a new DeepSeek Harness session._

## What it does

This plugin adds three separate commands: **Toggle terminal** on `Cmd/Ctrl+J`
shows or hides a floating terminal panel at the bottom, instead of spawning a
new terminal every press; **New terminal tab** on `` Ctrl+Shift+` `` opens the panel
and adds a terminal; and **Toggle terminal split** on `Ctrl+Shift+5`
opens the panel in split view or toggles it. The shell keeps running while the
panel is hidden. DSH's right sidebar and its terminal, tabs, buttons, and
shortcuts are native DSH features, are not part of this plugin, and are left
unchanged.

| Terminal state                   | Press `Cmd/Ctrl+J`                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| Panel open                       | Slide the panel down and keep it hidden in place (processes alive, right sidebar untouched). |
| Panel closed, tabs remembered    | Show the panel again with its active tab and split view.                                     |
| First open, live terminal exists | Float that terminal as the first panel tab.                                                  |
| No usable terminal               | Create one sized for the panel and float it.                                                 |

DSH's built-in **New terminal** shortcut (`` Ctrl+` ``) and every native
right-sidebar shortcut are DSH functionality and are left untouched.

## Keyboard shortcuts

| Action                | macOS     | Windows / Linux    |
| --------------------- | --------- | ------------------ |
| Toggle terminal       | `⌘J`      | `Ctrl+J`           |
| New terminal tab      | `` ⌃⇧` `` | `` Ctrl+Shift+` `` |
| Toggle terminal split | `⌃⇧5`     | `Ctrl+Shift+5`     |

The two new shortcuts use **Control** on macOS; `⌘⇧5` is the system screenshot
shortcut. They also avoid DSH's own `` Ctrl+` `` (New terminal) and
`Cmd/Ctrl+\` (split pane). These defaults are for the Desktop app only. On
Web all three commands ship unbound, so bind combinations DSH allows in Settings.

## Tabs and split view

The panel's tab bar lists its own terminals. Each terminal has one tab; click
the label to switch to it. The **+** button (or **New terminal tab**) creates
another terminal and makes it active, and the × on a tab closes that terminal
(which ends its shell, unlike hiding the panel with `Cmd/Ctrl+J`). The split
button (or **Toggle terminal split**) shows the active tab and the next terminal
tab side by side; with only one terminal, it creates the second one first.
While split, clicking a tab makes it the active left pane, clicking the split
partner swaps the two panes, and clicking the split button again returns to one
pane. The partner stays open as a tab.

By default a tab shows the last segment of its terminal's directory and follows
the shell's current directory as you `cd`. Duplicate folders are first
distinguished by the shortest different parent suffix from the latest paths and
only then numbered; a custom title set by the user or an Agent takes precedence.
Double-click a tab name, or focus a tab and press F2, to rename it in place.
Enter or leaving the field saves, Escape cancels, and the name lives on the DSH
terminal object, so the panel and native views stay in sync. The live directory
comes from OSC 7 reported by the shell before its prompt (supported by oh-my-zsh,
iTerm2 shell integration, and others); without that report the tab keeps the
launch directory. The last reported directory is remembered per terminal and
reused after a reload. The plugin still does not track foreground process names
and keeps the last local directory while SSH or another program owns the prompt.

![The floating terminal panel with two tabs and terminal output](docs/screenshots/terminal-panel.png)

_Detail: a directory-named tab and a second tab renamed in place to "Build logs"._

![Two terminals side by side in the bottom panel](docs/screenshots/terminal-split.png)

_Split view: a directory-named tab beside a tab renamed in place to "Build logs"._

The new-terminal shortcut opens a closed panel too, appends to its saved record
if one exists, and otherwise starts a fresh panel without adopting an existing
terminal. The split shortcut opens a closed panel and leaves split view on
(even if a split was remembered), then toggles it off and on while the panel
stays open.

The panel manages the terminals it opens: when the panel has no record yet,
opening it with `Cmd/Ctrl+J` or **Toggle terminal split** adopts existing
floating terminal tabs, or one live right-sidebar terminal. Later terminals are
created with **+**, **New terminal tab**, or **Toggle terminal split** when only
one exists. Managed tabs are floated; DSH's other right-sidebar terminal tabs
keep their own shortcuts and layout. Tab ids, the active tab, the split partner,
and whether the panel was open are stored per session, so DSH's restored
floating layout reconnects after a page reload.

## Install

From npm:

```sh
dsh plugin --profile desktop add @konata9/dsh-terminal-toggle
```

From GitHub (no build scripts, no build authorization needed):

```sh
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle
```

Pin a release with `#v0.1.0` once that tag exists on the repository.

Or from a local checkout:

```sh
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle
```

In the Desktop app you can also use **Plugins → Add plugin** and paste the
package name, Git address, or local directory.

## Configure

Open **Plugins → dsh-terminal-toggle → Configure**, optionally enable **Prewarm
terminal**, choose the **Language** (Follow DSH / 中文 / English), then **Save**.
**Restore default** clears the overrides.

The preferences are volatile Host config fields, so they apply live without a
restart. You can also set them in your profile's `cordis.patch.yml`:

```yaml
- id: terminal-toggle
  config:
    prewarm: true # default false
    language: auto # auto | zh | en
```

A profile patch replaces the row's `config` wholesale, so restate every field
you want to keep.

## Performance

The first open is faster than the plain DSH flow in three ways:

- A new terminal is created by the plugin at the panel's own grid size and the
  tab opens already bound to that terminal, so the first screen is rendered at
  the final size and the cursor stays visible.
- That path skips the full shell discovery the built-in terminal performs twice
  for a new terminal (before create, and again inside create). A shell remembered
  by the terminal guide (`dsh.terminal.shell`) is still honored; otherwise the
  execution environment's default shell is used.
- **Prewarm terminal** (off by default) starts one hidden terminal for the
  session on screen after a short idle delay, sized for the bottom panel, so the
  first `Cmd/Ctrl+J` attaches instead of creating. It is closed when the session
  leaves the screen, when the preference is turned off, or when a terminal tab
  appears.

The lazy-loaded xterm renderer and the shell process itself are still DSH's
cost, so the very first terminal in a page load can still take a moment.

## Language

The plugin ships complete Chinese (`zh`) and English (`en`) text for the command
label and the Configure page. By default it follows DSH's UI language, which
defaults to your system language and falls back to English; change that in
**Settings → General → Language**.

To override the language for this plugin only, open **Plugins → dsh-terminal-toggle →
Configure → Language** and pick **Follow DSH**, **中文**, or **English**, then
**Save**. The command label and the Configure page update live, with no restart.

The name this plugin shows in the Plugins list is `dsh-terminal-toggle`. The
package ships display metadata in English (`locale/en.json`) and Chinese
(`locale/zh.json`); other DSH UI languages fall back to English.

## Rebind the shortcuts

**Settings → General → Edit shortcuts** (or `Cmd/Ctrl+/`), find **Toggle
terminal**, **New terminal tab**, or **Toggle terminal split**, and record a new
combination. On Web all three commands ship unbound (browsers reject or
intercept these desktop defaults); bind allowed combinations there manually.

## Limitations

- The bottom panel is a **floating overlay**: it sits above the conversation and
  does not push the conversation up. Its width follows the conversation column
  so the left and right menus stay uncovered. Its height is fixed at 35% of the
  window (minimum 160px); the tab bar is not draggable and there is no resize
  grip.
- Each managed pane hides dockkit's native title bar and corner resize grip and
  uses the plugin's tab bar instead, so it cannot be resized or returned to the
  sidebar from its header. Close a terminal with the × on its tab.
- The panel's width is re-measured every time it opens, including from hidden,
  so opening or closing a menu while it is hidden is picked up. While the panel
  stays open, a window resize is followed; other layout changes may not be
  reflected until the next toggle.
- When the panel has no record yet, an exited right-sidebar terminal is not
  adopted by **Toggle terminal** or **Toggle terminal split**: those actions use
  a live terminal or create one, and leave the exited tab open so its output is
  kept. Those actions take over terminal tabs that are already floating as they
  are.
- Closing the bottom panel slides its tab bar and terminal panes down together
  through the bottom edge, then hides the panes in place (hidden, not focusable)
  and removes the tab bar. This plugin does not add to or modify DSH's native
  right sidebar, and the shell process is never terminated by the toggle. With
  `prefers-reduced-motion` the slide is skipped.
- The panel's open state, its tab ids, the active tab, and the split partner are
  remembered per session in the browser's local storage, so a hidden panel
  stays hidden and an open panel with its split view reconnects after a page
  reload.
- An existing terminal created in the right sidebar (or by DSH's **New terminal**) has
  the sidebar's grid size; when it is shown at the bottom it is fitted again and
  a program that does not repaint on resize may still need a scroll until the
  shell redraws. New terminals created for the panel are sized for it.
- Prewarm keeps one hidden shell for the session on screen. It uses one of the
  session's terminal slots and is left to DSH's idle reclamation if the page is
  reloaded before it is used.
- The plugin uses DSH client services (`ctx.shortcuts`, `ctx.sidebarRight`,
  `ctx.webTerminals`, `ctx.locale`, `ctx.slots`, `ctx.timer`, the terminal
  Remote), the `plugins.row.config` slot, and the `shell.overlay` slot, which
  are internal APIs. `ctx.sidebarRight` is used only as DSH's existing
  floating-terminal host; this plugin adds no right-sidebar feature.
  `engines.dsh` pins it to `^0.3.0-rc.2`; a newer DSH may refuse it until the
  range is reviewed.
- Hiding the bottom panel in place relies on dockkit's floating-pane DOM markers
  (`[data-sidebar-right-session]`, `[data-dockkit-float]`, and the tab title's
  `[data-sidebar-right-tab]`) and on inline styles written to that pane; the tab
  bar replaces dockkit's native header. Its width is read from the conversation
  column's own element (`[data-conversation-content]`). These are internal to
  DSH; a DSH update that changes them would break hiding, session isolation, tab
  layout, or the column width until this plugin is updated.

## Compatibility

Targets DeepSeek Harness `0.3.x`. API and DOM marker usage was checked against
DeepSeek Harness Desktop `0.3.0-rc.3` source. The test suite uses stubs and does
not exercise a live Desktop window. The shortcut defaults are declared for
Desktop macOS/Windows/Linux only.

## Development

Plain JavaScript, no build step.

```sh
node --test          # unit tests
npm run lint         # ESLint (flat config)
npm run format:check # Prettier check
npm run format       # rewrite with Prettier
npm run check        # lint + format check + tests
npm run setup        # install the Husky hooks (once, after npm install)
```

Prettier (`.prettierrc.json`) owns formatting and ESLint (`eslint.config.js`,
with `eslint-config-prettier`) owns correctness rules; `.editorconfig` keeps
editors consistent.

The package ships no install script, so installing it runs none of the
project's scripts and needs no build authorization. Run `npm run setup` once
after `npm install` to install the Husky hooks; `.husky/pre-commit` runs
`lint-staged`, so a commit formats and fixes only the files it stages. GitHub Actions
(`.github/workflows/ci.yml`) runs `npm run check` on Node 20 and 22 for every
push to `main` and every pull request.

### Publishing

Publishing runs on GitHub Actions with npm trusted publishing (OIDC); no npm
token is stored in the repository. Trusted publishing can only be configured
once the package exists on npm, so publish the first version once from a
logged-in terminal (enter your 2FA code when prompted):

```sh
npm publish --access public
```

Then open the package on npmjs.com under **Settings → Trusted Publishing →
Add GitHub Actions** and use:

- Organization or user: `Konata9`
- Repository: `dsh-terminal-toggle`
- Workflow filename: `publish.yml`
- Environment name: leave empty
- Allowed actions: enable **npm publish**

Save it, then make the next release within two days; an unused trusted
publisher configuration expires. If it expires, delete it and add it again.

To publish a new version, update `version` in `package.json`, run
`npm run check`, commit and push `main`, then push a matching tag:

```sh
git tag v0.1.1
git push origin v0.1.1
```

The `v*` tag triggers `.github/workflows/publish.yml`. It verifies that the tag
is exactly `v` plus the `package.json` version, runs the full check, and
publishes with npm provenance. It authenticates through GitHub's OIDC token
(`id-token: write`), so it needs npm CLI 11.5.1 or newer and no repository
secret.

## License

MIT © Konata9
