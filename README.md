# Session Trash

**A real delete button for DeepSeek Harness — with a recycle bin you can undo from.**

[![npm](https://img.shields.io/npm/v/dsh-plugin-session-trash?style=flat-square)](https://www.npmjs.com/package/dsh-plugin-session-trash)
[![CI](https://img.shields.io/github/actions/workflow/status/ishamashi/dsh-plugin-session-trash/ci.yml?style=flat-square)](https://github.com/ishamashi/dsh-plugin-session-trash/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/dsh-plugin-session-trash?style=flat-square)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%E2%89%A50.3.0--rc.2-4c6ef5?style=flat-square)](#compatibility)

<img src="https://raw.githubusercontent.com/ishamashi/dsh-plugin-session-trash/main/docs/recycle-bin.png" width="620" alt="The Session Trash recycle bin: a retention selector above two deleted sessions, each with Restore and Delete permanently actions">

---

## Why not just archive?

Archive is a bookmark. It hides a session from the sidebar and keeps the log forever — useful for tidying, useless for actually getting rid of something. Every abandoned experiment, every scratch session, every conversation with a half-finished idea stays on disk and in your list.

Session Trash adds the other half of the pair: **Delete session**. The row disappears immediately, and the log moves to a local recycle bin instead of being destroyed. Delete was a decision you meant; undo is a decision you might need.

## Install

Requires **DeepSeek Harness 0.3.0-rc.2 or newer** (`engines.dsh` is `>=0.3.0-rc.2 <0.4.0`).

```sh
dsh plugin --profile web add dsh-plugin-session-trash
```

Then **fully quit and reopen DSH**. The Host half is an ESM module that a page refresh does not reload — restarting is what makes the `/session-trash-api` route exist. After that, a `Ctrl+R` is enough for client-side updates.

<details>
<summary>Installing from a local build</summary>

```sh
cd dsh-plugin-session-trash && npm pack
dsh plugin --profile web add /absolute/path/to/dsh-plugin-session-trash-<version>.tgz
```

pnpm records the tarball's exact path, so keep the file where it is — deleting it breaks the next `pnpm install`.

</details>

Coming from the upstream package? The bundle id changed, so it does not upgrade in place:

```sh
dsh plugin --profile web remove dsh-plugin-delete-session
dsh plugin --profile web add dsh-plugin-session-trash
```

Anything already sitting in the recycle bin stays readable: the on-disk format did not change.

## Using it

1. Open a session's `...` menu and choose **Delete session**.
2. Confirm — the dialog names the session and tells you how long the copy is kept.

   <img src="https://raw.githubusercontent.com/ishamashi/dsh-plugin-session-trash/main/docs/delete-confirm.png" width="520" alt="The delete confirmation dialog">

3. The session leaves the sidebar right away, including from the **Ungrouped** bucket, and a toast offers **undo**.
4. To undo later, open the recycle bin from the button next to **Settings**. **Restore** puts the session back; **Delete permanently** skips the wait.

Restored sessions return to the front of their workspace, not to their previous position in the list.

### The recycle bin

- Entries are listed newest first, each with its own countdown, so a bin holding sessions deleted under different settings still reads correctly.
- **Restore** refuses to overwrite a session that already exists at the original path, and rolls back a partial copy rather than leaving half a session behind.
- A sweep runs hourly and again at startup, purging entries past their expiry.

## Retention

One setting, chosen at the top of the recycle bin: **3 days**, **7 days**, **1 month** (30 days), or **Custom…** for any whole number from 1 to 3650.

It is stored in `$DSH_HOME/session-trash/settings.json` and applies without a restart. Two behaviours are worth knowing:

- **It applies to future deletions only.** Changing the window never rewrites entries already in the bin — each one keeps the expiry it was captured with. Shortening the window cannot purge something early, and lengthening it cannot resurrect something already gone.
- **The config value is a seed, not a control.** `retentionDays` in the bundle row config only fills in the setting on first run. Once `settings.json` exists, that file wins. Delete it to go back to the config value.

The setting is written atomically (temp file, then rename). A half-written settings file would otherwise fall back to the default and start purging sessions you meant to keep, so a corrupt file is reported and ignored instead.

## Where your data lives

Everything stays on your machine. Nothing is uploaded.

| Path | What |
|---|---|
| `$DSH_HOME/session-trash/<sessionId>/` | The deleted copy: log, projection cache, and `meta.json` with the expiry timestamp |
| `$DSH_HOME/session-trash/settings.json` | The retention window |
| `$DSH_HOME/sessions/` | Live session logs, untouched by a delete except for the one being deleted |

A delete removes the session log and its **projection cache**. The global content-addressed attachment store is shared between sessions and is not deleted — deleting one session never removes a file another one still references.

## Configuration

The default `cordis.patch.yml` row:

```yaml
- insert:
    - id: dsh-plugin-session-trash
      name: 'dsh-plugin-session-trash'
      config:
        retentionDays: 7
```

| Field | Default | Meaning |
|---|---|---|
| `retentionDays` | `7` | First-run seed for the retention window (1–3650 days). See [Retention](#retention). |
| `trashRoot` | `$DSH_HOME/session-trash` | Recycle-bin directory. |
| `sessionsRoot` | persistence `root`, else `$DSH_HOME/sessions` | Session-log root. |
| `projectionCacheDir` | `$DSH_HOME/storages/session_projcache/sessions` | Projection-cache directory. |
| `homeDir` | `$DSH_HOME`, else `~/.dsh` | Base data directory when paths are omitted. |
| `purgeIntervalMs` | `3600000` | Expiry sweep interval (minimum 60 s). |

A patch replaces the complete row config, so repeat any other fields you need.

## Safety model

Deleting is the one action here that can lose data, so the failure path is deliberate rather than best-effort:

- **A running turn is refused immediately**, with an error, and is *not* cancelled behind your back. Stop the turn, then delete. Idle resident sessions delete fine.
- **Nothing is removed until the copy is complete.** Archive, workspace detach, flush, and copy all happen first. If any of them fails, the original log is left alone and the archive marker is rolled back.
- **A delete is serialized** inside one DSH process. Do not run two DSH instances against the same `$DSH_HOME`.
- **No Agent tool is registered.** Models cannot delete your sessions or empty the bin.

Known limitations, stated plainly:

- The plugin uses internal DSH surfaces — `ctx.sessions.retireScope`, `sessions.detachEntered`, `agents.detachEntered`, and the shared `Toast` primitive. A DSH upgrade may need an update here; that is the cost of a feature DSH does not expose publicly yet.
- An idle Agent's underlying scope is not closed (DSH offers no public API for it). Its registrations are removed, so it is unreachable and writes no further logs; the scope is released when DSH restarts.
- A session deleted while its turn was running cannot have that turn resumed.

## How a delete works

1. Refuse if a turn is genuinely running.
2. Archive the session and detach it from its workspace account.
3. Flush session persistence so the log on disk is complete.
4. Copy the log, projection cache, and a `meta.json` into the recycle bin.
5. Remove the original files.
6. Unregister the session and Agent; `session/disposed` removes the sidebar row and releases the JSONL writer.

A restore runs the same sequence in reverse: copy back, replace the derived projection cache, unarchive, reattach to the original workspace.

## Compatibility

| | |
|---|---|
| DSH | `>=0.3.0-rc.2 <0.4.0` |
| Verified on | `0.3.0-rc.2` and `0.3.0-rc.4` |
| Platform | **Linux verified** (WSL). macOS and Windows untested by this fork |
| Runtime | DSH Desktop, or any DSH profile with the Web UI |

On DSH 0.2.x use [upstream](https://github.com/yycf1/dsh-plugin-delete-session) instead: this fork drops the 0.2-era admission API, which is exactly what broke there.

## Development

Plain ESM, no build step, no runtime dependencies.

```sh
npm install     # react + react-dom, for the render check only
npm test        # node --test
```

`test/smoke.test.mjs` runs `apply()` against a stubbed Cordis context and pins the things that break first on a DSH upgrade: the route is registered as an exact `/session-trash-api` with `auth: 'required'`, the handler performs **no** admission of its own, and the request envelope answers the codes the browser half localises. `test/settings.test.mjs` covers retention persistence, including the corrupt and out-of-range fallbacks. `test/render.test.mjs` renders the browser half with real React and checks the dialog tree — it skips when React is absent, and CI sets `CI_REQUIRE_RENDER=1` so a silent skip fails instead.

What is **not** covered: the recycle bin itself. Delete, restore, and purge need a real session store, so they are verified by hand rather than in CI.

Upstream 1.0.8 shipped `test/host.test.mjs` and `test/trash.test.mjs`; those were not in the published tarball and this fork has not reconstructed them. [CHANGELOG](CHANGELOG.md) is the record of what each release actually verified.

## Credits

Session Trash began as [`dsh-plugin-delete-session`](https://github.com/yycf1/dsh-plugin-delete-session) by **yycf1**: the delete flow, the recycle bin, and the client UI are their design. This fork exists because that package does not work on DSH 0.3 — it calls an admission API that release removed — and it has since grown a configurable retention window, a rewritten Host error path, tests, and English documentation.

MIT, with both copyright notices kept in [LICENSE](LICENSE):

- **© 2026 yycf1** — the original `dsh-plugin-delete-session` 1.0.8.
- **© 2026 Icho Ishamashi** — the DSH 0.3 port and subsequent changes.

Not an official DeepSeek project. DSH's native **Archive** action is unchanged: archive hides a session, delete moves its log.

## License

[MIT](LICENSE)
