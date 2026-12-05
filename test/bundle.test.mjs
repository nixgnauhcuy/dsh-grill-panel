import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'lib', 'client.js'), 'utf8')

/** Evaluate the built classic script behind a fake `window.__ModuleLoader__`. */
function loadBundle() {
  let registration = null
  const fakeWindow = {
    __ModuleLoader__: {
      load: (entry) => {
        registration = entry
      },
    },
  }
  new Function('window', source)(fakeWindow)
  assert.ok(registration, 'the bundle must register a module')
  return registration
}

function reactStub() {
  const createElement = (type, props, ...children) => ({ type, props: props || {}, children })
  const useState = (initial) => [typeof initial === 'function' ? initial() : initial, () => {}]
  return { createElement, useState, useEffect: () => {}, useMemo: (fn) => fn(), useRef: (value) => ({ current: value }) }
}

/** Stand-in for the Client context the plugin receives. */
function fakeClientContext() {
  const types = []
  const bodies = []
  const ctx = {
    sidebarRightTabs: {
      register: (definition) => {
        types.push(definition)
        return () => {}
      },
      get: (kind) => ({ id: kind, kind }),
    },
    sidebarRight: {
      mounted: { getSnapshot: () => null, subscribe: () => () => {} },
      openTabs: { getSnapshot: () => [] },
      registerCloseHandler: () => () => {},
    },
    slots: {
      register: (options, component) => {
        bodies.push({ options, component })
        return () => {}
      },
      entriesOfSlot: () => [],
    },
    get(serviceName) {
      return this[serviceName]
    },
    inject(_names, callback) {
      callback(this)
    },
  }
  return { ctx, types, bodies }
}

test('the bundle registers under the package id with a single factory', () => {
  const registration = loadBundle()
  assert.equal(registration.id, 'dsh-grill-panel')
  assert.equal(typeof registration.factory, 'function')
  assert.equal(registration.factory.length, 1)
})

test('the factory returns apply() and never touches the DOM while loading', () => {
  const registration = loadBundle()
  const react = reactStub()
  let requested = []
  const factoryRequire = (specifier) => {
    requested.push(specifier)
    if (specifier === 'react') return react
    throw new Error(`unexpected module request: ${specifier}`)
  }

  const exports = registration.factory(factoryRequire)
  assert.deepEqual(requested, ['react'])
  assert.equal(typeof exports.apply, 'function')
})

test('apply() registers the tab type, its keyed body, and its chip title', () => {
  const registration = loadBundle()
  const exports = registration.factory(() => reactStub())
  const { ctx, types, bodies } = fakeClientContext()

  exports.apply(ctx)

  assert.equal(types.length, 1)
  assert.equal(types[0].id, 'grill-me')
  assert.equal(types[0].kind, 'grill-me')
  assert.equal(types[0].multiple, false)
  assert.equal(types[0].keepMounted, false)
  assert.equal(typeof types[0].title, 'function')
  assert.equal(types[0].title('grill-me'), 'Grill Me')
  assert.equal(types[0].guide[0].id, 'grill-me')
  assert.equal(typeof types[0].guide[0].icon, 'function')

  const body = bodies.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
  assert.deepEqual(body.options, { name: 'sidebar.right.pane.tab', key: 'grill-me' })
  assert.equal(typeof body.component, 'function')

  const title = bodies.find((entry) => entry.options.name === 'sidebar.right.pane.tab.title')
  assert.deepEqual(title.options, { name: 'sidebar.right.pane.tab.title', key: 'grill-me' })
  assert.equal(typeof title.component, 'function')
})

test('the chip title draws a glyph before the tab title', () => {
  const registration = loadBundle()
  const exports = registration.factory(() => reactStub())
  const { ctx, bodies } = fakeClientContext()
  exports.apply(ctx)

  const title = bodies.find((entry) => entry.options.name === 'sidebar.right.pane.tab.title').component
  const element = title({ useTabInfo: () => ({ tab: { title: 'Grill Me' } }) })
  assert.equal(element.type, 'span')
  const glyph = element.children[0]
  assert.equal(typeof glyph.type, 'function', 'the chip renders the glyph component')
  const svg = glyph.type(glyph.props)
  assert.equal(svg.type, 'svg', 'the chip must draw an svg glyph')
  assert.equal(svg.props['aria-hidden'], 'true')
  assert.equal(JSON.stringify(element).includes('Grill Me'), true)
})

test('a host without the title seat still registers the body', () => {
  const registration = loadBundle()
  const exports = registration.factory(() => reactStub())
  const { ctx, bodies } = fakeClientContext()
  const base = ctx.slots.register
  ctx.slots.register = (options, component) => {
    if (options.name === 'sidebar.right.pane.tab.title') throw new Error('unknown seat')
    return base(options, component)
  }
  exports.apply(ctx)
  assert.equal(bodies.filter((entry) => entry.options.name === 'sidebar.right.pane.tab').length, 1)
})

test('the built Host half is importable and registers the projection', async () => {
  const host = await import('../lib/index.js')
  assert.equal(host.name, 'grill-me')
  assert.deepEqual([...host.inject], ['sessionProjections'])

  const registered = []
  await host.apply({
    sessionProjections: {
      register: async (definition) => {
        registered.push(definition)
        return {}
      },
    },
  })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].key, 'grillMe')
})

test('the registered body renders its empty state off-session', () => {
  const registration = loadBundle()
  const exports = registration.factory(() => reactStub())
  const { ctx, bodies } = fakeClientContext()
  exports.apply(ctx)

  const body = bodies.find((entry) => entry.options.name === 'sidebar.right.pane.tab').component
  const element = body({})
  assert.equal(typeof element.type, 'function', 'the body renders the Panel component')
  const tree = element.type(element.props)
  assert.equal(tree.type, 'div')
  const text = JSON.stringify(tree)
  assert.ok(text.includes('Waiting for the session data'), text.slice(0, 200))
})
