# @konata9/dsh-terminal-toggle

Toggle the DeepSeek Harness terminal with **Cmd/Ctrl+J**, like the VS Code panel
toggle. Choose where the terminal expands: the **right sidebar** (default) or a
full-width panel floated to the **bottom of the window**.

[中文](README.zh.md) · MIT · DSH `0.3.x`

## What it does

DSH already ships a right-sidebar terminal whose **New terminal** command is bound
to `Ctrl+\``. This plugin adds a separate **Toggle terminal** command on
`Cmd/Ctrl+J` that shows or hides the terminal instead of spawning a new one every
press. The shell keeps running while hidden.

| Position | Press `Cmd/Ctrl+J` |
| --- | --- |
| **Right sidebar** (default) | Terminal shown in the sidebar → collapse the sidebar. Terminal hidden → reveal and focus it. No terminal → create one. |
| **Bottom of the window** | Terminal floated at the bottom → dock it back and collapse the sidebar (hidden, process alive). Terminal not floated → float it as a full-width bottom panel. No terminal → create one and float it. |

`Ctrl+\`` (the built-in **New terminal**) is left untouched.

## Install

From GitHub (no build scripts, no build authorization needed):

```sh
dsh plugin --profile desktop add github:Konata9/dsh-terminal-toggle#v0.1.0
```

Or from a local checkout:

```sh
dsh plugin --profile desktop add /path/to/dsh-terminal-toggle
```

In the Desktop app you can also use **Plugins → Add plugin** and paste the Git
address or the local directory.

## Configure the position

Open **Plugins → Terminal toggle → Configure** and pick **Right sidebar** or
**Bottom of the window**, then **Save**. **Restore default** clears the override.

The preference is a volatile Host config field, so it applies live without a
restart. You can also set it in your profile's `cordis.patch.yml`:

```yaml
- id: terminal-toggle
  config:
    position: bottom   # or right
```

## Language

The plugin follows DSH's UI language and ships complete Chinese (`zh`) and English
(`en`) text for the command label, the Configure page, and its plugin-page
description. DSH defaults the language to your system language and falls back to
English; change it in **Settings → General → Language**. The plugin updates live,
with no restart.

## Rebind the key

**Settings → General → Edit shortcuts** (or `Cmd/Ctrl+/`), find **Toggle terminal**,
and record a new combination. On Web the command ships unbound (browsers do not
allow `Mod+J`); bind an allowed combination there manually.

## Limitations

- The bottom panel is a **floating overlay**: it sits above the conversation and
  does not push the conversation up. You can drag and resize it; the last rectangle
  is remembered for the next show.
- Hiding the bottom panel docks it back into the right sidebar and collapses that
  sidebar. If the sidebar was showing another tab, that tab is collapsed too. The
  shell process is never terminated by the toggle.
- With several terminal tabs the toggle prefers the last active one, otherwise the
  first; it does not cycle.
- The plugin relies on DSH client services (`ctx.shortcuts`, `ctx.sidebarRight`) and
  the `plugins.row.config` slot, which are internal APIs. `engines.dsh` pins it to
  `^0.3.0-rc.2`; a newer DSH may refuse it until the range is reviewed.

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
