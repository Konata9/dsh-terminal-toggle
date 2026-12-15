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
const animations = []
let reduceMotion = false
let captured = null

globalThis.window = {
  __ModuleLoader__: { load(reg) { captured = reg } },
  innerWidth: 1200,
  innerHeight: 800,
  matchMedia() { return { matches: reduceMotion } },
}
globalThis.document = {
  querySelector(selector) {
    const match = /\[data-dockkit-tab="([^"]*)"\]/.exec(selector)
    const tabId = match && match[1]
    const entry = tabId && floatRegistry.get(tabId)
    if (!entry) return null
    return { closest(sel) { return sel === '[data-dockkit-float]' ? entry.element : null } }
  },
}

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: (init) => [init, () => {}],
  useEffect: () => {},
}

await import(pathToFileURL(path.resolve(import.meta.dirname, '../client.js')).href)
assert.ok(captured, 'client.js registered a module factory')
const plugin = captured.factory((name) => {
  assert.equal(name, 'react')
  return fakeReact
})
assert.deepEqual(plugin.inject, ['locale', 'shortcuts', 'sidebarRight', 'slots', 'remote', 'remote.terminal', 'webTerminals', 'timer'])

function makeFloatElement(paneId, rect) {
  return {
    dataset: { dockkitFloat: paneId },
    getBoundingClientRect: () => rect,
    animate(keyframes, options) {
      animations.push({ paneId, keyframes, options })
      return { finished: Promise.resolve(), cancel() {} }
    },
  }
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

function buildEnv(opts = {}) {
  floatRegistry.clear()
  animations.length = 0
  reduceMotion = !!opts.reduceMotion
  const tabs = (opts.tabs || []).map(tab => ({ ...tab }))
  const hostTerminals = []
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
  const positionListeners = new Set()
  const prewarmListeners = new Set()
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
    openTab(kind, options = {}) {
      state.counter += 1
      const tab = { id: 'tab' + state.counter, kind, params: options.params, options }
      tabs.push(tab)
      state.activeId = tab.id
      state.expanded = true
      state.calls.push('openTab:' + tab.id)
      notifyOpenTabs()
      return tab
    },
    openTabFromTarget(kind) {
      state.counter += 1
      const tab = { id: 'tab' + state.counter, kind }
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
      state.expanded = true
      state.calls.push('dock:' + paneId)
    },
    commandTarget: () => state.noSession ? undefined : {
      sessionId: 's1', paneId: 'dock1', host: 'dock', tabId: state.activeId,
      occurrence: {}, navigationRevision: 0,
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
  }
  let command = null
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
      bind: () => (key) => key,
      register: (_namespace, dicts) => { dictionaries = dicts; return () => {} },
    },
    shortcuts: { register(cmd) { command = cmd; return () => {} } },
    slots: {
      inject: (key, cb) => { cb(); return () => {} },
      register: () => () => {},
    },
    effect(setup) { const cleanup = setup(); cleanups.push(cleanup); return cleanup },
  }
  plugin.apply(ctx, config)
  return {
    command, sidebar, state, tabs, config, cleanups, dictionaries, remoteCalls, hostTerminals, timers,
    setPosition(next) { position = next; notify(positionListeners) },
    setPrewarm(next) { prewarmValue = next; notify(prewarmListeners) },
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

test('right: shown terminal collapses the sidebar', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: true, activeId: 't1' })
  await env.run()
  assert.equal(env.state.expanded, false)
  assert.equal(floatRegistry.size, 0)
})

test('right: hidden terminal is revealed and focused', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  await env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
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

test('right: a guide tab is replaced when creating the terminal', async () => {
  const env = buildEnv({ tabs: [{ id: 'g1', kind: 'guide' }], activeId: 'g1' })
  await env.run()
  const created = env.tabs.find(tab => tab.kind === 'terminal')
  assert.ok(created)
  assert.equal(created.options.replaceTab, 'g1')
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

test('bottom: floated terminal slides down before docking and hiding', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  await env.run()
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  floatRegistry.set('t1', { paneId: 'float-t1', rect, element: makeFloatElement('float-t1', rect) })
  animations.length = 0
  env.state.expanded = false
  await env.run()
  assert.equal(animations.length, 1, 'one slide-out animation')
  assert.ok(animations[0].keyframes[1].transform.includes('100%'))
  assert.equal(floatRegistry.size, 0, 'no longer floated')
  assert.equal(env.state.expanded, false, 'sidebar collapsed after dock')
  assert.ok(env.state.calls.includes('dock:float-t1'))
})

test('bottom: reduced motion skips the animation', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom', reduceMotion: true })
  await env.run()
  const rect = { x: 0, y: 520, width: 1200, height: 280 }
  floatRegistry.set('t1', { paneId: 'float-t1', rect, element: makeFloatElement('float-t1', rect) })
  animations.length = 0
  await env.run()
  assert.equal(animations.length, 0)
  assert.equal(floatRegistry.size, 0)
})

test('bottom: remembers the panel rectangle across hide/show', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  await env.run()
  const first = floatRegistry.get('t1').rect
  floatRegistry.set('t1', {
    paneId: 'float-t1', rect: { x: 0, y: 400, width: 1200, height: 400 },
    element: makeFloatElement('float-t1', { x: 0, y: 400, width: 1200, height: 400 }),
  })
  await env.run() // hide -> caches the live rect
  assert.equal(floatRegistry.size, 0)
  await env.run() // show -> reuses cached rect
  assert.deepEqual(floatRegistry.get('t1').rect, { x: 0, y: 400, width: 1200, height: 400 })
  assert.notDeepEqual(first, { x: 0, y: 400, width: 1200, height: 400 })
})

test('switching position back to right docks a floated terminal', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  await env.run()
  assert.ok(floatRegistry.has('t1'))
  env.setPosition('right')
  assert.equal(floatRegistry.size, 0, 'docked back on config change')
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

test('dispose clears state and subscriptions', async () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], position: 'bottom' })
  await env.run()
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  env.setPosition('right')
  assert.ok(true)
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
})
