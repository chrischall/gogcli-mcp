# Wrap the Remaining gog Commands (TODO.md "still unwrapped"): Implementation Plan

> **For agentic workers:** this plan is executed by a workflow. Each task runs as a fresh agent that sees ONLY its own task text plus §0, then a reviewer gate (spec compliance + code quality). Use TDD: write the failing test first, see it fail, implement, see it pass.

**Goal:** expose the gog v0.48.2 commands that `TODO.md` lists as still unwrapped: classroom guardians, guardian invitations, materials, `courses join|leave|url` and assignees; drive `raw`, `inventory`, `bulk *` and `changes watch|poll|stop`; docs `comments poll`; gmail `settings forwarding|delegates|autoforward|watch|filters export` and `track`; plus two new packages for the top-level `backup` and `config` commands. (`people`, `meet`, `zoom` and `chat` turned out to be wrapped already.)

**Source of truth for commands and flags:** `gog schema --json` (gog 0.48.2 on PATH) and `/Users/chris/git/gogcli/internal/cmd/*.go`. Annotation oracle: `/Users/chris/git/gogcli/safety-profiles/{readonly,agent-safe}.yaml`. A flag dump of every in-scope command is at `/private/tmp/claude-501/s/425673920165/scratchpad/scope-flags.txt` (convenience only; the schema wins).

**Work branch:** `feat/wrap-remaining-gog-commands`, cut from `main` at `b21e8af` (which already contains PR #490).

---

## 0. Shared context

### 0.1 Conventions
Follow **§0.7 "Conventions every task must follow"** of `docs/superpowers/plans/2026-12-05-wrap-all-gog-tools.md` verbatim (imports from `../../../gogcli-mcp/src/lib.js`; `pos()` for every caller positional; `--flag=value`; `z.enum` for closed sets; annotations from the safety-profile oracle, every tool annotated; `--force` LAST on gog-gated commands; `requireDispatchConfirmation` usage; `confinePath` for every host path and never letting gog write to its cwd; `lossless: true` on `*_raw`; manifest.json lists exactly the registered tools; README/SKILL `## Tools (N)`; verification = `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY npm test --workspace=packages/<pkg>` AND `npm run typecheck --workspace=packages/<pkg>`; one conventional commit per task, no push, no PR). The repo `CLAUDE.md` is also authoritative (Dispatch confirmation, Escape hatches, Gotchas → `--force`).

**Gated-by-gog commands (need `--force`)** found so far from `confirmDestructive` / `dryRunAndConfirmDestructive` / `confirmDestructiveChecked` call sites: `classroom courses leave`, every op routed through `classroom_mutation_helpers.go` (check which: expected guardians delete, materials delete), `drive bulk remove-public|update-role` (`drive_bulk.go:197`), `gmail settings delegates add` (`gmail_delegates.go:89`), `gmail settings watch stop` (`gmail_watch_cmds.go:192`), and anything in `docs_comments.go`/`drive_comments.go` that the poll path touches. Re-check each tool's command against the source before deciding; probe live with fake IDs if unsure (`gog <cmd> fakeid --no-input`).

**"Elicitation-only" gate** = `requireDispatchConfirmation` with **no `fallback`** (the way the Gmail forwarding filter works today: on a client with no elicitation it is always refused). Use it for anything that routes the user's FUTURE mail or whole-account data to a party the caller names.

### 0.2 Decisions (made by the orchestrator; apply them)
1. **New packages:** `gogcli-mcp-backup` (gog `backup *`) and `gogcli-mcp-config` (gog `config *`), one per top-level command, matching the per-service package decision of the previous plan. Neither gets a `gog_<x>_run` escape hatch, and neither is added to base. Backup boots with `authToolsFor('gmail,drive')` (what `backup push` exports by default; T5 confirms from `backup_services.go` and may widen it to that default service set), config uses `authToolsFor('gmail')` only because the auth tools need a default — config itself never calls Google.
2. **Not wrapped (documented in TODO.md as deliberately excluded):** `drive changes serve`, `gmail settings watch serve`, `gmail settings watch pull` (long-running servers/consumers that execute local hooks; an MCP tool call cannot host them), and `gmail track key rotate` (re-deploys the tracking Worker with wrangler; with `--no-deploy` it breaks every existing tracker until a manual deploy). `--on-change` / `--on-new` / `--deploy` / `--show-secrets` are never exposed on any tool.
3. **Poll commands are one-shot:** `gog_drive_changes_poll` and `gog_docs_comments_poll` always pass `--max-iterations=1` and never `--on-change`/`--on-new`/`--interval`. `stateFile` is confined; when omitted, pass a stable default under `defaultFileRoot()` (e.g. `<root>/state/drive-changes-<drive or "my">.json`, `<root>/state/docs-comments-<docId>.json`) so repeated calls see only what is new.
4. **Gates (dispatch confirmation):**
   - Elicitation-only: `gog_gmail_forwarding_create`, `gog_gmail_autoforward_update` when enabling, `gog_gmail_delegates_add`, `gog_gmail_watch_start`, `gog_backup_init` and `gog_backup_push`/`gog_backup_gmail_push` unless `noPush` (whole-account data to a caller-named remote and recipient key).
   - With token fallback (normal gate): `gog_drive_bulk_update_role` and `gog_drive_bulk_remove_public` (preview = a FRESH `--dry-run` of the same command inside `subject()`), `gog_drive_changes_watch` (change notifications to a caller URL), `gog_classroom_guardian_invitations_create` (emails a guardian), `gog_classroom_guardians_delete`, `gog_classroom_materials_create|update` when they publish (state PUBLISHED or a schedule — mirror `gog_classroom_coursework_create`), `gog_classroom_announcements_assignees` / `gog_classroom_coursework_assignees` when they widen (ALL_STUDENTS mode or an added student — reuse the base helper in `src/tools/classroom.ts` that `vetClassroomRun` uses), `gog_classroom_courses_join` when `user` is not `me` (roster add), `gog_classroom_courses_leave` when `user` is not `me` (removes someone), `gog_config_set`/`gog_config_unset` when they weaken a safety rail (setting `gmail_no_send` to a false value or unsetting it; any change to `keyring_backend`), `gog_config_no_send_remove`.
   - Not gated (judgement): `gog_gmail_forwarding_delete`, `gog_gmail_delegates_remove`, `gog_gmail_autoforward_update` when disabling, `gog_gmail_watch_renew|stop`, `gog_gmail_track_setup` (never passes `--deploy`), `gog_drive_changes_stop`, `gog_classroom_materials_delete` (gog-gated → `--force`; teacher-owned content, mirror how `gog_classroom_coursework_delete` is treated — if that one is confirmation-gated, gate this one the same way), `gog_backup_export|cat` (local plaintext output, confined), `gog_config_no_send_set`.
5. **Run vets keep refusing** the actions above in `gog_<service>_run` (the dedicated tool has the better preview) but their messages must now name the new dedicated tool instead of "ask the user to do it outside": `vetGmailRun` (forwarding/delegates/autoforward/watch/track), `vetDriveRun` (`bulk`), `vetClassroomRun` (guardian invitations, publishing materials, widening assignees, `courses join --user`). `drive changes serve`, `gmail settings watch serve|pull` and `track setup --deploy`/`key rotate` stay refused with the existing "outside the wrapper" wording.
6. **Long runs:** backup tools pass `timeout: 600_000` to `runOrDiagnose` and say in the description that a large mailbox/Drive should be backed up from a shell. Other new tools keep the default timeout.
7. **Secrets in output:** `gog_config_get`/`gog_config_list` may return `youtube_api_key`/`places_api_key`, and `gog_gmail_track_status` may return tracking keys. Test whether mcp-utils `redactSecrets` already masks a realistic `AIza…` key and the tracking key shape; if not, mask those fields in the tool (replace value with `"<redacted>"`) and test it. Never expose `--show-secrets`.
8. **Hosted:** none of these is newly registered on mcp-host; the existing gmail/drive/docs/classroom registrations will flag the new tools for review as usual.

### 0.3 Task graph
T0 (scaffold backup + config packages, shared root files) → T1 (base vets, API blocks, base docs) → T2..T6 in parallel worktrees → merge → T7 (integration, docs, verification, live smoke).

### 0.4 User actions (report at the end; cannot be done here)
npm first publish / pending trusted publisher for `gogcli-mcp-backup` and `gogcli-mcp-config` (on top of the 11 from #490).

---

## Task 0: Scaffold `gogcli-mcp-backup` and `gogcli-mcp-config`

Follow **"Task 0: Scaffold all 11 new packages and every shared root file"** of `docs/superpowers/plans/2026-12-05-wrap-all-gog-tools.md` exactly, for these two packages instead of eleven (copy from `packages/gogcli-mcp-sites`, which is the newest auth-only-plus-extras package):

| dir / npm / bin | runMcp name | `authToolsFor(...)` | display name | egress hosts |
|---|---|---|---|---|
| gogcli-mcp-backup | gogcli-backup | `'gmail,drive'` (see §0.2-1) | gogcli (Backup) | gmail.googleapis.com, www.googleapis.com (+ the git remote host is caller-chosen: say so in mint.yaml/README rather than inventing an egress entry) |
| gogcli-mcp-config | gogcli-config | `'gmail'` | gogcli (Config) | none beyond auth |

- Version = the current root `package.json` version.
- Shared files: `release-please-config.json` gets the same 7 extra-files entries per package that sites has; every existing `packages/*/mint.yaml` sibling/pin-count comment is updated (today "twenty sibling packages" / "these twenty-one pins" → "twenty-two sibling packages" / "these twenty-three pins"); root `npm install` to update `package-lock.json`.
- Verify: `node scripts/check-runner-gog-version.mjs` reports 23 pins; `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY node scripts/run-tests.js` green for all 23 workspaces; `npm run typecheck`; `npm run build` produces both `dist/index.js`.
- Commit: `build: scaffold gogcli-mcp-backup and gogcli-mcp-config packages (auth-only)`.

---

## Task 1: Base: run vets, API blocks, path guard, base docs

Files: `packages/gogcli-mcp/src/tools/{gmail,drive,classroom,api}.ts`, `src/run-path-guard.ts` if needed, their tests, `packages/gogcli-mcp/README.md`/`SKILL.md` only where they describe these refusals.

- [ ] Update the refusal messages per §0.2-5 so each names its new dedicated tool. Exact tool names: `gog_gmail_forwarding_create`, `gog_gmail_autoforward_update`, `gog_gmail_delegates_add`, `gog_gmail_watch_start`, `gog_gmail_track_setup` (refusing `--deploy` still says "outside the wrapper"), `gog_drive_bulk_update_role`, `gog_drive_bulk_remove_public`, `gog_classroom_guardian_invitations_create`, `gog_classroom_materials_create`, `gog_classroom_materials_update`, `gog_classroom_coursework_assignees`, `gog_classroom_announcements_assignees`, `gog_classroom_courses_join`. Keep every existing refusal (no vet becomes more permissive); keep every alias covered. Tests assert the new wording for each alias family.
- [ ] Export from `lib.ts` whatever helper T2 needs to decide "assignees change widens" and "material publishes" (e.g. the existing `publishesToStudents` / widening predicate in `src/tools/classroom.ts`) so the dedicated tools share one definition with the vet. Test via the vet tests plus a direct unit test.
- [ ] `DISPATCH_API_BLOCKED` (`src/tools/api.ts`): add rows (with `names`, and labels if needed) for the raw methods behind the new gated dedicated tools that are not already blocked: `classroom.userProfiles.guardianInvitations.create`, `classroom.userProfiles.guardians.delete`, `classroom.courses.courseWorkMaterials.create|patch` (publish), `classroom.courses.courseWork.modifyAssignees`, `classroom.courses.announcements.modifyAssignees`, `drive.changes.watch`, `gmail.users.watch`. Gmail forwarding/delegates/autoForwarding are already refused outright by `GMAIL_API_BLOCKED` — verify `updateAutoForwarding` is matched (the regex has `forwarding` case-insensitive; add a test) and leave them refused. `api.test.ts` asserts every new name appears in `gog_api_call`'s description.
- [ ] `run-path-guard.ts`: confirm `--state-file` and `--filter-file` are confined (`--*-file` rule) and `--on-change`/`--on-new` refused; add tests for `drive changes poll --state-file=…` and `docs comments poll --state-file=…` if missing.
- [ ] Verify base package suite + typecheck. Commit `feat(gogcli-mcp): point run-hatch refusals at the new dedicated tools`.

---

## Task 2: Classroom (`packages/gogcli-mcp-classroom`)

Touch only that package (src/tools/classroom-extra.ts, tests, manifest.json, README.md, SKILL.md, tool-annotations test counts). New tools (all `courseId`/ids via `pos()`):

| tool | gog command | notes |
|---|---|---|
| `gog_classroom_guardians_list` | `classroom guardians list <studentId>` | read; pagination flags per schema |
| `gog_classroom_guardians_get` | `classroom guardians get <studentId> <guardianId>` | read |
| `gog_classroom_guardians_delete` | `classroom guardians delete …` | gated (§0.2-4); `--force` if gog-gated; destructive |
| `gog_classroom_guardian_invitations_list` | `classroom guardian-invitations list <studentId>` | read; expose `state`/`email` filters if gog has them |
| `gog_classroom_guardian_invitations_get` | `… get <studentId> <invitationId>` | read |
| `gog_classroom_guardian_invitations_create` | `… create --email=… <studentId>` | gated; destructiveHint false |
| `gog_classroom_materials_list/get` | `classroom materials list/get` | read |
| `gog_classroom_materials_create` | `classroom materials create --title=… <courseId>` | params title, description, state enum, scheduled, topic; gated only when publishing |
| `gog_classroom_materials_update` | `classroom materials update …` | same publish gate |
| `gog_classroom_materials_delete` | `classroom materials delete …` | `--force` if gated; see §0.2-4 |
| `gog_classroom_courses_join` | `classroom courses join <courseId>` | enrollmentCode, role enum, user (default me); gated when user ≠ me |
| `gog_classroom_courses_leave` | `classroom courses leave <courseId>` | role, user; gog-gated → `--force`; destructive; gated when user ≠ me |
| `gog_classroom_courses_url` | `classroom courses url <courseId>...` | read; multiple ids |
| `gog_classroom_coursework_assignees` | `classroom coursework assignees <courseId> <courseworkId>` | mode enum, addStudent[], removeStudent[]; gated when widening |
| `gog_classroom_announcements_assignees` | `classroom announcements assignees …` | same |

Copy confirmation shape from the existing coursework create/update in this file (fresh read in `subject()`, revision bound if the read returns `updateTime`). Verify against the schema that every flag exists before exposing it. Update the manifest, README/SKILL counts and the annotation test counts. Commit `feat(classroom): wrap guardians, guardian invitations, materials, join/leave/url and assignees`.

---

## Task 3: Drive and Docs (`packages/gogcli-mcp-drive`, `packages/gogcli-mcp-docs`)

Touch only those two packages.

Drive:
| tool | command | notes |
|---|---|---|
| `gog_drive_raw` | `drive raw <fileId>` | `fields` optional; `lossless: true`; read |
| `gog_drive_inventory` | `drive inventory` | parent, depth, max, allDrives, order/sort per schema; read |
| `gog_drive_bulk_update_role` | `drive bulk update-role` | file/parent/depth/max/allDrives/from/to/type/target per schema; gated with fresh `--dry-run` preview; then run with `--force`; destructive |
| `gog_drive_bulk_remove_public` | `drive bulk remove-public` | same pattern; destructive |
| `gog_drive_changes_poll` | `drive changes poll --state-file=… --max-iterations=1` | §0.2-3; drive, includeRemoved, max, filterFile (confined); not readOnly (writes state file); destructiveHint false |
| `gog_drive_changes_watch` | `drive changes watch --token=… --webhook-url=…` | gated; channelId, channelToken, drive, expirationMs |
| `gog_drive_changes_stop` | `drive changes stop <channelId> <resourceId>` | destructiveHint false |

Docs:
| `gog_docs_comments_poll` | `docs comments poll --state-file=… --max-iterations=1 <docId>` | includeResolved, max; §0.2-3 |

Commit `feat(drive,docs): wrap drive raw/inventory/bulk/changes and docs comments poll`.

---

## Task 4: Gmail settings and tracking (`packages/gogcli-mcp-gmail`)

Touch only that package. All commands are under `gog gmail settings …` (use that canonical path).

| tool | command | gate / annotation |
|---|---|---|
| `gog_gmail_forwarding_list` / `_get` | `settings forwarding list` / `get <email>` | read |
| `gog_gmail_forwarding_create` | `settings forwarding create <email>` | elicitation-only; preview says Google sends a verification mail to that address and mail is only forwarded once auto-forwarding is enabled |
| `gog_gmail_forwarding_delete` | `settings forwarding delete <email>` | destructive, ungated |
| `gog_gmail_autoforward_get` | `settings autoforward get` | read |
| `gog_gmail_autoforward_update` | `settings autoforward update` | enable/disable (mutually exclusive), email, disposition enum; elicitation-only when enabling (preview shows destination + disposition) |
| `gog_gmail_delegates_list` / `_get` | `settings delegates list` / `get <email>` | read |
| `gog_gmail_delegates_add` | `settings delegates add <email>` | elicitation-only; `--force` (gog-gated) |
| `gog_gmail_delegates_remove` | `settings delegates remove <email>` | destructive, ungated |
| `gog_gmail_filters_export` | `settings filters export` | format enum per schema; returns the XML text (omit `--out`), or confined `out` |
| `gog_gmail_watch_start` | `settings watch start` | topic, label[], ttl, hookUrl, hookToken, includeBody, maxBytes; elicitation-only |
| `gog_gmail_watch_status` | `settings watch status` | read; never `--show-secrets` |
| `gog_gmail_watch_renew` | `settings watch renew` | ttl |
| `gog_gmail_watch_stop` | `settings watch stop` | `--force` (gog-gated) |
| `gog_gmail_track_status` | `track status` | read; §0.2-7 |
| `gog_gmail_track_opens` | `track opens [trackingId]` | since, to; read |
| `gog_gmail_track_setup` | `track setup` | workerUrl, workerName, dbName, trackingKey, adminKey; NEVER `--deploy`; description says it configures an already-deployed Worker |

Commit `feat(gmail): wrap forwarding, auto-forwarding, delegates, filter export, watch and tracking settings`.

---

## Task 5: Backup (`packages/gogcli-mcp-backup`)

Fill `src/tools/backup-extra.ts` (scaffolded in T0). Read `internal/cmd/backup*.go` first for defaults (repo/remote/identity/config locations, what `--services` accepts).

| tool | command | notes |
|---|---|---|
| `gog_backup_status` | `backup status` | read; config/identity/repo/remote/noPull |
| `gog_backup_verify` | `backup verify` | read |
| `gog_backup_init` | `backup init` | recipient[], remote, repo, identity, config, noPush; elicitation-only (preview: remote + recipients) |
| `gog_backup_push` | `backup push` | services, query, max, includeSpamTrash, drive* flags, noPush, bestEffort, recipient[]…; elicitation-only unless `noPush`; timeout §0.2-6 |
| `gog_backup_gmail_push` | `backup gmail push` | same pattern, Gmail-only flags |
| `gog_backup_export` | `backup export` | `out` confined (default under `defaultFileRoot()`), gmailFormat/gmailAttachments enums; writes plaintext locally → not readOnly |
| `gog_backup_cat` | `backup cat <shard>` | returns decrypted text (or confined `out`); readOnly unless `out` is given — if `out` is a param the tool is not readOnly |

All path params (`config`, `identity`, `repo`, `out`) confined. Do not expose `--checkpoints` internals beyond what is useful; expose every flag that changes WHAT is exported. Commit `feat(backup): add gogcli-mcp-backup wrapping gog backup`.

---

## Task 6: Config (`packages/gogcli-mcp-config`)

Fill `src/tools/config-extra.ts`. Keys come from `gog config keys` (today: `timezone`, `keyring_backend`, `gmail_no_send`, `youtube_api_key`, `places_api_key`) — use `z.enum` for those and read `internal/config` to confirm the list and value shapes.

| tool | command | notes |
|---|---|---|
| `gog_config_keys` | `config keys` | read; openWorldHint false |
| `gog_config_get` | `config get <key>` | read; §0.2-7 masking |
| `gog_config_list` | `config list` | read; §0.2-7 |
| `gog_config_path` | `config path` | read |
| `gog_config_set` | `config set <key> <value>` | gated per §0.2-4; destructiveHint false |
| `gog_config_unset` | `config unset <key>` | gated per §0.2-4; destructiveHint true |
| `gog_config_no_send_list` | `config no-send list` | read |
| `gog_config_no_send_set` | `config no-send set <account>` | ungated |
| `gog_config_no_send_remove` | `config no-send remove <account>` | gated |

Every tool here is `openWorldHint: false` (no Google call) — list them in `local` in the annotation test. Commit `feat(config): add gogcli-mcp-config wrapping gog config`.

---

## Task 7: Integration, docs, verification, live smoke

- [ ] Root/CLAUDE.md: packages table rows for backup and config; mention the new gates in the Dispatch confirmation paragraph (one clause each, terse); Escape hatches paragraph updated for the new run-vet wording; "Hosted registrations" sentence listing unregistered packages includes backup and config; mint pin count words.
- [ ] `TODO.md`: replace the "Still unwrapped" sentence with the deliberate exclusions of §0.2-2 and why; remove `people`/`meet`/`zoom` (already wrapped).
- [ ] Root README tool counts / package list, and any root count test, updated.
- [ ] `docs/auth-scopes.md`: add backup/config rows if the file lists every package.
- [ ] Full verification: `npm ci`, `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY -u MCP_HOST_URL -u MCP_HOST_ADMIN_TOKEN npm test`, `npm run typecheck`, `npm run build`, and for every changed package read `tools/list` off the BUILT server and compare to manifest.json.
- [ ] Live smoke (repo `/verify` recipe, built server over stdio against real gog, live account): run the READ tools only — classroom guardians/guardian-invitations/materials list on a real course if one exists, courses url, drive raw on a real file, drive inventory with small max, drive changes poll (state under the default root; run twice, second shows nothing new), docs comments poll on a real doc, gmail forwarding/autoforward/delegates list/get, filters export, watch status, track status, config keys/list/path/no-send list, backup status. Also call each gated write once with NO elicitation support in the driver and confirm it is refused/asks rather than executing. Do not run any ungated write against the real account. Table of tool → result, with exact reasons for anything not verified.
- [ ] Commit `docs: document the newly wrapped classroom, drive, docs, gmail, backup and config commands`.
