/**
 * Client half of @konata9/dsh-terminal-toggle.
 * Registers one keyboard command (Cmd/Ctrl+J) that toggles the built-in sidebar
 * terminal, either in the right sidebar or as a full-width panel floated to the
 * bottom of the window, plus a Configure page for the position preference.
 * No Harness Client package is imported as a module; React comes from the
 * browser module table and all collaboration goes through cordis services.
 */
window.__ModuleLoader__.load({
  id: '@konata9/dsh-terminal-toggle',
  factory(require) {
    const React = require('react')
    const namespace = 'konata9TerminalToggle'
    const commandId = 'konata9.terminal.toggle'
    const rowKey = '@konata9/dsh-terminal-toggle#terminal-toggle'
    const TERMINAL = 'terminal'
    const dictionaries = {
      en: {
        command: 'Toggle terminal',
        noSession: 'Select a session first',
        summary: 'Cmd/Ctrl+J toggles the terminal.',
        positionLabel: 'Terminal position',
        positionRight: 'Right sidebar',
        positionBottom: 'Bottom of the window',
        positionHint: 'Right sidebar shows the terminal in the sidebar. Bottom floats it as a full-width panel pinned to the bottom of the window. The shell keeps running while hidden.',
        save: 'Save',
        saved: 'Saved',
        saveFailed: 'Save failed. Try again.',
        reset: 'Restore default',
        loading: 'Loading configuration…',
        unavailable: 'Configuration is not available in this profile.',
        readonly: 'This profile does not accept configuration writes.',
      },
      zh: {
        command: '切换终端',
        noSession: '请先选择会话',
        summary: '⌘/Ctrl+J 切换终端。',
        positionLabel: '终端展开位置',
        positionRight: '右侧栏',
        positionBottom: '窗口底部',
        positionHint: '右侧栏在侧栏中显示终端；底部把终端浮出为贴住窗口底部、铺满宽度的面板。隐藏时 shell 继续运行。',
        save: '保存',
        saved: '已保存',
        saveFailed: '保存失败，请重试。',
        reset: '恢复默认',
        loading: '正在读取配置…',
        unavailable: '当前配置无法编辑。',
        readonly: '当前配置不接受写入。',
      },
    }

    /** Read the live position preference; defaults to the right sidebar. */
    function positionOf(config) {
      const ref = config && config.position
      const value = ref && typeof ref.get === 'function' ? ref.get() : undefined
      return value === 'bottom' ? 'bottom' : 'right'
    }

    /** Bottom-anchored, full-width rectangle; reuses a remembered rectangle when present. */
    function bottomRect(width, height, cached) {
      if (cached && cached.width > 0 && cached.height > 0) return cached
      const h = Math.max(160, Math.min(Math.round(height * 0.35), Math.max(0, height - 60)))
      return { x: 0, y: Math.max(0, height - h), width, height: h }
    }

    /**
     * Locate the floating pane hosting a tab through dockkit's public DOM markers
     * (the same contract sidebar-right's focus.ts uses). ctx.sidebarRight exposes
     * no tab-to-pane lookup, so this is the deterministic source for the pane id.
     */
    function floatPaneOf(tabId) {
      const doc = globalThis.document
      if (!doc || typeof doc.querySelector !== 'function') return undefined
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(tabId)
        : String(tabId).replace(/["\\]/g, '\\$&')
      const marker = doc.querySelector(
        '[data-dockkit-float] [data-dockkit-tab="' + escaped + '"], '
        + '[data-dockkit-float] [data-sidebar-right-tab="' + escaped + '"]',
      )
      const pane = marker && typeof marker.closest === 'function' ? marker.closest('[data-dockkit-float]') : undefined
      const paneId = pane && pane.dataset ? pane.dataset.dockkitFloat : undefined
      if (!pane || !paneId) return undefined
      const box = typeof pane.getBoundingClientRect === 'function'
        ? pane.getBoundingClientRect()
        : { x: 0, y: 0, width: 0, height: 0 }
      return { paneId, rect: { x: box.x, y: box.y, width: box.width, height: box.height } }
    }

    /** Right-sidebar mode: collapse a shown terminal, reveal a hidden one, or create one. */
    function toggleRight(sidebar, target) {
      const expanded = sidebar.isExpanded()
      const active = sidebar.active()
      if (expanded && active && active.kind === TERMINAL) {
        sidebar.toggleExpanded()
        return
      }
      const terminals = sidebar.tabsIn(target.sessionId).filter(tab => tab.kind === TERMINAL)
      if (terminals.length === 0) {
        sidebar.openTabFromTarget(TERMINAL, target)
        return
      }
      const tab = terminals.find(candidate => candidate.id === (active && active.id)) || terminals[0]
      if (!expanded) sidebar.toggleExpanded()
      sidebar.focus(tab.id)
    }

    /** Bottom mode: hide a floated terminal (dock + collapse), or float one to the bottom. */
    function toggleBottom(sidebar, target, state) {
      const sessionId = target.sessionId
      const wasExpanded = sidebar.isExpanded()
      const recorded = state.get(sessionId)
      const terminals = sidebar.tabsIn(sessionId).filter(tab => tab.kind === TERMINAL)
      let tab = recorded ? terminals.find(candidate => candidate.id === recorded.tabId) : undefined
      if (!tab) {
        const active = sidebar.active()
        tab = terminals.find(candidate => candidate.id === (active && active.id)) || terminals[0]
      }
      if (!tab) {
        const before = new Set(sidebar.tabsIn(sessionId).map(candidate => candidate.id))
        sidebar.openTabFromTarget(TERMINAL, target)
        tab = sidebar.tabsIn(sessionId).find(candidate => candidate.kind === TERMINAL && !before.has(candidate.id))
        if (!tab) return
      }
      const floated = floatPaneOf(tab.id)
      if (floated) {
        state.set(sessionId, { tabId: tab.id, rect: floated.rect })
        sidebar.dock(floated.paneId)
        if (sidebar.isExpanded()) sidebar.toggleExpanded()
        return
      }
      const cached = recorded && recorded.tabId === tab.id ? recorded.rect : undefined
      const view = globalThis.window || globalThis
      const rect = bottomRect(view.innerWidth || 1280, view.innerHeight || 800, cached)
      sidebar.float(tab.id, rect)
      state.set(sessionId, { tabId: tab.id, rect })
      if (!wasExpanded && sidebar.isExpanded()) sidebar.toggleExpanded()
    }

    /** The plugin's Configure page, rendered by Plugin Manager into plugins.row.config. */
    function ConfigPage(props) {
      const view = props.view
      const form = props.form
      const t = props.t
      const state = form && form.state
      const accepted = state && state.value && state.value.position === 'bottom' ? 'bottom' : 'right'
      const draftState = React.useState(accepted)
      const draft = draftState[0]
      const setDraft = draftState[1]
      const statusState = React.useState('idle')
      const status = statusState[0]
      const setStatus = statusState[1]
      React.useEffect(function () { setDraft(accepted) }, [accepted])
      if (view === 'summary') return React.createElement('span', null, t('summary'))
      const wrap = { display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--dsw-alias-label-primary)' }
      if (!state || state.status === 'loading') return React.createElement('p', { style: wrap }, t('loading'))
      if (state.status === 'unavailable') return React.createElement('p', { style: wrap }, t('unavailable'))
      const locked = !state.writable || status === 'saving'
      const disabled = locked || draft === accepted
      function submit(ops) {
        setStatus('saving')
        Promise.resolve(form.mutate(ops, state.revision))
          .then(function (ok) { setStatus(ok ? 'saved' : 'failed') })
          .catch(function () { setStatus('failed') })
      }
      const labelStyle = { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }
      const selectStyle = {
        padding: '6px 8px', borderRadius: '8px', font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
      }
      const rowStyle = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }
      const buttonStyle = {
        padding: '6px 12px', borderRadius: '8px', font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
      }
      const styleFor = function (off) {
        return Object.assign({}, buttonStyle, { cursor: off ? 'default' : 'pointer', opacity: off ? 0.6 : 1 })
      }
      const hintStyle = { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', margin: 0 }
      const statusText = status === 'saved' ? t('saved')
        : status === 'failed' ? t('saveFailed')
        : state.writable ? '' : t('readonly')
      const statusColor = status === 'failed' ? 'var(--dsw-alias-state-error-primary)'
        : status === 'saved' ? 'var(--dsw-alias-state-success-primary)'
        : 'var(--dsw-alias-label-secondary)'
      return React.createElement('div', { style: wrap },
        React.createElement('label', { style: labelStyle },
          React.createElement('span', null, t('positionLabel')),
          React.createElement('select', {
            style: selectStyle, value: draft, disabled: locked,
            onChange: function (event) { setDraft(event.target.value); setStatus('idle') },
          },
            React.createElement('option', { value: 'right' }, t('positionRight')),
            React.createElement('option', { value: 'bottom' }, t('positionBottom')),
          ),
        ),
        React.createElement('div', { style: rowStyle },
          React.createElement('button', {
            type: 'button', style: styleFor(disabled), disabled: disabled,
            onClick: function () { submit([{ op: 'set', path: ['position'], value: draft }]) },
          }, t('save')),
          React.createElement('button', {
            type: 'button', style: styleFor(locked), disabled: locked,
            onClick: function () { submit([{ op: 'unset', path: ['position'] }]) },
          }, t('reset')),
          statusText ? React.createElement('span', {
            style: Object.assign({}, hintStyle, { color: statusColor }), role: 'status',
          }, statusText) : null,
        ),
        React.createElement('p', { style: hintStyle }, t('positionHint')),
      )
    }

    return {
      inject: ['locale', 'shortcuts', 'sidebarRight', 'slots'],
      apply(ctx, config) {
        const t = ctx.locale.bind(namespace)
        const sidebar = ctx.sidebarRight
        const bottomState = new Map()

        ctx.effect(() => ctx.locale.register(namespace, dictionaries), 'terminal-toggle: copy')

        ctx.effect(() => {
          try {
            return ctx.shortcuts.register({
              id: commandId,
              label: () => t('command'),
              aliases: ['toggle terminal', 'terminal', 'shell'],
              defaults: {
                'desktop:macos': { code: 'KeyJ', modifiers: ['primary'] },
                'desktop:windows': { code: 'KeyJ', modifiers: ['primary'] },
                'desktop:linux': { code: 'KeyJ', modifiers: ['primary'] },
              },
              regions: ['page', 'editable', 'terminal'],
              modals: [],
              resolve: () => {
                const target = sidebar.commandTarget(null)
                if (target === undefined) return { status: 'blocked', reason: t('noSession') }
                return {
                  status: 'handled',
                  run: () => {
                    try {
                      if (!sidebar.isTargetCurrent(target)) return
                      if (positionOf(config) === 'bottom') toggleBottom(sidebar, target, bottomState)
                      else toggleRight(sidebar, target)
                    } catch (error) {
                      console.error('[terminal-toggle] toggle failed', error)
                    }
                  },
                }
              },
            })
          } catch (error) {
            console.error('[terminal-toggle] shortcut registration failed', error)
            return undefined
          }
        }, 'terminal-toggle: shortcut')

        ctx.effect(() => {
          const sync = () => {
            if (positionOf(config) !== 'right') return
            for (const recorded of bottomState.values()) {
              const floated = floatPaneOf(recorded.tabId)
              if (!floated) continue
              try { sidebar.dock(floated.paneId) }
              catch (error) { console.error('[terminal-toggle] dock-back failed', error) }
            }
          }
          const ref = config && config.position
          const off = ref && typeof ref.subscribe === 'function' ? ref.subscribe(sync) : undefined
          return () => { if (off) off(); bottomState.clear() }
        }, 'terminal-toggle: position sync')

        ctx.effect(() => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config', key: rowKey, locale: namespace,
        }, ConfigPage)), 'terminal-toggle: config page')
      },
    }
  },
})
