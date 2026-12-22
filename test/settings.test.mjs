/**
 * Retention setting: persistence, fallback, and validation.
 *
 * The failure this guards against is a corrupt or out-of-range settings file
 * silently becoming "7 days" and purging sessions the user meant to keep, so
 * every fallback path is asserted explicitly rather than just the happy path.
 */

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

import {
  MAX_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
  RETENTION_PRESETS,
  TrashSettings,
  isValidRetentionDays,
  parseRetentionDays,
} from '../lib/settings.js'

let home
let warnings

before(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'session-trash-settings-'))
})

after(async () => {
  if (home !== undefined) await rm(home, { recursive: true, force: true })
})

/** A settings instance over a fresh directory, recording warnings. */
function settingsAt(name, defaultRetentionDays = 7) {
  warnings = []
  return new TrashSettings({
    file: path.join(home, name, 'settings.json'),
    logger: { warn: (message) => warnings.push(message) },
    defaultRetentionDays,
  })
}

test('presets are ascending and inside the accepted range', () => {
  assert.deepEqual([...RETENTION_PRESETS], [3, 7, 30])
  for (const days of RETENTION_PRESETS) assert.ok(isValidRetentionDays(days), String(days))
})

test('validation rejects non-integers and out-of-range values', () => {
  assert.equal(isValidRetentionDays(1), true)
  assert.equal(isValidRetentionDays(MAX_RETENTION_DAYS), true)
  assert.equal(isValidRetentionDays(0), false)
  assert.equal(isValidRetentionDays(-3), false)
  assert.equal(isValidRetentionDays(MAX_RETENTION_DAYS + 1), false)
  assert.equal(isValidRetentionDays(2.5), false)
  assert.equal(isValidRetentionDays('7'), false)
  assert.equal(isValidRetentionDays(Number.NaN), false)
})

test('parse accepts numeric strings from a form field', () => {
  assert.equal(parseRetentionDays('30'), 30)
  assert.equal(parseRetentionDays(30), 30)
  assert.equal(parseRetentionDays(''), undefined)
  assert.equal(parseRetentionDays('abc'), undefined)
  assert.equal(parseRetentionDays(undefined), undefined)
})

test('a missing file falls back to the configured default without warning', async () => {
  const settings = settingsAt('missing', 7)
  assert.equal(await settings.retentionDays(), 7)
  assert.deepEqual(warnings, [])
})

test('a stored value overrides the configured default', async () => {
  const settings = settingsAt('stored', 7)
  assert.equal(await settings.setRetentionDays(30), 30)
  assert.equal(await settings.retentionDays(), 30)

  // A fresh instance reads the file rather than the default.
  const reopened = settingsAt('stored', 7)
  assert.equal(await reopened.retentionDays(), 30)
})

test('the written file is small, versioned, and parseable', async () => {
  const settings = settingsAt('shape', 7)
  await settings.setRetentionDays(3)
  const raw = await readFile(path.join(home, 'shape', 'settings.json'), 'utf8')
  assert.deepEqual(JSON.parse(raw), { version: 1, retentionDays: 3 })
})

test('a corrupt file warns and falls back instead of throwing', async () => {
  const dir = path.join(home, 'corrupt')
  const settings = settingsAt('corrupt', 7)
  await settings.setRetentionDays(3)
  await writeFile(path.join(dir, 'settings.json'), '{ not json', 'utf8')

  const reopened = settingsAt('corrupt', 7)
  assert.equal(await reopened.retentionDays(), 7)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /not valid JSON/)
})

test('an out-of-range stored value warns and falls back', async () => {
  const dir = path.join(home, 'range')
  const settings = settingsAt('range', 7)
  await settings.setRetentionDays(3)
  await writeFile(path.join(dir, 'settings.json'), JSON.stringify({ version: 1, retentionDays: 99999 }), 'utf8')

  const reopened = settingsAt('range', 7)
  assert.equal(await reopened.retentionDays(), 7)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /out of range/)
})

test('setRetentionDays refuses invalid input without touching the file', async () => {
  const settings = settingsAt('refuse', 7)
  await settings.setRetentionDays(7)
  for (const bad of [0, -1, 2.5, MAX_RETENTION_DAYS + 1, '7', undefined]) {
    await assert.rejects(() => settings.setRetentionDays(bad), TypeError)
  }
  // The last good value is still in force and on disk.
  assert.equal(await settings.retentionDays(), 7)
  const raw = await readFile(path.join(home, 'refuse', 'settings.json'), 'utf8')
  assert.equal(JSON.parse(raw).retentionDays, 7)
})

test('lower bound is accepted', async () => {
  const settings = settingsAt('min', 7)
  assert.equal(await settings.setRetentionDays(MIN_RETENTION_DAYS), MIN_RETENTION_DAYS)
  assert.equal(await settings.retentionDays(), MIN_RETENTION_DAYS)
})
