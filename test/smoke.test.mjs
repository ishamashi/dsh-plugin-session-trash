/**
 * Host-half smoke test.
 *
 * Exercises `apply()` against a stubbed Cordis context: the point is not to
 * re-test the recycle bin (that needs a real session store), but to pin the two
 * things a DSH upgrade breaks first — route registration and admission — plus
 * the request envelope the browser half depends on.
 *
 * Run: `node --test test/`
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { after, before, test } from 'node:test'

import { apply } from '../index.js'

/** Collected route registrations and effect disposers. */
const routes = []
const disposers = []
let home

/** A response double recording what the handler wrote. */
function response() {
  return {
    headersSent: false,
    status: undefined,
    body: undefined,
    writeHead(status) {
      this.status = status
      this.headersSent = true
    },
    end(body) {
      this.body = body
    },
  }
}

/** A POST request whose body is `text`. */
function request(text, method = 'POST') {
  const stream = Readable.from(text === undefined ? [] : [Buffer.from(text)])
  stream.method = method
  return stream
}

/** Call the registered route handler with a synthetic exchange. */
async function call(body, method = 'POST') {
  const handler = routes[0]?.handler
  assert.equal(typeof handler, 'function', 'route handler was not registered')
  const res = response()
  await handler(request(body, method), res)
  return { status: res.status, value: res.body === undefined ? undefined : JSON.parse(res.body) }
}

before(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'session-trash-test-'))
  const webServer = {
    register(route) {
      routes.push(route)
      return () => {}
    },
  }
  const services = {
    sessionPersistence: { stat: async () => undefined, flush: async () => {} },
    sessions: { get: () => undefined, store: { get: () => undefined } },
    agents: { get: () => undefined, store: { get: () => undefined } },
    workspaceRegistry: undefined,
  }
  const webCtx = {
    webServer,
    get: (name) => services[name],
    effect: (fn) => {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
  }
  const ctx = {
    logger: { info() {}, warn() {} },
    get: (name) => services[name],
    inject: (_names, fn) => fn(webCtx),
    effect: webCtx.effect,
    on() {},
  }
  apply(ctx, {
    trashRoot: path.join(home, 'trash'),
    sessionsRoot: path.join(home, 'sessions'),
    projectionCacheDir: path.join(home, 'projcache'),
  })
})

after(async () => {
  for (const dispose of disposers) await dispose()
  if (home !== undefined) await rm(home, { recursive: true, force: true })
})

test('registers one exact route with required admission', () => {
  assert.equal(routes.length, 1, 'expected exactly one route registration')
  const [route] = routes
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/session-trash-api')
  // DSH 0.3 moved admission into WebServer: the handler must NOT re-check it,
  // and the route must declare that a Peer is required.
  assert.equal(route.auth, 'required')
})

test('info reports the retention policy', async () => {
  const { status, value } = await call(JSON.stringify({ method: 'info' }))
  assert.equal(status, 200)
  assert.equal(value.ok, true)
  // No settings file yet, so the config default applies.
  assert.equal(value.value.retentionDays, 7)
  assert.deepEqual(value.value.retentionPresets, [3, 7, 30])
  assert.equal(value.value.retentionMinDays, 1)
  assert.equal(value.value.retentionMaxDays, 3650)
  assert.equal(typeof value.value.purgeIntervalMs, 'number')
})

test('set-retention stores the window and info reflects it', async () => {
  const set = await call(JSON.stringify({ method: 'set-retention', payload: { retentionDays: 30 } }))
  assert.equal(set.status, 200)
  assert.equal(set.value.ok, true)
  assert.equal(set.value.value.retentionDays, 30)

  const info = await call(JSON.stringify({ method: 'info' }))
  assert.equal(info.value.value.retentionDays, 30)
})

test('set-retention rejects an out-of-range window by code', async () => {
  const { status, value } = await call(JSON.stringify({
    method: 'set-retention',
    payload: { retentionDays: 0 },
  }))
  assert.equal(status, 200)
  assert.equal(value.ok, false)
  assert.equal(value.error.code, 'bad-retention')

  // The rejected write must not have changed the stored value.
  const info = await call(JSON.stringify({ method: 'info' }))
  assert.equal(info.value.value.retentionDays, 30)
})

test('set-retention accepts a numeric string from the select', async () => {
  const { value } = await call(JSON.stringify({
    method: 'set-retention',
    payload: { retentionDays: '3' },
  }))
  assert.equal(value.ok, true)
  assert.equal(value.value.retentionDays, 3)
})

test('list answers an empty recycle bin', async () => {
  const { status, value } = await call(JSON.stringify({ method: 'list' }))
  assert.equal(status, 200)
  assert.equal(value.ok, true)
  assert.deepEqual(value.value.entries, [])
})

test('an invalid session id is a coded error, not a bare status', async () => {
  const { status, value } = await call(JSON.stringify({ method: 'delete', payload: {} }))
  assert.equal(status, 200)
  assert.equal(value.ok, false)
  assert.equal(value.error.code, 'bad-id')
})

test('an unknown endpoint is rejected by code', async () => {
  const { status, value } = await call(JSON.stringify({ method: 'nope' }))
  assert.equal(status, 200)
  assert.equal(value.ok, false)
  assert.equal(value.error.code, 'unknown-endpoint')
})

test('a non-JSON body is 400 bad-request', async () => {
  const { status, value } = await call('not json')
  assert.equal(status, 400)
  assert.equal(value.ok, false)
  assert.equal(value.error.code, 'bad-request')
})

test('a non-POST method is 405', async () => {
  const { status } = await call(undefined, 'GET')
  assert.equal(status, 405)
})
