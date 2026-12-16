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
const paneRegistry = new Map()
const noChip = new Set()
const animations = []
const focusCalls = []
const blurCalls = []
const storage = new Map()
const frames = []
let reduceMotion = false
let captured = null

globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length }
globalThis.cancelAnimationFrame = (id) => { if (frames[id - 1]) frames[id - 1] = () => {} }
globalThis.window = {
  __ModuleLoader__: { load(reg) { captured = reg } },
  innerWidth: 1200,
  innerHeight: 800,
  matchMedia() { return { matches: reduceMotion } },
}
globalThis.localStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null },
  setItem(key, value) { storage.set(key, String(value)) },
}
globalThis.document = {
  activeElement: null,
  documentElement: {},
  querySelector(selector) {
    const match = /\[data-(dockkit-tab|sidebar-right-tab)="([^"]*)"\]/.exec(selector)
    const attribute = match && match[1]
    const tabId = match && match[2]
    if (!tabId) return null
    if (attribute === 'sidebar-right-tab') {
      const entry = floatRegistry.get(tabId)
      return entry ? { closest(sel) { return sel === '[data-dockkit-float]' ? entry.element : null } } : null
    }
    if (noChip.has(tabId)) return null
    if (floatRegistry.has(tabId)) {
      const entry = floatRegistry.get(tabId)
      return {
        closest(sel) { return sel === '[data-dockkit-float]' ? entry.element : null },
        getAttribute(name) { return name === 'data-dockkit-tab' ? tabId : null },
      }
    }
    // An unregistered docked tab shares the default single pane.
    const paneId = paneRegistry.get(tabId) ?? 'dock1'
    const pane = { getAttribute(name) { return name === 'data-dockkit-pane' ? paneId : null } }
    return {
      closest(sel) { return sel === '[data-dockkit-pane]' ? pane : null },
      getAttribute(name) { return name === 'data-dockkit-tab' ? tabId : null },
    }
  },
}

let hookStates = []
let hookCursor = 0
let pendingEffects = []
let pageComponent = null
let pagePropsCurrent = null
let pageTree = null

function rerender() {
  if (pageComponent === null) return
  hookCursor = 0
  pendingEffects = []
  pageTree = pageComponent(pagePropsCurrent)
  hookCursor = 0
  for (const setup of pendingEffects.splice(0)) setup()
}

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState(initial) {
    const index = hookCursor++
    if (!Object.hasOwn(hookStates, index)) hookStates[index] = initial
    const set = (next) => {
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
    const changed = previous === undefined || deps === undefined
      || deps.length !== previous.length || deps.some((value, i) => !Object.is(value, previous[i]))
    if (!changed) return
    hookStates[index] = deps
    pendingEffects.push(setup)
  },
}

await import(pathToFileURL(path.resolve(import.meta.dirname, '../client.js')).href)
assert.ok(captured, 'client.js registered a module factory')
const plugin = captured.factory((name) => {
  assert.equal(name, 'react')
  return fakeReact
})
assert.deepEqual(plugin.inject, ['locale', 'shortcuts', 'sidebarRight', 'slots', 'remote', 'remote.terminal', 'webTerminals', 'timer'])

function makeFloatElement(paneId, rect) {
  const attributes = new Map()
  return {
    dataset: { dockkitFloat: paneId },
    style: {},
    inert: false,
    getBoundingClientRect: () => rect,
    setAttribute(name, value) { attributes.set(name, value) },
    removeAttribute(name) { attributes.delete(name) },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null },
    contains(node) { return !!node && node.paneId === paneId },
    querySelector(selector) {
      return selector === '.xterm textarea' ? { focus() { focusCalls.push(paneId) } } : null
    },
    animate(keyframes, options) {
      const animation = { paneId, keyframes, options, cancelled: false, finished: Promise.resolve(), cancel() { this.cancelled = true } }
      animations.push(animation)
      return animation
    },
  }
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

function buildEnv(opts = {}) {
  floatRegistry.clear()
  paneRegistry.clear()
  if (opts.panes) for (const [tabId, paneId] of Object.entries(opts.panes)) paneRegistry.set(tabId, paneId)
  noChip.clear()
  if (opts.noChip) for (const tabId of opts.noChip) noChip.add(tabId)
  animations.length = 0
  focusCalls.length = 0
  blurCalls.length = 0
  frames.length = 0
  storage.clear()
  if (opts.concealed) storage.set('dsh.terminal-toggle.concealed.v1', JSON.stringify(opts.concealed))
  globalThis.document.activeElement = null
  reduceMotion = !!opts.reduceMotion
  const tabs = (opts.tabs || []).map(tab => ({ ...tab }))
  const hostTerminals = []
  const bindCalls = []
  const remoteCalls = { environment: 0, create: [], close: [], shells: 0, recover: [] }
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
  let position = opts.position ?? 'right'
  let prewarmValue = opts.prewarm ?? false
  let languageValue = opts.language ?? 'auto'
  const dshLocale = opts.dshLocale ?? 'zh'
  let localeRevision = 0
  let localeRegisterCalls = 0
  const positionListeners = new Set()
  const prewarmListeners = new Set()
  const languageListeners = new Set()
  const mountedListeners = new Set()
  const openTabsListeners = new Set()
  const notify = (set) => { for (const fn of set) fn() }
  const notifyOpenTabs = () => notify(openTabsListeners)

  const sidebar = {
    tabsIn: () => tabs,
    active: () => tabs.find(tab => tab.id === state.activeId),
    isExpanded: () => state.expanded,
    toggleExpanded() { state.expanded = !state.expanded; state.calls.push('toggleExpanded') },
    focus(id) { state.activeId = id; state.calls.push('focus:' + id) },
    close(tabId) {
      const index = tabs.findIndex(tab => tab.id === tabId)
      if (index >= 0) tabs.splice(index, 1)
      for (const [floatedTab] of floatRegistry) if (floatedTab === tabId) floatRegistry.delete(floatedTab)
      if (state.activeId === tabId) state.activeId = tabs[0] ? tabs[0].id : null
      if (tabs.length === 0) state.expanded = false
      state.calls.push('close:' + tabId)
      notifyOpenTabs()
    },
    openTab(kind, options = {}) {
      if (options.replaceTab !== undefined) {
        const replaced = tabs.findIndex(tab => tab.id === options.replaceTab)
        if (replaced >= 0) tabs.splice(replaced, 1)
      }
      state.counter += 1
      const id = 'tab' + state.counter
      const tab = { id, kind, contentId: 'c-' + id, params: options.params, options }
      tabs.push(tab)
      state.activeId = tab.id
      state.expanded = true
      state.calls.push('openTab:' + tab.id)
      notifyOpenTabs()
      return tab
    },
    openTabFromTarget(kind) {
      state.counter += 1
      const id = 'tab' + state.counter
      const tab = { id, kind, contentId: 'c-' + id }
      tabs.push(tab)
      state.activeId = tab.id
      state.expanded = true
      state.calls.push('openTabFromTarget:' + tab.id)
      notifyOpenTabs()
      return tab
    },
    float(tabId, rect) {
      floatRegistry.set(tabId, { paneId: 'float-' + tabId, rect, element: makeFloatElement('float-' + tabId, rect) })
      state.calls.push('float:' + tabId)
    },
    dock(paneId) {
      for (const [tabId, entry] of floatRegistry) {
        if (entry.paneId === paneId) floatRegistry.delete(tabId)
      }
      state.expanded = true // the real unfloatPane expands the column
      state.calls.push('dock:' + paneId)
    },
    commandTarget: () => {
      if (state.noSession) return undefined
      const tabId = state.activeId
      const floated = floatRegistry.get(tabId)
      return {
        sessionId: 's1',
        paneId: floated ? floated.paneId : (paneRegistry.get(tabId) ?? 'dock1'),
        host: floated ? 'float' : 'dock',
        tabId, occurrence: {}, navigationRevision: 0,
      }
    },
    isTargetCurrent: () => true,
    mounted: {
      getSnapshot: () => state.mounted,
      subscribe(fn) { mountedListeners.add(fn); return () => mountedListeners.delete(fn) },
    },
    openTabs: {
      getSnapshot: () => tabs.map(tab => ({ sessionId: 's1', tabId: tab.id, kind: tab.kind, contentId: 'c-' + tab.id })),
      subscribe(fn) { openTabsListeners.add(fn); return () => openTabsListeners.delete(fn) },
    },
  }
  const remote = {
    terminal: {
      async environment() {
        remoteCalls.environment += 1
        return { ok: true, value: { cwd: '/w', maxInputBytes: 1e6, maxBufferedBytes: 1e6, maxCols: 500, maxRows: 200, scrollback: 1000 } }
      },
      async create(sessionId, request) {
        remoteCalls.create.push({ ...request })
        if (!state.createOk) return { ok: false, error: { message: 'create failed' } }
        const info = {
          id: request.id, title: 'zsh', cwd: '/w', cols: request.cols, rows: request.rows,
          state: 'running', exitCode: null, origin: 'user', control: 'user',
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
      async shells() {
        remoteCalls.shells += 1
        return { ok: true, value: [] }
      },
    },
  }
  const webTerminals = {
    async recover(sessionId, refresh) {
      remoteCalls.recover.push(!!refresh)
      return hostTerminals.map(info => ({ ...info }))
    },
    bind(sessionId, contentId, id) {
      bindCalls.push({ sessionId, contentId, id })
    },
  }
  const config = {
    position: {
      get: () => position,
      subscribe(fn) { positionListeners.add(fn); return () => positionListeners.delete(fn) },
    },
    prewarm: {
      get: () => prewarmValue,
      subscribe(fn) { prewarmListeners.add(fn); return () => prewarmListeners.delete(fn) },
    },
    language: {
      get: () => languageValue,
      subscribe(fn) { languageListeners.add(fn); return () => languageListeners.delete(fn) },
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
    get: (name) => name === 'theme' ? { getTheme: () => ({ fontSizes: { terminal: 13 } }) } : undefined,
    timer: {
      timeout(fn, delay) {
        const entry = { fn, delay, cancelled: false }
        timers.push(entry)
        return () => { entry.cancelled = true }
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
    shortcuts: { register(cmd) { command = cmd; return () => {} } },
    slots: {
      inject: (key, cb) => { cb(); return () => {} },
      register(options, component) { configPage = { options, component }; return () => {} },
    },
    effect(setup) { const cleanup = setup(); cleanups.push(cleanup); return cleanup },
  }
  plugin.apply(ctx, config)
  return {
    command, sidebar, state, tabs, config, cleanups, dictionaries, remoteCalls, hostTerminals, bindCalls, timers,
    frames,
    listeners: { position: positionListeners, prewarm: prewarmListeners, language: languageListeners, mounted: mountedListeners, openTabs: openTabsListeners },
    configPage,
    setPosition(next) { position = next; notify(positionListeners) },
    setPrewarm(next) { prewarmValue = next; notify(prewarmListeners) },
    setLanguage(next) { languageValue = next; notify(languageListeners) },
    localeRegisterCalls: () => localeRegisterCalls,
    setMounted(next) { state.mounted = next; notify(mountedListeners) },
    notifyOpenTabs,
    async run() {
      const resolution = command.resolve()
      if (resolution.status !== 'handled') return resolution
      await resolution.run()
      return resolution
    },
    fireTimer(index = timers.length - 1) { timers[index].fn() },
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

test('right: the sole terminal collapses the sidebar, and the next press reveals it', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: true, activeId: 't1' })
  await env.run()
  assert.equal(env.state.expanded, false)
  assert.equal(floatRegistry.size, 0)
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
  assert.equal(env.tabs.length, 1, 'the terminal tab was not recreated')
})

test('right: hidden terminal is revealed and focused', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
})

test('right: a collapsed sidebar with several terminals reveals the active one', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 't2', kind: 'terminal' }],
    expanded: true, activeId: 't1',
  })
  await env.run() // t1 was active; the next press hides and remembers it
  await env.run()
  assert.equal(env.state.activeId, 't1')
  env.state.activeId = 't2'
  env.sidebar.toggleExpanded() // collapsed with t2 active
  env.state.calls.length = 0
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't2')
})

test('right: no terminal creates one by identity without shell discovery', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  await env.run()
  assert.equal(env.tabs.length, 1)
  assert.equal(env.tabs[0].kind, 'terminal')
  assert.equal(env.remoteCalls.create.length, 1)
  assert.equal(env.remoteCalls.shells, 0, 'no full shell discovery')
  assert.equal(env.remoteCalls.recover.length, 1)
  assert.deepEqual(env.tabs[0].options.params, { terminalId: env.remoteCalls.create[0].id })
  assert.deepEqual(env.remoteCalls.create[0].cols, 80)
  assert.deepEqual(env.remoteCalls.create[0].rows, 24)
  assert.ok(env.state.calls.includes('focus:' + env.tabs[0].id))
})

test('right: opening a terminal replaces a guide tab', async () => {
  const env = buildEnv({ tabs: [{ id: 'g1', kind: 'guide' }], expanded: true, activeId: 'g1' })
  await env.run()
  const created = env.tabs.find(tab => tab.kind === 'terminal')
  assert.ok(created)
  assert.equal(created.options.replaceTab, 'g1')
  assert.ok(!env.tabs.some(tab => tab.id === 'g1'), 'the guide placeholder was replaced')
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, created.id)
})

test('right: the creation-failure fallback replaces a guide tab', async () => {
  const env = buildEnv({
    tabs: [{ id: 'g1', kind: 'guide' }], expanded: true, activeId: 'g1', createOk: false,
  })
  await env.run()
  assert.ok(!env.tabs.some(tab => tab.id === 'g1'), 'the guide placeholder was replaced')
  const opened = env.tabs.find(tab => tab.kind === 'terminal')
  assert.ok(opened, 'the fallback opens a terminal tab')
  assert.equal(opened.options.replaceTab, 'g1')
  assert.ok(env.state.calls.some(call => call.startsWith('openTab:')), 'opened through openTab')
  assert.ok(!env.state.calls.some(call => call.startsWith('openTabFromTarget:')), 'no guide replacement flow')
})

test('right: expanded non-terminal tab switches focus to the terminal', async () => {
  const env = buildEnv({
    tabs: [{ id: 'f1', kind: 'files' }, { id: 't1', kind: 'terminal' }],
    expanded: true, activeId: 'f1',
  })
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
})

test('right: a collapsed sidebar with another active tab reveals the existing terminal', async () => {
  const env = buildEnv({
    tabs: [{ id: 'f1', kind: 'files' }, { id: 't1', kind: 'terminal' }],
    expanded: false, activeId: 'f1',
  })
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
  assert.deepEqual(env.tabs.map(tab => tab.id), ['f1', 't1'])
  assert.equal(env.remoteCalls.create.length, 0, 'the existing terminal is reused')
})

test('right: an active terminal with other tabs switches to another tab and keeps the sidebar open', async () => {
  const env = buildEnv({
    tabs: [{ id: 'f1', kind: 'files' }, { id: 't1', kind: 'terminal' }],
    expanded: true, activeId: 't1',
  })
  await env.run()
  assert.equal(env.state.expanded, true, 'the sidebar was not collapsed')
  assert.equal(env.state.activeId, 'f1', 'the terminal view gave way to the other tab')
  assert.ok(!env.state.calls.includes('toggleExpanded'))
  assert.equal(env.tabs.length, 2, 'no tab was closed')
  assert.ok(env.tabs.some(tab => tab.id === 't1'), 'the terminal tab stays open and alive')
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1', 'pressing again returns to the terminal')
})

test('right: opening a terminal beside other tabs leaves them intact and toggles only the terminal', async () => {
  const env = buildEnv({
    tabs: [{ id: 'f1', kind: 'files' }, { id: 'b1', kind: 'browser' }],
    expanded: true, activeId: 'f1',
  })
  await env.run()
  const created = env.tabs.find(tab => tab.kind === 'terminal')
  assert.ok(created, 'a terminal was created')
  assert.ok(env.tabs.some(tab => tab.id === 'f1'), 'files tab remains open')
  assert.ok(env.tabs.some(tab => tab.id === 'b1'), 'browser tab remains open')
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, created.id)
  assert.ok(!env.state.calls.includes('toggleExpanded'))
  await env.run()
  assert.equal(env.state.expanded, true, 'hiding the terminal does not collapse the sidebar')
  assert.equal(env.state.activeId, 'f1', 'the previously focused content returns')
  assert.ok(env.tabs.some(tab => tab.id === created.id), 'the terminal tab was hidden, not closed')
  await env.run()
  assert.equal(env.state.activeId, created.id, 'the same terminal is shown again')
})

test('right: several terminals beside a file hide only the active terminal', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 't2', kind: 'terminal' }, { id: 'f1', kind: 'files' }],
    expanded: true, activeId: 't1',
  })
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 'f1')
  assert.ok(!env.state.calls.includes('toggleExpanded'))
  assert.ok(env.tabs.some(tab => tab.id === 't1'), 'the active terminal tab stays open')
  assert.ok(env.tabs.some(tab => tab.id === 't2'), 'the other terminal tab is untouched')
  await env.run()
  assert.equal(env.state.activeId, 't1', 'the same terminal is shown again')
})

test('right: a terminal alone in a split pane closes only its tab', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 'f1', kind: 'files' }],
    expanded: true, activeId: 't1', panes: { t1: 'p1', f1: 'p2' },
  })
  await env.run()
  assert.equal(env.state.expanded, true, 'the other pane keeps the column open')
  assert.equal(env.state.activeId, 'f1')
  assert.ok(env.state.calls.includes('close:t1'), 'the terminal tab is closed')
  assert.ok(!env.state.calls.includes('toggleExpanded'))
  assert.ok(env.tabs.some(tab => tab.id === 'f1'), 'the other pane is untouched')
  await env.run()
  assert.ok(env.tabs.some(tab => tab.kind === 'terminal'), 'the next press opens a terminal again')
  assert.equal(env.tabs.find(tab => tab.kind === 'terminal').id, env.state.activeId)
})

test('right: a split pane sharing the terminal with a file switches tabs instead of closing', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 'f1', kind: 'files' }],
    expanded: true, activeId: 't1', panes: { t1: 'p1', f1: 'p1' },
  })
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 'f1')
  assert.ok(!env.state.calls.some(call => call.startsWith('close:')), 'the terminal tab stays alive')
  assert.ok(env.tabs.some(tab => tab.id === 't1'))
})

test('right: a floating terminal closes only itself', async () => {
  const env = buildEnv({
    tabs: [{ id: 'f1', kind: 'files' }, { id: 't1', kind: 'terminal' }],
    expanded: true, activeId: 't1',
  })
  const rect = { x: 300, y: 120, width: 500, height: 360 }
  env.sidebar.float('t1', rect)
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 'f1')
  assert.ok(env.state.calls.includes('close:t1'))
  assert.ok(!env.state.calls.includes('toggleExpanded'))
  assert.ok(env.tabs.some(tab => tab.id === 'f1'))
})

test('right: a docked terminal beside a floating tab collapses the column, not the other tab', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 'f1', kind: 'files' }],
    expanded: true, activeId: 't1',
  })
  env.sidebar.float('f1', { x: 300, y: 120, width: 500, height: 360 })
  await env.run()
  assert.equal(env.state.expanded, false)
  assert.ok(!env.state.calls.some(call => call.startsWith('close:')), 'the terminal tab stays alive')
  assert.ok(env.tabs.some(tab => tab.id === 'f1'), 'the floating tab is untouched')
  assert.ok(floatRegistry.has('f1'), 'the floating tab is still floating')
})

test('right: a lone split terminal closes via the captured target even without its DOM chip', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 'f1', kind: 'files' }],
    expanded: true, activeId: 't1', panes: { t1: 'p1', f1: 'p2' }, noChip: ['t1'],
  })
  await env.run()
  assert.ok(env.state.calls.includes('close:t1'), 'the target pane, not the missing DOM chip, drives the close')
  assert.ok(!env.state.calls.includes('toggleExpanded'))
  assert.ok(env.tabs.some(tab => tab.id === 'f1'), 'the other pane is untouched')
})

test('bottom: no terminal creates at the panel grid, floats it, and restores the collapsed sidebar', async () => {
  const env = buildEnv({ tabs: [], expanded: false, position: 'bottom' })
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
  assert.equal(env.remoteCalls.shells, 0)
})

test('bottom: docked terminal floats to the bottom', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  await env.run()
  assert.ok(floatRegistry.has('t1'))
  assert.equal(env.state.expanded, false)
})

test('bottom: floated terminal slides down and stays concealed in place', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: true, position: 'bottom' })
  await env.run() // float the docked terminal; the expanded right column stays as it was
  assert.ok(floatRegistry.has('t1'))
  const entry = floatRegistry.get('t1')
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  entry.rect = rect
  entry.element = makeFloatElement(entry.paneId, rect)
  animations.length = 0
  globalThis.document.activeElement = { paneId: entry.paneId, blur() { blurCalls.push('blurred') } }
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
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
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
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom', reduceMotion: true })
  await env.run()
  animations.length = 0
  await env.run()
  assert.equal(animations.length, 0)
  assert.ok(floatRegistry.has('t1'))
  assert.equal(floatRegistry.get('t1').element.style.visibility, 'hidden')
})

test('bottom: remembers the panel rectangle when the terminal is docked again', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  await env.run()
  const first = floatRegistry.get('t1').rect
  const rect = { x: 0, y: 400, width: 1200, height: 400 }
  const entry = floatRegistry.get('t1')
  entry.rect = rect
  entry.element = makeFloatElement(entry.paneId, rect)
  await env.run() // hide -> caches the live rect
  floatRegistry.delete('t1') // the person docks the panel back by hand
  await env.run() // show -> floats again with the remembered rect
  assert.deepEqual(floatRegistry.get('t1').rect, rect)
  assert.notDeepEqual(first, rect)
})

test('bottom: a rectangle recorded before the window shrank is replaced, not reused', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], position: 'bottom' })
  await env.run() // float at the 800px-height default
  const entry = floatRegistry.get('t1')
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  entry.rect = rect
  entry.element = makeFloatElement(entry.paneId, rect)
  globalThis.window.innerHeight = 300
  await env.run() // hide: the stale rectangle is below the new viewport
  globalThis.window.innerHeight = 800
  floatRegistry.delete('t1') // dock it by hand
  await env.run() // show: re-float with the rectangle recorded at 300px
  assert.deepEqual(floatRegistry.get('t1').rect, { x: 0, y: 140, width: 1200, height: 160 })
})

test('switching position back to right reveals and docks a floated terminal', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  await env.run() // float
  await env.run() // conceal
  env.setPosition('right')
  assert.equal(floatRegistry.size, 0, 'docked back on config change')
  assert.equal(env.state.expanded, true, 'docking reveals the terminal in the right column')
  assert.equal(storage.get('dsh.terminal-toggle.concealed.v1'), '{}')
})

test('a concealed panel is re-hidden after a reload', () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom',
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

test('create failure falls back to the built-in flow', async () => {
  const env = buildEnv({ tabs: [], expanded: false, position: 'bottom', createOk: false })
  await env.run()
  assert.ok(env.state.calls.some(call => call.startsWith('openTabFromTarget')))
  assert.equal(env.tabs.length, 1)
  assert.ok(floatRegistry.has(env.tabs[0].id), 'fallback tab floated')
})

test('prewarm creates a terminal in the background and the toggle adopts it', async () => {
  const env = buildEnv({ tabs: [], expanded: false, position: 'bottom', prewarm: true, mounted: 's1' })
  assert.equal(env.timers.length, 1, 'idle prewarm scheduled')
  assert.equal(env.timers[0].delay, 800)
  env.fireTimer()
  await flush()
  assert.equal(env.remoteCalls.create.length, 1)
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

test('right: the opened terminal tab is bound to its terminal', async () => {
  const env = buildEnv({ tabs: [], expanded: false })
  await env.run()
  assert.equal(env.bindCalls.length, 1)
  assert.deepEqual(env.bindCalls[0], {
    sessionId: 's1', contentId: env.tabs[0].contentId, id: env.remoteCalls.create[0].id,
  })
})

test('dispose releases every layout subscription', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], position: 'bottom' })
  await env.run()
  assert.ok(env.listeners.position.size > 0)
  assert.ok(env.listeners.mounted.size > 0)
  assert.ok(env.listeners.openTabs.size > 0)
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  assert.equal(env.listeners.position.size, 0)
  assert.equal(env.listeners.mounted.size, 0)
  assert.equal(env.listeners.openTabs.size, 0)
})

test('dispose after a right-mode hide clears the right-mode memory without error', async () => {
  const env = buildEnv({
    tabs: [{ id: 't1', kind: 'terminal' }, { id: 'f1', kind: 'files' }],
    expanded: true, activeId: 't1',
  })
  await env.run() // hide the terminal, remembering it in rightState
  assert.equal(env.state.activeId, 'f1')
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  assert.equal(env.listeners.position.size, 0)
  assert.equal(env.listeners.openTabs.size, 0)
})

test('dispose reveals concealed panels and clears state', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], position: 'bottom' })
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
  const walk = (candidate) => {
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
    t: key => 'dsh:' + key,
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
  hookCursor = 0
  pendingEffects = []
  pageTree = pageComponent(pagePropsCurrent)
  hookCursor = 0
  for (const setup of pendingEffects.splice(0)) setup()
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
  assert.equal(selects.length, 2, 'position and language selects')
  assert.equal(selects[1].props.value, 'auto')
  assert.deepEqual(selects[1].children.map(option => option.props.value), ['auto', 'zh', 'en'])
})

test('config page: a saved English override renders English copy', () => {
  const env = buildEnv({ language: 'en', dshLocale: 'zh' })
  mountPage(env, { form: { state: { status: 'ready', writable: true, revision: 0, value: { language: 'en' } }, mutate: async () => true } })
  const save = findAll(pageTree, 'button')[0]
  assert.equal(save.children[0], 'Save')
})

test('config page: without an injected face it falls back to the namespace translate', () => {
  const env = buildEnv({ dshLocale: 'en' })
  mountPage(env, { translate: undefined })
  const save = findAll(pageTree, 'button')[0]
  assert.equal(save.children[0], 'dsh:save')
})

test('config page: save sends only the changed field with the revision it read', async () => {
  const env = buildEnv({ language: 'en' })
  const calls = []
  mountPage(env, { form: { state: { status: 'ready', writable: true, revision: 3, value: {} }, mutate: async (ops, revision) => { calls.push({ ops, revision }); return true } } })
  assert.equal(findAll(pageTree, 'button')[0].props.disabled, true, 'an unchanged form cannot save')
  findAll(pageTree, 'select')[0].props.onChange({ target: { value: 'bottom' } })
  assert.equal(findAll(pageTree, 'button')[0].props.disabled, false)
  findAll(pageTree, 'button')[0].props.onClick()
  await flush()
  assert.deepEqual(calls, [{ revision: 3, ops: [{ op: 'set', path: ['position'], value: 'bottom' }] }])
  assert.equal(statusText(), 'Saved')
})

test('config page: restore default clears every field through one mutate call', async () => {
  const env = buildEnv({ language: 'en' })
  const calls = []
  mountPage(env, { form: { state: { status: 'ready', writable: true, revision: 7, value: {} }, mutate: async (ops, revision) => { calls.push({ ops, revision }); return true } } })
  findAll(pageTree, 'button')[1].props.onClick()
  await flush()
  assert.deepEqual(calls, [{
    revision: 7,
    ops: [
      { op: 'unset', path: ['position'] },
      { op: 'unset', path: ['prewarm'] },
      { op: 'unset', path: ['language'] },
    ],
  }])
})

test('config page: a refused save reports failure and unlocks the form', async () => {
  const env = buildEnv({ language: 'en' })
  mountPage(env, { form: { state: { status: 'ready', writable: true, revision: 1, value: {} }, mutate: async () => false } })
  findAll(pageTree, 'button')[1].props.onClick()
  await flush()
  assert.equal(statusText(), 'Save failed. Try again.')
  assert.equal(findAll(pageTree, 'button')[1].props.disabled, false, 'the form unlocks after a refusal')
})

test('config page: a synchronous mutate throw still reports failure and unlocks', async () => {
  const env = buildEnv({ language: 'en' })
  mountPage(env, { form: { state: { status: 'ready', writable: true, revision: 1, value: {} }, mutate: () => { throw new Error('boom') } } })
  findAll(pageTree, 'button')[1].props.onClick()
  await flush()
  assert.equal(statusText(), 'Save failed. Try again.')
  assert.equal(findAll(pageTree, 'button')[1].props.disabled, false)
})

test('registers complete English and Chinese dictionaries', () => {
  const env = buildEnv()
  const dicts = env.dictionaries
  assert.ok(dicts, 'dictionaries registered')
  assert.deepEqual(Object.keys(dicts).sort(), ['en', 'zh'])
  assert.deepEqual(Object.keys(dicts.en).sort(), Object.keys(dicts.zh).sort())
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const used = [...new Set([...source.matchAll(/\bt\(['"]([A-Za-z0-9_]+)['"]\)/g)].map(match => match[1]))]
  assert.ok(used.length > 0)
  for (const key of used) {
    assert.equal(typeof dicts.en[key], 'string', 'en has ' + key)
    assert.equal(typeof dicts.zh[key], 'string', 'zh has ' + key)
  }
  assert.deepEqual([...used].sort(), Object.keys(dicts.en).sort(), 'every declared key is used and every used key is declared')
})
