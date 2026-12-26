# Changelog

All notable changes to this project are documented here.

## [1.2.1] - 2026-12-26

Documentation rewrite and dialog polish; no behaviour change in the delete or
restore path.

### Changed

- **README rewritten from scratch** rather than patched around the fork notice.
  It no longer opens by telling visitors to prefer upstream, and the stale
  platform/version claims are gone: the old text said "Tested with DSH
  `0.2.1-rc.2`" and "Windows first" in the same document that required
  `>=0.3.0-rc.2` and claimed Linux verification. Lineage now sits in
  [Credits](README.md#credits), where it belongs, still naming both copyright holders.
- **The dialog now uses DSH's own modal tokens** — `--dsw-specific-menu`,
  `--dsw-elevation-prominent`, `--dsw-radius-lg` — instead of a hand-rolled
  surface. The old `--dsw-alias-bg-overlay` resolves to `neutral-bluish-700` in
  the dark theme, a mid-grey slab that read as a foreign window inside the app.
  Each token keeps its previous value as a `var()` fallback, so a DSH build that
  drops one still renders.
- The dialog is 500px wide instead of 440px, and entry metadata wraps instead of
  being clipped. At the old width the timestamps ate the line and the remaining
  days plus the size were ellipsised away entirely — the two facts the row
  exists to show.
- Entry timestamps drop seconds (`dateStyle: 'medium'`, `timeStyle: 'short'`);
  the icon aligns with the title line rather than floating beside the metadata.
- The retention `<select>` gets a chevron. With `appearance: none` and no
  marker it was indistinguishable from a static box, so nothing suggested it
  could be opened.
- Inputs and the select sit on `--dsw-alias-bg-layer-1` instead of the overlay
  token, which made them lighter than the dialog around them.

### Added

- `docs/recycle-bin.png` and `docs/delete-confirm.png`, rendered from the real
  component with the real theme tokens rather than mocked up. They are
  referenced by absolute URL so they resolve on npm as well as on GitHub.

### Removed

- `README.zh.md`. Keeping two full translations in sync was already failing —
  the Chinese copy described a fixed 7-day window that no longer existed — so
  the repository now has one canonical README instead of two diverging ones.
  `README.zh.md` is out of `package.json` `files`, and CI fails if it returns.

### Verified

- `npm test`: 25 pass. The render tests re-ran against the restyled dialog.
- Screenshots produced by rendering `client.js` under React with
  `design-platform.css` loaded, then capturing in headless Chrome at 2x. The
  same render exposed both layout defects above.
- Not verified in a browser: the restyled dialog has not been opened in a live
  DSH yet.

## [1.2.0] - 2026-12-22

### Added

- **The retention window is now a setting, not a build-time constant.** The
  recycle-bin dialog has a selector above the list: **3 days**, **7 days**,
  **1 month (30 days)**, or a custom count from 1 to 3650. It is global — one
  value for every deletion — and lives in the bin header rather than the delete
  confirmation so the confirmation stays a single decision.

  The value persists to `<trashRoot>/settings.json` and takes effect without a
  restart; `retentionDays` in the bundle row config now only seeds that file on
  first run. Writing it atomically (temp file + rename) matters here: a
  truncated settings file would otherwise fall back to 7 days and start purging
  sessions the user meant to keep.

  Changing the window applies to sessions deleted from then on. Entries already
  in the bin keep the `expiresAt` captured with them, so shortening the window
  does not purge early and lengthening it does not resurrect anything.

- `set-retention` endpoint on the existing route, validated host-side
  (`bad-retention` for anything that is not a whole number of days in range)
  rather than trusted from the browser.

### Changed

- `SessionTrash.capture()` accepts a per-capture `retentionMs`, so the window is
  a property of each entry instead of the instance.
- The recycle-bin subtitle no longer claims every entry is kept for the same
  number of days; each row already showed its own remaining time.
- Locale metadata (`locale/*.json`) and both READMEs describe the configurable
  window instead of a fixed 7 days.

### Verified

- `npm test`: 20 cases, all passing. `test/settings.test.mjs` covers the
  persist/read round trip, corrupt-file and out-of-range fallbacks, and refusal
  of invalid writes without touching the file; `test/smoke.test.mjs` covers
  `info` reporting the setting, `set-retention` storing and echoing it, a
  numeric string from the select, and rejection by code.
- Not verified in a browser: the selector's rendering and the custom-input
  flow are untested end to end. The host half and the request/response contract
  are covered by the suite; treat the UI as needing a manual pass.

## [Unreleased]

Repository and packaging cleanup; no runtime change.

### Changed

- **English is now the default README.** GitHub renders `README.md`, so the
  Chinese file has to move out of that slot, not the other way around: the
  English text is `README.md` and the Chinese text is `README.zh.md`, with
  cross-links at the top of each. Previously a visitor landed on Chinese with
  no English in view.
- `LICENSE` now carries both copyright holders as MIT requires: © 2026 yycf1
  for upstream 1.0.8, © 2026 Icho Ishamashi for the fork. The READMEs spell out
  which parts each one covers.
- `package.json`: `files` ships `README.zh.md` instead of the removed
  `README.en.md`; keywords expanded so the package is findable by
  `session-trash`, `trash`, `restore`, and `delete-session`.

### Added

- `test/smoke.test.mjs` (`npm test`, `node --test`): runs `apply()` against a
  stubbed Cordis context and pins what a DSH upgrade breaks first — an exact
  `/session-trash-api` route with `auth: 'required'`, a handler that does no
  admission of its own, and the coded error envelope the browser half
  localises. Seven cases, all passing. It does not cover the recycle bin; that
  still needs a real session store.
- `.github/workflows/ci.yml`: syntax check, `npm test`, manifest assertions,
  and `npm pack --dry-run` on push and pull request.
- `.github/ISSUE_TEMPLATE/` (bug report, feature request) and
  `PULL_REQUEST_TEMPLATE.md`. The bug form asks for the DSH version first
  because the fork's whole reason to exist is a version boundary, and the
  chooser routes upstream-only and DSH-only reports elsewhere.

## [1.1.0] - 2026-12-22

Local fork of 1.0.8, ported to DeepSeek Harness 0.3 (tested on `0.3.0-rc.2`).

### Fixed

- Every recycle-bin action failed with a bare **`HTTP 400`** on DSH 0.3. The
  Host half still called `connection.requestRejection`, which the
  `connection-page-peer` migration removed; the missing method threw inside the
  route handler and the blanket `catch` reported it as `bad-request`, a code the
  client deliberately renders as a status only. The route now declares
  `auth: 'required'` and lets WebServer's `authorize` waterfall run the
  Host/Origin fence and credential check before the handler, so the handler no
  longer re-admits the request.
- The outer `catch` no longer reports plugin defects as `bad-request`: a
  non-JSON body is still `400 bad-request`, an oversized body is `400
  too-large`, and anything else is returned as an `internal` error whose message
  the dialog now shows.

### Changed

- Host-side error messages are English; the browser half already localizes by
  error code and had no `error.not-found` / `error.running` /
  `error.archive-failed` / `error.detach-failed` / `error.flush-failed` /
  `error.bad-id` mapping, so Chinese text surfaced in an English UI.
- `engines.dsh` now targets `>=0.3.0-rc.2 <0.4.0`.
- Published as **`dsh-plugin-session-trash`**: the package name, bundle id, and
  both client registration ids changed, so an upstream install does not upgrade
  in place (see the README's upgrade note). The recycle-bin format is unchanged.
- READMEs drop two claims the fork cannot back: the `docs/PUBLISHING.md` link
  (the file is not in the published tarball) and the plugin-market index URL
  (upstream's GitHub Pages site, not this fork's). The upstream
  `test/*.test.mjs` files are likewise not in the tarball, so the README no
  longer tells readers to run them.
- Package metadata and install instructions name the real fork owner,
  `ishamashi/dsh-plugin-session-trash`.

### Verified

- Plugin loads under DSH 0.3 and registers an `auth: 'required'` exact route.
- Stubbed Handler run: `info`, `list`, an invalid id, and an unknown method
  answer `200` with the documented payloads; a non-JSON body answers `400
  bad-request`.

## [1.0.8] - 2026-10-18

### Fixed

- Deleting a session restored into the **Ungrouped** bucket no longer leaves a
  ghost row in the sidebar. After the log is moved to the recycle bin, the plugin
  unregisters the exact live Session and idle Agent from the Host registries;
  `session/disposed` removes the row from the API/sidebar and releases the JSONL
  writer.
- Purging a deleted session, purging expired entries, and restoring an expired
  entry now clean up the same stale live/archive state when no durable log
  remains.
- A successful delete no longer depends on restarting DSH to make an ungrouped
  row disappear.

### Verified

- `node test/host.test.mjs` covers the reported flow: delete, restore, delete
  again while the restored session is live, plus archive/detach/flush rollback.
- `node test/trash.test.mjs` covers copy/restore/conflict/expiry/path and
  metadata validation.

## [1.0.0] - 2026-10-18

- Initial public release: delete confirmation, immediate removal, 7-day recycle
  bin, undo, restore, permanent delete, and running-turn refusal.
