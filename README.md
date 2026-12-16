# @konata9/dsh-terminal-toggle

Toggle the DeepSeek Harness terminal with **Cmd/Ctrl+J** as a full-width floating
panel at the **bottom of the window**, like the VS Code panel toggle. DSH's
right-sidebar terminal keeps its own shortcuts; this plugin does not change
them.

[中文](README.zh.md) · MIT · DSH `0.3.x`

## What it does

DSH already ships a right-sidebar terminal with its own shortcuts (its **New
terminal** command is bound to `Ctrl+\``). This plugin adds a separate **Toggle
terminal** command on `Cmd/Ctrl+J` that shows or hides the terminal as a bottom
panel instead of spawning a new one every press. The shell keeps running while
the panel is hidden; the right sidebar's open state and other tabs are not
changed.

| Terminal state              | Press `Cmd/Ctrl+J`                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| Floated at the bottom       | Slide the panel down and keep it hidden in place (process alive, right sidebar untouched). |
| Docked in the right sidebar | Float it out as a full-width bottom panel.                                                 |
| No terminal tab             | Create one sized for the panel and float it.                                               |

`Ctrl+\`` (the built-in **New terminal**) and the right-sidebar terminal's own
shortcuts are left untouched.

## Install

From GitHub (no build scripts, no build authorization needed):

```sh
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle
```

Pin a release with `#v0.1.0` once that tag exists on the repository.

Or from a local checkout:

```sh
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle
```

In the Desktop app you can also use **Plugins → Add plugin** and paste the Git
address or the local directory.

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

## Rebind the key

**Settings → General → Edit shortcuts** (or `Cmd/Ctrl+/`), find **Toggle terminal**,
and record a new combination. On Web the command ships unbound (browsers do not
allow `Mod+J`); bind an allowed combination there manually.

## Limitations

- The bottom panel is a **floating overlay**: it sits above the conversation and
  does not push the conversation up. Its width follows the conversation column,
  so the left and right menus stay uncovered; you can still drag it by its
  header, and the vertical placement you leave behind is remembered for the next
  show.
- The panel removes dockkit's dock button and corner resize grip: it is a fixed
  bottom overlay, so it cannot be resized or returned to the sidebar from its
  header. Close the tab to remove it.
- The panel's width is re-measured every time it opens, including from hidden,
  so opening or closing a menu while it is hidden is picked up. While the panel
  stays open a menu change is not followed until the next toggle.
- A terminal whose shell has exited is not toggled back to: the shortcut opens a
  new terminal instead and leaves the exited tab open, so its output is kept.
- Closing the bottom panel slides it down through the bottom edge and leaves it
  floated but out of sight (hidden, not focusable). The right sidebar's
  open/closed state and its other tabs are not changed, and the shell process is
  never terminated by the toggle. With `prefers-reduced-motion` the slide is
  skipped.
- The hidden state is remembered per session in the browser's local storage, so
  a hidden panel stays hidden after a page reload.
- An existing terminal created in the right sidebar (or by **New terminal**) has
  the sidebar's grid size; when it is shown at the bottom it is fitted again and
  a program that does not repaint on resize may still need a scroll until the
  shell redraws. New terminals created for the panel are sized for it.
- With several terminal tabs the toggle prefers the terminal it last floated,
  otherwise the active terminal, otherwise the first. It does not cycle.
- Prewarm keeps one hidden shell for the session on screen. It uses one of the
  session's terminal slots and is left to DSH's idle reclamation if the page is
  reloaded before it is used.
- The plugin relies on DSH client services (`ctx.shortcuts`, `ctx.sidebarRight`,
  `ctx.webTerminals`, the terminal Remote) and the `plugins.row.config` slot, which
  are internal APIs. `engines.dsh` pins it to `^0.3.0-rc.2`; a newer DSH may refuse
  it until the range is reviewed.
- Hiding the bottom panel in place relies on dockkit's floating-pane DOM markers
  (`[data-dockkit-float]` and the tab title's `[data-sidebar-right-tab]`) and on
  inline styles written to that pane. Its width is read from the conversation
  column's own element (`[data-conversation-content]`). These are internal to
  DSH; a DSH update that changes them would break hiding or the column width
  until this plugin is updated.

## Compatibility

Verified on DeepSeek Harness Desktop `0.3.0-rc.2` (macOS). The shortcut defaults are
declared for Desktop macOS/Windows/Linux only.

## Development

Plain JavaScript, no build step.

```sh
node --test          # unit tests
npm run lint         # ESLint (flat config)
npm run format:check # Prettier check
npm run format       # rewrite with Prettier
npm run check        # lint + format check + tests
```

Prettier (`.prettierrc.json`) owns formatting and ESLint (`eslint.config.js`,
with `eslint-config-prettier`) owns correctness rules; `.editorconfig` keeps
editors consistent.

`npm install` installs the Husky hooks. `.husky/pre-commit` runs `lint-staged`,
so a commit formats and fixes only the files it stages. GitHub Actions
(`.github/workflows/ci.yml`) runs `npm run check` on Node 20 and 22 for every
push to `main` and every pull request.

## License

MIT © Konata9
