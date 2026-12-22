# Session Trash · Delete sessions in DeepSeek Harness

[中文](README.zh.md) · [Changelog](CHANGELOG.md)

> **This is a fork.** Upstream is [yycf1/dsh-plugin-delete-session](https://github.com/yycf1/dsh-plugin-delete-session) (MIT). This fork exists because **upstream 1.0.8 does not work on DeepSeek Harness 0.3** — every recycle-bin action fails with `HTTP 400`, because DSH 0.3 removed the `connection.requestRejection()` API the host half called. See [CHANGELOG](CHANGELOG.md) for the port. If upstream ships a 0.3-compatible release, prefer that one.

A plugin for DeepSeek Harness (DSH) that adds a real **Delete conversation** action: confirm once, the session leaves the sidebar immediately, and a copy stays in a local recycle bin with undo/restore. The retention window is a single global setting — **3 days, 7 days, 1 month, or a custom number of days** — chosen in the recycle bin and applied to sessions deleted from then on.

> Not an official DeepSeek project. DSH's native Archive action is unchanged: archive hides a session, delete moves its log.

![Session Trash icon](icon.svg)

## Features

- **Delete conversation** in every session's `...` menu, with a confirmation dialog.
- **Immediate removal** from the sidebar, including sessions in the **Ungrouped** bucket.
- **Configurable recycle bin** at `$DSH_HOME/session-trash/`; the log is copied before the original is removed. Default 7 days, changeable to 3, 7, 30, or any count from 1 to 3650.
- **Undo / restore** from the post-delete toast or the sidebar recycle-bin button.
- **Delete permanently** from the recycle bin without waiting for expiry.
- **Only a genuinely running turn is refused**, immediately and without cancelling it. Idle resident sessions can be deleted.
- **Fail-safe**: archive, workspace detach, flush, and copy failures abort before touching the original log and roll back the archive marker.
- **Same toast position/style** as DSH's archive notice, using the shared `Toast` primitive.

## Install

Requires **DeepSeek Harness 0.3.0-rc.2 or newer** (`engines.dsh` is `>=0.3.0-rc.2 <0.4.0`). On DSH 0.2.x use upstream instead: this fork drops the 0.2-era admission API.

### npm

```sh
dsh plugin --profile web add dsh-plugin-session-trash
```

Fully quit and reopen DSH after installation (the Host half is an ESM module; a page refresh does not reload it), then press `Ctrl+Shift+R`.

### From GitHub source

```sh
dsh plugin --profile web add github:ishamashi/dsh-plugin-session-trash
```

This is plain JavaScript; no build script is required. Restart DSH after installation.

### From a local checkout or a packed tarball

```sh
cd dsh-plugin-session-trash && npm pack          # produces dsh-plugin-session-trash-<version>.tgz
dsh plugin --profile web add /absolute/path/to/dsh-plugin-session-trash-<version>.tgz
```

A local path must be absolute. pnpm records the exact tarball path in the profile, so keep the file where you put it — deleting it breaks the next `pnpm install` in that profile.

## Usage

1. Open the `...` menu of a session and choose **Delete conversation**.
2. Confirm. The row disappears and a toast with **Undo** appears.
3. Click **Undo**, or open the recycle-bin button at the bottom of the sidebar to **Restore** any unexpired copy.
4. Use **Delete permanently** in the recycle bin to skip the remaining window.

The global content-addressed attachment store is shared and is not deleted.

## Configuration

The default `cordis.patch.yml` row is:

```yaml
- insert:
    - id: dsh-plugin-session-trash
      name: 'dsh-plugin-session-trash'
      config:
        retentionDays: 7
```

| Field | Default | Meaning |
|---|---|---|
| `retentionDays` | `7` | **First-run default** for recycle-bin retention (1–3650 days). Once the recycle bin writes `$DSH_HOME/session-trash/settings.json`, that file wins and this field is ignored. |
| `trashRoot` | `$DSH_HOME/session-trash` | Recycle-bin directory. |
| `sessionsRoot` | persistence `root`, else `$DSH_HOME/sessions` | Session-log root. |
| `projectionCacheDir` | `$DSH_HOME/storages/session_projcache/sessions` | Projection-cache directory. |
| `homeDir` | `$DSH_HOME`, else `~/.dsh` | Base data directory when paths are omitted. |
| `purgeIntervalMs` | `3600000` | Expiry sweep interval (minimum 60 s). |

Retention is normally changed from the recycle-bin dialog, which persists to `$DSH_HOME/session-trash/settings.json` and takes effect without a restart. `retentionDays` above only seeds that file on first run — if you change it later, delete `settings.json` or change the value in the dialog instead.

Changing the window **never touches entries already in the bin**: each entry stores the `expiresAt` it was captured with, so shortening the window does not purge early and lengthening it does not resurrect anything. The dialog's hint says so too.

Override the row `config` in the profile patch to change the other paths. A patch replaces the complete row config, so repeat any other fields you need.

## How it works

Delete sequence:

1. Refuse immediately if the Agent's status is `running`.
2. Archive with `{ stopActivity: true }` to stop background work and hide the row.
3. Re-check the running state to close the race.
4. Detach the session from its workspace account.
5. Flush session persistence.
6. Copy the log directory, projection cache, and `meta.json` into the recycle bin.
7. Remove the original files.
8. Unregister the deleted live Session/Agent from the Host registries. `session/disposed` makes the sidebar/API remove the row and releases the JSONL writer.

Restore copies the log back, replaces the derived projection cache, unarchives, and reattaches the session to its original workspace. It refuses to overwrite an existing destination and rolls back a partial copy.

An hourly sweep (also run at startup) purges expired entries and stale archive markers whose log and trash copy are both gone.

## Safety and limitations

- **Internal DSH APIs**: `ctx.sessions.retireScope`, `sessions.detachEntered`, `agents.detachEntered`, and the `Toast` primitive. A DSH upgrade may require an update. Tested with DSH `0.2.1-rc.2`.
- **The idle Agent's underlying scope** remains until the process exits because DSH exposes no public Agent-close API. Its registrations are removed, so it is unreachable from the sidebar/session API and writes no more logs. Restart releases it.
- **Single-process assumption**: recycle-bin mutations are serialized inside one DSH process. Do not run multiple DSH instances sharing the same `$DSH_HOME`.
- **Windows first**: developed and tested primarily on Windows; other platforms have not had full GUI verification.
- A running turn is not cancelled by delete. Stop it first.
- A restored session returns to the front of its workspace, not its previous manual position.
- No Agent tool is registered; models cannot delete sessions on their own.

## Upgrading from upstream 1.0.8

The package and bundle id changed, so an upstream install does not upgrade in place:

```sh
dsh plugin --profile web remove dsh-plugin-delete-session
dsh plugin --profile web add dsh-plugin-session-trash
```

Already-deleted sessions sitting in `$DSH_HOME/session-trash/` stay readable: the recycle-bin format did not change.

## Development

Plain ESM, no build step:

```sh
npm test                                  # node --test: host-half smoke test
node --check index.js && node --check client.js
```

`test/smoke.test.mjs` runs `apply()` against a stubbed Cordis context and pins the three things that break first on a DSH upgrade: the route is registered as an exact `/session-trash-api` with `auth: 'required'`, the handler performs **no** admission of its own, and the request envelope answers the codes the browser half localises. It does not exercise the recycle bin itself — that needs a real session store.

Upstream 1.0.8 shipped `test/host.test.mjs` and `test/trash.test.mjs` covering delete/restore/purge and rollback. Those are not in the published tarball and this fork has not reconstructed them; treat [CHANGELOG](CHANGELOG.md) as the record of what the port actually verified.

## Compatibility

- DSH: `>=0.3.0-rc.2 <0.4.0`
- Platform: **Linux verified** (this fork, WSL). Windows and macOS untested by the fork; upstream reported Windows.
- Runtime: DSH Desktop or a DSH profile with the Web UI

## License

[MIT](LICENSE).

`dsh-plugin-session-trash` is a joint work, MIT-licensed:

- **© 2026 yycf1** — the original `dsh-plugin-delete-session` 1.0.8: the delete flow, the recycle bin, and the client UI.
- **© 2026 Icho Ishamashi** — this fork: the DeepSeek Harness 0.3 admission port, the error-reporting fix, the English host messages, the smoke test, and the release as `dsh-plugin-session-trash`.

Both notices are kept in [LICENSE](LICENSE), as MIT requires.

## Disclaimer

Community project, not affiliated with DeepSeek AI. Deleting moves local session files; test on a small session first and keep the recycle bin until you are sure.
