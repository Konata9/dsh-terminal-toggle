/**
 * Client half of @konata9/dsh-terminal-toggle.
 * Registers one keyboard command (Cmd/Ctrl+J) that toggles the built-in
 * terminal as a floating panel at the bottom of the window, spanning the
 * conversation column, plus a Configure page for the prewarm and language
 * preferences. This plugin adds no right-sidebar UI; the right sidebar and its
 * terminal are DSH's native UI. No Harness Client package is imported as a
 * module; React comes from the browser module table and all collaboration goes
 * through cordis services.
 */
window.__ModuleLoader__.load({
  id: '@konata9/dsh-terminal-toggle',
  factory(require) {
    const React = require('react')
    const namespace = 'konata9TerminalToggle'
    const commandId = 'konata9.terminal.toggle'
    const rowKey = '@konata9/dsh-terminal-toggle#terminal-toggle'
    const TERMINAL = 'terminal'
    const SHELL_KEY = 'dsh.terminal.shell'
    const CONCEALED_KEY = 'dsh.terminal-toggle.concealed.v1'
    const PREWARM_DELAY_MS = 800
    const ANIMATION_MS = 170
    const ANIMATION_TIMEOUT_MS = 260
    const DEFAULT_WIDTH = 1280
    const DEFAULT_HEIGHT = 800
    const DEFAULT_FONT_SIZE = 13
    /** xterm's default cell: 1.5em line height, 0.75em column width. Overstated on purpose. */
    const ROW_HEIGHT_PER_PX = 1.5
    const COLUMN_WIDTH_PER_PX = 0.75
    const PANEL_CHROME_HEIGHT = 50
    const PANEL_CHROME_WIDTH = 16
    const PANEL_HEIGHT_RATIO = 0.35
    const PANEL_BOTTOM_MARGIN = 60
    const PANEL_MIN_HEIGHT = 160
    const dictionaries = {
      en: {
        command: 'Toggle terminal',
        noSession: 'Select a session first',
        summary: 'Cmd/Ctrl+J toggles the terminal.',
        panelHint:
          "The terminal opens as a floating panel at the bottom of the window, spanning the conversation column. Closing it slides it out of sight while the shell keeps running. This plugin adds only the bottom panel; DSH's native right sidebar is left unchanged.",
        prewarm: 'Prewarm terminal',
        prewarmHint:
          'Starts one hidden terminal for the session on screen so the first open is immediate. It uses one shell while the session is open.',
        save: 'Save',
        saved: 'Saved',
        saveFailed: 'Save failed. Try again.',
        reset: 'Restore default',
        loading: 'Loading configuration…',
        unavailable: 'Configuration is not available in this profile.',
        readonly: 'This profile does not accept configuration writes.',
        languageLabel: 'Language',
        languageAuto: 'Follow DSH',
        languageZh: '中文',
        languageEn: 'English',
        languageHint:
          'Follow DSH uses the app language (Settings → General → Language). Pick 中文 or English to override it for this plugin only.',
      },
      zh: {
        command: '切换终端',
        noSession: '请先选择会话',
        summary: '⌘/Ctrl+J 切换终端。',
        panelHint:
          '终端作为贴住窗口底部、与对话栏同宽的悬浮面板浮出；关闭时向下滑出并原地隐藏，shell 继续运行。本插件只新增底部面板；DSH 原生右侧栏保持不变。',
        prewarm: '预热终端',
        prewarmHint: '为当前屏幕上的会话预先启动一个隐藏终端，首次打开更快。会话打开期间会占用一个 shell。',
        save: '保存',
        saved: '已保存',
        saveFailed: '保存失败，请重试。',
        reset: '恢复默认',
        loading: '正在读取配置…',
        unavailable: '当前配置无法编辑。',
        readonly: '当前配置不接受写入。',
        languageLabel: '语言',
        languageAuto: '跟随 DSH',
        languageZh: '中文',
        languageEn: 'English',
        languageHint: '跟随 DSH 使用应用语言（设置 → 通用 → 语言）。选择中文或 English 可单独覆盖本插件的界面语言。',
      },
    }

    const LANGUAGE_OPTIONS = [
      { value: 'auto', labelKey: 'languageAuto' },
      { value: 'zh', labelKey: 'languageZh' },
      { value: 'en', labelKey: 'languageEn' },
    ]
    const LANGUAGE_VALUES = new Set(LANGUAGE_OPTIONS.map(option => option.value))

    /** Read one volatile config field; absent before the Host hands a schema. */
    function configValue(config, key) {
      const ref = config && config[key]
      return ref && typeof ref.get === 'function' ? ref.get() : undefined
    }

    /** Read the live prewarm preference; defaults to off. */
    function prewarmOf(config) {
      return !!configValue(config, 'prewarm')
    }

    /** Normalize a configured language override to one of the offered values. */
    function normalizeLanguage(value) {
      return typeof value === 'string' && LANGUAGE_VALUES.has(value) ? value : 'auto'
    }

    /** Read the live language override; defaults to following DSH. */
    function languageOf(config) {
      return normalizeLanguage(configValue(config, 'language'))
    }

    /** A terminal identity the Host accepts ([\w-]{1,128}). */
    function randomId() {
      const c = globalThis.crypto
      if (typeof c.randomUUID === 'function') return c.randomUUID()
      // `randomUUID` needs a secure context; a LAN http page still has getRandomValues.
      const bytes = c.getRandomValues(new Uint8Array(16))
      bytes[6] = (bytes[6] & 0x0f) | 0x40
      bytes[8] = (bytes[8] & 0x3f) | 0x80
      const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(value, max))
    }

    /**
     * The conversation column's horizontal extent, read from the rendered
     * conversation body. Its box spans the centre column, so anchoring the panel
     * to it keeps the left and right menus uncovered without measuring either.
     * Embedded conversations (a sidebar chat) and anything inside the right
     * column are never the anchor.
     * @returns the column's left edge and width, or undefined when unreadable.
     */
    function conversationRect(viewportWidth) {
      const doc = globalThis.document
      if (!doc || typeof doc.querySelector !== 'function') return undefined
      try {
        const body = doc.querySelector("[data-conversation-content]:not([data-conversation-variant='embedded'])")
        if (!body || typeof body.getBoundingClientRect !== 'function') return undefined
        if (typeof body.closest === 'function' && body.closest('[data-rightbar-col]')) return undefined
        const box = body.getBoundingClientRect()
        const x = box.left
        const width = box.width
        if (!Number.isFinite(x) || !Number.isFinite(width)) return undefined
        if (!(width > 0) || x < 0 || x >= viewportWidth) return undefined
        return { x, width }
      } catch (_columnUnavailable) {
        return undefined
      }
    }

    /** A measured rectangle re-anchored to the conversation column. */
    function inColumn(rect, column) {
      return { x: column.x, y: rect.y, width: column.width, height: rect.height }
    }

    /**
     * Bottom-anchored rectangle across the conversation column. Width always
     * follows the column; a remembered rectangle only contributes its vertical
     * placement, so a height the person dragged is kept.
     */
    function bottomRect(column, height, cached) {
      const boxHeight =
        cached && cached.height > 0
          ? Math.min(cached.height, height)
          : Math.max(
              PANEL_MIN_HEIGHT,
              Math.min(Math.round(height * PANEL_HEIGHT_RATIO), Math.max(0, height - PANEL_BOTTOM_MARGIN)),
            )
      const y =
        cached && cached.height > 0
          ? clamp(cached.y, 0, Math.max(0, height - boxHeight))
          : Math.max(0, height - boxHeight)
      return inColumn({ y, height: boxHeight }, column)
    }

    /**
     * Conservative terminal grid for a destination rectangle. The cell estimates
     * deliberately overstate the emulator's metrics so the created grid never
     * exceeds what the panel can show: the later fit only grows it, keeping the
     * cursor visible from the first snapshot.
     */
    function gridFor(rect, fontSize, maxCols, maxRows) {
      const rows = clamp(Math.floor((rect.height - PANEL_CHROME_HEIGHT) / (fontSize * ROW_HEIGHT_PER_PX)), 1, maxRows)
      const cols = clamp(Math.floor((rect.width - PANEL_CHROME_WIDTH) / (fontSize * COLUMN_WIDTH_PER_PX)), 2, maxCols)
      return { cols, rows }
    }

    function terminalFontSize(ctx) {
      try {
        const theme = ctx.get('theme')
        const snapshot = theme && typeof theme.getTheme === 'function' ? theme.getTheme() : undefined
        const size = snapshot && snapshot.fontSizes && snapshot.fontSizes.terminal
        if (typeof size === 'number' && size > 0) return size
      } catch (_themeUnavailable) {
        /* fall through to the default */
      }
      return DEFAULT_FONT_SIZE
    }

    function rememberedShell() {
      try {
        const value = globalThis.localStorage ? globalThis.localStorage.getItem(SHELL_KEY) : null
        return typeof value === 'string' && value !== '' ? value : undefined
      } catch (_storageUnavailable) {
        return undefined
      }
    }

    function escapeAttribute(value) {
      return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(value)
        : String(value).replace(/["\\]/g, '\\$&')
    }

    /**
     * Locate the floating pane hosting a tab through dockkit's and sidebar-right's
     * DOM markers (the same contract sidebar-right's focus.ts uses). Tab ids are
     * minted per Session, so the lookup must stay inside the owning Session's
     * mounted Sidebar view; background Sessions remain in the document hidden.
     */
    function floatPaneOf(sessionId, tabId) {
      const doc = globalThis.document
      if (!doc || typeof doc.querySelector !== 'function') return undefined
      const selector =
        `[data-sidebar-right-session="${escapeAttribute(sessionId)}"] ` +
        `[data-dockkit-float] [data-sidebar-right-tab="${escapeAttribute(tabId)}"]`
      const marker = doc.querySelector(selector)
      const pane = marker && typeof marker.closest === 'function' ? marker.closest('[data-dockkit-float]') : undefined
      const paneId = pane && pane.dataset ? pane.dataset.dockkitFloat : undefined
      if (!pane || !paneId) return undefined
      const box =
        typeof pane.getBoundingClientRect === 'function'
          ? pane.getBoundingClientRect()
          : { x: 0, y: 0, width: 0, height: 0 }
      return {
        element: pane,
        rect: { x: box.x, y: box.y, width: box.width, height: box.height },
      }
    }

    function prefersReducedMotion() {
      const view = globalThis.window
      try {
        return !!(
          view &&
          typeof view.matchMedia === 'function' &&
          view.matchMedia('(prefers-reduced-motion: reduce)').matches
        )
      } catch (_mediaUnavailable) {
        return false
      }
    }

    /** Slide a floating panel out through the bottom or back up; resolves when done or timed out. */
    async function animatePanel(element, away, signal) {
      if (!element || typeof element.animate !== 'function' || prefersReducedMotion()) return undefined
      if (signal && signal.aborted) return undefined
      const keyframes = away
        ? [
            { transform: 'translateY(0)', opacity: 1 },
            { transform: 'translateY(100%)', opacity: 0 },
          ]
        : [
            { transform: 'translateY(100%)', opacity: 0 },
            { transform: 'translateY(0)', opacity: 1 },
          ]
      let animation
      try {
        animation = element.animate(
          keyframes,
          away
            ? { duration: ANIMATION_MS, easing: 'ease-in', fill: 'forwards' }
            : { duration: ANIMATION_MS, easing: 'ease-out' },
        )
      } catch (_animationUnavailable) {
        return undefined
      }
      let offAbort
      if (signal) {
        const cancelOnAbort = () => {
          try {
            animation.cancel()
          } catch (_cancelFailed) {
            /* the animation is already gone */
          }
        }
        if (signal.aborted) cancelOnAbort()
        else {
          signal.addEventListener('abort', cancelOnAbort, { once: true })
          offAbort = () => signal.removeEventListener('abort', cancelOnAbort)
        }
      }
      let timer
      try {
        const done =
          animation && animation.finished ? Promise.resolve(animation.finished).catch(() => {}) : Promise.resolve()
        const timeout = new Promise(resolve => {
          timer = setTimeout(resolve, ANIMATION_TIMEOUT_MS)
          if (timer && typeof timer.unref === 'function') timer.unref()
        })
        await Promise.race([done, timeout])
      } finally {
        if (timer !== undefined) clearTimeout(timer)
        if (offAbort) offAbort()
      }
      return animation
    }

    /**
     * The single place that touches another package's floating pane (dockkit's
     * `[data-dockkit-float]` element). Hiding keeps the panel mounted so the
     * terminal process, the right sidebar layout, and dockkit's z-order stay
     * untouched; the panel is not focusable, clickable, or exposed to assistive
     * technology while hidden.
     */
    const panel = {
      hide(element) {
        try {
          element.style.transform = 'translateY(100%)'
          element.style.visibility = 'hidden'
          element.setAttribute('aria-hidden', 'true')
          element.inert = true
        } catch (_concealFailed) {
          /* a detached element needs no concealment */
        }
      },
      show(element) {
        try {
          element.style.transform = ''
          element.style.visibility = ''
          element.removeAttribute('aria-hidden')
          element.inert = false
        } catch (_revealFailed) {
          /* nothing to undo */
        }
      },
      /**
       * Re-apply the column width to a panel that is already floating.
       * `sidebar.float()` leaves a floating tab alone, so the resting box is
       * written inline instead; dockkit's own gesture writes take over while the
       * person drags, and the next open re-applies this again.
       */
      resize(element, column) {
        try {
          element.style.left = `${column.x}px`
          element.style.width = `${column.width}px`
        } catch (_resizeFailed) {
          /* the committed rectangle stays */
        }
      },
      /**
       * Take dockkit's dock button and corner resize grip out of the page: this
       * panel is a fixed bottom overlay and neither control is wanted. Removing
       * the nodes leaves the header's drag and close controls in place; the
       * header's structure does not change while the pane stays floated, so
       * React updates its remaining nodes in place and does not recreate these
       * two. The controls are removed again whenever the panel is opened.
       */
      removeChrome(element) {
        try {
          if (typeof element.querySelector !== 'function') return
          for (const selector of ['[data-dockkit-float-dock]', '[data-dockkit-float-resize]']) {
            const control = element.querySelector(selector)
            if (control && typeof control.remove === 'function') control.remove()
          }
        } catch (_removeFailed) {
          /* the header keeps its controls */
        }
      },
      isHidden(element) {
        return !!(element && element.style && element.style.visibility === 'hidden')
      },
      blur(element) {
        try {
          const active = globalThis.document && globalThis.document.activeElement
          if (
            active &&
            typeof element.contains === 'function' &&
            element.contains(active) &&
            typeof active.blur === 'function'
          )
            active.blur()
        } catch (_blurFailed) {
          /* focus stays where it is */
        }
      },
      focus(element) {
        try {
          const input = typeof element.querySelector === 'function' ? element.querySelector('.xterm textarea') : null
          if (input && typeof input.focus === 'function') input.focus({ preventScroll: true })
        } catch (_focusFailed) {
          /* the person can click the terminal */
        }
      },
    }

    /** A measured rectangle is usable only when it is a real on-screen box. */
    function saneRect(rect, width, height) {
      if (!rect) return undefined
      if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) return undefined
      if (!(rect.width > 0) || !(rect.height > 0)) return undefined
      if (rect.x < 0 || rect.y < 0 || rect.x >= width || rect.y >= height) return undefined
      return rect
    }

    /**
     * The current viewport, conversation column, and bottom-panel rectangle.
     * Toggle and prewarm share this derivation so their terminal grids cannot
     * drift apart when the placement rules change.
     */
    function panelGeometry(remembered) {
      const view = globalThis.window || globalThis
      const width = view.innerWidth || DEFAULT_WIDTH
      const height = view.innerHeight || DEFAULT_HEIGHT
      const column = conversationRect(width) || { x: 0, width }
      const cached = remembered === undefined ? undefined : saneRect(remembered, width, height)
      return { width, height, column, cached, rect: bottomRect(column, height, cached) }
    }

    /**
     * Per-session record of panels hidden in place, kept in localStorage so a
     * page reload restores the hidden state of a persisted floating panel.
     */
    function createConcealState(sidebar) {
      const stored = new Map()
      try {
        const raw = globalThis.localStorage ? globalThis.localStorage.getItem(CONCEALED_KEY) : null
        const parsed = raw === null ? undefined : JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [sessionId, value] of Object.entries(parsed)) {
            const ids =
              typeof value === 'string'
                ? [value]
                : Array.isArray(value)
                  ? value.filter(tabId => typeof tabId === 'string' && tabId !== '')
                  : []
            if (ids.length > 0) stored.set(sessionId, new Set(ids))
          }
        }
      } catch (_storageUnavailable) {
        stored.clear()
      }
      const persist = () => {
        try {
          if (!globalThis.localStorage) return
          const raw = {}
          for (const [sessionId, tabs] of stored) {
            if (tabs.size === 0) continue
            const ids = [...tabs]
            // Keep the single-panel shape readable by an older copy of the plugin.
            raw[sessionId] = ids.length === 1 ? ids[0] : ids
          }
          globalThis.localStorage.setItem(CONCEALED_KEY, JSON.stringify(raw))
        } catch (_storageUnavailable) {
          /* the state stays in memory for this page */
        }
      }
      const listed = (sessionId, tabId) => {
        const inventory = sidebar.openTabs
        if (!inventory || typeof inventory.getSnapshot !== 'function') return false
        return inventory
          .getSnapshot()
          .some(entry => entry.sessionId === sessionId && entry.tabId === tabId && entry.kind === TERMINAL)
      }
      const remember = (sessionId, tabId) => {
        let tabs = stored.get(sessionId)
        if (tabs === undefined) {
          tabs = new Set()
          stored.set(sessionId, tabs)
        }
        if (tabs.has(tabId)) return
        tabs.add(tabId)
        persist()
      }
      const removeRecord = (sessionId, tabId) => {
        const tabs = stored.get(sessionId)
        if (tabs === undefined || !tabs.delete(tabId)) return
        if (tabs.size === 0) stored.delete(sessionId)
        persist()
      }
      const reveal = (sessionId, tabId) => {
        const floated = floatPaneOf(sessionId, tabId)
        if (floated && panel.isHidden(floated.element)) panel.show(floated.element)
      }
      const forget = (sessionId, tabId) => {
        removeRecord(sessionId, tabId)
        reveal(sessionId, tabId)
      }
      const hiddenTab = sessionId => {
        const tabs = stored.get(sessionId)
        if (tabs === undefined) return undefined
        let latest
        for (const tabId of tabs) latest = tabId
        return latest
      }
      /** Re-hide panels that are still in the layout but lost their concealment. */
      const enforce = () => {
        if (stored.size === 0) return
        for (const [sessionId, tabs] of [...stored]) {
          for (const tabId of [...tabs]) {
            if (!listed(sessionId, tabId)) {
              forget(sessionId, tabId)
              continue
            }
            const floated = floatPaneOf(sessionId, tabId)
            if (floated && !panel.isHidden(floated.element)) panel.hide(floated.element)
          }
        }
      }
      const revealAll = () => {
        for (const [sessionId, tabs] of stored) for (const tabId of tabs) reveal(sessionId, tabId)
      }
      /** Follow layout and DOM changes; returns a disposer that reveals every panel. */
      function watch() {
        let frame
        let timerFrame = false
        const schedule = () => {
          if (frame !== undefined) return
          const raf = globalThis.requestAnimationFrame
          if (typeof raf === 'function') {
            frame = raf(() => {
              frame = undefined
              enforce()
            })
          } else {
            timerFrame = true
            frame = setTimeout(() => {
              frame = undefined
              enforce()
            }, 16)
          }
        }
        const offTabs =
          sidebar.openTabs && typeof sidebar.openTabs.subscribe === 'function'
            ? sidebar.openTabs.subscribe(schedule)
            : undefined
        const offMounted =
          sidebar.mounted && typeof sidebar.mounted.subscribe === 'function'
            ? sidebar.mounted.subscribe(schedule)
            : undefined
        const Observer = globalThis.MutationObserver
        let observer
        if (typeof Observer === 'function' && globalThis.document) {
          observer = new Observer(schedule)
          observer.observe(globalThis.document.documentElement || globalThis.document, {
            childList: true,
            subtree: true,
          })
        }
        schedule()
        return () => {
          if (frame !== undefined) {
            if (timerFrame) clearTimeout(frame)
            else if (typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(frame)
          }
          if (offTabs) offTabs()
          if (offMounted) offMounted()
          if (observer) observer.disconnect()
          revealAll()
          stored.clear()
          persist()
        }
      }
      return { remember, forget, hiddenTab, watch }
    }

    /**
     * Check a freshly created terminal against the Session's openable inventory.
     * `webTerminals.recover` lists terminals this window does not already hold,
     * so it is suitable here only before a tab exists. A read already in flight
     * can predate the creation, so a miss is retried once with a fresh list; an
     * unreadable list stays unknown rather than failing the open.
     */
    async function terminalListed(ctx, sessionId, id) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        let list
        try {
          const terminals = ctx.webTerminals
          if (!terminals || typeof terminals.recover !== 'function') return undefined
          list = await terminals.recover(sessionId, true)
        } catch (_inventoryUnavailable) {
          return undefined
        }
        if (!Array.isArray(list)) return undefined
        if (list.some(info => info.id === id)) return true
      }
      return false
    }

    async function closeTerminal(ctx, sessionId, id) {
      try {
        const remote = ctx.remote && ctx.remote.terminal
        if (remote && typeof remote.close === 'function') await remote.close(sessionId, id)
      } catch (_closeFailed) {
        /* the Host reclaims abandoned idle terminals */
      }
    }

    /**
     * Terminal ids of this Session that still have a running process. A shell
     * that exited leaves its tab open, so an exited terminal is not something to
     * toggle back to. An unreadable list stays unknown rather than declaring
     * every tab dead.
     */
    async function runningTerminalIds(ctx, sessionId) {
      try {
        const remote = ctx.remote && ctx.remote.terminal
        if (!remote || typeof remote.list !== 'function') return undefined
        const result = await remote.list(sessionId)
        if (!result || result.ok !== true || !Array.isArray(result.value)) return undefined
        return new Set(result.value.filter(info => info && info.state === 'running').map(info => info.id))
      } catch (_listUnavailable) {
        return undefined
      }
    }

    /** The terminal a tab is bound to in this window, when the binding is known. */
    function boundTerminalId(ctx, sessionId, tab) {
      const terminals = ctx.webTerminals
      if (!terminals || typeof terminals.boundTerminal !== 'function') return undefined
      try {
        return terminals.boundTerminal(sessionId, tab.contentId)
      } catch (_bindingUnavailable) {
        return undefined
      }
    }

    /**
     * Terminal tabs whose process is still running. A tab with no known binding
     * is kept: its state is unknown, and refusing it would strand a live
     * terminal.
     */
    async function liveTerminalTabs(ctx, sessionId, tabs) {
      const running = await runningTerminalIds(ctx, sessionId)
      if (running === undefined) return tabs
      return tabs.filter(tab => {
        const id = boundTerminalId(ctx, sessionId, tab)
        return id === undefined || running.has(id)
      })
    }

    /**
     * Create the PTY ourselves at the destination size, then let the tab's view
     * adopt it by identity. This skips the view's full shell discovery and the
     * second discovery inside create, and keeps the first snapshot inside the
     * panel.
     */
    async function createTerminal(ctx, sessionId, rect, signal) {
      const remote = ctx.remote && ctx.remote.terminal
      if (!remote || typeof remote.environment !== 'function' || typeof remote.create !== 'function') return undefined
      if (signal && signal.aborted) return undefined
      let environment
      try {
        const result = await remote.environment(sessionId, signal)
        if (!result || result.ok !== true) return undefined
        environment = result.value
      } catch (_environmentFailed) {
        return undefined
      }
      if (signal && signal.aborted) return undefined
      const fontSize = terminalFontSize(ctx)
      const size = gridFor(rect, fontSize, environment.maxCols, environment.maxRows)
      const id = randomId()
      const attempt = async shellPath => {
        const request = { id, cols: size.cols, rows: size.rows }
        if (shellPath !== undefined) request.shellPath = shellPath
        const result = await remote.create(sessionId, request, signal)
        return !!(result && result.ok === true)
      }
      let created = false
      const shellPath = rememberedShell()
      if (shellPath !== undefined) {
        try {
          created = await attempt(shellPath)
        } catch (_preferredShellFailed) {
          created = false
        }
      }
      if (!created) {
        if (signal && signal.aborted) return undefined
        try {
          created = await attempt(undefined)
        } catch (_createFailed) {
          created = false
        }
      }
      return created ? id : undefined
    }

    /** The terminal tab an open added, found by diffing the Session's tabs around it. */
    function newTerminalTab(sidebar, sessionId, before) {
      return sidebar.tabsIn(sessionId).find(candidate => candidate.kind === TERMINAL && !before.has(candidate.id))
    }

    /** The Session's open terminal tabs, in strip order. */
    function terminalTabsOf(sidebar, sessionId) {
      return sidebar.tabsIn(sessionId).filter(tab => tab.kind === TERMINAL)
    }

    /** Remember a panel's rectangle for the next open; `column` re-anchors it. */
    function rememberPanel(context, sessionId, tabId, rect, column) {
      context.bottomState.set(sessionId, { tabId, rect: column === undefined ? rect : inColumn(rect, column) })
    }

    /**
     * Open a terminal tab bound to an existing terminal identity; returns its
     * tab. The explicit bind mirrors the built-in Agent-terminal flow so the
     * tab keeps its window hold and reattaches after a reload even before its
     * body mounts.
     */
    function openTerminalTab(ctx, sidebar, sessionId, terminalId) {
      const before = new Set(sidebar.tabsIn(sessionId).map(tab => tab.id))
      sidebar.openTab(TERMINAL, { params: { terminalId } })
      const tab = newTerminalTab(sidebar, sessionId, before)
      const terminals = ctx.webTerminals
      if (tab !== undefined && terminals && typeof terminals.bind === 'function') {
        try {
          terminals.bind(sessionId, tab.contentId, terminalId)
        } catch (_bindFailed) {
          /* the body binds on mount */
        }
      }
      return tab
    }

    /**
     * Open a terminal tab and float it at the given rectangle. Everything after
     * the last async step runs synchronously, so the panel is already floating
     * before React commits the tab's temporary docked placement. Every await
     * revalidates the captured target, and a terminal this call acquired is
     * closed when the target or the plugin has gone away.
     */
    async function openFloatedTerminal(context, target, rect) {
      const { ctx, sidebar, takePrewarmed, signal } = context
      const sessionId = target.sessionId
      const current = () => !signal.aborted && sidebar.isTargetCurrent(target)
      const discard = id => {
        if (id !== undefined) void closeTerminal(ctx, sessionId, id)
      }
      let id = await takePrewarmed(sessionId)
      if (id !== undefined) {
        if (!current()) {
          discard(id)
          return 'cancelled'
        }
        const listed = await terminalListed(ctx, sessionId, id)
        if (!current()) {
          discard(id)
          return 'cancelled'
        }
        if (listed === false) {
          discard(id)
          id = undefined
        }
      }
      if (id === undefined) {
        if (signal.aborted) return 'cancelled'
        id = await createTerminal(ctx, sessionId, rect, signal)
        if (id === undefined) return current() ? 'failed' : 'cancelled'
        if (!current()) {
          discard(id)
          return 'cancelled'
        }
        if ((await terminalListed(ctx, sessionId, id)) === false) {
          discard(id)
          return current() ? 'failed' : 'cancelled'
        }
        if (!current()) {
          discard(id)
          return 'cancelled'
        }
      }
      if (!current()) {
        discard(id)
        return 'cancelled'
      }
      // The sidebar may have been opened while the terminal was being created;
      // snapshot its state as late as possible before touching the layout.
      const wasExpanded = sidebar.isExpanded()
      let tab
      try {
        tab = openTerminalTab(ctx, sidebar, sessionId, id)
      } catch (error) {
        console.error('[terminal-toggle] terminal tab open failed', error)
        discard(id)
        return current() ? 'failed' : 'cancelled'
      }
      if (tab === undefined) {
        discard(id)
        return current() ? 'failed' : 'cancelled'
      }
      floatAndRemember(context, sessionId, tab.id, rect, wasExpanded)
      return 'opened'
    }

    /**
     * Float a terminal at the given rectangle, remember it, and restore the
     * sidebar's expansion. A tab that was just opened docked expanded the
     * column; collapse it before floating so DSH never settles an expanded empty
     * root (which would seed a default page) and never renders an intermediate
     * open state.
     */
    function floatAndRemember(context, sessionId, tabId, rect, wasExpanded) {
      const { sidebar, concealState, signal } = context
      if (!wasExpanded && sidebar.isExpanded()) sidebar.toggleExpanded()
      sidebar.float(tabId, rect)
      rememberPanel(context, sessionId, tabId, rect)
      concealState.forget(sessionId, tabId)
      whenFloated(sessionId, tabId, element => panel.removeChrome(element), signal)
    }

    /**
     * Apply to a pane once it is in the DOM: `sidebar.float()` commits the
     * layout and React renders the pane afterwards, so the first frames may not
     * find it yet.
     */
    function whenFloated(sessionId, tabId, apply, signal, attempts = 3) {
      const raf = globalThis.requestAnimationFrame
      const next = typeof raf === 'function' ? raf : fn => setTimeout(fn, 16)
      next(() => {
        if (signal && signal.aborted) return
        const floated = floatPaneOf(sessionId, tabId)
        if (floated) {
          apply(floated.element)
          return
        }
        if (attempts > 1) whenFloated(sessionId, tabId, apply, signal, attempts - 1)
      })
    }

    /**
     * Toggle the terminal as a floating panel at the bottom: a shown panel
     * slides down and stays hidden in place (nothing on the right side changes);
     * a hidden panel slides back up; a docked terminal is floated to the bottom;
     * no terminal means creating one and floating it.
     */
    async function toggleBottom(context, target) {
      const { ctx, sidebar, bottomState, concealState, signal } = context
      const sessionId = target.sessionId
      const current = () => !signal.aborted && sidebar.isTargetCurrent(target)
      const recorded = bottomState.get(sessionId)
      const terminals = await liveTerminalTabs(ctx, sessionId, terminalTabsOf(sidebar, sessionId))
      if (!current()) return
      let tab = recorded ? terminals.find(candidate => candidate.id === recorded.tabId) : undefined
      if (!tab) {
        const active = sidebar.active()
        const hidden = concealState.hiddenTab(sessionId)
        tab =
          (hidden === undefined ? undefined : terminals.find(candidate => candidate.id === hidden)) ||
          terminals.find(candidate => candidate.id === (active && active.id)) ||
          terminals[0]
      }
      const geometry = panelGeometry(tab && recorded && recorded.tabId === tab.id ? recorded.rect : undefined)
      const { width, height, column, cached, rect } = geometry
      if (tab) {
        const floated = floatPaneOf(sessionId, tab.id)
        if (floated) {
          if (panel.isHidden(floated.element)) {
            panel.show(floated.element)
            panel.resize(floated.element, column)
            panel.removeChrome(floated.element)
            concealState.forget(sessionId, tab.id)
            rememberPanel(context, sessionId, tab.id, cached || saneRect(floated.rect, width, height) || rect, column)
            const animation = await animatePanel(floated.element, false, signal)
            if (signal.aborted) {
              if (animation && typeof animation.cancel === 'function') animation.cancel()
              return
            }
            panel.focus(floated.element)
            return
          }
          const live = saneRect(floated.rect, width, height) || cached || rect
          rememberPanel(context, sessionId, tab.id, live, column)
          const animation = await animatePanel(floated.element, true, signal)
          if (signal.aborted) {
            if (animation && typeof animation.cancel === 'function') animation.cancel()
            return
          }
          panel.hide(floated.element)
          if (animation && typeof animation.cancel === 'function') animation.cancel()
          panel.blur(floated.element)
          concealState.remember(sessionId, tab.id)
          return
        }
        const wasExpanded = sidebar.isExpanded()
        floatAndRemember(context, sessionId, tab.id, rect, wasExpanded)
        return
      }
      const opened = await openFloatedTerminal(context, target, rect)
      if (opened !== 'failed' || !current()) return
      const before = new Set(sidebar.tabsIn(sessionId).map(candidate => candidate.id))
      const wasExpanded = sidebar.isExpanded()
      sidebar.openTabFromTarget(TERMINAL, target)
      const fallback = newTerminalTab(sidebar, sessionId, before)
      if (fallback === undefined) return
      floatAndRemember(context, sessionId, fallback.id, rect, wasExpanded)
    }

    /**
     * Prewarm controller: keeps at most one hidden terminal for the session on
     * screen so the first toggle adopts it instead of creating. A create in
     * flight is awaited by take(); cancelling or replacing an entry closes the
     * terminal that lands.
     */
    function createPrewarmer(ctx, sidebar, config, timer, signal) {
      const entries = new Map()
      let cancel = undefined
      const clearTimer = () => {
        if (cancel) cancel()
        cancel = undefined
      }
      const cancelEntry = sessionId => {
        const entry = entries.get(sessionId)
        if (entry === undefined) return
        entries.delete(sessionId)
        if (entry.id !== undefined) void closeTerminal(ctx, sessionId, entry.id)
      }
      /** Take the session's prewarmed terminal, waiting for an in-flight create. */
      const take = async sessionId => {
        const entry = entries.get(sessionId)
        if (entry === undefined) return undefined
        const id = entry.id !== undefined ? entry.id : await entry.pending
        if (entries.get(sessionId) === entry) entries.delete(sessionId)
        return id
      }
      /** Follow the mounted session, the preferences and the tab list. */
      function watch() {
        const mounted = sidebar.mounted
        if (!mounted || typeof mounted.subscribe !== 'function') return undefined
        const schedule =
          timer && typeof timer.timeout === 'function'
            ? fn => timer.timeout(fn, PREWARM_DELAY_MS)
            : fn => {
                const handle = setTimeout(fn, PREWARM_DELAY_MS)
                return () => clearTimeout(handle)
              }
        const reconcile = () => {
          clearTimer()
          const onScreen = mounted.getSnapshot()
          const enabled = prewarmOf(config)
          for (const sessionId of [...entries.keys()]) {
            if (!enabled || sessionId !== onScreen) cancelEntry(sessionId)
          }
          if (!enabled || onScreen === undefined) return
          if (terminalTabsOf(sidebar, onScreen).length > 0) {
            cancelEntry(onScreen)
            return
          }
          if (entries.has(onScreen)) return
          cancel = schedule(() => {
            cancel = undefined
            if (!prewarmOf(config)) return
            if (mounted.getSnapshot() !== onScreen) return
            if (terminalTabsOf(sidebar, onScreen).length > 0) return
            if (entries.has(onScreen)) return
            const entry = { id: undefined, pending: undefined }
            entries.set(onScreen, entry)
            const rect = panelGeometry().rect
            entry.pending = createTerminal(ctx, onScreen, rect, signal)
              .then(id => {
                if (entries.get(onScreen) !== entry) {
                  if (id !== undefined) void closeTerminal(ctx, onScreen, id)
                  return undefined
                }
                if (id === undefined) {
                  entries.delete(onScreen)
                  return undefined
                }
                entry.id = id
                return id
              })
              .catch(() => {
                if (entries.get(onScreen) === entry) entries.delete(onScreen)
                return undefined
              })
          })
        }
        const offMounted = mounted.subscribe(reconcile)
        const prewarmRef = config && config.prewarm
        const offPrewarm =
          prewarmRef && typeof prewarmRef.subscribe === 'function' ? prewarmRef.subscribe(reconcile) : undefined
        const tabsRef = sidebar.openTabs
        const offTabs = tabsRef && typeof tabsRef.subscribe === 'function' ? tabsRef.subscribe(reconcile) : undefined
        reconcile()
        return () => {
          clearTimer()
          if (offMounted) offMounted()
          if (offPrewarm) offPrewarm()
          if (offTabs) offTabs()
          for (const sessionId of [...entries.keys()]) cancelEntry(sessionId)
        }
      }
      return { take, watch }
    }

    /** Run one toggle for a captured target, with a per-session re-entrancy guard. */
    function runToggle(context, target) {
      const { sidebar, busy } = context
      const sessionId = target.sessionId
      if (busy.has(sessionId)) return undefined
      busy.add(sessionId)
      return Promise.resolve()
        .then(() => (sidebar.isTargetCurrent(target) ? toggleBottom(context, target) : undefined))
        .catch(error => {
          console.error('[terminal-toggle] toggle failed', error)
        })
        .finally(() => {
          busy.delete(sessionId)
        })
    }

    const formStyles = {
      wrap: { display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--dsw-alias-label-primary)' },
      label: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' },
      select: {
        padding: '6px 8px',
        borderRadius: '8px',
        font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
      },
      row: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
      button: {
        padding: '6px 12px',
        borderRadius: '8px',
        font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
      },
      hint: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', margin: 0 },
      check: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' },
      stack: { display: 'flex', flexDirection: 'column', gap: '6px' },
      buttonFor(off) {
        return { ...formStyles.button, cursor: off ? 'default' : 'pointer', opacity: off ? 0.6 : 1 }
      },
    }

    /** A field's hint line, when it has one. */
    function Hint(props) {
      return props.text ? React.createElement('p', { style: formStyles.hint }, props.text) : null
    }

    /** One labeled select row. */
    function SelectField(props) {
      return React.createElement(
        'label',
        { style: formStyles.label },
        React.createElement('span', null, props.label),
        React.createElement(
          'select',
          {
            style: formStyles.select,
            value: props.value,
            disabled: props.disabled,
            onChange: props.onChange,
          },
          ...props.options.map(option =>
            React.createElement('option', { key: option.value, value: option.value }, option.label),
          ),
        ),
        React.createElement(Hint, { text: props.hint }),
      )
    }

    /** One checkbox row with its hint. */
    function CheckField(props) {
      return React.createElement(
        'div',
        { style: formStyles.stack },
        React.createElement(
          'label',
          { style: formStyles.check },
          React.createElement('input', {
            type: 'checkbox',
            checked: props.checked,
            disabled: props.disabled,
            onChange: props.onChange,
          }),
          React.createElement('span', null, props.label),
        ),
        React.createElement(Hint, { text: props.hint }),
      )
    }

    /** Save / restore buttons and the status line. */
    function ActionRow(props) {
      return React.createElement(
        'div',
        { style: formStyles.row },
        React.createElement(
          'button',
          {
            type: 'button',
            style: formStyles.buttonFor(props.locked || !props.changed),
            disabled: props.locked || !props.changed,
            onClick: props.onSave,
          },
          props.saveLabel,
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            style: formStyles.buttonFor(props.locked),
            disabled: props.locked,
            onClick: props.onReset,
          },
          props.resetLabel,
        ),
        props.statusText
          ? React.createElement(
              'span',
              {
                style: { ...formStyles.hint, color: props.statusColor },
                role: 'status',
              },
              props.statusText,
            )
          : null,
      )
    }

    /** The plugin's Configure page, rendered by Plugin Manager into plugins.row.config. */
    function ConfigPage(props) {
      const view = props.view
      const form = props.form
      // The injected face carries this plugin's own translator, which honors
      // the Language override instead of only DSH's active locale.
      const t = props.translate
      props.useLocale(snapshot => snapshot.revision)
      const state = form && form.state
      const value = state && state.value ? state.value : {}
      const acceptedPrewarm = !!value.prewarm
      const acceptedLanguage = normalizeLanguage(value.language)
      const [draftPrewarm, setDraftPrewarm] = React.useState(acceptedPrewarm)
      const [draftLanguage, setDraftLanguage] = React.useState(acceptedLanguage)
      const [status, setStatus] = React.useState('idle')
      React.useEffect(
        function () {
          setDraftPrewarm(acceptedPrewarm)
        },
        [acceptedPrewarm],
      )
      React.useEffect(
        function () {
          setDraftLanguage(acceptedLanguage)
        },
        [acceptedLanguage],
      )
      if (view === 'summary') return React.createElement('span', null, t('summary'))
      if (!form || !state) return React.createElement('p', { style: formStyles.wrap }, t('unavailable'))
      if (state.status === 'loading') return React.createElement('p', { style: formStyles.wrap }, t('loading'))
      if (state.status === 'unavailable') return React.createElement('p', { style: formStyles.wrap }, t('unavailable'))
      const locked = !state.writable || status === 'saving'
      const changed = draftPrewarm !== acceptedPrewarm || draftLanguage !== acceptedLanguage
      function submit(ops) {
        setStatus('saving')
        Promise.resolve()
          .then(function () {
            return form.mutate(ops, state.revision)
          })
          .then(function (ok) {
            setStatus(ok ? 'saved' : 'failed')
          })
          .catch(function () {
            setStatus('failed')
          })
      }
      function save() {
        const ops = []
        if (draftPrewarm !== acceptedPrewarm) ops.push({ op: 'set', path: ['prewarm'], value: draftPrewarm })
        if (draftLanguage !== acceptedLanguage) ops.push({ op: 'set', path: ['language'], value: draftLanguage })
        if (ops.length > 0) submit(ops)
      }
      function reset() {
        submit([
          { op: 'unset', path: ['prewarm'] },
          { op: 'unset', path: ['language'] },
        ])
      }
      const statusText =
        status === 'saved' ? t('saved') : status === 'failed' ? t('saveFailed') : state.writable ? '' : t('readonly')
      const statusColor =
        status === 'failed'
          ? 'var(--dsw-alias-state-error-primary)'
          : status === 'saved'
            ? 'var(--dsw-alias-state-success-primary)'
            : 'var(--dsw-alias-label-secondary)'
      return React.createElement(
        'div',
        { style: formStyles.wrap },
        React.createElement(SelectField, {
          label: t('languageLabel'),
          value: draftLanguage,
          disabled: locked,
          options: LANGUAGE_OPTIONS.map(option => ({ value: option.value, label: t(option.labelKey) })),
          onChange(event) {
            setDraftLanguage(event.target.value)
            setStatus('idle')
          },
          hint: t('languageHint'),
        }),
        React.createElement(CheckField, {
          label: t('prewarm'),
          checked: draftPrewarm,
          disabled: locked,
          onChange(event) {
            setDraftPrewarm(event.target.checked)
            setStatus('idle')
          },
          hint: t('prewarmHint'),
        }),
        React.createElement(ActionRow, {
          locked,
          changed,
          saveLabel: t('save'),
          resetLabel: t('reset'),
          onSave: save,
          onReset: reset,
          statusText,
          statusColor,
        }),
        React.createElement(Hint, { text: t('panelHint') }),
      )
    }

    return {
      inject: ['locale', 'shortcuts', 'sidebarRight', 'slots', 'remote', 'remote.terminal', 'webTerminals', 'timer'],
      apply(ctx, config) {
        const effectiveLocale = () => {
          const language = languageOf(config)
          if (language !== 'auto') return language
          const active = ctx.locale.getSnapshot().active
          return typeof active === 'string' ? active : 'en'
        }
        const t = key => {
          const locale = effectiveLocale()
          const primary = dictionaries[locale] || dictionaries[String(locale).split('-')[0]]
          if (primary && primary[key] !== undefined) return primary[key]
          if (dictionaries.en[key] !== undefined) return dictionaries.en[key]
          return key
        }
        const sidebar = ctx.sidebarRight
        const bottomState = new Map()
        const busy = new Set()
        const lifetime = new AbortController()
        const concealState = createConcealState(sidebar)
        const prewarmer = createPrewarmer(ctx, sidebar, config, ctx.timer, lifetime.signal)
        const context = {
          ctx,
          sidebar,
          bottomState,
          busy,
          concealState,
          takePrewarmed: sessionId => prewarmer.take(sessionId),
          signal: lifetime.signal,
        }

        ctx.effect(() => {
          let unregister = ctx.locale.register(namespace, dictionaries)
          const ref = config && config.language
          const off =
            ref && typeof ref.subscribe === 'function'
              ? ref.subscribe(() => {
                  unregister()
                  unregister = ctx.locale.register(namespace, dictionaries)
                })
              : undefined
          return () => {
            if (off) off()
            unregister()
          }
        }, 'terminal-toggle: copy')

        ctx.effect(() => concealState.watch(), 'terminal-toggle: concealment')

        ctx.effect(() => prewarmer.watch(), 'terminal-toggle: prewarm')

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
                return { status: 'handled', run: () => runToggle(context, target) }
              },
            })
          } catch (error) {
            console.error('[terminal-toggle] shortcut registration failed', error)
            return undefined
          }
        }, 'terminal-toggle: shortcut')

        ctx.effect(
          () =>
            ctx.slots.inject('plugins.row.config', () =>
              ctx.slots.register(
                {
                  name: 'plugins.row.config',
                  key: rowKey,
                  locale: namespace,
                  inject: () => ({ translate: t, hooks: { locale: ctx.locale } }),
                },
                ConfigPage,
              ),
            ),
          'terminal-toggle: config page',
        )

        // Registered last, so cordis disposes it first. Only the toggle reads
        // bottomState; the concealment and prewarm effects keep their own state
        // and still run their disposers afterwards.
        ctx.effect(
          () => () => {
            bottomState.clear()
            lifetime.abort()
          },
          'terminal-toggle: lifetime',
        )
      },
    }
  },
})
