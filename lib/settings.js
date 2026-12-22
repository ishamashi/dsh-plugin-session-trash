/**
 * Persistent settings for the recycle bin.
 *
 * Retention used to be read once from the bundle row config, which meant
 * changing it required editing `cordis.patch.yml` and restarting the Host. The
 * recycle-bin dialog now owns the value, so it lives in a small JSON file next
 * to the entries it governs and the config value becomes the first-run default.
 *
 * The file is written atomically (temp file + rename) because a truncated
 * settings file would silently fall back to 7 days and start purging sessions
 * the user meant to keep.
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** Metadata version of the settings file. */
const SETTINGS_VERSION = 1

/** Lowest retention the UI and the Host both accept, in days. */
export const MIN_RETENTION_DAYS = 1

/** Highest retention the UI and the Host both accept, in days. */
export const MAX_RETENTION_DAYS = 3650

/** Retention choices offered by the dialog, in days. */
export const RETENTION_PRESETS = Object.freeze([3, 7, 30])

/** Whether a value is an acceptable retention window. */
export function isValidRetentionDays(value) {
  return Number.isInteger(value) && value >= MIN_RETENTION_DAYS && value <= MAX_RETENTION_DAYS
}

/** Coerce `value` to a valid retention window, or `undefined`. */
export function parseRetentionDays(value) {
  const days = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return isValidRetentionDays(days) ? days : undefined
}

export class TrashSettings {
  /**
   * @param {object} options
   * @param {string} options.file absolute path of the settings file.
   * @param {{ warn: (message: string) => void }} options.logger logger.
   * @param {number} options.defaultRetentionDays config-level default.
   */
  constructor({ file, logger, defaultRetentionDays }) {
    this.file = file
    this.logger = logger
    this.defaultRetentionDays = defaultRetentionDays
    /** @type {number | undefined} last successfully loaded value. */
    this.cached = undefined
  }

  /**
   * Read the stored retention, falling back to the configured default.
   *
   * A missing file is normal on first run. A corrupt file is not: warn and use
   * the default rather than throwing, because failing the whole plugin over a
   * broken settings file would also hide the recycle bin.
   *
   * @returns {Promise<number>} retention in days.
   */
  async retentionDays() {
    if (this.cached !== undefined) return this.cached
    let raw
    try {
      raw = await readFile(this.file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.logger.warn(`session-trash: cannot read settings '${this.file}': ${error?.message ?? error}`)
      }
      this.cached = this.defaultRetentionDays
      return this.cached
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      this.logger.warn(`session-trash: settings '${this.file}' is not valid JSON; using ${this.defaultRetentionDays} day(s)`)
      this.cached = this.defaultRetentionDays
      return this.cached
    }
    const stored = parseRetentionDays(parsed?.retentionDays)
    if (stored === undefined) {
      if (parsed?.retentionDays !== undefined) {
        this.logger.warn(`session-trash: settings retentionDays ${JSON.stringify(parsed.retentionDays)} is out of range; using ${this.defaultRetentionDays} day(s)`)
      }
      this.cached = this.defaultRetentionDays
      return this.cached
    }
    this.cached = stored
    return this.cached
  }

  /**
   * Persist a new retention window.
   *
   * Only affects sessions deleted from now on: entries already in the bin keep
   * the `expiresAt` captured when they were deleted, so shortening the window
   * never resurrects a purged session or purges one early.
   *
   * @param {number} days validated retention in days.
   * @returns {Promise<number>} the stored value.
   */
  async setRetentionDays(days) {
    if (!isValidRetentionDays(days)) {
      throw new TypeError(`retentionDays must be an integer in ${MIN_RETENTION_DAYS}..${MAX_RETENTION_DAYS}`)
    }
    const payload = `${JSON.stringify({ version: SETTINGS_VERSION, retentionDays: days }, null, 2)}\n`
    await mkdir(path.dirname(this.file), { recursive: true })
    const temp = `${this.file}.${process.pid}.tmp`
    try {
      await writeFile(temp, payload, 'utf8')
      await rename(temp, this.file)
    } catch (error) {
      await rm(temp, { force: true }).catch(() => {})
      throw error
    }
    this.cached = days
    return days
  }
}
