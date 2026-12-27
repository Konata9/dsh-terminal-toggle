/**
 * Client half of @konata9/dsh-terminal-toggle.
 * Registers keyboard commands that toggle a floating terminal panel at the
 * bottom of the window, add a terminal tab, and toggle split view. The panel
 * keeps several terminal tabs and can show two of them side by side; this
 * plugin adds no right-sidebar UI. The right sidebar and its terminal are
 * DSH's native UI. A Configure page holds the prewarm and language preferences.
 * No Harness Client package is imported as a module; React comes from the
 * browser module table and all collaboration goes through cordis services.
 */
window.__ModuleLoader__.load({
  id: '@konata9/dsh-terminal-toggle',
  factory(require) {
    const React = require('react')
    const namespace = 'konata9TerminalToggle'
    const commandId = 'konata9.terminal.toggle'
    const newTerminalCommandId = 'konata9.terminal.new'
    const splitTerminalCommandId = 'konata9.terminal.split'
    const rowKey = '@konata9/dsh-terminal-toggle#terminal-toggle'
    const TERMINAL = 'terminal'
    const SHELL_KEY = 'dsh.terminal.shell'
    const PANEL_STATE_KEY = 'dsh.terminal-toggle.panels.v1'
    const PREWARM_DELAY_MS = 800
    const ANIMATION_MS = 170
    const ANIMATION_TIMEOUT_MS = 260
    const PANEL_BAR_HEIGHT = 36
    const PANEL_SPLIT_GAP = 4
    /** Compact, squared terminal chrome built from DSH's small radius steps. */
    const SURFACE_RADIUS = 'var(--dsw-radius-sm)'
    const CONTROL_RADIUS = 'var(--dsw-radius-xs)'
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
    /** How long a Session's terminal check may run before the panel shows anyway. */
    const VERIFY_TIMEOUT_MS = 2000
    /** Longest unterminated OSC carry kept between terminal output frames. */
    const OSC_CARRY_LIMIT = 4096
    /** Longest reported terminal directory retained for a label. */
    const LIVE_CWD_LIMIT = 4096
    const dictionaries = {
      en: {
        command: 'Toggle terminal',
        noSession: 'Select a session first',
        summary: 'Cmd/Ctrl+J toggles the terminal.',
        panelHint:
          "The terminal opens as a floating panel at the bottom of the window, spanning the conversation column. Use + in its tab bar to add terminals, click a tab to switch, and the split button to show two side by side. Closing the panel slides it out of sight while its shells keep running. This plugin adds only the bottom panel; DSH's native right sidebar is left unchanged.",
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
        terminal: 'Terminal',
        newTerminal: 'New terminal',
        hidePanel: 'Hide terminal panel',
        splitTerminal: 'Split terminal',
        unsplitTerminal: 'Close split view',
        closeTerminalTab: 'Close terminal',
        newTerminalTab: 'New terminal tab',
        toggleTerminalSplit: 'Toggle terminal split',
        renameTerminal: 'Rename terminal',
        renameTerminalHint: 'Double-click or press F2 to rename',
      },
      zh: {
        command: '切换终端',
        noSession: '请先选择会话',
        summary: '⌘/Ctrl+J 切换终端。',
        panelHint:
          '终端作为贴住窗口底部、与对话栏同宽的悬浮面板浮出。用标签栏的 + 新建终端、点击标签切换，或按分屏按钮并排显示两个终端。关闭面板时向下滑出并原地隐藏，shell 继续运行。本插件只新增底部面板；DSH 原生右侧栏保持不变。',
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
        terminal: '终端',
        newTerminal: '新建终端',
        hidePanel: '隐藏终端面板',
        splitTerminal: '分屏终端',
        unsplitTerminal: '取消分屏',
        closeTerminalTab: '关闭终端',
        newTerminalTab: '新建终端标签',
        toggleTerminalSplit: '切换终端分屏',
        renameTerminal: '重命名终端',
        renameTerminalHint: '双击或按 F2 重命名',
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

    /**
     * Desktop defaults for one physical binding. Web is deliberately left
     * unbound: DSH's web rules accept only a subset of combinations per
     * platform, and the browser would intercept several of these choices.
     */
    function desktopShortcutDefaults(binding) {
      return {
        'desktop:macos': binding,
        'desktop:windows': binding,
        'desktop:linux': binding,
      }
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

    /** Bottom-anchored rectangle across the conversation column. */
    function bottomRect(column, height) {
      const boxHeight = Math.max(
        PANEL_MIN_HEIGHT,
        Math.min(Math.round(height * PANEL_HEIGHT_RATIO), Math.max(0, height - PANEL_BOTTOM_MARGIN)),
      )
      return { x: column.x, y: Math.max(0, height - boxHeight), width: column.width, height: boxHeight }
    }

    /** The panel's tab bar and terminal area, with the bar inside the panel's total height. */
    function panelGeometry() {
      const view = globalThis.window || globalThis
      const width = view.innerWidth || DEFAULT_WIDTH
      const height = view.innerHeight || DEFAULT_HEIGHT
      const column = conversationRect(width) || { x: 0, width }
      const total = bottomRect(column, height)
      return {
        bar: { x: total.x, y: total.y, width: total.width, height: PANEL_BAR_HEIGHT },
        content: {
          x: total.x,
          y: total.y + PANEL_BAR_HEIGHT,
          width: total.width,
          height: Math.max(1, total.height - PANEL_BAR_HEIGHT),
        },
      }
    }

    /** Distance a panel surface travels when sliding fully out of view. */
    function panelTravel() {
      const { bar, content } = panelGeometry()
      return bar.height + content.height
    }

    /**
     * One rectangle per visible tab. The active tab is the left pane and the
     * split tab the right pane, so clicking a tab can always promote it to the
     * left without reordering the tabs themselves.
     */
    function paneLayouts(content, tabIds) {
      const ids = []
      for (const id of tabIds) if (id && !ids.includes(id)) ids.push(id)
      if (ids.length === 0) return []
      const gap = ids.length > 1 ? PANEL_SPLIT_GAP : 0
      const width = (content.width - gap * (ids.length - 1)) / ids.length
      return ids.map((tabId, index) => ({
        tabId,
        rect: {
          x: content.x + index * (width + gap),
          y: content.y,
          width,
          height: content.height,
        },
      }))
    }

    /** Path segments for either POSIX or Windows terminal directories. */
    function pathSegments(value) {
      if (typeof value !== 'string') return []
      const trimmed = value.replace(/[\\/]+$/, '')
      if (trimmed === '') return value.startsWith('/') || value.startsWith('\\') ? ['/'] : []
      return trimmed.split(/[\\/]+/).filter(Boolean)
    }

    /** A single-line, trimmed terminal name or directory segment. */
    function cleanLabel(value) {
      return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
    }

    /** Remove terminal control characters from a reported directory without rewriting its spaces. */
    function cleanTerminalPath(value) {
      let cleaned = ''
      for (const character of value) {
        const code = character.codePointAt(0)
        if (code >= 0x20 && code !== 0x7f) cleaned += character
      }
      return cleaned.trim()
    }

    /**
     * Read the directory from one OSC 7 payload (`7;file://host/path`).
     * Shell integrations percent-encode the path and may use either POSIX or
     * Windows drive paths; malformed reports are ignored rather than guessed.
     */
    function parseOsc7Directory(payload) {
      const prefix = '7;file://'
      if (typeof payload !== 'string' || !payload.startsWith(prefix)) return undefined
      const rest = payload.slice(prefix.length)
      const slash = rest.indexOf('/')
      if (slash < 0) return undefined
      const path = rest.slice(slash)
      let decoded
      try {
        decoded = decodeURIComponent(path)
      } catch (_invalidEncoding) {
        return undefined
      }
      // file:///C:/... is how Windows drive paths appear in a file URL.
      if (/^\/[A-Za-z]:(?:[\\/]|$)/.test(decoded)) decoded = decoded.slice(1)
      decoded = cleanTerminalPath(decoded)
      if (decoded === '' || decoded.length > LIVE_CWD_LIMIT) return undefined
      return decoded
    }

    /**
     * Incremental OSC 7 scanner for raw terminal output. A sequence can span
     * output frames, so only an unfinished sequence is carried to the next
     * frame; the carry is bounded and reset on a reconnect snapshot.
     */
    function createOsc7Scanner() {
      let carry = ''
      return {
        feed(data) {
          if (typeof data !== 'string' || data === '') return undefined
          const text = carry + data
          carry = ''
          let directory
          let cursor = 0
          for (;;) {
            const start = text.indexOf('\x1b]', cursor)
            if (start < 0) break
            let end = -1
            let after = -1
            for (let index = start + 2; index < text.length; index += 1) {
              const code = text.charCodeAt(index)
              if (code === 7) {
                end = index
                after = index + 1
                break
              }
              if (code === 0x1b && text.charCodeAt(index + 1) === 0x5c) {
                end = index
                after = index + 2
                break
              }
            }
            if (end < 0) {
              const pending = text.slice(start)
              if (pending.length <= OSC_CARRY_LIMIT) carry = pending
              break
            }
            const found = parseOsc7Directory(text.slice(start + 2, end))
            if (found !== undefined) directory = found
            cursor = after
          }
          return directory
        },
        reset() {
          carry = ''
        },
      }
    }

    /**
     * A Host title that differs from the shell's default name is an explicit
     * terminal name. DSH has no separate title-source flag, so equality with
     * the shell name is the available way to tell the two apart.
     */
    function explicitTerminalTitle(info) {
      const title = cleanLabel(info.title)
      if (title === '') return ''
      const shell = info.shell && typeof info.shell === 'object' ? info.shell : {}
      const defaults = [cleanLabel(shell.name), cleanLabel(pathSegments(shell.path).at(-1))].filter(Boolean)
      return defaults.length === 0 || !defaults.includes(title) ? title : ''
    }

    /**
     * Names for a tab strip. Explicit names win. Otherwise use the directory
     * leaf, extending duplicate leaves to the shortest distinguishing parent
     * suffix and, only for identical directories, a compact ordinal suffix.
     * An entry's `cwd` is the shell-reported directory when one is known; the
     * Host record's cwd stays the launch-time fallback.
     */
    function terminalTabLabels(entries) {
      const described = entries.map(entry => {
        const info = entry.info
        if (!info) return { id: entry.id, label: '', hint: '', automatic: false, parts: [] }
        const explicit = explicitTerminalTitle(info)
        if (explicit !== '') return { id: entry.id, label: explicit, hint: explicit, automatic: false, parts: [] }
        const cwd = typeof entry.cwd === 'string' && entry.cwd.trim() !== '' ? entry.cwd : info.cwd
        const parts = pathSegments(cwd)
        const shellName = cleanLabel(info.shell && info.shell.name)
        const label = parts.length > 0 ? parts.at(-1) : shellName
        const hint = cleanLabel(cwd) || cleanLabel(info.title) || label
        return { id: entry.id, label, hint, automatic: label !== '', parts }
      })
      const groups = new Map()
      for (const entry of described) {
        if (!entry.automatic || entry.label === '') continue
        const group = groups.get(entry.label)
        if (group) group.push(entry)
        else groups.set(entry.label, [entry])
      }
      for (const [base, group] of groups) {
        if (group.length < 2) continue
        const maxDepth = Math.max(...group.map(entry => entry.parts.length))
        let resolved = false
        for (let depth = 2; depth <= maxDepth; depth += 1) {
          const candidates = group.map(entry =>
            entry.parts.length > 0 ? entry.parts.slice(-depth).join('/') : entry.label,
          )
          if (new Set(candidates).size !== group.length) continue
          group.forEach((entry, index) => {
            entry.label = candidates[index]
          })
          resolved = true
          break
        }
        if (resolved) continue
        group.forEach((entry, index) => {
          if (index > 0) entry.label = `${base} · ${index + 1}`
        })
      }
      return new Map(described.map(entry => [entry.id, { label: entry.label, hint: entry.hint }]))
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
     * minted per Session, so the lookup stays inside the owning Session's
     * mounted Sidebar view; background Sessions remain in the document hidden.
     * @returns the pane element, or undefined when the tab is not floated.
     */
    function floatPaneOf(sessionId, tabId) {
      const doc = globalThis.document
      if (!doc || typeof doc.querySelector !== 'function') return undefined
      const selector =
        `[data-sidebar-right-session="${escapeAttribute(sessionId)}"] ` +
        `[data-dockkit-float] [data-sidebar-right-tab="${escapeAttribute(tabId)}"]`
      const marker = doc.querySelector(selector)
      if (!marker || typeof marker.closest !== 'function') return undefined
      return marker.closest('[data-dockkit-float]') || undefined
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

    /**
     * Slide a panel surface (a terminal pane or the tab bar) out through the
     * bottom or back up. The tab bar and panes pass the same travel distance so
     * the separate overlay bar moves as one surface with the terminal panes.
     */
    async function animatePanel(element, away, signal, travel) {
      if (!element || typeof element.animate !== 'function' || prefersReducedMotion()) return undefined
      if (signal && signal.aborted) return undefined
      const distance = `${travel}px`
      const keyframes = away
        ? [
            { transform: 'translateY(0)', opacity: 1 },
            { transform: `translateY(${distance})`, opacity: 0 },
          ]
        : [
            { transform: `translateY(${distance})`, opacity: 0 },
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
    const PANE_RADIUS_PROPERTIES = [
      'borderTopLeftRadius',
      'borderTopRightRadius',
      'borderBottomRightRadius',
      'borderBottomLeftRadius',
    ]
    const paneNativeRadii = new WeakMap()
    const panel = {
      /** Conceal a pane in place, or put it back. */
      setHidden(element, hidden) {
        try {
          element.style.transform = hidden ? 'translateY(100%)' : ''
          element.style.visibility = hidden ? 'hidden' : ''
          if (hidden) element.setAttribute('aria-hidden', 'true')
          else element.removeAttribute('aria-hidden')
          element.inert = hidden
        } catch (_concealFailed) {
          /* a detached element needs no concealment */
        }
      },
      /** Write the panel-controlled box onto a floating pane, or clear it. */
      place(element, rect) {
        try {
          element.style.left = rect ? `${rect.x}px` : ''
          element.style.top = rect ? `${rect.y}px` : ''
          element.style.width = rect ? `${rect.width}px` : ''
          element.style.height = rect ? `${rect.height}px` : ''
        } catch (_placeFailed) {
          /* the committed rectangle stays */
        }
      },
      /**
       * Replace dockkit's title bar with the plugin's tab strip, or restore it.
       * The native header, its dock/close buttons, and the corner resize grip
       * stay in the DOM but are not displayed; keeping the nodes makes it safe
       * for React to update them and lets disposal restore the ordinary
       * floating pane.
       */
      setChrome(element, native, corners) {
        try {
          if (typeof element.querySelector !== 'function') return
          if (!paneNativeRadii.has(element)) {
            paneNativeRadii.set(
              element,
              PANE_RADIUS_PROPERTIES.map(property => element.style[property] || ''),
            )
          }
          const display = native ? '' : 'none'
          for (const selector of ['header', '[data-dockkit-float-resize]']) {
            const node = element.querySelector(selector)
            if (node) node.style.display = display
          }
          const radii = native ? paneNativeRadii.get(element) : corners || ['0', '0', '0', '0']
          PANE_RADIUS_PROPERTIES.forEach((property, index) => {
            element.style[property] = radii[index]
          })
        } catch (_chromeFailed) {
          /* the native chrome stays as it is */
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

    /**
     * The plugin owns the terminals it creates, distinct from DSH's right
     * sidebar terminals, so the panel's tab list is explicit rather than a view
     * of every terminal tab. The record survives reloads alongside DSH's own
     * floating layout.
     */
    function normalizePanelState(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
      const tabs = []
      if (Array.isArray(raw.tabs)) {
        for (const id of raw.tabs) if (typeof id === 'string' && id !== '' && !tabs.includes(id)) tabs.push(id)
      }
      const activeId = typeof raw.activeId === 'string' && tabs.includes(raw.activeId) ? raw.activeId : undefined
      const splitId =
        typeof raw.splitId === 'string' && raw.splitId !== activeId && tabs.includes(raw.splitId)
          ? raw.splitId
          : undefined
      const cwds = {}
      if (raw.cwds && typeof raw.cwds === 'object' && !Array.isArray(raw.cwds)) {
        for (const [id, value] of Object.entries(raw.cwds)) {
          if (typeof value !== 'string') continue
          const cwd = cleanTerminalPath(value)
          if (id !== '' && cwd !== '' && cwd.length <= LIVE_CWD_LIMIT) cwds[id] = cwd
        }
      }
      return { tabs, activeId, splitId, open: raw.open === true, cwds }
    }

    /** A fresh saved panel record, including its remembered shell directories. */
    function newPanelState() {
      return { tabs: [], activeId: undefined, splitId: undefined, open: false, cwds: {} }
    }

    function loadPanelStates() {
      const states = new Map()
      try {
        const raw = globalThis.localStorage ? globalThis.localStorage.getItem(PANEL_STATE_KEY) : null
        const parsed = raw === null ? undefined : JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [sessionId, value] of Object.entries(parsed)) {
            const state = normalizePanelState(value)
            if (sessionId !== '' && state) states.set(sessionId, state)
          }
        }
      } catch (_storageUnavailable) {
        /* the panel still works in memory for this page */
      }
      return states
    }

    function savePanelStates(states) {
      try {
        if (!globalThis.localStorage) return
        const serialized = {}
        for (const [sessionId, state] of states) serialized[sessionId] = state
        globalThis.localStorage.setItem(PANEL_STATE_KEY, JSON.stringify(serialized))
      } catch (_storageUnavailable) {
        /* the in-memory state is still authoritative for this page */
      }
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
     * Every terminal the Host still retains for this Session, in any state. An
     * unreadable list stays unknown rather than declaring every tab dead.
     */
    async function hostTerminals(ctx, sessionId) {
      try {
        const remote = ctx.remote && ctx.remote.terminal
        if (!remote || typeof remote.list !== 'function') return undefined
        const result = await remote.list(sessionId)
        if (!result || result.ok !== true || !Array.isArray(result.value)) return undefined
        return result.value.filter(info => info && typeof info.id === 'string')
      } catch (_listUnavailable) {
        return undefined
      }
    }

    /**
     * Terminal ids of this Session that still have a running process. A shell
     * that exited leaves its tab open, so an exited terminal is not something to
     * toggle back to.
     */
    async function runningTerminalIds(ctx, sessionId) {
      const list = await hostTerminals(ctx, sessionId)
      if (list === undefined) return undefined
      return new Set(list.filter(info => info.state === 'running').map(info => info.id))
    }

    /**
     * Terminal ids the Host still knows at all, exited ones included. An id that
     * is missing from this list is what DSH renders as "this terminal no longer
     * exists"; an exited one it still renders itself.
     */
    async function listedTerminalIds(ctx, sessionId) {
      const list = await hostTerminals(ctx, sessionId)
      return list === undefined ? undefined : new Set(list.map(info => info.id))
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

    /** The Session's open terminal tabs, in strip order. */
    function terminalTabsOf(sidebar, sessionId) {
      const all = sidebar.tabsIn(sessionId)
      return (Array.isArray(all) ? all : []).filter(tab => tab && tab.kind === TERMINAL && typeof tab.id === 'string')
    }

    /** The terminal tab `open` added, found by diffing the Session's tabs around it. */
    function openedTerminalTab(sidebar, sessionId, open) {
      const before = new Set(sidebar.tabsIn(sessionId).map(tab => tab.id))
      open()
      return sidebar.tabsIn(sessionId).find(candidate => candidate.kind === TERMINAL && !before.has(candidate.id))
    }

    /** Undo a sidebar expansion the plugin did not ask for. */
    function undoExpansion(sidebar, wasExpanded) {
      if (!wasExpanded && sidebar.isExpanded()) sidebar.toggleExpanded()
    }

    /**
     * Open a terminal tab bound to an existing terminal identity; returns its
     * tab. The explicit bind mirrors the built-in Agent-terminal flow so the
     * tab keeps its window hold and reattaches after a reload even before its
     * body mounts.
     */
    function openTerminalTab(ctx, sidebar, sessionId, terminalId) {
      const tab = openedTerminalTab(sidebar, sessionId, () => sidebar.openTab(TERMINAL, { params: { terminalId } }))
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
     * Create a terminal, open its tab at the given rectangle, and float it in
     * one synchronous layout turn. Every await revalidates the request, and a
     * terminal this call acquired is closed when the request or the plugin has
     * gone away. The target exists only for the command's fallback path; the
     * panel's own buttons create a fresh terminal.
     */
    async function createFloatedTerminal(context, request) {
      const { ctx, sidebar, takePrewarmed, signal } = context
      const { sessionId, target, rect, current } = request
      const discard = id => {
        if (id !== undefined) void closeTerminal(ctx, sessionId, id)
      }
      /**
       * Open the tab, undo the sidebar expansion opening it caused, and float
       * it, all in one synchronous layout turn.
       */
      const openAndFloat = open => {
        const wasExpanded = sidebar.isExpanded()
        let tab
        try {
          tab = open()
        } catch (error) {
          console.error('[terminal-toggle] terminal tab open failed', error)
          return undefined
        }
        if (tab === undefined) return undefined
        undoExpansion(sidebar, wasExpanded)
        sidebar.float(tab.id, rect)
        return tab
      }
      const fallback = () => {
        if (target === undefined || !current()) return undefined
        return openAndFloat(() =>
          openedTerminalTab(sidebar, sessionId, () => sidebar.openTabFromTarget(TERMINAL, target)),
        )
      }

      let id = await takePrewarmed(sessionId)
      if (id !== undefined) {
        if (!current()) {
          discard(id)
          return undefined
        }
        const listed = await terminalListed(ctx, sessionId, id)
        if (!current()) {
          discard(id)
          return undefined
        }
        if (listed === false) {
          discard(id)
          id = undefined
        }
      }
      if (id === undefined) {
        if (signal && signal.aborted) return undefined
        id = await createTerminal(ctx, sessionId, rect, signal)
        if (id === undefined) return current() ? fallback() : undefined
        if (!current()) {
          discard(id)
          return undefined
        }
        if ((await terminalListed(ctx, sessionId, id)) === false) {
          discard(id)
          return current() ? fallback() : undefined
        }
        if (!current()) {
          discard(id)
          return undefined
        }
      }
      // The sidebar may have been opened while the terminal was being created;
      // openAndFloat snapshots its state as late as possible before touching the layout.
      const tab = openAndFloat(() => openTerminalTab(ctx, sidebar, sessionId, id))
      if (tab === undefined) {
        discard(id)
        return current() ? fallback() : undefined
      }
      return tab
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
          apply(floated)
          return
        }
        if (attempts > 1) whenFloated(sessionId, tabId, apply, signal, attempts - 1)
      })
    }

    /**
     * Owns the bottom terminal panel. A tab is a terminal tab this plugin
     * created and floated; DSH's docked right-sidebar terminals keep their own
     * tabs and shortcuts. The panel shows the active tab, or the active tab and
     * one split partner side by side. Its open/active/split state and tab ids
     * live in localStorage so DSH's restored floating layout reconnects after a
     * reload.
     */
    function createPanelController(context) {
      const { sidebar } = context
      const signal = context.signal
      const states = loadPanelStates()
      const listeners = new Set()
      const busy = new Set()
      const closing = new Set()
      const pendingFloat = new Map()
      /** Sessions whose saved tabs have been checked against the Host. */
      const verified = new Set()
      /** The check in flight per Session, awaited before a command mutates. */
      const verifying = new Map()
      let disposed = false
      let observer
      let offMounted
      let offTabs
      let offLocale
      let offResize
      let frame
      let timerFrame = false
      let lastSession
      let lastBarVisible
      let lastBarGeometry
      let barElement
      let pendingBarReveal
      let offTerminalInfo
      let infoSession
      let terminalInfos = new Map()
      /** Read-only raw-output observers, one per managed tab, for shell-reported directories. */
      const directoryTrackers = new Map()

      function currentSession() {
        const mounted = sidebar.mounted
        if (!mounted || typeof mounted.getSnapshot !== 'function') return undefined
        return mounted.getSnapshot()
      }

      /** The Session is still on screen and the plugin is still live. */
      function stillSession(sessionId) {
        if (disposed || (signal && signal.aborted)) return false
        return currentSession() === sessionId
      }

      /** Stop following the terminal names of a Session that left the screen. */
      function stopTerminalInfo() {
        if (offTerminalInfo) offTerminalInfo()
        offTerminalInfo = undefined
        infoSession = undefined
        terminalInfos = new Map()
      }

      /**
       * Follow DSH's shared terminal roster for the open panel. It delivers
       * title and cwd changes, including native double-click renames, without
       * opening a second Host stream or polling the terminal list.
       */
      function watchTerminalInfo(sessionId) {
        if (infoSession === sessionId) return
        stopTerminalInfo()
        infoSession = sessionId
        const terminals = context.ctx && context.ctx.webTerminals
        if (!terminals || typeof terminals.watch !== 'function') return
        try {
          const off = terminals.watch(sessionId, list => {
            if (disposed || infoSession !== sessionId) return
            const next = new Map()
            for (const info of Array.isArray(list) ? list : []) {
              if (info && typeof info.id === 'string') next.set(info.id, info)
            }
            let changed = next.size !== terminalInfos.size
            if (!changed) {
              for (const [id, info] of next) {
                const previous = terminalInfos.get(id)
                if (
                  !previous ||
                  previous.title !== info.title ||
                  previous.cwd !== info.cwd ||
                  previous.shell?.name !== info.shell?.name ||
                  previous.shell?.path !== info.shell?.path
                ) {
                  changed = true
                  break
                }
              }
            }
            terminalInfos = next
            if (changed) notify()
          })
          if (typeof off === 'function') offTerminalInfo = off
        } catch (_terminalInfoUnavailable) {
          /* labels fall back to the localized terminal name */
        }
      }

      /** The DSH terminal view for a managed tab, using the identity its terminal plugin uses. */
      function terminalViewOf(sessionId, tab, terminalId) {
        const terminals = context.ctx && context.ctx.webTerminals
        if (!terminals || typeof terminals.view !== 'function') return undefined
        let contentId = tab.contentId
        let shellPath
        try {
          const domain = sidebar.tabDomain
          const occurrence =
            domain && typeof domain.occurrence === 'function' ? domain.occurrence(sessionId, { id: tab.id }) : undefined
          const navigation =
            occurrence && occurrence.navigation && typeof occurrence.navigation.getSnapshot === 'function'
              ? occurrence.navigation.getSnapshot()
              : undefined
          if (navigation && typeof navigation.address === 'string' && navigation.address !== '') {
            contentId = navigation.address
          }
          if (navigation && navigation.params && typeof navigation.params.shellPath === 'string') {
            shellPath = navigation.params.shellPath
          }
        } catch (_navigationUnavailable) {
          /* the tab record still carries the content identity */
        }
        try {
          return terminals.view(sessionId, tab.id, contentId, terminalId, shellPath)
        } catch (_viewUnavailable) {
          return undefined
        }
      }

      function releaseDirectoryTracker(tracker) {
        try {
          if (typeof tracker.off === 'function') tracker.off()
        } catch (_unsubscribeFailed) {
          /* the view owns its own lifetime */
        }
        tracker.off = undefined
      }

      function stopDirectoryTrackers() {
        for (const tracker of directoryTrackers.values()) releaseDirectoryTracker(tracker)
        directoryTrackers.clear()
      }

      /**
       * Follow raw terminal output for each managed terminal and record the
       * latest directory its shell reports through OSC 7. Reading the existing
       * TerminalView state needs no second attachment and cannot take input
       * control; DSH keeps floated tab views mounted while the panel is hidden.
       */
      function trackTerminalDirectories(sessionId, state, terminals) {
        for (const [tabId, tracker] of [...directoryTrackers]) {
          if (tracker.sessionId !== sessionId || !state.tabs.includes(tabId)) {
            releaseDirectoryTracker(tracker)
            directoryTrackers.delete(tabId)
          }
        }
        const bound = new Set()
        let complete = true
        let dirty = false
        for (const tabId of state.tabs) {
          const tab = terminals.get(tabId)
          if (!tab) continue
          const terminalId = boundTerminalId(context.ctx, sessionId, tab)
          if (terminalId === undefined) {
            complete = false
            continue
          }
          bound.add(terminalId)
          const existing = directoryTrackers.get(tabId)
          if (existing !== undefined) {
            if (existing.terminalId === terminalId) continue
            releaseDirectoryTracker(existing)
            directoryTrackers.delete(tabId)
            delete state.cwds[existing.terminalId]
            dirty = true
          }
          const view = terminalViewOf(sessionId, tab, terminalId)
          const store = view && view.state
          if (!store || typeof store.getSnapshot !== 'function' || typeof store.subscribe !== 'function') {
            continue
          }
          const tracker = {
            sessionId,
            terminalId,
            off: undefined,
            revision: undefined,
            scanner: createOsc7Scanner(),
          }
          const observe = () => {
            if (disposed || directoryTrackers.get(tabId) !== tracker) return
            const current = store.getSnapshot()
            const render = current && current.render
            if (!render || render.revision === tracker.revision) return
            tracker.revision = render.revision
            if (render.frame.type === 'snapshot') {
              tracker.scanner.reset()
              return
            }
            if (render.frame.type !== 'output') return
            const cwd = tracker.scanner.feed(render.frame.data)
            if (cwd === undefined) return
            const live = states.get(sessionId)
            if (live === undefined || live.cwds[terminalId] === cwd) return
            live.cwds[terminalId] = cwd
            save()
            notify()
          }
          try {
            const off = store.subscribe(observe)
            tracker.off = typeof off === 'function' ? off : undefined
          } catch (_subscribeFailed) {
            continue
          }
          directoryTrackers.set(tabId, tracker)
          observe()
        }
        // Drop remembered directories once every remaining tab has a known binding.
        if (complete) {
          for (const id of Object.keys(state.cwds)) {
            if (!bound.has(id)) {
              delete state.cwds[id]
              dirty = true
            }
          }
        }
        if (dirty) save()
      }

      /**
       * Ref callback for the tab bar. The bar lives in DSH's overlay slot, so
       * it is animated here alongside the floating panes when the panel first
       * opens; closing picks up the same element directly.
       */
      function attachBar(element) {
        barElement = element || undefined
        if (!element || pendingBarReveal === undefined) return
        const pending = pendingBarReveal
        pendingBarReveal = undefined
        if (pending.sessionId !== currentSession()) return
        void animatePanel(element, false, signal, pending.travel)
      }

      /** A captured command target or the on-screen Session is still the one this action owns. */
      function stillCurrent(sessionId, target) {
        if (!stillSession(sessionId)) return false
        if (target === undefined) return true
        return typeof sidebar.isTargetCurrent === 'function' ? sidebar.isTargetCurrent(target) : true
      }

      function notify() {
        if (disposed) return
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch (_listenerFailed) {
            /* one listener must not stop the others */
          }
        }
      }

      function subscribe(listener) {
        if (typeof listener !== 'function') return () => {}
        if (!disposed) listeners.add(listener)
        return () => listeners.delete(listener)
      }

      function recordsOf(sessionId) {
        const all = sidebar.tabsIn(sessionId)
        return {
          all: Array.isArray(all) ? all : [],
          terminals: new Map(terminalTabsOf(sidebar, sessionId).map(tab => [tab.id, tab])),
        }
      }

      /**
       * A store with no tabs may simply not have been adopted yet. The seat's
       * session marker distinguishes a truly empty layout from a store that is
       * not ready, so a reload never prunes the ids DSH is about to restore.
       */
      function layoutReady(sessionId, all) {
        if (all.length > 0) return true
        const doc = globalThis.document
        if (!doc || typeof doc.querySelector !== 'function') return true
        try {
          return !!doc.querySelector(`[data-sidebar-right-session="${escapeAttribute(sessionId)}"]`)
        } catch (_markerUnavailable) {
          return false
        }
      }

      /** Resolve which live tabs are visible and which one is active when a saved id has gone. */
      function resolvePanelView(tabs, activeId, splitId) {
        let active = tabs.includes(activeId) ? activeId : undefined
        let split = splitId !== undefined && splitId !== active && tabs.includes(splitId) ? splitId : undefined
        if (active === undefined && tabs.length > 0) active = tabs.find(id => id !== split) || tabs[0]
        if (split === active) split = undefined
        return { activeId: active, splitId: split }
      }

      /** The saved tab ids DSH still has a terminal tab for. */
      function liveTabsOf(state, terminals) {
        return state.tabs.filter(tabId => terminals.has(tabId))
      }

      /** The tab ids the panel shows: the active pane and its split partner. */
      function visibleIds(state) {
        return state.open ? [state.activeId, state.splitId].filter(Boolean) : []
      }

      /** The session's panel record, created empty on first use. */
      function ensureState(sessionId) {
        let state = states.get(sessionId)
        if (state === undefined) {
          state = newPanelState()
          states.set(sessionId, state)
        }
        return state
      }

      /** Drop ids whose tabs DSH no longer has, then repair the active/split pair. */
      function reconcile(state, terminals, ready) {
        if (!ready) return false
        const tabs = state.tabs.filter(id => terminals.has(id))
        const view = resolvePanelView(tabs, state.activeId, state.splitId)
        let changed = tabs.length !== state.tabs.length
        if (changed) state.tabs = tabs
        if (state.activeId !== view.activeId) {
          state.activeId = view.activeId
          changed = true
        }
        if (state.splitId !== view.splitId) {
          state.splitId = view.splitId
          changed = true
        }
        if (state.tabs.length === 0 && state.open) {
          state.open = false
          changed = true
        }
        return changed
      }

      function reconcilePanel(sessionId, state) {
        const { all, terminals } = recordsOf(sessionId)
        return reconcile(state, terminals, layoutReady(sessionId, all))
      }

      /**
       * Close the managed tabs whose Host terminal no longer exists and repair
       * the record. DSH restores the sidebar layout and the terminal bindings
       * from localStorage, but the Host keeps terminals only for its own
       * lifetime, so a restored tab can point at a process that is gone; DSH
       * then renders "this terminal no longer exists" and refuses to replace it.
       * A tab with no known binding, and a list this window cannot read, are
       * left alone: an unknown state must never strand a live terminal.
       * Marks the Session verified once the Host list has been read.
       * @returns true when the Host list was read; false when the Session or
       * its layout was not ready, so a later attempt can still check it.
       */
      async function pruneMissingTabs(sessionId) {
        if (!stillSession(sessionId)) return false
        const { all, terminals } = recordsOf(sessionId)
        if (!layoutReady(sessionId, all)) return false
        const listed = await listedTerminalIds(context.ctx, sessionId)
        if (!stillSession(sessionId)) return false
        verified.add(sessionId)
        if (listed === undefined) return true
        const state = states.get(sessionId)
        if (state === undefined) return true
        let changed = false
        for (const tabId of [...state.tabs]) {
          const tab = terminals.get(tabId)
          if (tab === undefined) continue
          const bound = boundTerminalId(context.ctx, sessionId, tab)
          if (bound === undefined || listed.has(bound)) continue
          try {
            sidebar.close(tabId)
          } catch (_closeFailed) {
            continue
          }
          delete state.cwds[bound]
          const tracker = directoryTrackers.get(tabId)
          if (tracker !== undefined) {
            releaseDirectoryTracker(tracker)
            directoryTrackers.delete(tabId)
          }
          state.tabs = state.tabs.filter(id => id !== tabId)
          changed = true
        }
        if (!changed) return true
        const view = resolvePanelView(state.tabs, state.activeId, state.splitId)
        state.activeId = view.activeId
        state.splitId = view.splitId
        // Nothing survived: the panel stays closed until the next command
        // creates a terminal, so a restart never starts a shell on its own.
        if (state.tabs.length === 0) state.open = false
        save()
        notify()
        return true
      }

      /**
       * Check the on-screen Session's saved tabs against the Host once, before
       * the panel may show anything. A layout that is not restored yet is left
       * for the next sync; a list that never answers releases the panel instead
       * of hiding it forever.
       */
      function verify(sessionId) {
        if (disposed || (signal && signal.aborted)) return
        if (verified.has(sessionId) || verifying.has(sessionId)) return
        if (busy.has(sessionId) || closing.has(sessionId) || currentSession() !== sessionId) return
        let timer
        const run = (async () => {
          let timedOut = false
          const checked = await Promise.race([
            pruneMissingTabs(sessionId),
            new Promise(resolve => {
              timer = setTimeout(() => {
                timedOut = true
                resolve(false)
              }, VERIFY_TIMEOUT_MS)
            }),
          ])
          if (disposed || (signal && signal.aborted) || currentSession() !== sessionId) return
          if (checked !== true && !timedOut) return
          verified.add(sessionId)
          sync()
        })().catch(error => {
          console.error('[terminal-toggle] terminal verification failed', error)
        })
        verifying.set(sessionId, run)
        void run.finally(() => {
          if (timer !== undefined) clearTimeout(timer)
          if (verifying.get(sessionId) === run) verifying.delete(sessionId)
        })
      }

      /** Keep restored panes out of sight until the Host has answered. */
      function concealManaged(sessionId, state, terminals) {
        for (const tabId of state.tabs) {
          if (!terminals.has(tabId)) continue
          const floated = floatPaneOf(sessionId, tabId)
          if (floated) panel.setHidden(floated, true)
        }
      }

      function save() {
        savePanelStates(states)
      }

      function schedule() {
        if (disposed || (signal && signal.aborted) || frame !== undefined) return
        const raf = globalThis.requestAnimationFrame
        if (typeof raf === 'function') {
          frame = raf(() => {
            frame = undefined
            sync()
          })
        } else {
          timerFrame = true
          frame = setTimeout(() => {
            frame = undefined
            sync()
          }, 16)
        }
      }

      /** Run one async action per session at a time, logging failures and scheduling a sync. */
      function runExclusive(sessionId, label, task) {
        if (disposed || (signal && signal.aborted) || busy.has(sessionId)) return Promise.resolve()
        busy.add(sessionId)
        return (async () => {
          try {
            await task()
          } catch (error) {
            console.error(`[terminal-toggle] ${label} failed`, error)
          } finally {
            busy.delete(sessionId)
            schedule()
          }
        })()
      }

      function pendingFor(sessionId) {
        let tabs = pendingFloat.get(sessionId)
        if (tabs === undefined) {
          tabs = new Set()
          pendingFloat.set(sessionId, tabs)
        }
        return tabs
      }

      /**
       * Float a managed tab that is still docked (normally only after DSH
       * restored a layout in a different shape). The sidebar's expansion is
       * preserved when `float` itself expanded it by accident.
       */
      function requestFloat(sessionId, tabId, rect) {
        const pending = pendingFor(sessionId)
        if (pending.has(tabId)) return
        pending.add(tabId)
        try {
          const wasExpanded = sidebar.isExpanded()
          sidebar.float(tabId, rect)
          undoExpansion(sidebar, wasExpanded)
        } catch (_floatFailed) {
          pending.delete(tabId)
          return
        }
        whenFloated(
          sessionId,
          tabId,
          () => {
            pending.delete(tabId)
            if (!disposed) schedule()
          },
          signal,
        )
      }

      function applyLayout(sessionId, state, terminals, layout) {
        const pending = pendingFloat.get(sessionId)
        if (pending) {
          for (const tabId of [...pending]) if (!state.tabs.includes(tabId)) pending.delete(tabId)
        }
        const visible = new Map(paneLayouts(layout.content, visibleIds(state)).map(entry => [entry.tabId, entry.rect]))
        const visibleOrder = [...visible.keys()]
        const paneCorners = tabId => {
          if (!visible.has(tabId)) return ['0', '0', '0', '0']
          if (visibleOrder.length === 1) return ['0', '0', SURFACE_RADIUS, SURFACE_RADIUS]
          const index = visibleOrder.indexOf(tabId)
          if (index === 0) return ['0', '0', '0', SURFACE_RADIUS]
          if (index === visibleOrder.length - 1) return ['0', '0', SURFACE_RADIUS, '0']
          return ['0', '0', '0', '0']
        }
        for (const tabId of state.tabs) {
          if (!terminals.has(tabId)) continue
          const floated = floatPaneOf(sessionId, tabId)
          if (!floated) {
            requestFloat(sessionId, tabId, layout.content)
            continue
          }
          pendingFloat.get(sessionId)?.delete(tabId)
          panel.setChrome(floated, false, paneCorners(tabId))
          if (visible.has(tabId)) {
            panel.setHidden(floated, false)
            panel.place(floated, visible.get(tabId))
          } else {
            panel.setHidden(floated, true)
          }
        }
      }

      function visiblePanels(sessionId, state) {
        const elements = []
        for (const tabId of visibleIds(state)) {
          const floated = floatPaneOf(sessionId, tabId)
          if (floated && !panel.isHidden(floated)) elements.push(floated)
        }
        return elements
      }

      function focusActive(sessionId, state) {
        if (state.activeId === undefined) return
        const id = state.activeId
        const floated = floatPaneOf(sessionId, id)
        if (floated) {
          panel.focus(floated)
          return
        }
        whenFloated(
          sessionId,
          id,
          element => {
            if (!disposed && currentSession() === sessionId) panel.focus(element)
          },
          signal,
        )
      }

      async function closePanel(sessionId, state) {
        closing.add(sessionId)
        pendingBarReveal = undefined
        notify()
        let closed = false
        try {
          const elements = visiblePanels(sessionId, state)
          const bar = barElement && currentSession() === sessionId ? barElement : undefined
          const travel = panelTravel()
          const animations = await Promise.all([
            ...elements.map(element => animatePanel(element, true, signal, travel)),
            ...(bar ? [animatePanel(bar, true, signal, travel)] : []),
          ])
          if (disposed || (signal && signal.aborted)) return
          for (const element of elements) {
            panel.setHidden(element, true)
            panel.blur(element)
          }
          // Panes are already hidden in place; the bar stays animated out
          // until its element unmounts with the closed panel.
          for (const animation of animations.slice(0, elements.length)) {
            if (animation && typeof animation.cancel === 'function') animation.cancel()
          }
          closed = true
        } finally {
          closing.delete(sessionId)
          if (closed) {
            state.open = false
            save()
            for (const tabId of state.tabs) {
              const floated = floatPaneOf(sessionId, tabId)
              if (floated) panel.setHidden(floated, true)
            }
          }
          notify()
          schedule()
        }
      }

      function adoptFloatingTabs(sessionId) {
        const floats = terminalTabsOf(sidebar, sessionId).filter(tab => floatPaneOf(sessionId, tab.id))
        if (floats.length === 0) return undefined
        const active = sidebar.active()
        const chosen = active && floats.some(tab => tab.id === active.id) ? active.id : floats[floats.length - 1].id
        return {
          ...newPanelState(),
          tabs: floats.map(tab => tab.id),
          activeId: chosen,
        }
      }

      /**
       * Resolve the panel state for an open: restore the saved record, adopt
       * floating or live terminal tabs when there is none, and make sure a
       * first terminal exists. Does not show the panel or change `open`.
       */
      async function preparePanelOpen(sessionId, target, existing) {
        let state = existing
        if (state === undefined) {
          state = adoptFloatingTabs(sessionId)
          if (state === undefined) {
            const terminals = await liveTerminalTabs(context.ctx, sessionId, terminalTabsOf(sidebar, sessionId))
            if (!stillCurrent(sessionId, target)) return
            if (terminals.length > 0) {
              const active = sidebar.active()
              const chosen = active && terminals.some(tab => tab.id === active.id) ? active.id : terminals[0].id
              state = { ...newPanelState(), tabs: [chosen], activeId: chosen }
            }
          }
          if (state !== undefined) states.set(sessionId, state)
        }
        await pruneMissingTabs(sessionId)
        if (!stillCurrent(sessionId, target)) return
        if (state !== undefined) reconcilePanel(sessionId, state)
        if (state === undefined || state.tabs.length === 0) {
          const tab = await createFloatedTerminal(context, {
            sessionId,
            target,
            rect: panelGeometry().content,
            current: () => stillCurrent(sessionId, target),
          })
          if (tab === undefined) {
            return undefined
          }
          // The record is created only after the terminal exists, so a
          // cancelled creation leaves no empty panel record.
          state = ensureState(sessionId)
          state.tabs.push(tab.id)
          state.activeId = tab.id
          state.splitId = undefined
        } else if (state.activeId === undefined) {
          state.activeId = state.tabs[0]
        }
        return state
      }

      /** Persist, reveal and focus a prepared state; animations run only on first open. */
      async function presentPanel(sessionId, state, animate) {
        const reveal = animate && !state.open
        const travel = reveal ? panelTravel() : undefined
        if (reveal) pendingBarReveal = { sessionId, travel }
        state.open = true
        save()
        notify()
        sync()
        if (reveal) {
          const elements = visiblePanels(sessionId, state)
          await Promise.all(elements.map(element => animatePanel(element, false, signal, travel)))
        }
        if (!stillSession(sessionId)) return
        focusActive(sessionId, state)
      }

      async function openPanel(sessionId, target, existing) {
        const state = await preparePanelOpen(sessionId, target, existing)
        if (state === undefined) return
        await presentPanel(sessionId, state, true)
      }

      /**
       * Toggle the panel for the session on screen. Closing slides every visible
       * pane down and hides it in place; opening slides it back up and focuses
       * the active terminal.
       */
      function toggle(sessionId, target) {
        if (!stillCurrent(sessionId, target)) return Promise.resolve()
        return runExclusive(sessionId, 'toggle', async () => {
          await verifying.get(sessionId)
          sync()
          if (!stillCurrent(sessionId, target)) return
          const state = states.get(sessionId)
          if (state !== undefined && state.open) await closePanel(sessionId, state)
          else await openPanel(sessionId, target, state)
        })
      }

      /** Hide the open panel without ending its shells, keeping every tab for the next open. */
      function hidePanel(sessionId) {
        if (!stillCurrent(sessionId)) return Promise.resolve()
        return runExclusive(sessionId, 'hide', async () => {
          await verifying.get(sessionId)
          if (!stillCurrent(sessionId)) return
          const state = states.get(sessionId)
          if (state === undefined || !state.open) return
          await closePanel(sessionId, state)
        })
      }

      /**
       * Create a terminal in the active (left) pane and make it current. A
       * fresh state is created only after the terminal exists, so a cancelled
       * creation leaves no empty panel record.
       */
      async function addPanelTab(sessionId, target, state) {
        const layout = panelGeometry()
        const left = paneLayouts(layout.content, ['new', state && state.splitId])[0]
        const tab = await createFloatedTerminal(context, {
          sessionId,
          target,
          rect: left.rect,
          current: () => stillCurrent(sessionId, target),
        })
        if (tab === undefined || !stillSession(sessionId)) return undefined
        const next = ensureState(sessionId)
        next.tabs.push(tab.id)
        next.activeId = tab.id
        return next
      }

      /** Add a terminal tab and make it the active (left) pane. */
      function newTerminal(sessionId, target) {
        if (!stillCurrent(sessionId, target)) return Promise.resolve()
        return runExclusive(sessionId, 'new terminal', async () => {
          await verifying.get(sessionId)
          await pruneMissingTabs(sessionId)
          if (!stillCurrent(sessionId, target)) return
          let state = states.get(sessionId)
          if (state !== undefined && !state.open) reconcilePanel(sessionId, state)
          state = await addPanelTab(sessionId, target, state)
          if (state === undefined) return
          await presentPanel(sessionId, state, true)
        })
      }

      /** The next terminal tab after the active one, wrapping at the end. */
      function nextTab(state) {
        if (state.tabs.length < 2) return undefined
        const start = state.tabs.indexOf(state.activeId)
        for (let step = 1; step <= state.tabs.length; step += 1) {
          const id = state.tabs[(start + step + state.tabs.length) % state.tabs.length]
          if (id !== undefined && id !== state.activeId) return id
        }
        return undefined
      }

      /** Ensure a split partner exists, choosing the next tab or creating one. */
      async function ensureSplit(sessionId, target, state, current) {
        if (state.splitId !== undefined) return true
        const partner = nextTab(state)
        if (partner !== undefined) {
          state.splitId = partner
          return true
        }
        const layout = panelGeometry()
        const right = paneLayouts(layout.content, [state.activeId, 'new'])[1]
        const tab = await createFloatedTerminal(context, {
          sessionId,
          target,
          rect: right.rect,
          current,
        })
        if (tab === undefined || !stillSession(sessionId)) return false
        state.tabs.push(tab.id)
        state.splitId = tab.id
        return true
      }

      /**
       * Toggle side-by-side view, creating a second terminal when there is
       * none. Opening the panel this way always leaves split view on, even if
       * a saved split was already remembered.
       */
      function toggleSplit(sessionId, target) {
        if (!stillCurrent(sessionId, target)) return Promise.resolve()
        return runExclusive(sessionId, 'split', async () => {
          await verifying.get(sessionId)
          if (states.get(sessionId)?.open) await pruneMissingTabs(sessionId)
          let state = states.get(sessionId)
          if (state === undefined || !state.open) {
            state = await preparePanelOpen(sessionId, target, state)
            if (state === undefined) return
            await ensureSplit(sessionId, target, state, () => stillSession(sessionId))
            if (!stillSession(sessionId)) return
            await presentPanel(sessionId, state, true)
            return
          }
          if (state.activeId === undefined) return
          if (state.splitId !== undefined) {
            state.splitId = undefined
          } else {
            const split = await ensureSplit(sessionId, target, state, () => stillCurrent(sessionId, target))
            if (!split) return
          }
          await presentPanel(sessionId, state, false)
        })
      }

      /**
       * Make a tab active. In split view, clicking the partner swaps the two
       * panes; clicking any other tab replaces the left pane and leaves the
       * partner on the right.
       */
      function selectTab(sessionId, tabId) {
        if (disposed || busy.has(sessionId) || !stillCurrent(sessionId)) return
        const state = states.get(sessionId)
        if (state === undefined || !state.open || !state.tabs.includes(tabId)) return
        if (state.activeId === tabId) {
          focusActive(sessionId, state)
          return
        }
        if (state.splitId === tabId) {
          state.splitId = state.activeId
          state.activeId = tabId
        } else {
          state.activeId = tabId
        }
        save()
        notify()
        sync()
        focusActive(sessionId, state)
      }

      /**
       * Close one terminal. The right-sidebar close handler owns the PTY; the
       * panel only removes the tab from its own record and promotes whatever
       * should remain visible.
       */
      function closeTab(sessionId, tabId) {
        if (disposed || busy.has(sessionId) || !stillCurrent(sessionId)) return
        const state = states.get(sessionId)
        if (state === undefined || !state.tabs.includes(tabId)) return
        try {
          sidebar.close(tabId)
        } catch (_closeFailed) {
          return
        }
        const closedTab = recordsOf(sessionId).terminals.get(tabId)
        const closedTerminal = closedTab && boundTerminalId(context.ctx, sessionId, closedTab)
        if (closedTerminal !== undefined) delete state.cwds[closedTerminal]
        const closedTracker = directoryTrackers.get(tabId)
        if (closedTracker !== undefined) {
          releaseDirectoryTracker(closedTracker)
          directoryTrackers.delete(tabId)
        }
        const wasActive = state.activeId === tabId
        if (state.splitId === tabId) state.splitId = undefined
        state.tabs = state.tabs.filter(id => id !== tabId)
        if (wasActive) {
          state.activeId = state.splitId !== undefined ? state.splitId : state.tabs[0]
          if (state.activeId === state.splitId) state.splitId = undefined
        }
        if (state.tabs.length === 0) {
          state.open = false
          state.activeId = undefined
          state.splitId = undefined
        }
        save()
        notify()
        sync()
        if (state.open) focusActive(sessionId, state)
      }

      /** What the tab bar renders, for the on-screen session. */
      function snapshot(sessionId) {
        const id = sessionId === undefined ? currentSession() : sessionId
        if (id === undefined) return undefined
        const state = states.get(id)
        if (state === undefined || !state.open || state.tabs.length === 0) return undefined
        if (!verified.has(id)) return undefined
        const { all, terminals } = recordsOf(id)
        const tabs = liveTabsOf(state, terminals)
        if (!layoutReady(id, all)) return undefined
        if (tabs.length === 0) return undefined
        const view = resolvePanelView(tabs, state.activeId, state.splitId)
        const entries = tabs.map(tabId => {
          const tab = terminals.get(tabId)
          const terminalId = boundTerminalId(context.ctx, id, tab)
          return {
            id: tabId,
            terminalId,
            info: terminalId === undefined ? undefined : terminalInfos.get(terminalId),
            cwd: terminalId === undefined ? undefined : state.cwds[terminalId],
          }
        })
        const labels = terminalTabLabels(entries)
        return {
          sessionId: id,
          bar: panelGeometry().bar,
          tabs: tabs.map((tabId, index) => {
            const label = labels.get(tabId) || { label: '', hint: '' }
            return {
              id: tabId,
              active: tabId === view.activeId,
              split: tabId === view.splitId,
              label: label.label,
              hint: label.hint,
              canRename: entries[index].terminalId !== undefined,
            }
          }),
        }
      }

      /** Rename the Host terminal bound to a panel tab, shared with native DSH views. */
      async function renameTab(sessionId, tabId, title) {
        if (disposed || (signal && signal.aborted) || !stillCurrent(sessionId)) return false
        const next = cleanLabel(title)
        if (next === '' || next.length > 120) return false
        const state = states.get(sessionId)
        if (state === undefined || !state.tabs.includes(tabId)) return false
        const tab = recordsOf(sessionId).terminals.get(tabId)
        const terminalId = tab && boundTerminalId(context.ctx, sessionId, tab)
        if (terminalId === undefined) return false
        const remote = context.ctx.remote && context.ctx.remote.terminal
        if (!remote || typeof remote.rename !== 'function') return false
        try {
          const result = await remote.rename(sessionId, terminalId, next)
          if (result && result.ok === false) return false
          if (!stillSession(sessionId)) return true
          const current = terminalInfos.get(terminalId)
          if (current) {
            terminalInfos = new Map(terminalInfos)
            terminalInfos.set(terminalId, { ...current, title: next })
            notify()
          }
          return true
        } catch (_renameFailed) {
          return false
        }
      }

      function sync() {
        if (disposed || (signal && signal.aborted)) return
        const sessionId = currentSession()
        const sessionChanged = sessionId !== lastSession
        if (sessionChanged) {
          lastSession = sessionId
          pendingFloat.clear()
          stopTerminalInfo()
          stopDirectoryTrackers()
        }
        if (sessionId === undefined || closing.has(sessionId)) {
          if (sessionChanged) notify()
          return
        }
        const state = states.get(sessionId)
        if (state === undefined) {
          if (sessionChanged) notify()
          return
        }
        const { all, terminals } = recordsOf(sessionId)
        if (!verified.has(sessionId)) {
          // DSH restores the layout before the Host answers, so a pane can
          // already show a terminal that no longer exists: keep it out of
          // sight until the check has run.
          concealManaged(sessionId, state, terminals)
          verify(sessionId)
          if (sessionChanged) notify()
          return
        }
        const ready = layoutReady(sessionId, all)
        const changed = reconcile(state, terminals, ready)
        if (changed) save()
        if (ready) {
          if (state.tabs.length > 0) trackTerminalDirectories(sessionId, state, terminals)
          else {
            stopDirectoryTrackers()
            if (Object.keys(state.cwds).length > 0) {
              state.cwds = {}
              save()
            }
          }
        }
        const layout = panelGeometry()
        const geometry = `${layout.bar.x}:${layout.bar.y}:${layout.bar.width}:${layout.bar.height}`
        const geometryChanged = geometry !== lastBarGeometry
        lastBarGeometry = geometry
        const barVisible = state.open && state.tabs.length > 0 && ready
        const visibilityChanged = barVisible !== lastBarVisible
        lastBarVisible = barVisible
        if (barVisible) watchTerminalInfo(sessionId)
        else stopTerminalInfo()
        if (changed || sessionChanged || visibilityChanged || geometryChanged) {
          notify()
        }
        applyLayout(sessionId, state, terminals, layout)
      }

      function restore() {
        for (const [sessionId, state] of states) {
          for (const tabId of state.tabs) {
            const floated = floatPaneOf(sessionId, tabId)
            if (!floated) continue
            panel.setChrome(floated, true)
            panel.place(floated)
            panel.setHidden(floated, false)
          }
        }
      }

      function watch() {
        lastSession = currentSession()
        lastBarVisible = undefined
        lastBarGeometry = undefined
        const mounted = sidebar.mounted
        if (mounted && typeof mounted.subscribe === 'function') offMounted = mounted.subscribe(schedule)
        if (sidebar.openTabs && typeof sidebar.openTabs.subscribe === 'function')
          offTabs = sidebar.openTabs.subscribe(schedule)
        try {
          const locale = context.ctx && context.ctx.locale
          if (locale && typeof locale.subscribe === 'function') offLocale = locale.subscribe(() => notify())
        } catch (_localeUnavailable) {
          /* labels refresh on the next command */
        }
        const Observer = globalThis.MutationObserver
        if (typeof Observer === 'function' && globalThis.document) {
          observer = new Observer(schedule)
          observer.observe(globalThis.document.documentElement || globalThis.document, {
            childList: true,
            subtree: true,
          })
        }
        try {
          const view = globalThis.window
          if (view && typeof view.addEventListener === 'function') {
            const onResize = () => {
              notify()
              schedule()
            }
            view.addEventListener('resize', onResize)
            offResize = () => view.removeEventListener('resize', onResize)
          }
        } catch (_resizeUnavailable) {
          /* the panel still opens at its then-current size */
        }
        schedule()
        return () => {
          disposed = true
          if (frame !== undefined) {
            if (timerFrame) clearTimeout(frame)
            else if (typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(frame)
            frame = undefined
          }
          if (offMounted) offMounted()
          if (offTabs) offTabs()
          if (offLocale) offLocale()
          if (offResize) offResize()
          if (observer) observer.disconnect()
          stopTerminalInfo()
          stopDirectoryTrackers()
          barElement = undefined
          pendingBarReveal = undefined
          restore()
        }
      }

      return {
        subscribe,
        snapshot,
        toggle,
        hidePanel,
        newTerminal,
        toggleSplit,
        selectTab,
        closeTab,
        renameTab,
        notify,
        watch,
        attachBar,
      }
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
            entry.pending = createTerminal(ctx, onScreen, panelGeometry().content, signal)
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

    const panelBarStyles = {
      bar: {
        position: 'fixed',
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        padding: '0 6px',
        boxSizing: 'border-box',
        background: 'var(--dsw-alias-bg-layer-2)',
        borderRadius: `${SURFACE_RADIUS} ${SURFACE_RADIUS} 0 0`,
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
        pointerEvents: 'auto',
        font: 'inherit',
      },
      tabs: {
        display: 'flex',
        alignItems: 'center',
        gap: '2px',
        flex: '1 1 auto',
        minWidth: 0,
        height: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
        scrollbarWidth: 'none',
      },
      tab: {
        display: 'flex',
        alignItems: 'center',
        flex: '0 1 auto',
        minWidth: 0,
        maxWidth: '180px',
        height: '28px',
        borderRadius: CONTROL_RADIUS,
        color: 'var(--dsw-alias-label-secondary)',
      },
      tabActive: {
        background: 'var(--dsw-alias-bg-l1)',
        color: 'var(--dsw-alias-label-primary)',
        fontWeight: '600',
      },
      tabSplit: {
        background: 'var(--dsw-alias-bg-l1)',
        color: 'var(--dsw-alias-label-primary)',
      },
      tabLabel: {
        height: '100%',
        maxWidth: '150px',
        padding: '0 0 0 10px',
        overflow: 'hidden',
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        fontSize: '12px',
        lineHeight: 1,
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        cursor: 'pointer',
      },
      tabEditor: {
        boxSizing: 'border-box',
        width: '150px',
        maxWidth: '150px',
        height: '24px',
        padding: '0 4px',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: CONTROL_RADIUS,
        outline: '2px solid var(--dsw-alias-brand-primary)',
        outlineOffset: '-1px',
        background: 'var(--dsw-alias-bg-base)',
        color: 'inherit',
        font: 'inherit',
        fontSize: '12px',
        lineHeight: '22px',
      },
      tabClose: {
        flex: 'none',
        width: '22px',
        height: '28px',
        padding: 0,
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        fontSize: '14px',
        lineHeight: 1,
        opacity: 0.7,
        cursor: 'pointer',
      },
      action: {
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '28px',
        height: '28px',
        padding: 0,
        border: 'none',
        borderRadius: CONTROL_RADIUS,
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        font: 'inherit',
        fontSize: '16px',
        lineHeight: 1,
        cursor: 'pointer',
      },
      actionActive: {
        background: 'var(--dsw-alias-bg-l1)',
        color: 'var(--dsw-alias-label-primary)',
      },
    }

    /** The bar above the terminal panes: tabs, new terminal, split, and hide. */
    function TerminalPanelBar(props) {
      const controller = props.controller
      const translate = props.translate
      const [, setVersion] = React.useState(0)
      const [editingId, setEditingId] = React.useState(undefined)
      const [draft, setDraft] = React.useState('')
      const cancelEdit = React.useRef(false)
      const restoreFocus = React.useRef(undefined)
      const inputRef = React.useRef(null)
      const labelRefs = React.useRef(new Map())
      const editingSession = React.useRef(undefined)
      React.useEffect(
        function () {
          return controller.subscribe(function () {
            setVersion(version => version + 1)
          })
        },
        [controller],
      )
      React.useEffect(
        function () {
          if (editingId !== undefined) {
            const input = inputRef.current
            if (input) {
              if (typeof input.focus === 'function') input.focus({ preventScroll: true })
              if (typeof input.select === 'function') input.select()
            }
            return
          }
          const tabId = restoreFocus.current
          if (tabId === undefined) return
          restoreFocus.current = undefined
          const button = labelRefs.current.get(tabId)
          if (button && typeof button.focus === 'function') button.focus({ preventScroll: true })
        },
        [editingId],
      )
      const snapshot = controller.snapshot()
      const editingTabExists =
        editingId !== undefined &&
        snapshot !== undefined &&
        snapshot.sessionId === editingSession.current &&
        snapshot.tabs.some(tab => tab.id === editingId)
      React.useEffect(
        function () {
          if (editingId === undefined || editingTabExists) return
          editingSession.current = undefined
          cancelEdit.current = false
          restoreFocus.current = undefined
          setEditingId(undefined)
        },
        [editingId, editingTabExists],
      )
      if (snapshot === undefined) return null
      const bar = snapshot.bar
      const splitActive = snapshot.tabs.some(tab => tab.split)
      const splitLabel = splitActive ? translate('unsplitTerminal') : translate('splitTerminal')
      const beginEditing = tab => {
        if (!tab.canRename) return
        cancelEdit.current = false
        editingSession.current = snapshot.sessionId
        setDraft(tab.label || translate('terminal'))
        setEditingId(tab.id)
      }
      const finishEditing = (tab, cancelled) => {
        if (editingId !== tab.id) return
        const name = draft.trim()
        const previous = tab.label || translate('terminal')
        cancelEdit.current = false
        editingSession.current = undefined
        restoreFocus.current = tab.id
        setEditingId(undefined)
        if (cancelled || name === '' || name === previous) return
        void controller.renameTab(snapshot.sessionId, tab.id, name)
      }
      return React.createElement(
        'div',
        {
          ref: controller.attachBar,
          style: {
            ...panelBarStyles.bar,
            left: `${bar.x}px`,
            top: `${bar.y}px`,
            width: `${bar.width}px`,
            height: `${bar.height}px`,
          },
        },
        React.createElement(
          'div',
          { style: panelBarStyles.tabs, role: 'tablist' },
          ...snapshot.tabs.map(tab =>
            React.createElement(
              'div',
              {
                key: tab.id,
                style: {
                  ...panelBarStyles.tab,
                  ...(tab.active ? panelBarStyles.tabActive : tab.split ? panelBarStyles.tabSplit : {}),
                },
              },
              editingId === tab.id
                ? React.createElement('input', {
                    ref: inputRef,
                    type: 'text',
                    value: draft,
                    maxLength: 120,
                    'aria-label': translate('renameTerminal'),
                    style: panelBarStyles.tabEditor,
                    spellCheck: false,
                    autoComplete: 'off',
                    onChange: event => setDraft(event.target.value),
                    onClick: event => event.stopPropagation(),
                    onDoubleClick: event => event.stopPropagation(),
                    onBlur: () => {
                      const cancelled = cancelEdit.current
                      cancelEdit.current = false
                      finishEditing(tab, cancelled)
                    },
                    onKeyDown: event => {
                      event.stopPropagation()
                      if (event.nativeEvent && event.nativeEvent.isComposing) return
                      if (event.key === 'Escape') {
                        cancelEdit.current = true
                        event.currentTarget.blur()
                      } else if (event.key === 'Enter') {
                        event.currentTarget.blur()
                      }
                    },
                  })
                : React.createElement(
                    'button',
                    {
                      ref: element => {
                        if (element) labelRefs.current.set(tab.id, element)
                        else labelRefs.current.delete(tab.id)
                      },
                      type: 'button',
                      role: 'tab',
                      'aria-selected': tab.active,
                      'aria-description': translate('renameTerminalHint'),
                      title: tab.hint || tab.label || undefined,
                      style: panelBarStyles.tabLabel,
                      onClick: () => controller.selectTab(snapshot.sessionId, tab.id),
                      onDoubleClick: event => {
                        event.preventDefault()
                        event.stopPropagation()
                        beginEditing(tab)
                      },
                      onKeyDown: event => {
                        if (event.key !== 'F2' || !tab.canRename) return
                        event.preventDefault()
                        event.stopPropagation()
                        beginEditing(tab)
                      },
                    },
                    tab.label || translate('terminal'),
                  ),
              React.createElement(
                'button',
                {
                  type: 'button',
                  style: panelBarStyles.tabClose,
                  'aria-label': translate('closeTerminalTab'),
                  title: translate('closeTerminalTab'),
                  onClick: () => controller.closeTab(snapshot.sessionId, tab.id),
                },
                '×',
              ),
            ),
          ),
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            style: panelBarStyles.action,
            'aria-label': translate('newTerminal'),
            title: translate('newTerminal'),
            onClick: () => controller.newTerminal(snapshot.sessionId),
          },
          '+',
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            style: { ...panelBarStyles.action, ...(splitActive ? panelBarStyles.actionActive : {}) },
            'aria-label': splitLabel,
            'aria-pressed': splitActive,
            title: splitLabel,
            onClick: () => controller.toggleSplit(snapshot.sessionId),
          },
          '◫',
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            style: panelBarStyles.action,
            'aria-label': translate('hidePanel'),
            title: translate('hidePanel'),
            onClick: () => controller.hidePanel(snapshot.sessionId),
          },
          React.createElement(
            'svg',
            {
              width: 16,
              height: 16,
              viewBox: '0 0 16 16',
              fill: 'none',
              'aria-hidden': 'true',
              focusable: 'false',
              style: { display: 'block' },
            },
            React.createElement('path', {
              d: 'M3.5 5.75 8 10.25 12.5 5.75',
              stroke: 'currentColor',
              strokeWidth: 1.6,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            }),
          ),
        ),
      )
    }

    const formStyles = {
      wrap: { display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--dsw-alias-label-primary)' },
      label: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' },
      select: {
        padding: '6px 8px',
        borderRadius: CONTROL_RADIUS,
        font: 'inherit',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
      },
      row: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
      button: {
        padding: '6px 12px',
        borderRadius: CONTROL_RADIUS,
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
      inject: [
        'locale',
        'shortcuts',
        'sidebarRight',
        'slots',
        'remote',
        'remote:terminal',
        'webTerminals',
        'std:timer',
      ],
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
        const lifetime = new AbortController()
        const prewarmer = createPrewarmer(ctx, sidebar, config, ctx.std.timer, lifetime.signal)
        const context = {
          ctx,
          sidebar,
          takePrewarmed: sessionId => prewarmer.take(sessionId),
          signal: lifetime.signal,
        }
        const controller = createPanelController(context)

        ctx.effect(() => {
          let unregister = ctx.locale.register(namespace, dictionaries)
          const ref = config && config.language
          const off =
            ref && typeof ref.subscribe === 'function'
              ? ref.subscribe(() => {
                  unregister()
                  unregister = ctx.locale.register(namespace, dictionaries)
                  controller.notify()
                })
              : undefined
          return () => {
            if (off) off()
            unregister()
          }
        }, 'terminal-toggle: copy')

        ctx.effect(() => controller.watch(), 'terminal-toggle: panels')

        ctx.effect(() => prewarmer.watch(), 'terminal-toggle: prewarm')

        ctx.effect(() => {
          const panelCommand = (id, label, aliases, binding, run) => ({
            id,
            label,
            aliases,
            defaults: desktopShortcutDefaults(binding),
            regions: ['page', 'editable', 'terminal'],
            modals: [],
            resolve: () => {
              const target = sidebar.commandTarget(null)
              if (target === undefined) return { status: 'blocked', reason: t('noSession') }
              return { status: 'handled', run: () => run(target) }
            },
          })
          const disposers = []
          const register = definition => {
            try {
              disposers.push(ctx.shortcuts.register(definition))
            } catch (error) {
              console.error('[terminal-toggle] shortcut registration failed', definition.id, error)
            }
          }
          // DSH owns Control+Backquote for its terminal and Primary+Backslash for
          // pane splitting. These Ctrl+Shift combinations avoid both, and
          // macOS Control+Shift+5 avoids the Command+Shift+5 screenshot key.
          register(
            panelCommand(
              commandId,
              () => t('command'),
              ['toggle terminal', 'terminal', 'shell'],
              { code: 'KeyJ', modifiers: ['primary'] },
              target => controller.toggle(target.sessionId, target),
            ),
          )
          register(
            panelCommand(
              newTerminalCommandId,
              () => t('newTerminalTab'),
              ['new terminal tab', 'new terminal', 'terminal tab', 'panel terminal'],
              { code: 'Backquote', modifiers: ['control', 'shift'] },
              target => controller.newTerminal(target.sessionId, target),
            ),
          )
          register(
            panelCommand(
              splitTerminalCommandId,
              () => t('toggleTerminalSplit'),
              ['toggle terminal split', 'split terminal', 'terminal split', 'toggle split view', 'panel split'],
              { code: 'Digit5', modifiers: ['control', 'shift'] },
              target => controller.toggleSplit(target.sessionId, target),
            ),
          )
          return () => {
            for (const dispose of disposers.reverse()) dispose()
          }
        }, 'terminal-toggle: shortcuts')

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

        ctx.effect(
          () =>
            ctx.slots.inject('shell.overlay', () =>
              ctx.slots.register(
                {
                  name: 'shell.overlay',
                  id: 'konata9-terminal-toggle.panel',
                  order: 100,
                  inject: () => ({ controller, translate: t }),
                },
                TerminalPanelBar,
              ),
            ),
          'terminal-toggle: panel bar',
        )

        // Registered last, so cordis disposes it first.
        ctx.effect(
          () => () => {
            lifetime.abort()
          },
          'terminal-toggle: lifetime',
        )
      },
    }
  },
})
