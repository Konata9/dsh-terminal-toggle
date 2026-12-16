/**
 * Client half of @konata9/dsh-terminal-toggle.
 * Registers one keyboard command (Cmd/Ctrl+J) that toggles the built-in sidebar
 * terminal, either in the right sidebar or as a full-width panel floated to the
 * bottom of the window, plus a Configure page for the position and prewarm
 * preferences. No Harness Client package is imported as a module; React comes
 * from the browser module table and all collaboration goes through cordis
 * services.
 */
window.__ModuleLoader__.load({
  id: '@konata9/dsh-terminal-toggle',
  factory(require) {
    const React = require('react')
    const namespace = 'konata9TerminalToggle'
    const commandId = 'konata9.terminal.toggle'
    const rowKey = '@konata9/dsh-terminal-toggle#terminal-toggle'
    const TERMINAL = 'terminal'
    const GUIDE = 'guide'
    const SHELL_KEY = 'dsh.terminal.shell'
    const CONCEALED_KEY = 'dsh.terminal-toggle.concealed.v1'
    const PREWARM_DELAY_MS = 800
    const ANIMATION_MS = 170
    const ANIMATION_TIMEOUT_MS = 260
    const DEFAULT_WIDTH = 1280
    const DEFAULT_HEIGHT = 800
    const DEFAULT_COLS = 80
    const DEFAULT_ROWS = 24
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
        positionLabel: 'Terminal position',
        positionRight: 'Right sidebar',
        positionBottom: 'Bottom of the window',
        positionHint: 'Right sidebar toggles only the terminal: with files, a browser, or other non-terminal tabs in the sidebar column it switches tabs and keeps the sidebar open (closing just the terminal tab only when it is alone in a split or floating pane); the sidebar collapses when only terminals are in the column. Bottom floats the terminal as a full-width panel pinned to the bottom of the window. The shell keeps running while hidden.',
        prewarm: 'Prewarm terminal',
        prewarmHint: 'Starts one hidden terminal for the session on screen so the first open is immediate. It uses one shell while the session is open.',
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
        languageHint: 'Follow DSH uses the app language (Settings → General → Language). Pick 中文 or English to override it for this plugin only.',
      },
      zh: {
        command: '切换终端',
        noSession: '请先选择会话',
        summary: '⌘/Ctrl+J 切换终端。',
        positionLabel: '终端展开位置',
        positionRight: '右侧栏',
        positionBottom: '窗口底部',
        positionHint: '右侧栏只切换终端：侧栏中有文件、浏览器等其他非终端标签时只切换标签并保持侧栏展开（仅当终端单独位于分屏或浮动面板时才关闭该终端标签）；侧栏中只有终端标签时收起侧栏。底部把终端浮出为贴住窗口底部、铺满宽度的面板。隐藏时 shell 继续运行。',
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

    /** Read one volatile config field; absent before the Host hands a schema. */
    function configValue(config, key) {
      const ref = config && config[key]
      return ref && typeof ref.get === 'function' ? ref.get() : undefined
    }

    /** Read the live position preference; defaults to the right sidebar. */
    function positionOf(config) {
      return configValue(config, 'position') === 'bottom' ? 'bottom' : 'right'
    }

    /** Read the live prewarm preference; defaults to off. */
    function prewarmOf(config) {
      return !!configValue(config, 'prewarm')
    }

    /** Read the live language override; defaults to following DSH. */
    function languageOf(config) {
      const value = configValue(config, 'language')
      return value === 'zh' || value === 'en' ? value : 'auto'
    }

    /** A terminal identity the Host accepts ([\w-]{1,128}). */
    function randomId() {
      const c = globalThis.crypto
      if (c && typeof c.randomUUID === 'function') return c.randomUUID()
      if (c && typeof c.getRandomValues === 'function') {
        const bytes = new Uint8Array(16)
        c.getRandomValues(bytes)
        bytes[6] = (bytes[6] & 0x0f) | 0x40
        bytes[8] = (bytes[8] & 0x3f) | 0x80
        const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
        return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20)
      }
      return 'term-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(value, max))
    }

    /** Keep a remembered rectangle inside the current viewport. */
    function clampRect(rect, width, height) {
      const boxWidth = Math.min(rect.width, width)
      const boxHeight = Math.min(rect.height, height)
      return {
        x: clamp(rect.x, 0, Math.max(0, width - boxWidth)),
        y: clamp(rect.y, 0, Math.max(0, height - boxHeight)),
        width: boxWidth,
        height: boxHeight,
      }
    }

    /** Bottom-anchored, full-width rectangle; reuses a remembered rectangle when present. */
    function bottomRect(width, height, cached) {
      if (cached && cached.width > 0 && cached.height > 0) return clampRect(cached, width, height)
      const h = Math.max(PANEL_MIN_HEIGHT, Math.min(Math.round(height * PANEL_HEIGHT_RATIO), Math.max(0, height - PANEL_BOTTOM_MARGIN)))
      return { x: 0, y: Math.max(0, height - h), width, height: h }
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
      } catch (_themeUnavailable) { /* fall through to the default */ }
      return DEFAULT_FONT_SIZE
    }

    function rememberedShell() {
      try {
        const value = globalThis.localStorage ? globalThis.localStorage.getItem(SHELL_KEY) : null
        return typeof value === 'string' && value !== '' ? value : undefined
      } catch (_storageUnavailable) { return undefined }
    }

    /**
     * Locate the floating pane hosting a tab through dockkit's and sidebar-right's
     * DOM markers (the same contract sidebar-right's focus.ts uses). A floating
     * pane's header renders the tab title as `[data-sidebar-right-tab]` inside
     * `[data-dockkit-float]`; ctx.sidebarRight exposes no tab-to-pane lookup, so
     * this is the deterministic source for the pane id.
     */
    function floatPaneOf(tabId) {
      const doc = globalThis.document
      if (!doc || typeof doc.querySelector !== 'function') return undefined
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(tabId)
        : String(tabId).replace(/["\\]/g, '\\$&')
      const marker = doc.querySelector('[data-dockkit-float] [data-sidebar-right-tab="' + escaped + '"]')
      const pane = marker && typeof marker.closest === 'function' ? marker.closest('[data-dockkit-float]') : undefined
      const paneId = pane && pane.dataset ? pane.dataset.dockkitFloat : undefined
      if (!pane || !paneId) return undefined
      const box = typeof pane.getBoundingClientRect === 'function'
        ? pane.getBoundingClientRect()
        : { x: 0, y: 0, width: 0, height: 0 }
      return {
        paneId,
        element: pane,
        rect: { x: box.x, y: box.y, width: box.width, height: box.height },
      }
    }

    /**
     * The dockkit tab chip for a tab, if it is currently rendered. This is the
     * only way to tell which pane a tab belongs to: the public sidebar face
     * exposes tabs and the active tab, but no tab-to-pane lookup.
     */
    function tabChipOf(tabId) {
      const doc = globalThis.document
      if (!doc || typeof doc.querySelector !== 'function') return undefined
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(tabId)
        : String(tabId).replace(/["\\]/g, '\\$&')
      try {
        return doc.querySelector('[data-dockkit-tab="' + escaped + '"]') || undefined
      } catch (_queryFailed) { return undefined }
    }

    /** The docked pane id holding a tab, read from its rendered tab chip. */
    function dockedPaneIdOf(tabId) {
      const chip = tabChipOf(tabId)
      if (!chip || typeof chip.closest !== 'function') return undefined
      try {
        const pane = chip.closest('[data-dockkit-pane]')
        const id = pane && typeof pane.getAttribute === 'function'
          ? pane.getAttribute('data-dockkit-pane')
          : undefined
        return typeof id === 'string' && id !== '' ? id : undefined
      } catch (_lookupFailed) { return undefined }
    }

    function prefersReducedMotion() {
      const view = globalThis.window
      try {
        return !!(view && typeof view.matchMedia === 'function' && view.matchMedia('(prefers-reduced-motion: reduce)').matches)
      } catch (_mediaUnavailable) { return false }
    }

    /** Slide a floating panel out through the bottom or back up; resolves when done or timed out. */
    async function animatePanel(element, away) {
      if (!element || typeof element.animate !== 'function' || prefersReducedMotion()) return undefined
      const keyframes = away
        ? [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(100%)', opacity: 0 }]
        : [{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }]
      let animation
      try {
        animation = element.animate(keyframes, away
          ? { duration: ANIMATION_MS, easing: 'ease-in', fill: 'forwards' }
          : { duration: ANIMATION_MS, easing: 'ease-out' })
      } catch (_animationUnavailable) { return undefined }
      let timer
      try {
        const done = animation && animation.finished ? Promise.resolve(animation.finished).catch(() => {}) : Promise.resolve()
        const timeout = new Promise((resolve) => {
          timer = setTimeout(resolve, ANIMATION_TIMEOUT_MS)
          if (timer && typeof timer.unref === 'function') timer.unref()
        })
        await Promise.race([done, timeout])
      } finally {
        if (timer !== undefined) clearTimeout(timer)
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
        } catch (_concealFailed) { /* a detached element needs no concealment */ }
      },
      show(element) {
        try {
          element.style.transform = ''
          element.style.visibility = ''
          element.removeAttribute('aria-hidden')
          element.inert = false
        } catch (_revealFailed) { /* nothing to undo */ }
      },
      isHidden(element) {
        return !!(element && element.style && element.style.visibility === 'hidden')
      },
      blur(element) {
        try {
          const active = globalThis.document && globalThis.document.activeElement
          if (active && typeof element.contains === 'function' && element.contains(active)
            && typeof active.blur === 'function') active.blur()
        } catch (_blurFailed) { /* focus stays where it is */ }
      },
      focus(element) {
        try {
          const input = typeof element.querySelector === 'function' ? element.querySelector('.xterm textarea') : null
          if (input && typeof input.focus === 'function') input.focus({ preventScroll: true })
        } catch (_focusFailed) { /* the person can click the terminal */ }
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
     * Per-session record of panels hidden in place, kept in localStorage so a
     * page reload restores the hidden state of a persisted floating panel.
     */
    function createConcealState(sidebar, isBottom) {
      let stored = {}
      try {
        const raw = globalThis.localStorage ? globalThis.localStorage.getItem(CONCEALED_KEY) : null
        const parsed = raw === null ? undefined : JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed
      } catch (_storageUnavailable) { stored = {} }
      const persist = () => {
        try {
          if (globalThis.localStorage) globalThis.localStorage.setItem(CONCEALED_KEY, JSON.stringify(stored))
        } catch (_storageUnavailable) { /* the state stays in memory for this page */ }
      }
      const listed = (sessionId, tabId) => {
        const inventory = sidebar.openTabs
        if (!inventory || typeof inventory.getSnapshot !== 'function') return false
        return inventory.getSnapshot().some(entry => entry.sessionId === sessionId
          && entry.tabId === tabId && entry.kind === TERMINAL)
      }
      const remember = (sessionId, tabId) => { stored[sessionId] = tabId; persist() }
      const forget = (sessionId) => {
        if (!Object.hasOwn(stored, sessionId)) return
        delete stored[sessionId]
        persist()
      }
      const entries = () => Object.entries(stored)
      /** Re-hide panels that are still in the layout but lost their concealment. */
      const enforce = () => {
        if (!isBottom() || Object.keys(stored).length === 0) return
        for (const [sessionId, tabId] of Object.entries(stored)) {
          if (!listed(sessionId, tabId)) { forget(sessionId); continue }
          const floated = floatPaneOf(tabId)
          if (floated && !panel.isHidden(floated.element)) panel.hide(floated.element)
        }
      }
      const revealAll = () => {
        for (const [, tabId] of Object.entries(stored)) {
          const floated = floatPaneOf(tabId)
          if (floated) panel.show(floated.element)
        }
      }
      /** Follow layout and DOM changes; returns a disposer that reveals every panel. */
      function watch() {
        let frame
        let timerFrame = false
        const schedule = () => {
          if (frame !== undefined) return
          const raf = globalThis.requestAnimationFrame
          if (typeof raf === 'function') { frame = raf(() => { frame = undefined; enforce() }) }
          else { timerFrame = true; frame = setTimeout(() => { frame = undefined; enforce() }, 16) }
        }
        const offTabs = sidebar.openTabs && typeof sidebar.openTabs.subscribe === 'function'
          ? sidebar.openTabs.subscribe(schedule) : undefined
        const offMounted = sidebar.mounted && typeof sidebar.mounted.subscribe === 'function'
          ? sidebar.mounted.subscribe(schedule) : undefined
        const Observer = globalThis.MutationObserver
        let observer
        if (typeof Observer === 'function' && globalThis.document) {
          observer = new Observer(schedule)
          observer.observe(globalThis.document.documentElement || globalThis.document, { childList: true, subtree: true })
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
          stored = {}
          persist()
        }
      }
      return { remember, forget, entries, watch }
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
        } catch (_inventoryUnavailable) { return undefined }
        if (!Array.isArray(list)) return undefined
        if (list.some(info => info.id === id)) return true
      }
      return false
    }

    async function closeTerminal(ctx, sessionId, id) {
      try {
        const remote = ctx.remote && ctx.remote.terminal
        if (remote && typeof remote.close === 'function') await remote.close(sessionId, id)
      } catch (_closeFailed) { /* the Host reclaims abandoned idle terminals */ }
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
      let environment
      try {
        const result = await remote.environment(sessionId, signal)
        if (!result || result.ok !== true) return undefined
        environment = result.value
      } catch (_environmentFailed) { return undefined }
      const fontSize = terminalFontSize(ctx)
      const size = rect
        ? gridFor(rect, fontSize, environment.maxCols, environment.maxRows)
        : { cols: Math.min(DEFAULT_COLS, environment.maxCols), rows: Math.min(DEFAULT_ROWS, environment.maxRows) }
      const id = randomId()
      const attempt = async (shellPath) => {
        const request = { id, cols: size.cols, rows: size.rows }
        if (shellPath !== undefined) request.shellPath = shellPath
        const result = await remote.create(sessionId, request, signal)
        return !!(result && result.ok === true)
      }
      let created = false
      const shellPath = rememberedShell()
      if (shellPath !== undefined) {
        try { created = await attempt(shellPath) } catch (_preferredShellFailed) { created = false }
      }
      if (!created) {
        try { created = await attempt(undefined) } catch (_createFailed) { created = false }
      }
      return created ? id : undefined
    }

    /**
     * Open a terminal tab bound to an existing terminal identity; returns its
     * tab. The explicit bind mirrors the built-in Agent-terminal flow so the
     * tab keeps its window hold and reattaches after a reload even before its
     * body mounts.
     */
    function openTerminalTab(ctx, sidebar, sessionId, terminalId, guideId) {
      const before = new Set(sidebar.tabsIn(sessionId).map(tab => tab.id))
      const options = { params: { terminalId } }
      // Only the guide placeholder is replaced; real tabs are kept open beside it.
      if (guideId !== undefined) options.replaceTab = guideId
      sidebar.openTab(TERMINAL, options)
      const tab = sidebar.tabsIn(sessionId).find(candidate => candidate.kind === TERMINAL && !before.has(candidate.id))
      const terminals = ctx.webTerminals
      if (tab !== undefined && terminals && typeof terminals.bind === 'function') {
        try { terminals.bind(sessionId, tab.contentId, terminalId) } catch (_bindFailed) { /* the body binds on mount */ }
      }
      return tab
    }

    /** Ensure a terminal tab exists for this session, creating the PTY at the target size. */
    async function ensureTerminalTab(context, sessionId, options = {}) {
      const { ctx, sidebar, takePrewarmed, signal } = context
      const { rect = null, guideId = undefined } = options
      let id = await takePrewarmed(sessionId)
      if (id !== undefined) {
        if (await terminalListed(ctx, sessionId, id) === false) id = undefined
      }
      if (id === undefined) {
        id = await createTerminal(ctx, sessionId, rect, signal)
        if (id === undefined) return undefined
        if (await terminalListed(ctx, sessionId, id) === false) {
          void closeTerminal(ctx, sessionId, id)
          return undefined
        }
      }
      const tab = openTerminalTab(ctx, sidebar, sessionId, id, guideId)
      if (tab === undefined) {
        void closeTerminal(ctx, sessionId, id)
        return undefined
      }
      return tab
    }

    /** Float a terminal at the given rectangle, remember it, and restore the sidebar's expansion. */
    function floatAndRemember(context, sessionId, tabId, rect, wasExpanded) {
      const { sidebar, bottomState, concealState } = context
      sidebar.float(tabId, rect)
      bottomState.set(sessionId, { tabId, rect })
      concealState.forget(sessionId)
      if (!wasExpanded && sidebar.isExpanded()) sidebar.toggleExpanded()
    }

    /**
     * Right-sidebar mode toggles the terminal, not the column. With other tabs
     * open in the same pane, hiding the terminal means focusing one of them,
     * leaving its tab and process alive. When the terminal sits alone in a
     * split pane (or floats), focusing another tab cannot hide it, so its tab
     * is closed instead to leave every other pane and tab untouched. When only
     * terminals are open, the column collapses; revealing focuses the
     * remembered terminal and expands a collapsed column. The active terminal's
     * pane/host comes from the captured command target when it names that tab,
     * falling back to dockkit DOM only otherwise. No terminal means creating one
     * beside the current tabs, replacing only a guide placeholder.
     */
    async function toggleRight(context, target) {
      const { sidebar, rightState } = context
      const sessionId = target.sessionId
      const expanded = sidebar.isExpanded()
      const active = sidebar.active()
      const tabs = sidebar.tabsIn(sessionId)
      const terminals = tabs.filter(tab => tab.kind === TERMINAL)
      const others = tabs.filter(tab => tab.kind !== TERMINAL)
      const remembered = rightState.get(sessionId) || {}
      if (active && active.kind === TERMINAL) remembered.terminalId = active.id
      else if (active) remembered.otherId = active.id
      if (expanded && active && active.kind === TERMINAL) {
        // The captured command target reads the active terminal's placement from
        // the committed layout; prefer it over conditionally-rendered dockkit DOM.
        const targetMatches = target.tabId === active.id
        const floating = targetMatches
          ? target.host === 'float'
          : floatPaneOf(active.id) !== undefined
        if (others.length === 0) {
          rightState.set(sessionId, remembered)
          if (floating && typeof sidebar.close === 'function') sidebar.close(active.id)
          else sidebar.toggleExpanded()
          return
        }
        if (floating) {
          rightState.set(sessionId, remembered)
          if (typeof sidebar.close === 'function') sidebar.close(active.id)
          else sidebar.toggleExpanded()
          return
        }
        const dockedOthers = others.filter(tab => floatPaneOf(tab.id) === undefined)
        if (dockedOthers.length === 0) {
          rightState.set(sessionId, remembered)
          sidebar.toggleExpanded()
          return
        }
        const paneId = targetMatches ? target.paneId : dockedPaneIdOf(active.id)
        const samePane = paneId === undefined
          ? []
          : dockedOthers.filter(tab => dockedPaneIdOf(tab.id) === paneId)
        const candidates = samePane.length > 0 ? samePane : dockedOthers
        const next = candidates.find(tab => tab.id === remembered.otherId) || candidates[0]
        remembered.terminalId = active.id
        rightState.set(sessionId, remembered)
        if (samePane.length === 0 && typeof sidebar.close === 'function') {
          // No docked non-terminal shares the terminal's pane, or the pane could
          // not be read: focusing another pane would not hide it, so close just
          // this tab — closing hides the terminal regardless of the layout.
          sidebar.close(active.id)
          return
        }
        sidebar.focus(next.id)
        return
      }
      if (terminals.length > 0) {
        const tab = terminals.find(candidate => candidate.id === remembered.terminalId)
          || terminals.find(candidate => candidate.id === (active && active.id))
          || terminals[0]
        remembered.terminalId = tab.id
        rightState.set(sessionId, remembered)
        if (!expanded) sidebar.toggleExpanded()
        sidebar.focus(tab.id)
        return
      }
      // Only the guide placeholder gives way to a new terminal; real tabs stay.
      const guideId = active && active.kind === GUIDE ? active.id : undefined
      const tab = await ensureTerminalTab(context, sessionId, { guideId })
      if (tab === undefined) {
        const before = new Set(sidebar.tabsIn(sessionId).map(candidate => candidate.id))
        const options = {}
        if (target.paneId !== undefined) options.paneId = target.paneId
        if (guideId !== undefined) options.replaceTab = guideId
        sidebar.openTab(TERMINAL, Object.keys(options).length > 0 ? options : undefined)
        const fallback = sidebar.tabsIn(sessionId).find(candidate => candidate.kind === TERMINAL && !before.has(candidate.id))
        if (fallback !== undefined) {
          remembered.terminalId = fallback.id
          rightState.set(sessionId, remembered)
          sidebar.focus(fallback.id)
        }
        return
      }
      remembered.terminalId = tab.id
      rightState.set(sessionId, remembered)
      sidebar.focus(tab.id)
    }

    /**
     * Bottom mode: a shown panel slides down and stays hidden in place (nothing
     * on the right side changes); a hidden panel slides back up; a docked
     * terminal is floated to the bottom.
     */
    async function toggleBottom(context, target) {
      const { sidebar, bottomState, concealState } = context
      const sessionId = target.sessionId
      const wasExpanded = sidebar.isExpanded()
      const recorded = bottomState.get(sessionId)
      const terminals = sidebar.tabsIn(sessionId).filter(tab => tab.kind === TERMINAL)
      let tab = recorded ? terminals.find(candidate => candidate.id === recorded.tabId) : undefined
      if (!tab) {
        const active = sidebar.active()
        tab = terminals.find(candidate => candidate.id === (active && active.id)) || terminals[0]
      }
      const view = globalThis.window || globalThis
      const width = view.innerWidth || DEFAULT_WIDTH
      const height = view.innerHeight || DEFAULT_HEIGHT
      const cached = tab && recorded && recorded.tabId === tab.id ? saneRect(recorded.rect, width, height) : undefined
      const rect = bottomRect(width, height, cached)
      if (tab) {
        const floated = floatPaneOf(tab.id)
        if (floated) {
          if (panel.isHidden(floated.element)) {
            panel.show(floated.element)
            concealState.forget(sessionId)
            bottomState.set(sessionId, { tabId: tab.id, rect: cached || saneRect(floated.rect, width, height) || rect })
            await animatePanel(floated.element, false)
            panel.focus(floated.element)
            return
          }
          const live = saneRect(floated.rect, width, height) || cached || rect
          bottomState.set(sessionId, { tabId: tab.id, rect: live })
          const animation = await animatePanel(floated.element, true)
          panel.hide(floated.element)
          if (animation && typeof animation.cancel === 'function') animation.cancel()
          panel.blur(floated.element)
          concealState.remember(sessionId, tab.id)
          return
        }
        floatAndRemember(context, sessionId, tab.id, rect, wasExpanded)
        return
      }
      const created = await ensureTerminalTab(context, sessionId, { rect })
      if (created === undefined) {
        const before = new Set(sidebar.tabsIn(sessionId).map(candidate => candidate.id))
        sidebar.openTabFromTarget(TERMINAL, target)
        const fallback = sidebar.tabsIn(sessionId).find(candidate => candidate.kind === TERMINAL && !before.has(candidate.id))
        if (fallback === undefined) return
        floatAndRemember(context, sessionId, fallback.id, rect, wasExpanded)
        return
      }
      floatAndRemember(context, sessionId, created.id, rect, wasExpanded)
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
      const cancelEntry = (sessionId) => {
        const entry = entries.get(sessionId)
        if (entry === undefined) return
        entries.delete(sessionId)
        if (entry.id !== undefined) void closeTerminal(ctx, sessionId, entry.id)
      }
      /** Take the session's prewarmed terminal, waiting for an in-flight create. */
      const take = async (sessionId) => {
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
        const schedule = timer && typeof timer.timeout === 'function'
          ? fn => timer.timeout(fn, PREWARM_DELAY_MS)
          : fn => { const handle = setTimeout(fn, PREWARM_DELAY_MS); return () => clearTimeout(handle) }
        const reconcile = () => {
          clearTimer()
          const onScreen = mounted.getSnapshot()
          const enabled = prewarmOf(config)
          for (const sessionId of [...entries.keys()]) {
            if (!enabled || sessionId !== onScreen) cancelEntry(sessionId)
          }
          if (!enabled || onScreen === undefined) return
          const position = positionOf(config)
          const current = entries.get(onScreen)
          if (current !== undefined && current.position !== position) cancelEntry(onScreen)
          if (sidebar.tabsIn(onScreen).some(tab => tab.kind === TERMINAL)) {
            cancelEntry(onScreen)
            return
          }
          if (entries.has(onScreen)) return
          cancel = schedule(() => {
            cancel = undefined
            if (!prewarmOf(config)) return
            if (mounted.getSnapshot() !== onScreen) return
            if (sidebar.tabsIn(onScreen).some(tab => tab.kind === TERMINAL)) return
            if (entries.has(onScreen)) return
            const entry = { id: undefined, position: positionOf(config), pending: undefined }
            entries.set(onScreen, entry)
            const view = globalThis.window || globalThis
            const rect = entry.position === 'bottom'
              ? bottomRect(view.innerWidth || DEFAULT_WIDTH, view.innerHeight || DEFAULT_HEIGHT)
              : null
            entry.pending = createTerminal(ctx, onScreen, rect, signal).then((id) => {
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
            }).catch(() => {
              if (entries.get(onScreen) === entry) entries.delete(onScreen)
              return undefined
            })
          })
        }
        const offMounted = mounted.subscribe(reconcile)
        const prewarmRef = config && config.prewarm
        const offPrewarm = prewarmRef && typeof prewarmRef.subscribe === 'function' ? prewarmRef.subscribe(reconcile) : undefined
        const positionRef = config && config.position
        const offPosition = positionRef && typeof positionRef.subscribe === 'function' ? positionRef.subscribe(reconcile) : undefined
        const tabsRef = sidebar.openTabs
        const offTabs = tabsRef && typeof tabsRef.subscribe === 'function' ? tabsRef.subscribe(reconcile) : undefined
        reconcile()
        return () => {
          clearTimer()
          if (offMounted) offMounted()
          if (offPrewarm) offPrewarm()
          if (offPosition) offPosition()
          if (offTabs) offTabs()
          for (const sessionId of [...entries.keys()]) cancelEntry(sessionId)
        }
      }
      return { take, watch }
    }

    /** Run one toggle for a captured target, with a per-session re-entrancy guard. */
    function runToggle(context, target) {
      const { sidebar, config, busy } = context
      const sessionId = target.sessionId
      if (busy.has(sessionId)) return undefined
      busy.add(sessionId)
      try {
        if (!sidebar.isTargetCurrent(target)) {
          busy.delete(sessionId)
          return undefined
        }
        const task = positionOf(config) === 'bottom'
          ? toggleBottom(context, target)
          : toggleRight(context, target)
        return Promise.resolve(task)
          .catch((error) => { console.error('[terminal-toggle] toggle failed', error) })
          .finally(() => { busy.delete(sessionId) })
      } catch (error) {
        busy.delete(sessionId)
        console.error('[terminal-toggle] toggle failed', error)
        return undefined
      }
    }

    const formStyles = {
      wrap: { display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--dsw-alias-label-primary)' },
      label: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' },
      select: {
        padding: '6px 8px', borderRadius: '8px', font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
      },
      row: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
      button: {
        padding: '6px 12px', borderRadius: '8px', font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
      },
      hint: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', margin: 0 },
      check: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' },
      stack: { display: 'flex', flexDirection: 'column', gap: '6px' },
      buttonFor(off) {
        return { ...formStyles.button, cursor: off ? 'default' : 'pointer', opacity: off ? 0.6 : 1 }
      },
    }

    /** One labeled select row. */
    function SelectField(props) {
      return React.createElement('label', { style: formStyles.label },
        React.createElement('span', null, props.label),
        React.createElement('select', {
          style: formStyles.select, value: props.value, disabled: props.disabled, onChange: props.onChange,
        }, ...props.options.map(option => React.createElement('option', { key: option.value, value: option.value }, option.label))),
        props.hint ? React.createElement('p', { style: formStyles.hint }, props.hint) : null,
      )
    }

    /** One checkbox row with its hint. */
    function CheckField(props) {
      return React.createElement('div', { style: formStyles.stack },
        React.createElement('label', { style: formStyles.check },
          React.createElement('input', {
            type: 'checkbox', checked: props.checked, disabled: props.disabled, onChange: props.onChange,
          }),
          React.createElement('span', null, props.label),
        ),
        props.hint ? React.createElement('p', { style: formStyles.hint }, props.hint) : null,
      )
    }

    /** Save / restore buttons and the status line. */
    function ActionRow(props) {
      return React.createElement('div', { style: formStyles.row },
        React.createElement('button', {
          type: 'button', style: formStyles.buttonFor(props.locked || !props.changed),
          disabled: props.locked || !props.changed, onClick: props.onSave,
        }, props.saveLabel),
        React.createElement('button', {
          type: 'button', style: formStyles.buttonFor(props.locked), disabled: props.locked, onClick: props.onReset,
        }, props.resetLabel),
        props.statusText ? React.createElement('span', {
          style: { ...formStyles.hint, color: props.statusColor }, role: 'status',
        }, props.statusText) : null,
      )
    }

    /** The plugin's Configure page, rendered by Plugin Manager into plugins.row.config. */
    function ConfigPage(props) {
      const view = props.view
      const form = props.form
      // The injected face carries this plugin's own translator, which honors the
      // Language override; the namespace-bound `t` is the fallback when a
      // composition injects no face.
      const t = props.translate || props.t
      props.useLocale(snapshot => snapshot.revision)
      const state = form && form.state
      const value = state && state.value ? state.value : {}
      const acceptedPosition = value.position === 'bottom' ? 'bottom' : 'right'
      const acceptedPrewarm = !!value.prewarm
      const acceptedLanguage = value.language === 'zh' || value.language === 'en' ? value.language : 'auto'
      const [draftPosition, setDraftPosition] = React.useState(acceptedPosition)
      const [draftPrewarm, setDraftPrewarm] = React.useState(acceptedPrewarm)
      const [draftLanguage, setDraftLanguage] = React.useState(acceptedLanguage)
      const [status, setStatus] = React.useState('idle')
      React.useEffect(function () { setDraftPosition(acceptedPosition) }, [acceptedPosition])
      React.useEffect(function () { setDraftPrewarm(acceptedPrewarm) }, [acceptedPrewarm])
      React.useEffect(function () { setDraftLanguage(acceptedLanguage) }, [acceptedLanguage])
      if (view === 'summary') return React.createElement('span', null, t('summary'))
      if (!state || state.status === 'loading') return React.createElement('p', { style: formStyles.wrap }, t('loading'))
      if (state.status === 'unavailable') return React.createElement('p', { style: formStyles.wrap }, t('unavailable'))
      const locked = !state.writable || status === 'saving'
      const changed = draftPosition !== acceptedPosition || draftPrewarm !== acceptedPrewarm
        || draftLanguage !== acceptedLanguage
      function submit(ops) {
        setStatus('saving')
        Promise.resolve()
          .then(function () { return form.mutate(ops, state.revision) })
          .then(function (ok) { setStatus(ok ? 'saved' : 'failed') })
          .catch(function () { setStatus('failed') })
      }
      function save() {
        const ops = []
        if (draftPosition !== acceptedPosition) ops.push({ op: 'set', path: ['position'], value: draftPosition })
        if (draftPrewarm !== acceptedPrewarm) ops.push({ op: 'set', path: ['prewarm'], value: draftPrewarm })
        if (draftLanguage !== acceptedLanguage) ops.push({ op: 'set', path: ['language'], value: draftLanguage })
        if (ops.length > 0) submit(ops)
      }
      function reset() {
        submit([{ op: 'unset', path: ['position'] }, { op: 'unset', path: ['prewarm'] }, { op: 'unset', path: ['language'] }])
      }
      const statusText = status === 'saved' ? t('saved')
        : status === 'failed' ? t('saveFailed')
        : state.writable ? '' : t('readonly')
      const statusColor = status === 'failed' ? 'var(--dsw-alias-state-error-primary)'
        : status === 'saved' ? 'var(--dsw-alias-state-success-primary)'
        : 'var(--dsw-alias-label-secondary)'
      return React.createElement('div', { style: formStyles.wrap },
        React.createElement(SelectField, {
          label: t('positionLabel'), value: draftPosition, disabled: locked,
          options: [{ value: 'right', label: t('positionRight') }, { value: 'bottom', label: t('positionBottom') }],
          onChange: function (event) { setDraftPosition(event.target.value); setStatus('idle') },
        }),
        React.createElement(SelectField, {
          label: t('languageLabel'), value: draftLanguage, disabled: locked,
          options: [{ value: 'auto', label: t('languageAuto') }, { value: 'zh', label: t('languageZh') }, { value: 'en', label: t('languageEn') }],
          onChange: function (event) { setDraftLanguage(event.target.value); setStatus('idle') },
          hint: t('languageHint'),
        }),
        React.createElement(CheckField, {
          label: t('prewarm'), checked: draftPrewarm, disabled: locked,
          onChange: function (event) { setDraftPrewarm(event.target.checked); setStatus('idle') },
          hint: t('prewarmHint'),
        }),
        React.createElement(ActionRow, {
          locked, changed, saveLabel: t('save'), resetLabel: t('reset'),
          onSave: save, onReset: reset, statusText, statusColor,
        }),
        React.createElement('p', { style: formStyles.hint }, t('positionHint')),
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
        const t = (key) => {
          const locale = effectiveLocale()
          const primary = dictionaries[locale] || dictionaries[String(locale).split('-')[0]]
          if (primary && primary[key] !== undefined) return primary[key]
          if (dictionaries.en[key] !== undefined) return dictionaries.en[key]
          return key
        }
        const sidebar = ctx.sidebarRight
        const bottomState = new Map()
        const rightState = new Map()
        const busy = new Set()
        const lifetime = new AbortController()
        const concealState = createConcealState(sidebar, () => positionOf(config) === 'bottom')
        const prewarmer = createPrewarmer(ctx, sidebar, config, ctx.timer, lifetime.signal)
        const context = {
          ctx,
          config,
          sidebar,
          bottomState,
          rightState,
          busy,
          concealState,
          takePrewarmed: (sessionId) => prewarmer.take(sessionId),
          signal: lifetime.signal,
        }

        ctx.effect(() => {
          let unregister = ctx.locale.register(namespace, dictionaries)
          const ref = config && config.language
          const off = ref && typeof ref.subscribe === 'function' ? ref.subscribe(() => {
            unregister()
            unregister = ctx.locale.register(namespace, dictionaries)
          }) : undefined
          return () => { if (off) off(); unregister() }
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

        ctx.effect(() => {
          const sync = () => {
            if (positionOf(config) !== 'right') return
            const tabIds = new Set([
              ...[...bottomState.values()].map(recorded => recorded.tabId),
              ...concealState.entries().map(([, tabId]) => tabId),
            ])
            for (const tabId of tabIds) {
              const floated = floatPaneOf(tabId)
              if (!floated) continue
              try {
                panel.show(floated.element)
                sidebar.dock(floated.paneId)
              }
              catch (error) { console.error('[terminal-toggle] dock-back failed', error) }
            }
            for (const [sessionId] of concealState.entries()) concealState.forget(sessionId)
          }
          const ref = config && config.position
          const off = ref && typeof ref.subscribe === 'function' ? ref.subscribe(sync) : undefined
          const offTabs = sidebar.openTabs && typeof sidebar.openTabs.subscribe === 'function'
            ? sidebar.openTabs.subscribe(sync) : undefined
          const offMounted = sidebar.mounted && typeof sidebar.mounted.subscribe === 'function'
            ? sidebar.mounted.subscribe(sync) : undefined
          sync()
          return () => {
            if (off) off()
            if (offTabs) offTabs()
            if (offMounted) offMounted()
            bottomState.clear()
            rightState.clear()
          }
        }, 'terminal-toggle: position sync')

        ctx.effect(() => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config', key: rowKey, locale: namespace,
          inject: () => ({ translate: t, hooks: { locale: ctx.locale } }),
        }, ConfigPage)), 'terminal-toggle: config page')

        ctx.effect(() => () => { lifetime.abort() }, 'terminal-toggle: lifetime')
      },
    }
  },
})
