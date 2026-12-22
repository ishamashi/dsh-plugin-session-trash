# Changelog

All notable changes to this project are documented here.

## [1.0.9-dsh03.1] - 2026-12-22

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
