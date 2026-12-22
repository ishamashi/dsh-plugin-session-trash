/**
 * Browser-half render check.
 *
 * `client.js` is not a normal module: it calls `window.__ModuleLoader__.load`
 * with a factory, so nothing here exercises it directly. This captures the
 * factory, hands it a real React, and renders the recycle-bin overlay from a
 * stubbed face. It proves the element tree builds and that the retention
 * selector renders correctly — it cannot prove that clicks work, which still
 * needs a browser.
 *
 * React is a devDependency only for this file. Without it the tests skip
 * instead of failing, so `npm test` stays runnable in a bare checkout (and the
 * published tarball, which ships no node_modules).
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'

let React
let renderToStaticMarkup
try {
  React = (await import('react')).default
  ;({ renderToStaticMarkup } = await import('react-dom/server'))
} catch {
  React = undefined
}

// A silently skipped render suite is worse than no render suite: it reads as
// coverage in the output while the client is untested. CI installs react and
// sets this flag, so a missing dependency there fails instead of skipping.
if (React === undefined && process.env.CI_REQUIRE_RENDER === '1') {
  throw new Error('CI_REQUIRE_RENDER=1 but react is not installed; the render tests would have skipped')
}

/** @type {any} */
let Overlay

if (React !== undefined) {
  let captured
  globalThis.window = {
    __ModuleLoader__: {
      load(options) {
        captured = options
      },
    },
  }
  await import(new URL('../client.js', import.meta.url).href)

  assert.ok(captured, 'client.js did not register with the module loader')
  const plugin = captured.factory((id) => {
    if (id === 'react') return React
    throw new Error(`unexpected require: ${id}`)
  })

  // The plugin registers one component per slot; keep them by slot name.
  const registered = new Map()
  plugin.apply({
    get: () => undefined,
    effect: (fn) => {
      fn()
      return () => {}
    },
    slots: {
      inject: (_name, fn) => fn(),
      register(meta, component) {
        registered.set(meta.name, component)
        return () => {}
      },
    },
  })
  Overlay = registered.get('shell.overlay')
  assert.equal(typeof Overlay, 'function', 'shell.overlay component was not registered')
}

const skip = React === undefined ? 'react is not installed' : false

/** Minimal store matching the module's own createStore contract. */
function store(initial) {
  let value = initial
  return { get: () => value, set: () => {}, subscribe: () => () => {} }
}

/** A face with only the fields the overlay reads. */
function face({ retentionDays = 7, entries = [] } = {}) {
  return {
    retentionDays: store(retentionDays),
    retentionPresets: store([3, 7, 30]),
    retentionBounds: store({ min: 1, max: 3650 }),
    stores: {
      deleteRequest: store(null),
      trashOpen: store(true),
      notice: store(null),
      entries: store({ phase: 'ready', items: entries, error: null }),
    },
    actions: {
      requestDelete() {},
      cancelDelete() {},
      confirmDelete: async () => {},
      setRetention: async (days) => ({ retentionDays: days }),
      undoDelete: async () => {},
      openTrash() {},
      closeTrash() {},
      loadTrash: async () => {},
      restore: async () => {},
      purge: async () => {},
      dismissNotice() {},
    },
    showNotice() {},
  }
}

/** Translate that echoes keys, so assertions can look for stable tokens. */
const translate = (key, params) => (
  params === undefined ? key : `${key}(${JSON.stringify(params)})`
)

function render(faceValue) {
  return renderToStaticMarkup(React.createElement(Overlay, { t: translate, face: faceValue }))
}

test('retention selector renders presets and selects the current window', { skip }, () => {
  const html = render(face({ retentionDays: 7 }))
  assert.match(html, /dsh-st-retention/)
  assert.match(html, /id="dsh-st-retention-select"/)
  assert.match(html, /<option value="3"/)
  assert.match(html, /<option value="7" selected/)
  assert.match(html, /<option value="30"/)
  assert.match(html, /<option value="custom"/)
  assert.match(html, /dsh-st-retention-hint/)
  // The custom input must stay out of the way while a preset is selected.
  assert.doesNotMatch(html, /<input/)
})

test('a window matching no preset renders as custom on the first paint', { skip }, () => {
  const html = render(face({ retentionDays: 45 }))
  assert.match(html, /<option value="custom" selected/)
  assert.match(html, /<input/)
  assert.match(html, /class="dsh-st-input"/)
  assert.match(html, /value="45"/)
  assert.match(html, /min="1"/)
  assert.match(html, /max="3650"/)
  assert.match(html, /dsh-st-btn dsh-st-small/)
})

test('the 30-day entry is labelled as a month', { skip }, () => {
  const html = render(face({ retentionDays: 30 }))
  // The key is unregistered for this echo-translator, so this also proves the
  // English fallback carries the month label and not a bare key.
  assert.match(html, /1 month \(30 days\)/)
  assert.match(html, /<option value="30" selected/)
})

test('the list renders each entry with its own remaining time', { skip }, () => {
  const html = render(face({
    retentionDays: 30,
    entries: [
      { sessionId: 'a', title: 'Fresh', deletedAt: Date.now(), expiresAt: Date.now() + 86_400_000, bytes: 2048 },
      { sessionId: 'b', title: 'Older', deletedAt: Date.now(), expiresAt: Date.now() + 5 * 86_400_000, bytes: 512 },
    ],
  }))
  assert.match(html, /Fresh/)
  assert.match(html, /Older/)
  // renderToStaticMarkup escapes the quotes inside the param object.
  assert.match(html, /days&quot;:&quot;1&quot;/)
  assert.match(html, /days&quot;:&quot;5&quot;/)
})

test('the fallback dictionary is English, so a missing key cannot leak Chinese', { skip }, () => {
  // `translate` echoes keys, which makes textOf fall back to the built-in
  // dictionary. It used to be `zh`, so an English UI showed Chinese whenever a
  // key was missing.
  const html = render(face({ retentionDays: 7 }))
  assert.doesNotMatch(html, /[\u4e00-\u9fff]/)
})
