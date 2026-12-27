/**
 * Unit tests for the toggle logic. Loads client.js with a stubbed module loader,
 * then drives the registered command against a fake sidebarRight, a fake
 * terminal Remote, and a fake dockkit float DOM. No browser, no Harness packages.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const floatRegistry = new Map()
const foreignFloats = []
const animations = []
const focusCalls = []
const blurCalls = []
const storage = new Map()
const frames = []
let reduceMotion = false
let conversationAnchor = undefined
let sidebarMarkerPresent = true
let captured = null

globalThis.requestAnimationFrame = callback => {
  frames.push(callback)
  return frames.length
}
globalThis.cancelAnimationFrame = id => {
  if (frames[id - 1]) frames[id - 1] = () => {}
}
globalThis.window = {
  __ModuleLoader__: {
    load(reg) {
      captured = reg
    },
  },
  innerWidth: 1200,
  innerHeight: 800,
  matchMedia() {
    return { matches: reduceMotion }
  },
}
globalThis.localStorage = {
  getItem(key) {
    return storage.has(key) ? storage.get(key) : null
  },
  setItem(key, value) {
    storage.set(key, String(value))
  },
}
globalThis.document = {
  activeElement: null,
  documentElement: {},
  querySelector(selector) {
    if (selector.includes('data-sidebar-right-session') && !selector.includes('data-sidebar-right-tab')) {
      return sidebarMarkerPresent ? {} : null
    }
    if (selector.includes('data-conversation-content')) {
      if (!conversationAnchor) return null
      return {
        getBoundingClientRect: () => ({ left: conversationAnchor.left, width: conversationAnchor.width }),
        closest: sel => (sel === '[data-rightbar-col]' && conversationAnchor.inRightbar ? {} : null),
      }
    }
    const match = /\[data-sidebar-right-tab="([^"]*)"\]/.exec(selector)
    const sessionMatch = /\[data-sidebar-right-session="([^"]*)"\]/.exec(selector)
    const tabId = match && match[1]
    const local = tabId && floatRegistry.get(tabId)
    const candidates = [...foreignFloats.filter(entry => entry.tabId === tabId), ...(local ? [local] : [])]
    const entry = candidates.find(candidate => !sessionMatch || (candidate.sessionId ?? 's1') === sessionMatch[1])
    if (!entry) return null
    return {
      closest(sel) {
        return sel === '[data-dockkit-float]' ? entry.element : null
      },
    }
  },
}

let hookStates = []
let hookCursor = 0
let pendingEffects = []
let pageComponent = null
let pagePropsCurrent = null
let pageTree = null

/** Render the mounted page component and run the effects it scheduled. */
function renderPage() {
  hookCursor = 0
  pendingEffects = []
  pageTree = pageComponent(pagePropsCurrent)
  hookCursor = 0
  for (const setup of pendingEffects.splice(0)) setup()
}

function rerender() {
  if (pageComponent === null) return
  renderPage()
}

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState(initial) {
    const index = hookCursor++
    if (!Object.hasOwn(hookStates, index)) hookStates[index] = initial
    const set = next => {
      const value = typeof next === 'function' ? next(hookStates[index]) : next
      if (Object.is(hookStates[index], value)) return
      hookStates[index] = value
      rerender()
    }
    return [hookStates[index], set]
  },
  useEffect(setup, deps) {
    const index = hookCursor++
    const previous = hookStates[index]
    const changed =
      previous === undefined ||
      deps === undefined ||
      deps.length !== previous.length ||
      deps.some((value, i) => !Object.is(value, previous[i]))
    if (!changed) return
    hookStates[index] = deps
    pendingEffects.push(setup)
  },
  useRef(initial) {
    const index = hookCursor++
    if (!Object.hasOwn(hookStates, index)) hookStates[index] = { current: initial }
    return hookStates[index]
  },
}

await import(pathToFileURL(path.resolve(import.meta.dirname, '../client.js')).href)
assert.ok(captured, 'client.js registered a module factory')
const plugin = captured.factory(name => {
  assert.equal(name, 'react')
  return fakeReact
})
assert.deepEqual(plugin.inject, [
  'locale',
  'shortcuts',
  'sidebarRight',
  'slots',
  'remote',
  'remote:terminal',
  'webTerminals',
  'std:timer',
])

function makeFloatElement(paneId) {
  const attributes = new Map()
  const header = { style: {} }
  const resize = { style: {} }
  return {
    style: {},
    inert: false,
    header,
    resize,
    setAttribute(name, value) {
      attributes.set(name, value)
    },
    removeAttribute(name) {
      attributes.delete(name)
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null
    },
    contains(node) {
      return !!node && node.paneId === paneId
    },
    querySelector(selector) {
      if (selector === '.xterm textarea')
        return {
          focus() {
            focusCalls.push(paneId)
          },
        }
      if (selector === 'header') return header
      if (selector === '[data-dockkit-float-resize]') return resize
      return null
    },
    animate(keyframes, options) {
      const animation = {
        paneId,
        keyframes,
        options,
        cancelled: false,
        finished: Promise.resolve(),
        cancel() {
          this.cancelled = true
        },
      }
      animations.push(animation)
      return animation
    },
  }
}

function flush() {
  return new Promise(resolve => setImmediate(resolve))
}

/** Give a floated tab a fresh pane element, as a re-render or a drag would. */
function movePanel(tabId) {
  const entry = floatRegistry.get(tabId)
  entry.element = makeFloatElement(entry.paneId)
  return entry
}

/** Add a floating pane whose Session view is still mounted in the background. */
function addBackgroundFloat(tabId, sessionId) {
  const paneId = `float-${sessionId}-${tabId}`
  const entry = { sessionId, tabId, paneId, element: makeFloatElement(paneId) }
  foreignFloats.push(entry)
  return entry
}

function buildEnv(opts = {}) {
  floatRegistry.clear()
  foreignFloats.length = 0
  animations.length = 0
  focusCalls.length = 0
  blurCalls.length = 0
  frames.length = 0
  storage.clear()
  if (opts.panels) storage.set('dsh.terminal-toggle.panels.v1', JSON.stringify(opts.panels))
  globalThis.document.activeElement = null
  reduceMotion = !!opts.reduceMotion
  sidebarMarkerPresent = opts.marker !== false
  conversationAnchor =
    opts.column === undefined
      ? undefined
      : { left: opts.column.left, width: opts.column.width, inRightbar: !!opts.column.inRightbar }
  const tabs = (opts.tabs || []).map(tab => ({ ...tab, contentId: tab.contentId ?? `c-${tab.id}` }))
  const hostTerminals = []
  const bindCalls = []
  const bindings = new Map()
  const exitedIds = new Set(opts.exited || [])
  const goneIds = new Set(opts.gone || [])
  for (const [tabId, terminalId] of Object.entries(opts.bindings || {})) {
    bindings.set(`c-${tabId}`, terminalId)
    // A restarted Host keeps no process: the binding survives, the terminal does not.
    if (goneIds.has(terminalId)) continue
    hostTerminals.push({
      id: terminalId,
      title: 'zsh',
      cwd: '/w',
      cols: 80,
      rows: 24,
      state: 'running',
      exitCode: null,
      origin: 'user',
      control: 'user',
      shell: { path: '/bin/zsh', name: 'zsh', args: ['-i'] },
    })
  }
  const remoteCalls = { environment: 0, create: [], close: [], rename: [] }
  let renameFails = !!opts.renameFails
  const timers = []
  const state = {
    expanded: opts.expanded ?? false,
    activeId: opts.activeId ?? null,
    counter: tabs.length,
    calls: [],
    mounted: opts.mounted === undefined ? 's1' : opts.mounted,
    createOk: opts.createOk ?? true,
    noSession: !!opts.noSession,
  }
  let prewarmValue = opts.prewarm ?? false
  let languageValue = opts.language ?? 'auto'
  const dshLocale = opts.dshLocale ?? 'zh'
  let localeRevision = 0
  let localeRegisterCalls = 0
  const prewarmListeners = new Set()
  const languageListeners = new Set()
  const mountedListeners = new Set()
  const openTabsListeners = new Set()
  const terminalInfoListeners = new Set()
  const notify = set => {
    for (const fn of set) fn()
  }
  const notifyOpenTabs = () => notify(openTabsListeners)
  const emitTerminalInfos = () => {
    const list = hostTerminals.map(info => ({ ...info, shell: { ...info.shell } }))
    for (const listener of terminalInfoListeners) listener(list)
  }

  const sidebar = {
    tabsIn: () => tabs,
    active: () => tabs.find(tab => tab.id === state.activeId),
    isExpanded: () => state.expanded,
    toggleExpanded() {
      state.expanded = !state.expanded
      state.calls.push('toggleExpanded')
    },
    openTab(kind, options = {}) {
      state.counter += 1
      const id = `tab${state.counter}`
      const tab = { id, kind, contentId: `c-${id}`, params: options.params, options }
      tabs.push(tab)
      state.activeId = tab.id
      state.expanded = true
      state.calls.push(`openTab:${tab.id}`)
      notifyOpenTabs()
      return tab
    },
    openTabFromTarget(kind) {
      state.counter += 1
      const id = `tab${state.counter}`
      const tab = { id, kind, contentId: `c-${id}` }
      tabs.push(tab)
      state.activeId = tab.id
      state.expanded = true
      state.calls.push(`openTabFromTarget:${tab.id}`)
      notifyOpenTabs()
      return tab
    },
    float(tabId, rect) {
      floatRegistry.set(tabId, {
        sessionId: 's1',
        paneId: `float-${tabId}`,
        rect,
        element: makeFloatElement(`float-${tabId}`),
      })
      state.calls.push(`float:${tabId}`)
    },
    close(tabId) {
      const index = tabs.findIndex(tab => tab.id === tabId)
      if (index < 0) return
      tabs.splice(index, 1)
      floatRegistry.delete(tabId)
      state.calls.push(`close:${tabId}`)
      notifyOpenTabs()
    },
    commandTarget: () => {
      if (state.noSession) return undefined
      const tabId = state.activeId
      const floated = floatRegistry.get(tabId)
      return {
        sessionId: 's1',
        paneId: floated ? floated.paneId : 'dock1',
        host: floated ? 'float' : 'dock',
        tabId,
        occurrence: {},
        navigationRevision: 0,
      }
    },
    isTargetCurrent: () => true,
    mounted: {
      getSnapshot: () => state.mounted,
      subscribe(fn) {
        mountedListeners.add(fn)
        return () => mountedListeners.delete(fn)
      },
    },
    openTabs: {
      getSnapshot: () =>
        tabs.map(tab => ({ sessionId: 's1', tabId: tab.id, kind: tab.kind, contentId: `c-${tab.id}` })),
      subscribe(fn) {
        openTabsListeners.add(fn)
        return () => openTabsListeners.delete(fn)
      },
    },
  }
  const remote = {
    terminal: {
      async environment() {
        remoteCalls.environment += 1
        return {
          ok: true,
          value: { cwd: '/w', maxInputBytes: 1e6, maxBufferedBytes: 1e6, maxCols: 500, maxRows: 200, scrollback: 1000 },
        }
      },
      async create(sessionId, request) {
        remoteCalls.create.push({ ...request })
        if (!state.createOk) return { ok: false, error: { message: 'create failed' } }
        const info = {
          id: request.id,
          title: 'zsh',
          cwd: '/w',
          cols: request.cols,
          rows: request.rows,
          state: 'running',
          exitCode: null,
          origin: 'user',
          control: 'user',
          shell: { path: '/bin/zsh', name: 'zsh', args: ['-i'] },
        }
        hostTerminals.push(info)
        emitTerminalInfos()
        return { ok: true, value: info }
      },
      async close(sessionId, id) {
        remoteCalls.close.push(id)
        const index = hostTerminals.findIndex(info => info.id === id)
        if (index >= 0) hostTerminals.splice(index, 1)
        emitTerminalInfos()
        return { ok: true, value: undefined }
      },
      async rename(sessionId, id, title) {
        remoteCalls.rename.push({ sessionId, id, title })
        const info = hostTerminals.find(candidate => candidate.id === id)
        if (renameFails || !info) return { ok: false, error: { message: 'rename failed' } }
        info.title = title
        emitTerminalInfos()
        return { ok: true, value: undefined }
      },
      async list() {
        if (opts.listFails) return { ok: false, error: { message: 'list failed' } }
        return {
          ok: true,
          value: hostTerminals.map(info =>
            exitedIds.has(info.id) ? { ...info, state: 'exited', exitCode: 0 } : { ...info },
          ),
        }
      },
    },
  }
  const webTerminals = {
    view(sessionId, key, contentId, terminalId, shellPath) {
      const mapKey = `${sessionId}\\n${key}`
      let view = terminalViews.get(mapKey)
      if (view === undefined) {
        let snapshot = { render: undefined }
        const listeners = new Set()
        view = {
          key,
          terminalId,
          contentId,
          shellPath,
          state: {
            getSnapshot: () => snapshot,
            subscribe(listener) {
              listeners.add(listener)
              return () => listeners.delete(listener)
            },
            set(next) {
              snapshot = next
              for (const listener of [...listeners]) listener()
            },
          },
        }
        terminalViews.set(mapKey, view)
      }
      return view
    },
    async recover() {
      return hostTerminals.map(info => ({ ...info }))
    },
    bind(sessionId, contentId, id) {
      bindCalls.push({ sessionId, contentId, id })
      bindings.set(contentId, id)
    },
    boundTerminal(sessionId, contentId) {
      return bindings.get(contentId)
    },
    watch(sessionId, listener) {
      terminalInfoListeners.add(listener)
      emitTerminalInfos()
      return () => terminalInfoListeners.delete(listener)
    },
  }
  if (opts.noTerminalWatch) delete webTerminals.watch
  const terminalViews = new Map()
  const emitTerminalRender = (tabId, frame) => {
    const view = terminalViews.get(`s1\\n${tabId}`)
    assert.ok(view, `tab ${tabId} has a terminal view`)
    const current = view.state.getSnapshot()
    const revision = (current.revision ?? 0) + 1
    view.state.set({ ...current, revision, render: { revision, frame } })
  }
  const config = {
    prewarm: {
      get: () => prewarmValue,
      subscribe(fn) {
        prewarmListeners.add(fn)
        return () => prewarmListeners.delete(fn)
      },
    },
    language: {
      get: () => languageValue,
      subscribe(fn) {
        languageListeners.add(fn)
        return () => languageListeners.delete(fn)
      },
    },
  }
  let command = null
  const commands = new Map()
  let configPage = null
  let panelBar = null
  let dictionaries = undefined
  const localeListeners = new Set()
  const cleanups = []
  const ctx = {
    sidebarRight: sidebar,
    remote,
    webTerminals,
    get: name => (name === 'theme' ? { getTheme: () => ({ fontSizes: { terminal: 13 } }) } : undefined),
    std: {
      timer: {
        timeout(fn, delay) {
          const entry = { fn, delay, cancelled: false }
          timers.push(entry)
          return () => {
            entry.cancelled = true
          }
        },
      },
    },
    locale: {
      getSnapshot: () => ({ active: dshLocale, revision: localeRevision, locales: [] }),
      register: (_namespace, dicts) => {
        dictionaries = dicts
        localeRegisterCalls += 1
        localeRevision += 1
        notify(localeListeners)
        return () => {}
      },
      subscribe(fn) {
        localeListeners.add(fn)
        return () => localeListeners.delete(fn)
      },
    },
    shortcuts: {
      register(cmd) {
        commands.set(cmd.id, cmd)
        if (cmd.id === 'konata9.terminal.toggle') command = cmd
        return () => {
          if (commands.get(cmd.id) === cmd) commands.delete(cmd.id)
        }
      },
    },
    slots: {
      inject: (key, cb) => {
        cb()
        return () => {}
      },
      register(options, component) {
        if (options.name === 'plugins.row.config') configPage = { options, component }
        if (options.name === 'shell.overlay') panelBar = { options, component }
        return () => {}
      },
    },
    effect(setup) {
      const cleanup = setup()
      cleanups.push(cleanup)
      return cleanup
    },
  }
  plugin.apply(ctx, config)
  return {
    command,
    commands,
    sidebar,
    state,
    tabs,
    cleanups,
    dictionaries,
    remote,
    remoteCalls,
    hostTerminals,
    bindCalls,
    timers,
    frames,
    terminalViews,
    emitTerminalRender,
    emitTerminalOutput(tabId, data) {
      emitTerminalRender(tabId, { type: 'output', data })
    },
    emitTerminalSnapshot(tabId) {
      emitTerminalRender(tabId, { type: 'snapshot', sequence: 0, screen: '', writable: true })
    },
    listeners: {
      prewarm: prewarmListeners,
      language: languageListeners,
      mounted: mountedListeners,
      openTabs: openTabsListeners,
      terminalInfo: terminalInfoListeners,
    },
    configPage,
    panelBar,
    setPrewarm(next) {
      prewarmValue = next
      notify(prewarmListeners)
    },
    setLanguage(next) {
      languageValue = next
      notify(languageListeners)
    },
    localeRegisterCalls: () => localeRegisterCalls,
    setMounted(next) {
      state.mounted = next
      notify(mountedListeners)
    },
    setMarker(next) {
      sidebarMarkerPresent = next
    },
    setTerminalInfo(id, patch) {
      const info = hostTerminals.find(candidate => candidate.id === id)
      if (info) Object.assign(info, patch)
      emitTerminalInfos()
    },
    setRenameFails(next) {
      renameFails = next
    },
    notifyOpenTabs,
    async run(id = 'konata9.terminal.toggle') {
      const resolution = commands.get(id).resolve()
      if (resolution.status !== 'handled') return resolution
      await resolution.run()
      return resolution
    },
    fireTimer(index = timers.length - 1) {
      timers[index].fn()
    },
    /** Run every effect disposer in cordis order (the most recent effect first). */
    dispose() {
      for (const cleanup of [...cleanups].reverse()) if (typeof cleanup === 'function') cleanup()
    },
  }
}

test('command identity and desktop-only defaults', () => {
  const env = buildEnv()
  assert.equal(env.command.id, 'konata9.terminal.toggle')
  assert.deepEqual(env.command.defaults['desktop:macos'], { code: 'KeyJ', modifiers: ['primary'] })
  assert.deepEqual(env.command.defaults['desktop:windows'], { code: 'KeyJ', modifiers: ['primary'] })
  assert.deepEqual(env.command.defaults['desktop:linux'], { code: 'KeyJ', modifiers: ['primary'] })
  assert.equal(env.command.defaults['web:macos'], undefined)
  assert.deepEqual(env.command.regions, ['page', 'editable', 'terminal'])
})

test('no session blocks the command', () => {
  const env = buildEnv({ noSession: true })
  for (const id of ['konata9.terminal.toggle', 'konata9.terminal.new', 'konata9.terminal.split']) {
    const resolution = env.commands.get(id).resolve()
    assert.equal(resolution.status, 'blocked', `${id} is blocked without a session`)
  }
})

test('new-terminal and split shortcuts use distinct desktop defaults', () => {
  const env = buildEnv({ language: 'en' })
  const newTerminal = env.commands.get('konata9.terminal.new')
  const splitTerminal = env.commands.get('konata9.terminal.split')
  assert.ok(newTerminal && splitTerminal)
  for (const profile of ['desktop:macos', 'desktop:windows', 'desktop:linux']) {
    assert.deepEqual(newTerminal.defaults[profile], { code: 'Backquote', modifiers: ['control', 'shift'] })
    assert.deepEqual(splitTerminal.defaults[profile], { code: 'Digit5', modifiers: ['control', 'shift'] })
  }
  for (const command of env.commands.values()) {
    assert.equal(command.defaults['web:macos'], undefined)
    assert.equal(command.defaults['web:windows'], undefined)
    assert.deepEqual(command.regions, ['page', 'editable', 'terminal'])
    assert.deepEqual(command.modals, [])
  }
  assert.equal(newTerminal.label(), 'New terminal tab')
  assert.equal(splitTerminal.label(), 'Toggle terminal split')
  assert.ok(newTerminal.aliases.includes('new terminal'))
  assert.ok(splitTerminal.aliases.includes('split terminal'))
})

test('bottom: no terminal creates at the panel grid, floats it, and restores the collapsed sidebar', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  await env.run()
  assert.equal(env.tabs.length, 1)
  const tabId = env.tabs[0].id
  assert.ok(floatRegistry.has(tabId), 'terminal floated')
  const rect = floatRegistry.get(tabId).rect
  assert.equal(rect.width, 1200)
  assert.equal(rect.x, 0)
  assert.ok(rect.height >= 160)
  assert.equal(rect.y, 800 - rect.height)
  assert.equal(env.state.expanded, false, 'sidebar restored to collapsed')
  const created = env.remoteCalls.create[0]
  assert.ok(created.rows * 13 * 1.5 <= rect.height - 49, 'created grid fits the panel height')
  assert.ok(created.cols * 13 * 0.75 <= rect.width - 15, 'created grid fits the panel width')
  assert.ok(!env.state.calls.some(call => call.startsWith('openTabFromTarget')))
  assert.equal(env.remoteCalls.environment, 1, 'one environment probe for the new terminal')
})

test('bottom: a new terminal opens, collapses and floats in one turn', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  const openTab = env.sidebar.openTab
  let floatedInSameTurn = false
  env.sidebar.openTab = (kind, options) => {
    const tab = openTab(kind, options)
    queueMicrotask(() => {
      floatedInSameTurn = floatRegistry.has(tab.id)
    })
    return tab
  }
  await env.run()
  await flush()
  assert.equal(floatedInSameTurn, true, 'the panel floats before the next microtask')
  const calls = env.state.calls
  const opened = calls.findIndex(call => call.startsWith('openTab:'))
  const collapsed = calls.indexOf('toggleExpanded')
  const floated = calls.findIndex(call => call.startsWith('float:'))
  assert.ok(opened >= 0 && collapsed > opened && floated > collapsed, 'collapse happens before float')
})

test('bottom: opening a terminal keeps an already-expanded sidebar open', async () => {
  const env = buildEnv({ tabs: [], expanded: true })
  await env.run()
  assert.ok(floatRegistry.has(env.tabs[0].id))
  assert.equal(env.state.expanded, true)
  assert.ok(!env.state.calls.includes('toggleExpanded'))
})

test('bottom: docked terminal floats to the bottom', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run()
  assert.ok(floatRegistry.has('t1'))
  assert.equal(env.state.expanded, false)
})

test('bottom: floated terminal slides down and stays concealed in place', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: true })
  await env.run() // float the docked terminal; the expanded right column stays as it was
  assert.ok(floatRegistry.has('t1'))
  const entry = movePanel('t1')
  animations.length = 0
  globalThis.document.activeElement = {
    paneId: entry.paneId,
    blur() {
      blurCalls.push('blurred')
    },
  }
  await env.run() // hide
  assert.equal(animations.length, 1, 'one slide-out animation')
  assert.equal(animations[0].keyframes[1].transform, 'translateY(280px)')
  assert.ok(animations[0].cancelled, 'animation released once concealed')
  assert.ok(floatRegistry.has('t1'), 'still floated: nothing moved to the right sidebar')
  assert.ok(!env.state.calls.some(call => call.startsWith('dock:')), 'right sidebar untouched')
  assert.equal(env.state.expanded, true, 'right column expansion unchanged')
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, 'hidden')
  assert.equal(element.getAttribute('aria-hidden'), 'true')
  assert.equal(element.inert, true)
  assert.deepEqual(blurCalls, ['blurred'], 'focus left the hidden panel')
  assert.equal(savedPanel().open, false)
})

test('bottom: a concealed panel slides back up and regains focus', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run() // float
  await env.run() // conceal
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden')
  animations.length = 0
  focusCalls.length = 0
  await env.run() // reveal in place
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, '')
  assert.equal(element.style.transform, '')
  assert.equal(element.getAttribute('aria-hidden'), null)
  assert.equal(element.inert, false)
  assert.equal(animations.length, 1, 'one slide-in animation')
  assert.equal(animations[0].keyframes[0].transform, 'translateY(280px)')
  assert.deepEqual(focusCalls, ['float-t1'])
  assert.equal(savedPanel().open, true)
})

test('animation: the tab bar slides in and out with the terminal pane', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], bindings: { t1: 'term-1' } })
  await env.run()
  const controller = barController(env)
  const paneOpen = animations.find(animation => animation.paneId !== 'bar')
  assert.ok(paneOpen, 'the terminal pane animates on open')
  const bar = makeFloatElement('bar')
  controller.attachBar(bar)
  const barOpen = animations.find(animation => animation.paneId === 'bar')
  assert.ok(barOpen, 'mounted bar receives the reveal animation')
  assert.equal(barOpen.keyframes[0].transform, paneOpen.keyframes[0].transform)
  assert.equal(barOpen.keyframes[1].transform, paneOpen.keyframes[1].transform)
  assert.deepEqual(barOpen.options, paneOpen.options)

  animations.length = 0
  await env.run()
  const paneClose = animations.find(animation => animation.paneId !== 'bar')
  const barClose = animations.find(animation => animation.paneId === 'bar')
  assert.ok(paneClose && barClose, 'the bar and pane animate out together')
  assert.equal(barClose.keyframes[1].transform, paneClose.keyframes[1].transform)
  assert.deepEqual(barClose.options, paneClose.options)
  assert.equal(barClose.cancelled, false, 'the bar animation survives until the bar unmounts')
  controller.attachBar(null)
})

test('bottom: reduced motion conceals without animation', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, reduceMotion: true })
  await env.run()
  animations.length = 0
  await env.run()
  assert.equal(animations.length, 0)
  assert.ok(floatRegistry.has('t1'))
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden')
})

test('bottom: the panel spans the conversation column, leaving both menus uncovered', async () => {
  const env = buildEnv({ tabs: [], expanded: false, column: { left: 260, width: 640 } })
  await env.run()
  const rect = floatRegistry.get(env.tabs[0].id).rect
  assert.equal(rect.x, 260)
  assert.equal(rect.width, 640)
  const created = env.remoteCalls.create[0]
  assert.ok(created.cols * 13 * 0.75 <= 640 - 15, 'the created grid fits the column width')
})

test('bottom: a conversation inside the right column is not the anchor', async () => {
  const env = buildEnv({ tabs: [], expanded: false, column: { left: 700, width: 400, inRightbar: true } })
  await env.run()
  const rect = floatRegistry.get(env.tabs[0].id).rect
  assert.equal(rect.x, 0, 'falls back to the viewport')
  assert.equal(rect.width, 1200)
})

test('bottom: opening a concealed panel re-applies the current column width', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, column: { left: 260, width: 640 } })
  await env.run() // float
  await env.run() // conceal
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, 'hidden')
  conversationAnchor = { left: 300, width: 500, inRightbar: false } // a menu opened while hidden
  await env.run() // open
  assert.equal(element.style.left, '300px')
  assert.equal(element.style.width, '500px')
})

test('bottom: managed panes hide the native header and resize grip', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run() // float
  for (const frame of env.frames.splice(0)) frame()
  const first = floatRegistry.get('t1').element
  assert.equal(first.header.style.display, 'none', 'the native title bar is replaced by the tab strip')
  assert.equal(first.resize.style.display, 'none', 'the corner resize grip is not offered')
  await env.run() // conceal
  await env.run() // open
  const reopened = floatRegistry.get('t1').element
  assert.equal(reopened.header.style.display, 'none', 'the chrome stays hidden when the panel reopens')
  assert.equal(reopened.resize.style.display, 'none')
})

test('prewarm creates the terminal at the conversation column width', async () => {
  const env = buildEnv({ tabs: [], prewarm: true, mounted: 's1', column: { left: 260, width: 640 } })
  env.fireTimer()
  await flush()
  const created = env.remoteCalls.create[0]
  assert.ok(created.cols * 13 * 0.75 <= 640 - 15, 'the prewarmed grid fits the column width')
})

test('bottom: an exited terminal is not reused; a new one is opened', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    expanded: false,
    bindings: { t1: 'term-old' },
    exited: ['term-old'],
  })
  await env.run()
  assert.equal(env.remoteCalls.create.length, 1, 'a new terminal was created')
  assert.equal(env.tabs.length, 2, 'the exited tab stays open beside the new one')
  const created = env.tabs.find(tab => tab.kind === 'terminal' && tab.id !== 't1')
  assert.ok(created, 'a new terminal tab exists')
  assert.ok(floatRegistry.has(created.id), 'the new terminal is floated')
  assert.ok(!floatRegistry.has('t1'), 'the exited panel was not floated')
})

test('bottom: a running terminal is still reused', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, bindings: { t1: 'term-live' } })
  await env.run()
  assert.equal(env.remoteCalls.create.length, 0, 'no terminal was created')
  assert.ok(floatRegistry.has('t1'))
})

test('bottom: a dead remembered terminal falls back to a live one', async () => {
  const env = buildEnv({
    tabs: [
      { id: 't1', kind: 'terminal' },
      { id: 't2', kind: 'terminal' },
    ],
    expanded: true,
    activeId: 't1',
    bindings: { t1: 'term-dead', t2: 'term-live' },
    exited: ['term-dead'],
  })
  await env.run() // t1 is dead, so t2 is floated instead of creating one
  assert.equal(env.remoteCalls.create.length, 0)
  assert.ok(floatRegistry.has('t2'))
  assert.ok(!floatRegistry.has('t1'))
})

test('bottom: an unreadable terminal list keeps the existing tab', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    expanded: false,
    bindings: { t1: 'term-live' },
    listFails: true,
  })
  await env.run()
  assert.equal(env.remoteCalls.create.length, 0, 'an unknown state never strands a live terminal')
  assert.ok(floatRegistry.has('t1'))
})

test('create failure falls back to the built-in flow', async () => {
  const env = buildEnv({ tabs: [], expanded: false, createOk: false })
  await env.run()
  assert.ok(env.state.calls.some(call => call.startsWith('openTabFromTarget')))
  assert.equal(env.tabs.length, 1)
  assert.ok(floatRegistry.has(env.tabs[0].id), 'fallback tab floated')
})

test('prewarm creates a terminal in the background and the toggle adopts it', async () => {
  const env = buildEnv({ tabs: [], expanded: false, prewarm: true, mounted: 's1' })
  assert.equal(env.timers.length, 1, 'idle prewarm scheduled')
  assert.equal(env.timers[0].delay, 800)
  env.fireTimer()
  await flush()
  assert.equal(env.remoteCalls.create.length, 1)
  const created = env.remoteCalls.create[0]
  assert.ok(created.rows * 13 * 1.5 <= 800 * 0.35 - 50, 'prewarmed grid fits the bottom panel height')
  assert.ok(created.cols * 13 * 0.75 <= 1200 - 16, 'prewarmed grid fits the bottom panel width')
  const prewarmedId = env.remoteCalls.create[0].id
  assert.ok(env.hostTerminals.some(info => info.id === prewarmedId))
  await env.run()
  assert.equal(env.remoteCalls.create.length, 1, 'toggle reuses the prewarmed terminal')
  assert.equal(env.tabs.length, 1)
  assert.deepEqual(env.tabs[0].options.params, { terminalId: prewarmedId })
  assert.ok(floatRegistry.has(env.tabs[0].id))
})

test('prewarm closes its unused terminal when the session leaves the screen', async () => {
  const env = buildEnv({ tabs: [], prewarm: true, mounted: 's1' })
  env.fireTimer()
  await flush()
  assert.equal(env.hostTerminals.length, 1)
  env.setMounted('s2')
  await flush()
  assert.equal(env.hostTerminals.length, 0, 'unused prewarm closed')
  assert.equal(env.remoteCalls.close.length, 1)
})

test('prewarm closes when disabled or when a terminal tab appears', async () => {
  const env = buildEnv({ tabs: [], prewarm: true, mounted: 's1' })
  env.fireTimer()
  await flush()
  assert.equal(env.hostTerminals.length, 1)
  env.setPrewarm(false)
  await flush()
  assert.equal(env.hostTerminals.length, 0)

  const env2 = buildEnv({ tabs: [], prewarm: true, mounted: 's1' })
  env2.fireTimer()
  await flush()
  assert.equal(env2.hostTerminals.length, 1)
  env2.tabs.push({ id: 'u1', kind: 'terminal' })
  env2.notifyOpenTabs()
  await flush()
  assert.equal(env2.hostTerminals.length, 0)
})

test('prewarm: a toggle adopts a terminal whose create is still in flight', async () => {
  const env = buildEnv({ tabs: [], prewarm: true, mounted: 's1' })
  env.fireTimer()
  await env.run() // the toggle lands before the prewarm create settles
  await flush()
  assert.equal(env.remoteCalls.create.length, 1, 'no second terminal is created')
  assert.equal(env.remoteCalls.close.length, 0, 'the prewarmed terminal is kept')
  assert.equal(env.hostTerminals.length, 1)
  assert.equal(env.tabs.length, 1)
  assert.deepEqual(env.tabs[0].options.params, { terminalId: env.remoteCalls.create[0].id })
})

test('the opened terminal tab is bound to its terminal and floated at the bottom', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  await env.run()
  assert.equal(env.bindCalls.length, 1)
  assert.deepEqual(env.bindCalls[0], {
    sessionId: 's1',
    contentId: env.tabs[0].contentId,
    id: env.remoteCalls.create[0].id,
  })
  assert.ok(floatRegistry.has(env.tabs[0].id), 'the created terminal is floated at the bottom')
})

test('dispose releases every layout subscription', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }] })
  await env.run()
  assert.ok(env.listeners.mounted.size > 0)
  assert.ok(env.listeners.openTabs.size > 0)
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  assert.equal(env.listeners.mounted.size, 0)
  assert.equal(env.listeners.openTabs.size, 0)
})

test('dispose reveals managed panels and restores their native chrome', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }] })
  await env.run()
  await env.run() // conceal
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, 'hidden')
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  assert.equal(element.style.visibility, '')
  assert.equal(element.style.left, '')
  assert.equal(element.style.top, '')
  assert.equal(element.header.style.display, '')
  assert.equal(element.resize.style.display, '')
})

test('language: auto follows the DSH active locale', () => {
  assert.equal(buildEnv({ dshLocale: 'zh' }).command.label(), '切换终端')
  assert.equal(buildEnv({ dshLocale: 'en' }).command.label(), 'Toggle terminal')
})

test('language: a manual override wins over the DSH locale', () => {
  assert.equal(buildEnv({ language: 'en', dshLocale: 'zh' }).command.label(), 'Toggle terminal')
  assert.equal(buildEnv({ language: 'zh', dshLocale: 'en' }).command.label(), '切换终端')
})

test('language: an unsupported DSH locale falls back to English', () => {
  assert.equal(buildEnv({ dshLocale: 'ja' }).command.label(), 'Toggle terminal')
})

test('language: changing the preference re-registers dictionaries and updates the label', () => {
  const env = buildEnv({ dshLocale: 'zh' })
  assert.equal(env.localeRegisterCalls(), 1)
  assert.equal(env.command.label(), '切换终端')
  assert.equal(env.commands.get('konata9.terminal.new').label(), '新建终端标签')
  assert.equal(env.commands.get('konata9.terminal.split').label(), '切换终端分屏')
  env.setLanguage('en')
  assert.equal(env.localeRegisterCalls(), 2, 're-registered to refresh locale-bound outlets')
  assert.equal(env.command.label(), 'Toggle terminal')
  assert.equal(env.commands.get('konata9.terminal.new').label(), 'New terminal tab')
  assert.equal(env.commands.get('konata9.terminal.split').label(), 'Toggle terminal split')
  env.setLanguage('auto')
  assert.equal(env.command.label(), '切换终端')
  assert.equal(env.commands.get('konata9.terminal.new').label(), '新建终端标签')
  assert.equal(env.commands.get('konata9.terminal.split').label(), '切换终端分屏')
})

function findAll(node, type) {
  const found = []
  const walk = candidate => {
    if (!candidate || typeof candidate !== 'object') return
    if (typeof candidate.type === 'function') {
      walk(candidate.type(candidate.props))
      return
    }
    if (candidate.type === type) found.push(candidate)
    for (const child of candidate.children || []) walk(child)
  }
  walk(node)
  return found
}

function pageProps(env, over = {}) {
  return {
    view: 'page',
    form: { state: { status: 'ready', writable: true, revision: 0, value: {} }, mutate: async () => true },
    translate: env.configPage.options.inject().translate,
    useLocale: () => 0,
    ...over,
  }
}

/** Render ConfigPage with working hooks; later setState calls rerender it. */
function mountPage(env, over = {}) {
  pageComponent = env.configPage.component
  pagePropsCurrent = pageProps(env, over)
  hookStates = []
  renderPage()
  return pageTree
}

/** Render the terminal tab bar with the controller its inject face exposes. */
function mountBar(env) {
  const face = env.panelBar.options.inject()
  pageComponent = env.panelBar.component
  pagePropsCurrent = { controller: face.controller, translate: face.translate }
  hookStates = []
  renderPage()
  return pageTree
}

function barController(env) {
  return env.panelBar.options.inject().controller
}

function barButton(label) {
  return findAll(pageTree, 'button').find(button => button.props && button.props['aria-label'] === label)
}

function tabButtons() {
  return findAll(pageTree, 'button').filter(button => button.props && button.props.role === 'tab')
}

function tabLabels() {
  return tabButtons().map(button => button.children[0])
}

function renameInput() {
  return findAll(pageTree, 'input').find(input => input.props && input.props['aria-label'] === 'Rename terminal')
}

/** Finish an inline rename the way the input's keyboard handler does. */
function keyRename(input, key) {
  input.props.onKeyDown({
    key,
    nativeEvent: { isComposing: false },
    stopPropagation() {},
    currentTarget: {
      blur() {
        input.props.onBlur()
      },
    },
  })
}

function closeTabButtons(env) {
  const label = env.panelBar.options.inject().translate('closeTerminalTab')
  return findAll(pageTree, 'button').filter(button => button.props && button.props['aria-label'] === label)
}

function statusText() {
  const status = findAll(pageTree, 'span').find(node => node.props && node.props.role === 'status')
  return status ? status.children[0] : undefined
}

/** The panel record the plugin saved for session s1. */
function savedPanel() {
  return JSON.parse(storage.get('dsh.terminal-toggle.panels.v1')).s1
}

/** Open the panel through the toggle command and render its bar. */
async function openBar(env) {
  await env.run()
  mountBar(env)
}

/** Click a bar control by its accessible label and let its action settle. */
async function clickBar(label) {
  const button = barButton(label)
  assert.ok(button, `the bar has a "${label}" control`)
  await button.props.onClick()
  await flush()
}

/** A rendered bar with two terminals shown side by side. */
async function openSplitBar(env) {
  await openBar(env)
  await clickBar('New terminal')
  await clickBar('Split terminal')
}

test('config page: declares its key, namespace and an override-aware translator', () => {
  const env = buildEnv({ language: 'en', dshLocale: 'zh' })
  const { options } = env.configPage
  assert.equal(options.name, 'plugins.row.config')
  assert.equal(options.key, '@konata9/dsh-terminal-toggle#terminal-toggle')
  assert.equal(options.locale, 'konata9TerminalToggle')
  assert.equal(options.inject().translate('save'), 'Save', 'manual override reaches the page')
  assert.equal(options.inject().translate('save', undefined), 'Save')
})

test('config page: the language row offers follow-DSH, Chinese and English', () => {
  const env = buildEnv()
  mountPage(env)
  const selects = findAll(pageTree, 'select')
  assert.equal(selects.length, 1, 'language is the only select')
  assert.equal(selects[0].props.value, 'auto')
  assert.deepEqual(
    selects[0].children.map(option => option.props.value),
    ['auto', 'zh', 'en'],
  )
})

test('config page: a missing form reports unavailable instead of loading forever', () => {
  const env = buildEnv({ dshLocale: 'en' })
  mountPage(env, { form: undefined })
  assert.equal(pageTree.type, 'p')
  assert.equal(pageTree.children[0], 'Configuration is not available in this profile.')
})

test('config page: save sends only the changed field with the revision it read', async () => {
  const env = buildEnv({ language: 'en' })
  const calls = []
  mountPage(env, {
    form: {
      state: { status: 'ready', writable: true, revision: 3, value: {} },
      mutate: async (ops, revision) => {
        calls.push({ ops, revision })
        return true
      },
    },
  })
  assert.equal(findAll(pageTree, 'button')[0].props.disabled, true, 'an unchanged form cannot save')
  findAll(pageTree, 'select')[0].props.onChange({ target: { value: 'zh' } })
  assert.equal(findAll(pageTree, 'button')[0].props.disabled, false)
  findAll(pageTree, 'button')[0].props.onClick()
  await flush()
  assert.deepEqual(calls, [{ revision: 3, ops: [{ op: 'set', path: ['language'], value: 'zh' }] }])
  assert.equal(statusText(), 'Saved')
})

test('config page: restore default clears every field through one mutate call', async () => {
  const env = buildEnv({ language: 'en' })
  const calls = []
  mountPage(env, {
    form: {
      state: { status: 'ready', writable: true, revision: 7, value: {} },
      mutate: async (ops, revision) => {
        calls.push({ ops, revision })
        return true
      },
    },
  })
  findAll(pageTree, 'button')[1].props.onClick()
  await flush()
  assert.deepEqual(calls, [
    {
      revision: 7,
      ops: [
        { op: 'unset', path: ['prewarm'] },
        { op: 'unset', path: ['language'] },
      ],
    },
  ])
})

test('config page: a refused or throwing mutate reports failure and unlocks the form', async () => {
  for (const mutate of [
    async () => false,
    () => {
      throw new Error('boom')
    },
  ]) {
    const env = buildEnv({ language: 'en' })
    mountPage(env, { form: { state: { status: 'ready', writable: true, revision: 1, value: {} }, mutate } })
    findAll(pageTree, 'button')[1].props.onClick()
    await flush()
    assert.equal(statusText(), 'Save failed. Try again.')
    assert.equal(findAll(pageTree, 'button')[1].props.disabled, false, 'the form unlocks after a failure')
  }
})

test('registers complete English and Chinese dictionaries', () => {
  const env = buildEnv()
  const dicts = env.dictionaries
  assert.ok(dicts, 'dictionaries registered')
  assert.deepEqual(Object.keys(dicts).sort(), ['en', 'zh'])
  assert.deepEqual(Object.keys(dicts.en).sort(), Object.keys(dicts.zh).sort())
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const used = [
    ...new Set(
      [
        ...source.matchAll(/\b(?:t|translate)\(['"]([A-Za-z0-9_]+)['"]\)/g),
        ...source.matchAll(/\blabelKey:\s*['"]([A-Za-z0-9_]+)['"]/g),
      ].map(match => match[1]),
    ),
  ]
  assert.ok(used.length > 0)
  for (const key of used) {
    assert.equal(typeof dicts.en[key], 'string', `en has ${key}`)
    assert.equal(typeof dicts.zh[key], 'string', `zh has ${key}`)
  }
  assert.deepEqual(
    [...used].sort(),
    Object.keys(dicts.en).sort(),
    'every declared key is used and every used key is declared',
  )
})

test('panel bar: exposes one tab plus new-terminal, split, and hide controls', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  assert.equal(pageTree.props.ref, barController(env).attachBar)
  assert.ok(barButton('New terminal'))
  assert.ok(barButton('Split terminal'))
  const hideButton = barButton('Hide terminal panel')
  assert.ok(hideButton)
  const hideIcon = hideButton.children[0]
  assert.equal(hideIcon.type, 'svg')
  assert.equal(hideIcon.props.width, 16)
  assert.equal(hideIcon.props.height, 16)
  assert.equal(hideIcon.props['aria-hidden'], 'true')
  const actions = pageTree.children
    .filter(child => child && child.type === 'button')
    .map(child => child.props['aria-label'])
  assert.deepEqual(actions, ['New terminal', 'Split terminal', 'Hide terminal panel'])
  const tabs = tabButtons()
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].props['aria-selected'], true)
})

test('panel bar: the language preference updates its controls live', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  assert.ok(barButton('New terminal'))
  assert.ok(barButton('Hide terminal panel'))
  env.setLanguage('zh')
  await flush()
  assert.ok(barButton('新建终端'))
  assert.ok(barButton('分屏终端'))
  assert.ok(barButton('隐藏终端面板'))
})

test('panel bar: the hide button conceals the panel and keeps its terminals', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  await clickBar('New terminal')
  const before = savedPanel()
  assert.equal(env.tabs.length, 2)
  const closedBefore = env.remoteCalls.close.length

  await clickBar('Hide terminal panel')
  assert.equal(barController(env).snapshot(), undefined)
  assert.equal(savedPanel().open, false)
  assert.deepEqual(savedPanel().tabs, before.tabs)
  assert.equal(env.tabs.length, 2, 'hiding the panel keeps every terminal tab')
  assert.equal(env.remoteCalls.close.length, closedBefore, 'no terminal process is closed')
  assert.equal(floatRegistry.get(before.tabs[0]).element.style.visibility, 'hidden')
  assert.equal(floatRegistry.get(before.tabs[1]).element.style.visibility, 'hidden')

  await env.run()
  await flush()
  mountBar(env)
  assert.equal(barController(env).snapshot().tabs.length, 2)
  assert.equal(savedPanel().open, true)
})

test('tabs: the new-terminal button opens a second terminal and makes it active', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  const firstId = env.tabs[0].id
  await clickBar('New terminal')
  assert.equal(env.tabs.length, 2)
  const secondId = env.tabs[1].id
  const snapshot = barController(env).snapshot()
  assert.deepEqual(
    snapshot.tabs.map(tab => tab.id),
    [firstId, secondId],
  )
  assert.equal(snapshot.tabs[1].active, true)
  assert.equal(tabButtons()[1].props['aria-selected'], true)
  assert.equal(floatRegistry.get(firstId).element.style.visibility, 'hidden')
  assert.equal(floatRegistry.get(secondId).element.style.visibility, '')
  const saved = savedPanel()
  assert.deepEqual(saved.tabs, [firstId, secondId])
  assert.equal(saved.activeId, secondId)
})

test('tabs: clicking a tab switches the active terminal and moves focus', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  await clickBar('New terminal')
  const [firstId, secondId] = env.tabs.map(tab => tab.id)
  assert.equal(tabButtons()[1].props['aria-selected'], true)
  tabButtons()[0].props.onClick()
  await flush()
  const snapshot = barController(env).snapshot()
  assert.equal(snapshot.tabs[0].active, true)
  assert.equal(snapshot.tabs[1].active, false)
  assert.equal(tabButtons()[0].props['aria-selected'], true)
  assert.equal(floatRegistry.get(firstId).element.style.visibility, '')
  assert.equal(floatRegistry.get(secondId).element.style.visibility, 'hidden')
  assert.equal(focusCalls[focusCalls.length - 1], `float-${firstId}`)
})

test('tabs: directory labels disambiguate duplicates and explicit names win', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  await clickBar('New terminal')
  const [first, second] = env.hostTerminals
  env.setTerminalInfo(first.id, { cwd: '/work/project' })
  env.setTerminalInfo(second.id, { cwd: '/other/project' })
  await flush()
  assert.deepEqual(tabLabels(), ['work/project', 'other/project'])
  assert.equal(barController(env).snapshot().tabs[0].hint, '/work/project')

  env.setTerminalInfo(second.id, { cwd: '/work/project' })
  await flush()
  assert.deepEqual(tabLabels(), ['project', 'project · 2'])

  env.setTerminalInfo(first.id, { title: 'Dev server' })
  await flush()
  assert.deepEqual(tabLabels(), ['Dev server', 'project'], 'an explicit name does not need a suffix')
  assert.equal(tabButtons()[0].props.title, 'Dev server')

  env.setTerminalInfo(first.id, { title: 'zsh' })
  await flush()
  assert.deepEqual(tabLabels(), ['project', 'project · 2'], 'the shell default is not an explicit name')
})

test('tabs: directory labels handle Windows paths, roots, and missing metadata', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  await clickBar('New terminal')
  const [first, second] = env.hostTerminals
  env.setTerminalInfo(first.id, { cwd: 'C:\\Work\\app\\' })
  env.setTerminalInfo(second.id, { cwd: '/srv/app' })
  await flush()
  assert.deepEqual(tabLabels(), ['Work/app', 'srv/app'])

  env.setTerminalInfo(first.id, { cwd: 'C:\\' })
  env.setTerminalInfo(second.id, { cwd: '/' })
  await flush()
  assert.deepEqual(tabLabels(), ['C:', '/'])

  const bare = buildEnv({ tabs: [], language: 'en', noTerminalWatch: true })
  await openBar(bare)
  assert.equal(barController(bare).snapshot().tabs[0].label, '')
  assert.deepEqual(tabLabels(), ['Terminal'])
})

test('tabs: OSC 7 output updates labels and hints, including split sequences', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  const [tabId] = savedPanel().tabs

  env.emitTerminalOutput(tabId, 'banner\x1b]7;file://host/Users/me/Work%20Space/project\x07more')
  await flush()
  assert.deepEqual(tabLabels(), ['project'])
  assert.equal(barController(env).snapshot().tabs[0].hint, '/Users/me/Work Space/project')

  env.emitTerminalOutput(tabId, '\x1b]7;file:///tmp/sp')
  env.emitTerminalOutput(tabId, 'aced%20name\x1b\\')
  await flush()
  assert.deepEqual(tabLabels(), ['spaced name'])
  assert.equal(barController(env).snapshot().tabs[0].hint, '/tmp/spaced name')

  env.emitTerminalOutput(tabId, '\x1b]7;file:///one/two\x07\x1b]7;file:///three/four\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['four'])
  assert.equal(barController(env).snapshot().tabs[0].hint, '/three/four')

  env.emitTerminalOutput(tabId, '\x1b]7;file://host/C:/Work/app\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['app'])
  assert.equal(barController(env).snapshot().tabs[0].hint, 'C:/Work/app')

  env.emitTerminalOutput(tabId, '\x1b]7;file:///broken/%ZZ\x07')
  env.emitTerminalOutput(tabId, '\x1b]7;not-a-file-url\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['app'], 'malformed directory reports are ignored')
})

test('tabs: live directories recompute duplicate names and respect explicit titles', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  await clickBar('New terminal')
  const [firstTab, secondTab] = savedPanel().tabs

  env.emitTerminalOutput(firstTab, '\x1b]7;file:///w/project\x07')
  env.emitTerminalOutput(secondTab, '\x1b]7;file:///w/project\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['project', 'project · 2'])

  env.emitTerminalOutput(firstTab, '\x1b]7;file:///other/project\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['other/project', 'w/project'])

  env.emitTerminalOutput(secondTab, '\x1b]7;file:///other/project\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['project', 'project · 2'])

  const [first] = env.hostTerminals
  env.setTerminalInfo(first.id, { title: 'Deploy' })
  await flush()
  env.emitTerminalOutput(firstTab, '\x1b]7;file:///srv/unique\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['Deploy', 'project'])
  env.setTerminalInfo(first.id, { title: 'zsh' })
  await flush()
  assert.deepEqual(
    tabLabels(),
    ['unique', 'project'],
    'the shell default resumes automatic naming with the latest directory',
  )
})

test('tabs: live directories survive snapshots and partial sequences are reset', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  const [tabId] = savedPanel().tabs

  env.emitTerminalOutput(tabId, '\x1b]7;file:///tmp/old\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['old'])

  env.emitTerminalSnapshot(tabId)
  await flush()
  assert.deepEqual(tabLabels(), ['old'], 'a reconnect snapshot does not discard the last reported directory')

  env.emitTerminalOutput(tabId, 'junk\x1b]7;file:///tmp/incomplete')
  env.emitTerminalSnapshot(tabId)
  env.emitTerminalOutput(tabId, 'still junk\x1b]7;file:///tmp/fresh\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['fresh'])
})

test('tabs: the last live directory is remembered across reload and pruned on close', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  const [tabId] = savedPanel().tabs
  const terminalId = env.hostTerminals[0].id

  env.emitTerminalOutput(tabId, '\x1b]7;file:///persisted/dir\x07')
  await flush()
  assert.equal(savedPanel().cwds[terminalId], '/persisted/dir')

  const restored = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    bindings: { t1: terminalId },
    panels: { s1: { tabs: ['t1'], activeId: 't1', open: true, cwds: { [terminalId]: '/persisted/dir' } } },
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  await settle(restored)
  mountBar(restored)
  assert.deepEqual(tabLabels(), ['dir'])
  assert.equal(barController(restored).snapshot().tabs[0].hint, '/persisted/dir')

  restored.emitTerminalOutput('t1', '\x1b]7;file:///tmp/after-reload\x07')
  await flush()
  assert.deepEqual(tabLabels(), ['after-reload'])

  closeTabButtons(restored)[0].props.onClick()
  await flush()
  assert.equal(savedPanel().open, false)
  assert.deepEqual(savedPanel().cwds, {})
})

test('tabs: a directory saved for a terminal that is gone is pruned', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    bindings: { t1: 'term-gone' },
    gone: ['term-gone'],
    panels: { s1: { tabs: ['t1'], activeId: 't1', open: true, cwds: { 'term-gone': '/stale' } } },
  })
  await settle(env)
  assert.deepEqual(env.tabs, [])
  assert.deepEqual(savedPanel().cwds, {})
})

test('tabs: double-click renames the shared Host terminal and F2 opens the editor', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  const terminalId = env.hostTerminals[0].id
  env.setTerminalInfo(terminalId, { cwd: '/work/app' })
  await flush()
  assert.deepEqual(tabLabels(), ['app'])

  tabButtons()[0].props.onKeyDown({
    key: 'F2',
    preventDefault() {},
    stopPropagation() {},
  })
  assert.ok(renameInput(), 'F2 starts inline editing')
  keyRename(renameInput(), 'Escape')
  assert.equal(env.remoteCalls.rename.length, 0)
  assert.equal(renameInput(), undefined)

  tabButtons()[0].props.onDoubleClick({
    preventDefault() {},
    stopPropagation() {},
  })
  assert.equal(renameInput().props.value, 'app')
  renameInput().props.onChange({ target: { value: '  Build logs  ' } })
  await flush()
  keyRename(renameInput(), 'Enter')
  await flush()
  assert.deepEqual(env.remoteCalls.rename.at(-1), { sessionId: 's1', id: terminalId, title: 'Build logs' })
  assert.deepEqual(tabLabels(), ['Build logs'])

  env.setTerminalInfo(terminalId, { title: 'Deploy' })
  await flush()
  assert.deepEqual(tabLabels(), ['Deploy'], 'a native DSH rename updates the panel')

  const calls = env.remoteCalls.rename.length
  tabButtons()[0].props.onDoubleClick({ preventDefault() {}, stopPropagation() {} })
  renameInput().props.onChange({ target: { value: 'Discarded' } })
  await flush()
  keyRename(renameInput(), 'Escape')
  await flush()
  assert.equal(env.remoteCalls.rename.length, calls)
  assert.deepEqual(tabLabels(), ['Deploy'])

  env.setRenameFails(true)
  tabButtons()[0].props.onDoubleClick({ preventDefault() {}, stopPropagation() {} })
  renameInput().props.onChange({ target: { value: 'Broken' } })
  await flush()
  keyRename(renameInput(), 'Enter')
  await flush()
  assert.equal(env.remoteCalls.rename.length, calls + 1)
  assert.deepEqual(tabLabels(), ['Deploy'], 'a failed rename keeps the previous name')
})

test('panel chrome: compact radii follow the outer shape and restore pane corners', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    panels: { s1: { tabs: ['t1'], activeId: 't1', open: true } },
  })
  const entry = { paneId: 'float-t1', element: makeFloatElement('float-t1') }
  entry.element.style.borderBottomRightRadius = '13px'
  floatRegistry.set('t1', entry)
  await settle(env)
  const single = entry.element.style
  assert.equal(single.borderTopLeftRadius, '0')
  assert.equal(single.borderTopRightRadius, '0')
  assert.equal(single.borderBottomLeftRadius, 'var(--dsw-radius-sm)')
  assert.equal(single.borderBottomRightRadius, 'var(--dsw-radius-sm)')
  env.dispose()
  assert.equal(entry.element.style.borderBottomRightRadius, '13px', 'native inline corners are restored')
  assert.equal(entry.element.style.borderBottomLeftRadius, '')
})

test('panel bar: tabs and actions use the compact control radius', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  assert.equal(pageTree.props.style.borderRadius, 'var(--dsw-radius-sm) var(--dsw-radius-sm) 0 0')
  assert.ok(
    findAll(pageTree, 'div').some(
      node =>
        node.props.style &&
        node.props.style.height === '28px' &&
        node.props.style.borderRadius === 'var(--dsw-radius-xs)',
    ),
    'the tab surface is compact instead of a rounded pill',
  )
  assert.equal(barButton('New terminal').props.style.borderRadius, 'var(--dsw-radius-xs)')
  await clickBar('New terminal')
  await clickBar('Split terminal')
  const snapshot = barController(env).snapshot()
  const left = floatRegistry.get(snapshot.tabs.find(tab => tab.active).id).element.style
  const right = floatRegistry.get(snapshot.tabs.find(tab => tab.split).id).element.style
  assert.equal(left.borderBottomLeftRadius, 'var(--dsw-radius-sm)')
  assert.equal(left.borderBottomRightRadius, '0')
  assert.equal(right.borderBottomLeftRadius, '0')
  assert.equal(right.borderBottomRightRadius, 'var(--dsw-radius-sm)')

  mountPage(env)
  assert.equal(findAll(pageTree, 'select')[0].props.style.borderRadius, 'var(--dsw-radius-xs)')
  assert.ok(findAll(pageTree, 'button').some(button => button.props.style.borderRadius === 'var(--dsw-radius-xs)'))
})

test('split: the active tab and its next tab render side by side', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openSplitBar(env)
  const snapshot = barController(env).snapshot()
  assert.equal(snapshot.tabs.filter(tab => tab.split).length, 1)
  const active = snapshot.tabs.find(tab => tab.active)
  const partner = snapshot.tabs.find(tab => tab.split)
  assert.ok(active && partner)
  assert.notEqual(active.id, partner.id)
  const activeElement = floatRegistry.get(active.id).element
  const partnerElement = floatRegistry.get(partner.id).element
  assert.equal(activeElement.style.visibility, '')
  assert.equal(partnerElement.style.visibility, '')
  assert.equal(activeElement.style.top, partnerElement.style.top)
  assert.ok(parseFloat(activeElement.style.left) < parseFloat(partnerElement.style.left))
  assert.equal(parseFloat(activeElement.style.width), parseFloat(partnerElement.style.width))
  assert.ok(parseFloat(activeElement.style.width) > 0)
  assert.ok(parseFloat(activeElement.style.width) < 1200, 'each pane is narrower than the panel')
  assert.ok(barButton('Close split view'))
  assert.equal(savedPanel().splitId, partner.id)
  await clickBar('Close split view')
  const closed = barController(env).snapshot()
  assert.equal(
    closed.tabs.some(tab => tab.split),
    false,
  )
  assert.equal(floatRegistry.get(partner.id).element.style.visibility, 'hidden')
  assert.equal(floatRegistry.get(active.id).element.style.visibility, '')
  assert.equal(parseFloat(floatRegistry.get(active.id).element.style.width), 1200)
})

test('split: splitting a single terminal creates the second terminal', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  const firstId = env.tabs[0].id
  const creates = env.remoteCalls.create.length
  await clickBar('Split terminal')
  assert.equal(env.tabs.length, 2)
  assert.equal(env.remoteCalls.create.length, creates + 1)
  const snapshot = barController(env).snapshot()
  assert.equal(snapshot.tabs.length, 2)
  assert.equal(snapshot.tabs.filter(tab => tab.split).length, 1)
  assert.equal(snapshot.tabs[0].id, firstId)
  assert.equal(snapshot.tabs[0].active, true)
  assert.equal(snapshot.tabs[1].split, true)
  assert.equal(floatRegistry.get(firstId).element.style.visibility, '')
  assert.equal(floatRegistry.get(env.tabs[1].id).element.style.visibility, '')
})

test('shortcuts: new terminal opens a closed panel with one fresh terminal', async () => {
  const env = buildEnv({ tabs: [] })
  await env.run('konata9.terminal.new')
  await flush()
  assert.equal(env.tabs.length, 1)
  const tabId = env.tabs[0].id
  const saved = savedPanel()
  assert.deepEqual(saved.tabs, [tabId])
  assert.equal(saved.activeId, tabId)
  assert.equal(saved.open, true)
  assert.ok(floatRegistry.has(tabId))
  assert.equal(floatRegistry.get(tabId).element.style.visibility, '')
  const snapshot = barController(env).snapshot()
  assert.equal(snapshot.tabs.length, 1)
  assert.equal(snapshot.tabs[0].active, true)
})

test('shortcuts: new terminal does not adopt an existing native terminal', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }] })
  await env.run('konata9.terminal.new')
  await flush()
  assert.equal(env.tabs.length, 2)
  const created = env.tabs.find(tab => tab.id !== 't1')
  assert.ok(created)
  assert.equal(floatRegistry.has('t1'), false)
  assert.ok(floatRegistry.has(created.id))
  const saved = savedPanel()
  assert.deepEqual(saved.tabs, [created.id])
  assert.equal(saved.open, true)
})

test('shortcuts: new terminal appends to a saved panel after it was closed', async () => {
  const env = buildEnv({ tabs: [] })
  await env.run()
  const firstId = env.tabs[0].id
  await env.run()
  assert.equal(savedPanel().open, false)
  await env.run('konata9.terminal.new')
  await flush()
  assert.equal(env.tabs.length, 2)
  const secondId = env.tabs[1].id
  const saved = savedPanel()
  assert.equal(saved.open, true)
  assert.deepEqual(saved.tabs, [firstId, secondId])
  assert.equal(saved.activeId, secondId)
  assert.equal(floatRegistry.get(firstId).element.style.visibility, 'hidden')
  assert.equal(floatRegistry.get(secondId).element.style.visibility, '')
})

test('shortcuts: new terminal keeps a split partner and becomes the active left pane', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await env.run('konata9.terminal.split')
  await flush()
  const before = barController(env).snapshot()
  const partner = before.tabs.find(tab => tab.split)
  assert.ok(partner)
  await env.run('konata9.terminal.new')
  await flush()
  const after = barController(env).snapshot()
  assert.equal(after.tabs.length, 3)
  assert.equal(after.tabs.find(tab => tab.active).id, env.tabs[2].id)
  assert.equal(after.tabs.find(tab => tab.split).id, partner.id)
  assert.equal(floatRegistry.get(partner.id).element.style.visibility, '')
  assert.equal(floatRegistry.get(env.tabs[2].id).element.style.visibility, '')
})

test('shortcuts: split opens a closed panel with two side-by-side terminals', async () => {
  const env = buildEnv({ tabs: [] })
  await env.run('konata9.terminal.split')
  await flush()
  assert.equal(env.tabs.length, 2)
  assert.equal(env.remoteCalls.create.length, 2)
  const saved = savedPanel()
  assert.equal(saved.open, true)
  assert.equal(saved.tabs.length, 2)
  assert.ok(saved.splitId)
  assert.notEqual(saved.splitId, saved.activeId)
  for (const tabId of saved.tabs) {
    assert.equal(floatRegistry.get(tabId).element.style.visibility, '')
  }
  const snapshot = barController(env).snapshot()
  assert.equal(snapshot.tabs.filter(tab => tab.active).length, 1)
  assert.equal(snapshot.tabs.filter(tab => tab.split).length, 1)
})

test('shortcuts: split adds a partner to a saved single-terminal panel', async () => {
  const env = buildEnv({ tabs: [] })
  await env.run()
  const firstId = env.tabs[0].id
  await env.run()
  const beforeCreates = env.remoteCalls.create.length
  await env.run('konata9.terminal.split')
  await flush()
  assert.equal(env.tabs.length, 2)
  assert.equal(env.remoteCalls.create.length, beforeCreates + 1)
  const saved = savedPanel()
  assert.equal(saved.open, true)
  assert.equal(saved.activeId, firstId)
  assert.equal(saved.tabs.length, 2)
  assert.ok(saved.splitId)
  assert.equal(floatRegistry.get(firstId).element.style.visibility, '')
  assert.equal(floatRegistry.get(saved.splitId).element.style.visibility, '')
})

test('shortcuts: split takes over an already floating terminal and adds a partner', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    bindings: { t1: 'term-old' },
    exited: ['term-old'],
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  await env.run('konata9.terminal.split')
  await flush()
  assert.equal(env.tabs.length, 2)
  assert.equal(env.remoteCalls.create.length, 1, 'only the split partner is created')
  const saved = savedPanel()
  assert.equal(saved.open, true)
  assert.ok(saved.tabs.includes('t1'))
  assert.ok(saved.splitId)
  assert.equal(floatRegistry.get('t1').element.style.visibility, '')
})

test('shortcuts: split reopens a saved split without flipping it off, then toggles it', async () => {
  const env = buildEnv({ tabs: [] })
  await env.run('konata9.terminal.split')
  await flush()
  const opened = savedPanel()
  const beforeCreates = env.remoteCalls.create.length
  await env.run()
  assert.equal(savedPanel().open, false)
  await env.run('konata9.terminal.split')
  await flush()
  const reopened = savedPanel()
  assert.equal(env.remoteCalls.create.length, beforeCreates, 'the remembered split is not recreated')
  assert.equal(reopened.open, true)
  assert.equal(reopened.splitId, opened.splitId)
  assert.deepEqual(reopened.tabs, opened.tabs)
  const reopenedSnapshot = barController(env).snapshot()
  assert.equal(reopenedSnapshot.tabs.filter(tab => tab.split).length, 1)
  await env.run('konata9.terminal.split')
  await flush()
  const toggled = savedPanel()
  assert.equal(toggled.open, true)
  assert.equal(toggled.splitId, undefined)
  assert.deepEqual(toggled.tabs, opened.tabs)
})

test('split: clicking the partner tab swaps which pane is active', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openSplitBar(env)
  const before = barController(env).snapshot()
  const partner = before.tabs.find(tab => tab.split)
  assert.ok(partner)
  const firstTab = tabButtons()[before.tabs.findIndex(tab => tab.id === partner.id)]
  assert.ok(firstTab)
  firstTab.props.onClick()
  await flush()
  const after = barController(env).snapshot()
  const active = after.tabs.find(tab => tab.active)
  const other = after.tabs.find(tab => tab.split)
  assert.equal(active.id, partner.id)
  assert.notEqual(other.id, active.id)
  assert.equal(floatRegistry.get(active.id).element.style.visibility, '')
  assert.equal(floatRegistry.get(other.id).element.style.visibility, '')
  assert.ok(
    parseFloat(floatRegistry.get(active.id).element.style.left) <
      parseFloat(floatRegistry.get(other.id).element.style.left),
    'the clicked tab now occupies the left pane',
  )
})

test('tabs: closing the active split terminal promotes its partner', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openSplitBar(env)
  const firstId = env.tabs[0].id
  const close = closeTabButtons(env)
  assert.equal(close.length, 2)
  close[1].props.onClick()
  await flush()
  assert.equal(env.tabs.length, 1)
  const snapshot = barController(env).snapshot()
  assert.equal(snapshot.tabs.length, 1)
  assert.equal(snapshot.tabs[0].id, firstId)
  assert.equal(snapshot.tabs[0].active, true)
  assert.equal(snapshot.tabs[0].split, false)
  assert.equal(floatRegistry.get(firstId).element.style.visibility, '')
  assert.equal(parseFloat(floatRegistry.get(firstId).element.style.width), 1200)
})

test('tabs: closing the last terminal hides the panel and the next toggle starts over', async () => {
  const env = buildEnv({ tabs: [], language: 'en' })
  await openBar(env)
  closeTabButtons(env)[0].props.onClick()
  await flush()
  assert.equal(env.tabs.length, 0)
  assert.equal(barController(env).snapshot(), undefined)
  assert.equal(savedPanel().open, false)
  await env.run()
  await flush()
  assert.equal(env.tabs.length, 1)
  assert.equal(barController(env).snapshot().tabs.length, 1)
})

test('reload: saved tabs and split state restore onto their floating panes', async () => {
  const env = buildEnv({
    tabs: [
      { id: 't1', kind: 'terminal' },
      { id: 't2', kind: 'terminal' },
    ],
    panels: { s1: { tabs: ['t1', 't2'], activeId: 't2', splitId: 't1', open: true } },
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  floatRegistry.set('t2', { paneId: 'float-t2', element: makeFloatElement('float-t2') })
  await settle(env)
  const snapshot = barController(env).snapshot()
  assert.ok(snapshot)
  assert.equal(snapshot.tabs.length, 2)
  const left = floatRegistry.get('t2').element
  const right = floatRegistry.get('t1').element
  assert.equal(left.style.visibility, '')
  assert.equal(right.style.visibility, '')
  assert.ok(parseFloat(left.style.left) < parseFloat(right.style.left))
  assert.equal(left.header.style.display, 'none')
  assert.equal(left.style.top, `${snapshot.bar.y + 36}px`)
})

test('reload: a saved closed panel keeps its managed terminals hidden', () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    panels: { s1: { tabs: ['t1'], activeId: 't1', open: false } },
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  for (const frame of env.frames.splice(0)) frame()
  assert.equal(barController(env).snapshot(), undefined)
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden')
})

test('reload: the tab bar appears once the restored layout is available', async () => {
  const env = buildEnv({
    tabs: [],
    marker: false,
    panels: { s1: { tabs: ['t1'], activeId: 't1', open: true } },
  })
  mountBar(env)
  assert.equal(pageTree, null)
  env.tabs.push({ id: 't1', kind: 'terminal', contentId: 'c-t1' })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  env.setMarker(true)
  env.notifyOpenTabs()
  for (const frame of env.frames.splice(0)) frame()
  await flush()
  assert.ok(barController(env).snapshot())
  assert.equal(tabButtons().length, 1)
  assert.equal(floatRegistry.get('t1').element.style.visibility, '')
})

test('floating-pane lookup stays inside the on-screen session', () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    panels: { s1: { tabs: ['t1'], activeId: 't1', open: false } },
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  const background = addBackgroundFloat('t1', 's0')
  for (const frame of env.frames.splice(0)) frame()
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden')
  assert.notEqual(background.element.style.visibility, 'hidden', 'the background session pane is untouched')
})

test('a new floating tab is dressed only in its own session pane', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  const background = addBackgroundFloat('tab1', 's0')
  await env.run()
  for (const frame of env.frames.splice(0)) frame()
  const local = floatRegistry.get('tab1').element
  assert.equal(local.header.style.display, 'none')
  assert.equal(local.resize.style.display, 'none')
  assert.notEqual(background.element.header.style.display, 'none')
  assert.notEqual(background.element.resize.style.display, 'none')
})

test('toggle: a target invalidated during terminal discovery is not mutated', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], bindings: { t1: 'term-1' } })
  const list = env.remote.terminal.list
  env.remote.terminal.list = async () => {
    const result = await list()
    env.sidebar.isTargetCurrent = () => false
    return result
  }
  await env.run()
  assert.ok(!floatRegistry.has('t1'))
  assert.ok(!env.state.calls.some(call => call.startsWith('float:')))
})

test('a terminal created for a stale target is closed without opening the panel', async () => {
  for (const id of ['konata9.terminal.toggle', 'konata9.terminal.new']) {
    const env = buildEnv({ tabs: [] })
    const create = env.remote.terminal.create
    env.remote.terminal.create = async (...args) => {
      const result = await create(...args)
      env.sidebar.isTargetCurrent = () => false
      return result
    }
    await env.run(id)
    await flush()
    assert.equal(env.tabs.length, 0, `${id}: no tab is opened in the replacement session`)
    assert.equal(env.remoteCalls.create.length, 1, `${id}: one terminal was created`)
    assert.deepEqual(env.remoteCalls.close, [env.remoteCalls.create[0].id], `${id}: the unused terminal is closed`)
    assert.equal(env.hostTerminals.length, 0)
    assert.equal(storage.get('dsh.terminal-toggle.panels.v1'), undefined, `${id}: no empty panel record is saved`)
  }
})

test('dispose aborts an in-flight toggle before layout mutation', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], bindings: { t1: 'term-1' } })
  let release
  const list = env.remote.terminal.list
  env.remote.terminal.list = () =>
    new Promise(resolve => {
      release = () => {
        resolve(list())
      }
    })
  const running = env.run()
  await flush()
  assert.equal(typeof release, 'function', 'terminal discovery is pending')
  env.dispose()
  release()
  await running
  assert.ok(!floatRegistry.has('t1'), 'disposal prevents the stale continuation from floating')
  assert.ok(!env.state.calls.some(call => call.startsWith('float:')))
})

test('dispose during a hide animation cancels the concealment', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], bindings: { t1: 'term-1' } })
  await env.run()
  const element = floatRegistry.get('t1').element
  animations.length = 0
  let hideAnimation
  element.animate = () => {
    let rejectFinished
    const animation = {
      paneId: 'float-t1',
      keyframes: [],
      options: {},
      cancelled: false,
      finished: new Promise((_, reject) => {
        rejectFinished = reject
      }),
      cancel() {
        this.cancelled = true
        rejectFinished(new Error('animation cancelled'))
      },
    }
    animations.push(animation)
    hideAnimation = animation
    return animation
  }
  const hiding = env.run()
  await flush()
  assert.ok(hideAnimation, 'the hide animation started')
  env.dispose()
  await hiding
  assert.equal(hideAnimation.cancelled, true)
  assert.notEqual(element.style.visibility, 'hidden', 'the panel was not concealed after cleanup')
  assert.equal(savedPanel().open, true)
})

/**
 * A window restored after a DSH restart: the sidebar layout and the terminal
 * bindings survive in localStorage, the Host's terminals do not.
 */
function restartEnv(over = {}) {
  const env = buildEnv({
    tabs: [
      { id: 't1', kind: 'terminal' },
      { id: 't2', kind: 'terminal' },
    ],
    bindings: { t1: 'term-gone-1', t2: 'term-gone-2' },
    gone: ['term-gone-1', 'term-gone-2'],
    panels: { s1: { tabs: ['t1', 't2'], activeId: 't1', splitId: 't2', open: true } },
    ...over,
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  floatRegistry.set('t2', { paneId: 'float-t2', element: makeFloatElement('float-t2') })
  return env
}

/** Let the startup terminal check settle and run every frame it scheduled. */
async function settle(env) {
  await flush()
  await flush()
  for (const frame of env.frames.splice(0)) frame()
  await flush()
}

test('restart: saved tabs whose terminals are gone are closed and the panel stays closed', async () => {
  const env = restartEnv()
  await settle(env)
  assert.deepEqual(env.tabs, [], 'both dead tabs are closed')
  assert.ok(env.state.calls.includes('close:t1'))
  assert.ok(env.state.calls.includes('close:t2'))
  assert.equal(env.remoteCalls.create.length, 0, 'no shell is started on its own')
  assert.equal(barController(env).snapshot(), undefined, 'the panel does not show')
  assert.equal(savedPanel().tabs.length, 0)
  assert.equal(savedPanel().open, false)
})

test('restart: the next toggle creates exactly one fresh terminal', async () => {
  const env = restartEnv()
  await settle(env)
  await env.run()
  assert.equal(env.remoteCalls.create.length, 1, 'one new terminal is created')
  assert.equal(env.tabs.length, 1)
  assert.ok(floatRegistry.has(env.tabs[0].id), 'the new terminal is floated')
  assert.equal(barController(env).snapshot().tabs.length, 1)
})

test('restart: an unreadable terminal list keeps every saved tab', async () => {
  const env = restartEnv({ listFails: true })
  await settle(env)
  assert.equal(env.tabs.length, 2, 'an unknown state never closes a tab')
  assert.equal(savedPanel().open, true)
  assert.equal(barController(env).snapshot().tabs.length, 2)
})

test('restart: a tab with no known binding is kept', async () => {
  const env = restartEnv({ bindings: { t1: 'term-gone-1' }, gone: ['term-gone-1'] })
  await settle(env)
  assert.deepEqual(
    env.tabs.map(tab => tab.id),
    ['t2'],
    'only the tab bound to a missing terminal is closed',
  )
})

test('restart: a surviving tab stays and only its dead partner is closed', async () => {
  const env = restartEnv({ bindings: { t1: 'term-gone-1', t2: 'term-live' }, gone: ['term-gone-1'] })
  await settle(env)
  assert.deepEqual(
    env.tabs.map(tab => tab.id),
    ['t2'],
  )
  assert.equal(savedPanel().open, true, 'a panel with a live terminal stays open')
  assert.equal(barController(env).snapshot().tabs.length, 1)
})

test('restart: a dead floating tab without a saved record is closed before a new terminal opens', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    bindings: { t1: 'term-gone' },
    gone: ['term-gone'],
  })
  floatRegistry.set('t1', { paneId: 'float-t1', element: makeFloatElement('float-t1') })
  await env.run()
  assert.ok(!env.tabs.some(tab => tab.id === 't1'), 'the adopted dead tab is closed')
  assert.equal(env.remoteCalls.create.length, 1, 'one fresh terminal is created')
  assert.equal(env.tabs.length, 1)
})

test('restart: restored panes stay hidden until the Host list is read', async () => {
  const env = restartEnv({
    bindings: { t1: 'term-live-1', t2: 'term-live-2' },
    gone: [],
  })
  for (const frame of env.frames.splice(0)) frame()
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden', 'nothing is shown before the check')
  assert.equal(barController(env).snapshot(), undefined)
  await settle(env)
  assert.equal(floatRegistry.get('t1').element.style.visibility, '')
  assert.equal(barController(env).snapshot().tabs.length, 2)
})

test('restart: tabs restored after the first check are still pruned', async () => {
  const env = restartEnv({ tabs: [], marker: false })
  await settle(env)
  assert.equal(env.tabs.length, 0, 'the layout has not been restored yet')
  assert.equal(savedPanel().open, true, 'nothing is pruned while the layout is unknown')
  env.tabs.push({ id: 't1', kind: 'terminal', contentId: 'c-t1' }, { id: 't2', kind: 'terminal', contentId: 'c-t2' })
  env.setMarker(true)
  env.notifyOpenTabs()
  await settle(env)
  assert.deepEqual(env.tabs, [], 'the late tabs are closed once the layout is ready')
  assert.equal(savedPanel().open, false)
})
