/**
 * Unit tests for the toggle logic. Loads client.js with a stubbed module loader,
 * then drives the registered command against a fake sidebarRight and a fake
 * dockkit float DOM. No browser, no Harness packages.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const floatRegistry = new Map()
let captured = null

globalThis.window = {
  __ModuleLoader__: { load(reg) { captured = reg } },
  innerWidth: 1200,
  innerHeight: 800,
}
globalThis.document = {
  querySelector(selector) {
    const match = /\[data-dockkit-tab="([^"]*)"\]/.exec(selector)
    const tabId = match && match[1]
    const entry = tabId && floatRegistry.get(tabId)
    if (!entry) return null
    return {
      closest(sel) {
        if (sel !== '[data-dockkit-float]') return null
        return {
          dataset: { dockkitFloat: entry.paneId },
          getBoundingClientRect: () => entry.rect,
        }
      },
    }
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
assert.deepEqual(plugin.inject, ['locale', 'shortcuts', 'sidebarRight', 'slots'])

function buildEnv(opts = {}) {
  floatRegistry.clear()
  const tabs = (opts.tabs || []).map(tab => ({ ...tab }))
  const state = {
    expanded: opts.expanded ?? false,
    activeId: opts.activeId ?? null,
    counter: tabs.length,
    calls: [],
  }
  let position = opts.position ?? 'right'
  const listeners = new Set()
  const sidebar = {
    tabsIn: () => tabs,
    active: () => tabs.find(tab => tab.id === state.activeId),
    isExpanded: () => state.expanded,
    toggleExpanded() { state.expanded = !state.expanded; state.calls.push('toggleExpanded') },
    focus(id) { state.activeId = id; state.calls.push('focus:' + id) },
    openTabFromTarget(kind) {
      state.counter += 1
      const tab = { id: 'tab' + state.counter, kind }
      tabs.push(tab)
      state.activeId = tab.id
      state.expanded = true
      state.calls.push('open:' + tab.id)
      return tab
    },
    float(tabId, rect) {
      floatRegistry.set(tabId, { paneId: 'float-' + tabId, rect })
      state.calls.push('float:' + tabId)
    },
    dock(paneId) {
      for (const [tabId, entry] of floatRegistry) {
        if (entry.paneId === paneId) floatRegistry.delete(tabId)
      }
      state.expanded = true
      state.calls.push('dock:' + paneId)
    },
    commandTarget: () => opts.noSession ? undefined : {
      sessionId: 's1', paneId: 'dock1', host: 'dock', tabId: state.activeId,
      occurrence: {}, navigationRevision: 0,
    },
    isTargetCurrent: () => true,
  }
  const config = {
    position: {
      get: () => position,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    },
  }
  let command = null
  let dictionaries = undefined
  const cleanups = []
  const ctx = {
    sidebarRight: sidebar,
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
    command, sidebar, state, tabs, config, cleanups, dictionaries,
    setPosition(next) { position = next; for (const fn of listeners) fn() },
    run() {
      const resolution = command.resolve()
      if (resolution.status === 'handled') resolution.run()
      return resolution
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

test('right: shown terminal collapses the sidebar', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: true, activeId: 't1' })
  env.run()
  assert.equal(env.state.expanded, false)
  assert.equal(floatRegistry.size, 0)
})

test('right: hidden terminal is revealed and focused', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false })
  env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
})

test('right: no terminal creates one', () => {
  const env = buildEnv({ tabs: [], expanded: false })
  env.run()
  assert.equal(env.tabs.length, 1)
  assert.equal(env.tabs[0].kind, 'terminal')
})

test('right: expanded non-terminal tab switches focus to the terminal', () => {
  const env = buildEnv({
    tabs: [{ id: 'f1', kind: 'files' }, { id: 't1', kind: 'terminal' }],
    expanded: true, activeId: 'f1',
  })
  env.run()
  assert.equal(env.state.expanded, true)
  assert.equal(env.state.activeId, 't1')
})

test('bottom: no terminal creates and floats it, leaving the sidebar collapsed', () => {
  const env = buildEnv({ tabs: [], expanded: false, position: 'bottom' })
  env.run()
  assert.equal(env.tabs.length, 1)
  const tabId = env.tabs[0].id
  assert.ok(floatRegistry.has(tabId), 'terminal floated')
  const rect = floatRegistry.get(tabId).rect
  assert.equal(rect.width, 1200)
  assert.equal(rect.x, 0)
  assert.ok(rect.height >= 160)
  assert.equal(rect.y, 800 - rect.height)
  assert.equal(env.state.expanded, false, 'sidebar restored to collapsed')
})

test('bottom: docked terminal floats to the bottom', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  env.run()
  assert.ok(floatRegistry.has('t1'))
  assert.equal(env.state.expanded, false)
})

test('bottom: floated terminal is docked back and hidden', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  floatRegistry.set('t1', { paneId: 'float-t1', rect: { x: 0, y: 520, width: 1200, height: 280 } })
  env.run()
  assert.equal(floatRegistry.size, 0, 'no longer floated')
  assert.equal(env.state.expanded, false, 'sidebar collapsed after dock')
  assert.ok(env.state.calls.includes('dock:float-t1'))
})

test('bottom: remembers the panel rectangle across hide/show', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  env.run() // float with computed rect
  const first = floatRegistry.get('t1').rect
  // Simulate the user resizing the visible panel, then hide it.
  floatRegistry.set('t1', { paneId: 'float-t1', rect: { x: 0, y: 400, width: 1200, height: 400 } })
  env.run() // hide -> caches the live rect
  assert.equal(floatRegistry.size, 0)
  env.run() // show -> reuses cached rect
  assert.deepEqual(floatRegistry.get('t1').rect, { x: 0, y: 400, width: 1200, height: 400 })
  assert.notDeepEqual(first, { x: 0, y: 400, width: 1200, height: 400 })
})

test('switching position back to right docks a floated terminal', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], expanded: false, position: 'bottom' })
  env.run()
  assert.ok(floatRegistry.has('t1'))
  env.setPosition('right')
  assert.equal(floatRegistry.size, 0, 'docked back on config change')
})

test('dispose clears state and subscriptions', () => {
  const env = buildEnv({ tabs: [{ id: 't1', kind: 'terminal' }], position: 'bottom' })
  env.run()
  for (const cleanup of env.cleanups) if (typeof cleanup === 'function') cleanup()
  env.setPosition('right') // listener removed; no dock call should throw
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
