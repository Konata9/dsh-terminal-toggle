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
  'remote.terminal',
  'webTerminals',
  'timer',
])

function makeFloatElement(paneId, rect) {
  const attributes = new Map()
  const chrome = {
    dock: {
      removed: false,
      remove() {
        this.removed = true
      },
    },
    resize: {
      removed: false,
      remove() {
        this.removed = true
      },
    },
  }
  return {
    dataset: { dockkitFloat: paneId },
    style: {},
    inert: false,
    chrome,
    getBoundingClientRect: () => rect,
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
      if (selector === '[data-dockkit-float-dock]') return chrome.dock.removed ? null : chrome.dock
      if (selector === '[data-dockkit-float-resize]') return chrome.resize.removed ? null : chrome.resize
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

/** Give a floated tab a new on-screen box, as a drag or resize would. */
function movePanel(tabId, rect) {
  const entry = floatRegistry.get(tabId)
  entry.rect = rect
  entry.element = makeFloatElement(entry.paneId, rect)
  return entry
}

/** Add a floating pane whose Session view is still mounted in the background. */
function addBackgroundFloat(tabId, sessionId, rect) {
  const paneId = `float-${sessionId}-${tabId}`
  const entry = { sessionId, tabId, paneId, rect, element: makeFloatElement(paneId, rect) }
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
  if (opts.concealed) storage.set('dsh.terminal-toggle.concealed.v1', JSON.stringify(opts.concealed))
  globalThis.document.activeElement = null
  reduceMotion = !!opts.reduceMotion
  conversationAnchor =
    opts.column === undefined
      ? undefined
      : { left: opts.column.left, width: opts.column.width, inRightbar: !!opts.column.inRightbar }
  const tabs = (opts.tabs || []).map(tab => ({ ...tab, contentId: tab.contentId ?? `c-${tab.id}` }))
  const hostTerminals = []
  const bindCalls = []
  const bindings = new Map()
  const exitedIds = new Set(opts.exited || [])
  for (const [tabId, terminalId] of Object.entries(opts.bindings || {})) {
    bindings.set(`c-${tabId}`, terminalId)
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
  const remoteCalls = { environment: 0, create: [], close: [] }
  const timers = []
  const state = {
    expanded: opts.expanded ?? false,
    activeId: opts.activeId ?? null,
    counter: tabs.length,
    calls: [],
    mounted: opts.mounted ?? null,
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
  const notify = set => {
    for (const fn of set) fn()
  }
  const notifyOpenTabs = () => notify(openTabsListeners)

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
        element: makeFloatElement(`float-${tabId}`, rect),
      })
      state.calls.push(`float:${tabId}`)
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
        return { ok: true, value: info }
      },
      async close(sessionId, id) {
        remoteCalls.close.push(id)
        const index = hostTerminals.findIndex(info => info.id === id)
        if (index >= 0) hostTerminals.splice(index, 1)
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
  let configPage = null
  let dictionaries = undefined
  const cleanups = []
  const ctx = {
    sidebarRight: sidebar,
    remote,
    webTerminals,
    get: name => (name === 'theme' ? { getTheme: () => ({ fontSizes: { terminal: 13 } }) } : undefined),
    timer: {
      timeout(fn, delay) {
        const entry = { fn, delay, cancelled: false }
        timers.push(entry)
        return () => {
          entry.cancelled = true
        }
      },
    },
    locale: {
      getSnapshot: () => ({ active: dshLocale, revision: localeRevision, locales: [] }),
      register: (_namespace, dicts) => {
        dictionaries = dicts
        localeRegisterCalls += 1
        localeRevision += 1
        return () => {}
      },
    },
    shortcuts: {
      register(cmd) {
        command = cmd
        return () => {}
      },
    },
    slots: {
      inject: (key, cb) => {
        cb()
        return () => {}
      },
      register(options, component) {
        configPage = { options, component }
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
    sidebar,
    state,
    tabs,
    cleanups,
    dictionaries,
    remoteCalls,
    hostTerminals,
    bindCalls,
    remote,
    timers,
    frames,
    listeners: {
      prewarm: prewarmListeners,
      language: languageListeners,
      mounted: mountedListeners,
      openTabs: openTabsListeners,
    },
    configPage,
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
    notifyOpenTabs,
    async run() {
      const resolution = command.resolve()
      if (resolution.status !== 'handled') return resolution
      await resolution.run()
      return resolution
    },
    fireTimer(index = timers.length - 1) {
      timers[index].fn()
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
  const resolution = env.command.resolve()
  assert.equal(resolution.status, 'blocked')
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
  const entry = movePanel('t1', { x: 0, y: 520, width: 1200, height: 280 })
  animations.length = 0
  globalThis.document.activeElement = {
    paneId: entry.paneId,
    blur() {
      blurCalls.push('blurred')
    },
  }
  await env.run() // hide
  assert.equal(animations.length, 1, 'one slide-out animation')
  assert.ok(animations[0].keyframes[1].transform.includes('100%'))
  assert.ok(animations[0].cancelled, 'animation released once concealed')
  assert.ok(floatRegistry.has('t1'), 'still floated: nothing moved to the right sidebar')
  assert.ok(!env.state.calls.some(call => call.startsWith('dock:')), 'right sidebar untouched')
  assert.equal(env.state.expanded, true, 'right column expansion unchanged')
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, 'hidden')
  assert.equal(element.getAttribute('aria-hidden'), 'true')
  assert.equal(element.inert, true)
  assert.deepEqual(blurCalls, ['blurred'], 'focus left the hidden panel')
  assert.equal(JSON.parse(storage.get('dsh.terminal-toggle.concealed.v1')).s1, 't1')
})

test('bottom: a concealed panel slides back up and regains focus', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run() // float
  await env.run() // conceal
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden')
  animations.length = 0
  await env.run() // reveal in place
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, '')
  assert.equal(element.style.transform, '')
  assert.equal(element.getAttribute('aria-hidden'), null)
  assert.equal(element.inert, false)
  assert.equal(animations.length, 1, 'one slide-in animation')
  assert.ok(animations[0].keyframes[0].transform.includes('100%'))
  assert.deepEqual(focusCalls, ['float-t1'])
  assert.equal(storage.get('dsh.terminal-toggle.concealed.v1'), '{}')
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

test('bottom: a rectangle recorded before the window shrank is replaced, not reused', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }] })
  await env.run() // float at the 800px-height default
  movePanel('t1', { x: 0, y: 520, width: 1200, height: 280 })
  globalThis.window.innerHeight = 300
  await env.run() // hide: the stale rectangle is below the new viewport
  globalThis.window.innerHeight = 800
  floatRegistry.delete('t1') // dock it by hand
  await env.run() // show: re-float with the rectangle recorded at 300px
  assert.deepEqual(floatRegistry.get('t1').rect, { x: 0, y: 140, width: 1200, height: 160 })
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

test('bottom: a remembered height is kept while the width follows the column', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, column: { left: 260, width: 640 } })
  await env.run() // float
  movePanel('t1', { x: 260, y: 400, width: 640, height: 400 })
  await env.run() // hide: records the live rectangle
  floatRegistry.delete('t1') // the person docks the panel back by hand
  await env.run() // show: re-floats
  const rect = floatRegistry.get('t1').rect
  assert.equal(rect.x, 260)
  assert.equal(rect.width, 640)
  assert.equal(rect.y, 400)
  assert.equal(rect.height, 400, 'the dragged height is remembered')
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

test('bottom: every open removes the dock and resize controls', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run() // float
  for (const frame of env.frames.splice(0)) frame()
  const first = floatRegistry.get('t1').element
  assert.equal(first.chrome.dock.removed, true, 'the dock-back button is gone after floating')
  assert.equal(first.chrome.resize.removed, true, 'the corner resize grip is gone after floating')
  await env.run() // conceal
  first.chrome.dock.removed = false
  first.chrome.resize.removed = false
  await env.run() // open
  const { chrome } = floatRegistry.get('t1').element
  assert.equal(chrome.dock.removed, true, 'the controls are removed again when the panel reopens')
  assert.equal(chrome.resize.removed, true)
})

test('bottom: a same-numbered floating tab in another session is ignored', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], bindings: { t1: 'term-1' } })
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  const local = { paneId: 'float-t1', rect, element: makeFloatElement('float-t1', rect) }
  floatRegistry.set('t1', local)
  const background = addBackgroundFloat('t1', 's0', rect)
  await env.run()
  assert.equal(local.element.style.visibility, 'hidden', 'the current session panel is concealed')
  assert.notEqual(background.element.style.visibility, 'hidden', 'the background session panel is untouched')
})

test('floating a new tab removes chrome only from its own session pane', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  const background = addBackgroundFloat('tab1', 's0', { x: 0, y: 520, width: 1200, height: 280 })
  await env.run()
  for (const frame of env.frames.splice(0)) frame()
  const local = floatRegistry.get('tab1').element
  assert.equal(local.chrome.dock.removed, true)
  assert.equal(local.chrome.resize.removed, true)
  assert.equal(background.element.chrome.dock.removed, false, 'the background pane keeps its chrome')
  assert.equal(background.element.chrome.resize.removed, false)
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

test('a concealed panel is re-hidden after a reload', () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }],
    expanded: false,
    concealed: { s1: 't1' },
  })
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  floatRegistry.set('t1', { paneId: 'float-t1', rect, element: makeFloatElement('float-t1', rect) })
  assert.equal(env.frames.length, 1, 'enforcement scheduled')
  for (const frame of env.frames.splice(0)) frame()
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, 'hidden')
  assert.equal(element.inert, true)
})

test('a reloaded hidden terminal is revealed before another terminal is chosen', async () => {
  const env = buildEnv({
    tabs: [
      { id: 't1', kind: 'terminal' },
      { id: 't2', kind: 'terminal' },
    ],
    activeId: 't2',
    bindings: { t1: 'term-1', t2: 'term-2' },
    concealed: { s1: 't1' },
  })
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  floatRegistry.set('t1', { paneId: 'float-t1', rect, element: makeFloatElement('float-t1', rect) })
  for (const frame of env.frames.splice(0)) frame()
  const hidden = floatRegistry.get('t1').element
  assert.equal(hidden.style.visibility, 'hidden')
  await env.run()
  assert.equal(hidden.style.visibility, '', 'the recorded hidden panel is shown')
  assert.ok(!floatRegistry.has('t2'), 'the other active terminal stays docked')
  assert.equal(storage.get('dsh.terminal-toggle.concealed.v1'), '{}')
})

test('dispose reveals every tracked hidden panel in a session', async () => {
  const env = buildEnv({
    tabs: [
      { id: 't1', kind: 'terminal' },
      { id: 't2', kind: 'terminal' },
    ],
    bindings: { t1: 'term-1', t2: 'term-2' },
    concealed: { s1: ['t1', 't2'] },
  })
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  for (const id of ['t1', 't2']) {
    floatRegistry.set(id, { paneId: `float-${id}`, rect, element: makeFloatElement(`float-${id}`, rect) })
  }
  for (const frame of env.frames.splice(0)) frame()
  const elements = ['t1', 't2'].map(id => floatRegistry.get(id).element)
  assert.ok(elements.every(element => element.style.visibility === 'hidden'))
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  assert.ok(elements.every(element => element.style.visibility === ''))
  assert.equal(storage.get('dsh.terminal-toggle.concealed.v1'), '{}')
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
  assert.ok(!floatRegistry.has('t1'), 'the stale target was not floated')
  assert.ok(!env.state.calls.some(call => call.startsWith('float:')))
})

test('toggle: a terminal created for a stale target is closed without opening a tab', async () => {
  const env = buildEnv({ tabs: [] })
  const create = env.remote.terminal.create
  env.remote.terminal.create = async (...args) => {
    const result = await create(...args)
    env.sidebar.isTargetCurrent = () => false
    return result
  }
  await env.run()
  await flush()
  assert.equal(env.tabs.length, 0, 'no tab is opened in the replacement session')
  assert.equal(env.remoteCalls.create.length, 1)
  assert.deepEqual(env.remoteCalls.close, [env.remoteCalls.create[0].id], 'the unused terminal is closed')
  assert.equal(env.hostTerminals.length, 0)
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
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  release()
  await running
  assert.ok(!floatRegistry.has('t1'), 'disposal prevents the stale continuation from floating')
  assert.ok(!env.state.calls.some(call => call.startsWith('float:')))
})

test('dispose during a hide animation cancels the concealment', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], bindings: { t1: 'term-1' } })
  await env.run() // float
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
  for (const cleanup of [...env.cleanups].reverse()) if (typeof cleanup === 'function') cleanup()
  await hiding
  assert.equal(hideAnimation.cancelled, true)
  assert.notEqual(element.style.visibility, 'hidden', 'the panel was not concealed after cleanup')
  assert.equal(storage.get('dsh.terminal-toggle.concealed.v1'), '{}')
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

test('dispose reveals concealed panels and clears state', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }] })
  await env.run()
  await env.run() // conceal
  const element = floatRegistry.get('t1').element
  assert.equal(element.style.visibility, 'hidden')
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  assert.equal(element.style.visibility, '')
  assert.equal(storage.get('dsh.terminal-toggle.concealed.v1'), '{}')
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
  env.setLanguage('en')
  assert.equal(env.localeRegisterCalls(), 2, 're-registered to refresh locale-bound outlets')
  assert.equal(env.command.label(), 'Toggle terminal')
  env.setLanguage('auto')
  assert.equal(env.command.label(), '切换终端')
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
    t: key => `dsh:${key}`,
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

function statusText() {
  const status = findAll(pageTree, 'span').find(node => node.props && node.props.role === 'status')
  return status ? status.children[0] : undefined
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

test('config page: a saved English override renders English copy', () => {
  const env = buildEnv({ language: 'en', dshLocale: 'zh' })
  mountPage(env, {
    form: {
      state: { status: 'ready', writable: true, revision: 0, value: { language: 'en' } },
      mutate: async () => true,
    },
  })
  const save = findAll(pageTree, 'button')[0]
  assert.equal(save.children[0], 'Save')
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
        ...source.matchAll(/\bt\(['"]([A-Za-z0-9_]+)['"]\)/g),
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
