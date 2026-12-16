# @konata9/dsh-terminal-toggle

Toggle the DeepSeek Harness terminal with **Cmd/Ctrl+J**, like the VS Code panel
toggle. Choose where the terminal expands: the **right sidebar** (default) or a
full-width panel floated to the **bottom of the window**.

[中文](README.zh.md) · MIT · DSH `0.3.x`

## What it does

DSH already ships a right-sidebar terminal whose **New terminal** command is bound
to `Ctrl+\``. This plugin adds a separate **Toggle terminal** command on
`Cmd/Ctrl+J` that shows or hides the terminal instead of spawning a new one every
press. The shell keeps running while the terminal is hidden; the split/floating
fallback described below closes the terminal tab instead of hiding it.

| Position | Press `Cmd/Ctrl+J` |
| --- | --- |
| **Right sidebar** (default) | Terminal shown with another non-terminal tab in the sidebar column → hide only the terminal and keep the sidebar open. Terminal shown with only terminals in the column → collapse the sidebar (a floating terminal is closed). Terminal hidden → reveal and focus it (expanding the column if collapsed). No terminal → create one beside the open tabs, replacing only a guide placeholder. |
| **Bottom of the window** | Terminal floated at the bottom → slide it down and keep it hidden in place (process alive, right sidebar untouched). Terminal not floated → float it as a full-width bottom panel. No terminal → create one and float it. |

When another non-terminal tab is open in the right sidebar column, hiding the
terminal switches to another tab in the same pane. If the terminal is alone in a
split or floating pane, where DSH offers no per-tab hide, the toggle closes just
that terminal tab so the other panes stay open. Floating panels are separate
from the column: if the column holds only the terminal while other tabs float,
the column collapses. The shell keeps running when the tab is hidden in place;
it ends when the terminal tab is closed in that split/floating fallback. Opening
a terminal keeps existing tabs open and replaces only the guide placeholder.

`Ctrl+\`` (the built-in **New terminal**) is left untouched.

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

Open **Plugins → dsh-terminal-toggle → Configure** and pick **Right sidebar** or
**Bottom of the window**, optionally enable **Prewarm terminal**, and choose the
**Language** (Follow DSH / 中文 / English), then **Save**. **Restore default**
clears all overrides.

The preference is a volatile Host config field, so it applies live without a
restart. You can also set it in your profile's `cordis.patch.yml`:

```yaml
- id: terminal-toggle
  config:
    position: bottom   # or right
    prewarm: true      # default false
    language: auto     # auto | zh | en
```

A profile patch replaces the row's `config` wholesale, so restate every field
you want to keep; a patch with only `position` leaves `prewarm` at its default.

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
  session on screen after a short idle delay, so the first `Cmd/Ctrl+J` attaches
  instead of creating. It is closed when the session leaves the screen, when the
  preference is turned off, or when a terminal tab appears.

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
  does not push the conversation up. You can drag and resize it; the last rectangle
  is remembered for the next show.
- Closing the bottom panel slides it down through the bottom edge and leaves it
  floated but out of sight (hidden, not focusable). The right sidebar, its tabs
  and its open/closed state are not touched, and the shell process is never
  terminated by the toggle. With `prefers-reduced-motion` the slide is skipped.
- The hidden state is remembered per session in the browser's local storage, so
  a hidden panel stays hidden after a page reload. Switching the position back to
  **Right sidebar** docks the panel again.
- An existing terminal created in the right sidebar (or by **New terminal**) has
  the sidebar's grid size; when it is shown at the bottom it is fitted again and
  a program that does not repaint on resize may still need a scroll until the
  shell redraws. New terminals created in bottom mode are sized for the panel.
- With several terminal tabs the toggle prefers the last active terminal,
  including one that was active when the sidebar collapsed; otherwise the
  first. It does not cycle.
- In the right sidebar, with files, a browser, or another non-terminal tab open
  in the sidebar column, the toggle keeps the column open: it switches to a tab
  in the terminal's pane, or, when the terminal is alone in a split or floating
  pane, closes only that terminal tab. The shell stays alive for an in-place hide
  and ends in the close fallback. Floating panels are not part of the column: if
  the column holds only the terminal while other tabs float, the column
  collapses. With no non-terminal tab in the column, a docked terminal (or
  terminals) collapses the column, while a floating terminal is closed.
- Prewarm keeps one hidden shell for the session on screen. It uses one of the
  session's terminal slots and is left to DSH's idle reclamation if the page is
  reloaded before it is used.
- The plugin relies on DSH client services (`ctx.shortcuts`, `ctx.sidebarRight`,
  `ctx.webTerminals`, the terminal Remote) and the `plugins.row.config` slot, which
  are internal APIs. `engines.dsh` pins it to `^0.3.0-rc.2`; a newer DSH may refuse
  it until the range is reviewed.
- Hiding the bottom panel in place relies on dockkit's floating-pane DOM markers
  (`[data-dockkit-float]` and the tab title's `[data-sidebar-right-tab]`) and on
  inline styles written to that pane. The right-sidebar split/floating fallback
  likewise reads dockkit's tab and pane markers (`[data-dockkit-tab]` and
  `[data-dockkit-pane]`). These are internal to DSH; a DSH update that changes
  them would break hiding until this plugin is updated.

## Compatibility

Verified on DeepSeek Harness Desktop `0.3.0-rc.2` (macOS). The shortcut defaults are
declared for Desktop macOS/Windows/Linux only.

## Development

Plain JavaScript, no build step.

```sh
node --test
```

## License

MIT © Konata9
