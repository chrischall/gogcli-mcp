# Wrap Every Remaining gog Command: Implementation Plan

> **For agentic workers:** this plan is executed by a workflow. Each task runs as a fresh agent that sees ONLY its own task text, then a reviewer gate (spec compliance + code quality). Each task is therefore self-contained: it restates the conventions it needs. Steps use checkbox (`- [ ]`) syntax. Use TDD: write the failing test first, see it fail, implement, see it pass.

**Goal:** expose every `gog` (gogcli v0.48.2) command that gogcli-mcp does not yet wrap, for the services the owner scoped: the remaining gaps in maps, calendar, sheets, slides, docs and contacts, plus **11 new sub-packages** (tasks, forms, keep, photos, youtube, searchconsole, sites, groups, admin, adsense, analytics).

**Architecture:** this follows the existing monorepo pattern. Base `packages/gogcli-mcp` gains a `src/tools/<service>.ts` for each new service, holding a `gog_<service>_run` escape hatch with a vet, plus a small read subset for Forms only. Each new sub-package `packages/gogcli-mcp-<service>` boots with `runMcp({ tools: [authToolsFor('<svc>'), register<Svc>Tools, registerExtra<Svc>Tools] })`. Its dedicated tools live in `src/tools/<service>-extra.ts` and import everything from `../../../gogcli-mcp/src/lib.js`.

**Tech stack:** TypeScript (ESM, NodeNext: `.js` import suffixes), zod v4, `@modelcontextprotocol/server` v2, `@chrischall/mcp-utils` (`runMcp`, `createTestHarness`, `rawTextResult`), vitest with a 100% coverage gate, and esbuild bundling via `scripts/bundle.js`.

**Source of truth for commands and flags:** run `gog schema --json` (the binary on PATH is 0.48.2) or read `/Users/chris/git/gogcli/internal/cmd/*.go` (tag v0.48.2). Annotation oracle: `/Users/chris/git/gogcli/safety-profiles/{readonly,agent-safe}.yaml`.

---

## 0. Preconditions and decisions (read once; the orchestrator owns these)

### 0.1 Base branch
The floor this plan assumes (`MIN_GOG_VERSION = '0.48.2'` and every `mint.yaml` pinned to `v0.48.2`) exists only on branch `fix/gog-0.48.2` (commit `412580a`). That commit is **not on `main`** and has **no PR**. Cut the work branch from `fix/gog-0.48.2`, or from `main` after that branch merges. Do not re-bump anything yourself.

### 0.2 Decisions made in this plan (flag to the user before execution)
1. **Base gets a `gog_<service>_run` for all 10 new non-tasks services, and a read subset for Forms only.** The subset is `gog_forms_get`, `gog_forms_responses_list` and `gog_forms_responses_get`.
   - *Why runs everywhere:* the base package is documented as "common subset of every service, plus `gog_<service>_run`". Every existing service has its run hatch in base, and sub-packages inherit it through the base registrar.
   - *Why Forms is the only subset:* Forms is the only new service that is a mainstream consumer Workspace editor like Docs and Sheets. The others are admin-only (admin, groups), service-account-only (keep), marketing or analytics niche (adsense, analytics, searchconsole), app-created-media-only (photos), or Drive-backed listings with little day-to-day value (sites). YouTube was a close call. It is left to its package so the kitchen-sink base does not grow by 2 tools that need a second OAuth scope.
2. **Keep's auth default is `authToolsFor('people')`, not `'keep'`.** gog's `manageServices` drops `keep` from `--services`, and if nothing is left it falls back to ALL user services (`internal/googleauth/service.go:385`). So `authToolsFor('keep')` would make `gog_auth_add_url` request every scope. Keep works only through a Workspace service account with domain-wide delegation, set up out of band with `gog auth keep --key <sa.json> <email>`. The wrapper never takes a key path, and the keep tools do NOT expose `--service-account` (a credential file path). They expose only `impersonate`. **Needs the user's OK.**
3. **`gog_admin_users_create` exposes no `password`/`hashFunction` params.** gog generates a password when none is given and returns it as `generatedPassword`. The tool passes `--change-password` by default. What the client sees of `generatedPassword` is whatever the runner's mcp-utils `redactSecrets` does to it, so the task must test this and document it. **Needs the user's OK:** return the generated password, or tell the admin to reset it in the console.
4. **Not gated (no dispatch confirmation), by judgement:** `gog_youtube_subscriptions_subscribe`, `gog_youtube_playlists_add`, `gog_photos_upload`, `gog_searchconsole_sitemaps_submit`, `gog_admin_orgunits_*` and `gog_tasks_clear`. None of these posts to, notifies, shares with, bills or permanently destroys data of another person. Reasoning per tool is in its task.
5. **Gated (dispatch confirmation):**
   - `gog_forms_publish` (only when publishing).
   - `gog_forms_watch_create`, which sends response events to an arbitrary Pub/Sub topic.
   - `gog_keep_delete` (permanent).
   - `gog_youtube_playlists_create` when privacy is not `private` (publishes).
   - `gog_youtube_playlists_delete` (permanent).
   - `gog_admin_users_create` (a new licensed account, billed).
   - `gog_admin_users_delete`.
   - `gog_admin_users_suspend`, which locks a person out; gog has no unsuspend.
   - `gog_admin_groups_members_add` and `gog_admin_groups_members_remove` (grant or revoke a person's access).
   - `gog_calendar_focus_time` unless `autoDecline` is `none`. This mirrors `gog_calendar_out_of_office`.
6. **Skipped because they are already covered:**
   - `chat messages react` duplicates `gog_chat_reactions_create`, which runs `chat messages reactions create`.
   - `sheets links get` is the `default:"withargs"` subcommand that `gog_sheets_links` already runs as `sheets links <id> <range>`.
   - `docs tabs add|delete|list|rename` are the same Go structs as the wrapped `add-tab`/`delete-tab`/`list-tabs`/`rename-tab` (`internal/cmd/docs.go:73-78`).
   - Duplicate gog aliases are wrapped once each: `forms add-question` = `forms questions add` (and likewise delete and move), and `searchconsole searchanalytics query` = `searchconsole query`.
7. **Also wrapped although not in the owner's list.** These are unwrapped commands in the in-scope services that "wrap ALL" implies: `calendar focus-time|working-location|propose-time|raw`, `sheets raw`, `contacts raw`, and `tasks raw`. Base `gog_tasks_add`/`gog_tasks_list`/`gog_tasks_lists` also gain gog's flags they ignore today (pagination, parent/previous, repeat).
8. **`batch` params are omitted** from the new Forms and Slides tools. The `gog_batch_*` tools are registered only in the docs package, so a forms/slides `batch` param would be unusable.
9. **New packages are NOT registered on mcp-host.** Registering hosted connectors is a separate decision for the owner.

### 0.3 Out of scope: still unwrapped after this plan (for the user to decide later)
- classroom `guardians*`, `guardian-invitations*`, `materials*`, `courses join|leave|url`, `*assignees`.
- drive `raw`, `inventory`, `bulk *`, `changes watch|poll|serve|stop`.
- docs `comments poll`.
- gmail `settings forwarding|delegates|autoforward|watch|filters export`, `track *`. Most of these are deliberately refused today.
- top-level `people`/`meet`/`zoom`/`backup`/`config`.

### 0.4 Things the user must do (the plan cannot do them)
- **npm:** the 11 new package names do not exist on npm. Trusted-publisher OIDC can only be configured on an existing package, so each new name needs a first manual publish (or npm's pending-publisher setup) before `release-please.yml`'s OIDC publish can succeed. Check with `npm view gogcli-mcp-forms` after the release.
- **Live smoke:** the live account is currently authorised only for `classroom,contacts,drive,gmail` (`gog auth list`). Before Task 14's smoke, the user must run `gog auth add <email> --services tasks,forms,youtube,photos,photospicker,searchconsole,analytics,sites,calendar,sheets,docs,slides --force-consent` (plus `--extra-scopes https://www.googleapis.com/auth/youtube.force-ssl,https://www.googleapis.com/auth/photoslibrary.appendonly` for write probes). Groups, admin and keep need a Workspace account. AdSense needs an AdSense account and the `adsense` service, which is opt-in.
- **Maps:** `gog maps directions|distance` call the *legacy* Directions and Distance Matrix APIs (`internal/googleapi/maps.go:150,173`). The key in gog's `places_api_key` must have them enabled. Google closed legacy APIs to new projects in 2025, so verify the project can enable them.

### 0.5 Repo-doc discrepancies found (report; do not silently pick)
- CLAUDE.md "Versioning" says release-please's **`node-workspace`** plugin syncs every `packages/*/package.json`. `release-please-config.json` actually has no plugins and lists every `package.json` as an `extra-files` entry. **Follow the config** (Task 0 adds `package.json` extra-files).
- Root `README.md`'s package table lists only 4 of the 10 packages, with stale counts (`gogcli-mcp` "52"; the real count is 116). Task 14 rewrites it.
- `AGENTS.md` is a near-verbatim copy of `CLAUDE.md`. The global rules say a repo doc should not restate another doc. Task 14 updates both identically, and the copy is reported to the user.

### 0.6 Task graph

```
T0 scaffold (all 11 packages + every shared root file)      [sequential]
  -> T1 base (new base registrars, vets, path guard, api blocks, base docs)   [sequential]
       -> parallel, one git worktree each, disjoint files:
          T2 tasks | T3 forms | T4 keep | T5 photos | T6 youtube | T7 searchconsole
          T8 adsense | T9 admin | T10 sites+groups+analytics | T11 calendar
          T12 sheets+slides+docs+contacts | T13 maps
            -> T14 integration (root docs, counts, full test/typecheck/build, live smoke)   [sequential]
               -> ship: 1 PR
```

**File-ownership rule for T2–T13:** a task may touch only files under its own `packages/<pkg>/` directory. The two exceptions are T2 (base `src/tools/tasks.ts` + `tests/tools/tasks.test.ts`, which no other task touches) and T13 (none outside maps). No T2–T13 task touches `package-lock.json`, `release-please-config.json`, root docs, `CLAUDE.md`, base `README.md`/`SKILL.md`/`manifest.json`, `server.ts`, `lib.ts`, `run-path-guard.ts`, `api.ts` or any base test except T2's tasks test. Anything a parallel task discovers it needs in a shared file goes in its report for T14. It is NOT edited in place.

### 0.7 Conventions every task must follow (restated in each task as "see §0.7")
- Imports in sub-packages come from `'../../../gogcli-mcp/src/lib.js'` (tests: `'../../../gogcli-mcp/src/lib.js'` mocked with `vi.mock(..., importOriginal)` overriding `runOrDiagnose: vi.fn()`). Never from the published `gogcli-mcp/lib`.
- Every caller-supplied positional value is wrapped in `pos()`. Command words and flags stay bare strings. Flags always use the `--flag=value` form. Inline `if (x) args.push(\`--x=${x}\`)`, no helpers. Booleans whose gog default is `true` are sent as `--flag=false` only when the caller passes `false`.
- `z.enum([...])` for closed-set flags. `paginationParams` + `pushPaginationFlags` from lib for `--max/--page/--all` (only where the command HAS `--all`; otherwise declare `max` + `pageToken`/`page` (`pageTokenParam`/`pageAliasParam`, `resolvePageToken`) by hand). Never tell callers to pass `page`.
- **Every tool declares annotations.**
  - Reads: `{ readOnlyHint: true, openWorldHint: true }`.
  - Writes: `{ destructiveHint: <bool>, openWorldHint: true }`.
  - `openWorldHint: false` only for tools that never contact Google. List those in the package's `tests/tool-annotations.test.ts` `local`.
  - Oracle mapping: profile `readonly: true` → `readOnlyHint: true`; `readonly: false` + `agent-safe: true` → `destructiveHint: false`; `agent-safe: false` → `destructiveHint: true`.
  - A PARENT entry never classifies its children. A service-root `false` (`admin: false`, `forms.watch: false`) is a blanket block, not a verdict.
  - Unclassified tools take the judgement written in their task.
  - A tool that writes a local file is never `readOnlyHint: true`.
- **Gated deletes need `--force`** as the LAST arg (the runner always injects `--no-input`). The gated ones in this plan were found from `dryRunAndConfirmDestructive`/`confirmDestructiveChecked` call sites in gogcli `internal/cmd/` and are marked "`--force`" per tool.
- **Dispatch confirmation:** call `requireDispatchConfirmation(ctx, { action, message, confirmationLabel, details, unsupportedNote, fallback: { tool, account, args, confirmToken, subject } })` from lib before the write. Add `confirmToken: confirmTokenParam` to the schema and append `CONFIRM_FALLBACK_DESCRIPTION` to the description. `subject()` must rebuild the preview from a FRESH read each call, and bind `revision` to an etag/revisionId when the read returns one. The model to copy is `gog_calendar_delete_calendar` / `gog_calendar_out_of_office` in `packages/gogcli-mcp-calendar/src/tools/calendar-extra.ts`. Reads done for the preview use the sub-package's mocked `runOrDiagnose`.
- **Local paths:** every param naming a path on the gog host goes through `confinePath(value, '<param>')`. Upload inputs use `confineUploadPath(s)`. Never let gog write to its cwd: when `out` is omitted, pass an explicit path under `defaultFileRoot()`. Refuse `out: '-'` (stdout would mix binary into the JSON channel).
- **`lossless: true`** on every `*_raw` tool's `runOrDiagnose` options (verbatim by contract).
- Each package's `manifest.json` `tools` array lists exactly the registered tools, by `name` and `description`. Copy the shape of `packages/gogcli-mcp-contacts/manifest.json`.
- README.md/SKILL.md carry a `## Tools (N)` heading equal to the live tool count. Package `tests/docs.test.ts` (added in T0) enforces this.
- **Verification for every task:** `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY npm test --workspace=packages/<pkg>` (100% coverage) AND `npm run typecheck --workspace=packages/<pkg>`. vitest does NOT typecheck, so both are required. In a fresh worktree, run `npm ci` first.
- **Commits:** one commit per task on the work branch. Use a conventional subject `feat(<scope>): …` (or `test:`/`docs:` as appropriate). Do not push and do not open PRs; T14/the orchestrator ships.

---

## Task 0: Scaffold all 11 new packages and every shared root file

**Goal:** add 11 green, auth-only workspace packages, and make every cross-package/root file aware of them, so that T2–T13 never touch a shared file.

New packages (dir = npm name = bin; `runMcp` name `gogcli-<svc>`; auth default services):

| dir / npm / bin | service word | `authToolsFor(...)` | display name | egress hosts (besides oauth2/www/googleapis.com) |
|---|---|---|---|---|
| gogcli-mcp-tasks | tasks | `'tasks'` | gogcli (Tasks) | tasks.googleapis.com |
| gogcli-mcp-forms | forms | `'forms'` | gogcli (Forms) | forms.googleapis.com |
| gogcli-mcp-keep | keep | `'people'` (decision §0.2-2) | gogcli (Keep) | keep.googleapis.com |
| gogcli-mcp-photos | photos | `'photos,photospicker'` | gogcli (Photos) | photoslibrary.googleapis.com, photospicker.googleapis.com, lh3.googleusercontent.com |
| gogcli-mcp-youtube | youtube | `'youtube'` | gogcli (YouTube) | youtube.googleapis.com |
| gogcli-mcp-searchconsole | searchconsole | `'searchconsole'` | gogcli (Search Console) | searchconsole.googleapis.com |
| gogcli-mcp-sites | sites | `'sites'` | gogcli (Sites) | (Drive: www.googleapis.com) |
| gogcli-mcp-groups | groups | `'groups'` | gogcli (Groups) | cloudidentity.googleapis.com |
| gogcli-mcp-admin | admin | `'admin'` | gogcli (Admin) | admin.googleapis.com |
| gogcli-mcp-adsense | adsense | `'adsense'` | gogcli (AdSense) | adsense.googleapis.com |
| gogcli-mcp-analytics | analytics | `'analytics'` | gogcli (Analytics) | analyticsdata.googleapis.com, analyticsadmin.googleapis.com |

(Hosts come from each Go client's `basePath` in google.golang.org/api and from gogcli `internal/googleapi/photos*.go`. Verify `lh3.googleusercontent.com` by reading a `baseUrl` in a live `gog photos get`. If the egress format accepts a wildcard, use it.)

**Files (per new package `P=packages/gogcli-mcp-<svc>`):** create the following, modelled on `packages/gogcli-mcp-classroom`, which ships the full asset set:
- `P/package.json`: copy contacts' and change name/mcpName/description/bin/keywords. Use the version `4.12.0` (the root version; release-please bumps all of them together).
- `P/tsconfig.json`, `P/vitest.config.ts`: verbatim copies of contacts'.
- `P/src/index.ts`:
  ```ts
  #!/usr/bin/env node
  import { runMcp } from '@chrischall/mcp-utils';
  import { VERSION, authToolsFor, bootstrapGogAuth } from '../../gogcli-mcp/src/lib.js';
  import { registerExtra<Svc>Tools } from './tools/<svc>-extra.js';
  await bootstrapGogAuth();
  await runMcp({ name: 'gogcli-<svc>', version: VERSION, tools: [authToolsFor('<services>'), registerExtra<Svc>Tools] });
  ```
- `P/src/tools/<svc>-extra.ts`: `export function registerExtra<Svc>Tools(_server: McpServer): void {}` with a one-line comment saying T<n> fills it.
- `P/tests/tools/<svc>-extra.test.ts`: registers it through `createTestHarness` and asserts `listTools()` is `[]` (covers the empty function at 100%).
- `P/tests/tool-annotations.test.ts`: `describeToolAnnotations([authToolsFor('<services>'), registerExtra<Svc>Tools] as never, { tools: 8, destructive: 3, local: [...LOCAL_AUTH_TOOLS] })`. Auth-only measures as 8 tools (7 auth + `gog_auth_run`) and 3 destructive (`gog_auth_add`, `gog_auth_add_complete`, `gog_auth_run`). Confirm by running it.
- `P/tests/manifest.test.ts`: as in `packages/gogcli-mcp-maps/tests/manifest.test.ts`, asserting manifest names equal the live registered names. Use the same registrar list as index.ts.
- `P/tests/docs.test.ts`: asserts `## Tools (N)` in README.md and SKILL.md equals the live count, and that every non-`gog_auth_` tool name appears in backticks in both. Model it on the first `it.each` of `packages/gogcli-mcp-maps/tests/docs.test.ts`.
- `P/manifest.json`: copy contacts' and edit name/display_name/description/keywords. `tools` lists the 8 auth tools only.
- `P/server.json`: copy classroom's, with `subfolder` set to `packages/gogcli-mcp-<svc>`.
- `P/.mcp.json`, `P/.mcpbignore`, `P/.claude-plugin/plugin.json`, `P/.claude-plugin/marketplace.json`: copy classroom's and edit names, descriptions and keywords. Keep `"skills": "."` and `"mcpServers": "./.mcp.json"`; `tests/plugin-manifests.test.ts` checks both.
- `P/mint.yaml`: copy contacts'. Edit name/slug/summary/examples, and add the egress hosts above with a comment. The `dependencies` block pins `tag: v0.48.2`. Its sibling comment says "alongside its twenty sibling packages" and "bumping these twenty-one pins".
- `P/SKILL.md`: frontmatter `name`/`description` (state when to use and the auth requirement), plus `## Tools (8)`.
- `P/README.md`: warning banner, requirements (`gog auth add you@… --services <services>`, plus §0.4 notes for keep/admin/groups/adsense/youtube/photos), install, Claude Desktop config, and `## Tools (8)`.
- `P/CHANGELOG.md`: one line, as in maps' initial commit.

**Shared files (this task only):**
- `release-please-config.json`: under `packages["."]["extra-files"]`, add for each new package the same 7 entries classroom has: `package.json $.version`, `manifest.json $.version`, `server.json $.version`, `server.json $.packages[*].version`, `.claude-plugin/plugin.json $.version`, and `.claude-plugin/marketplace.json` `$.plugins[*].version` and `$.metadata.version`.
- Every existing `packages/*/mint.yaml` (10 files): "nine sibling packages" → "twenty sibling packages" and "these ten pins" → "these twenty-one pins".
- `package-lock.json`: run `npm install` at the root so the 11 workspaces are linked. Commit the lockfile diff.
- `scripts/check-runner-gog-version.mjs` needs no change (it globs `*/mint.yaml`). Confirm it reports `21 mint.yaml gog pins`.
- `.github/workflows/*` need no change (`mcp-publish` loops over `packages/*`). Confirm by reading `release-please.yml`.

**Steps:**
- [ ] Write the per-package tests first (`tool-annotations`, `manifest`, `docs`, `<svc>-extra`) for ONE package (tasks). Run them and watch them fail (no package).
- [ ] Create that package's files until `npm test --workspace=packages/gogcli-mcp-tasks` and `npm run typecheck --workspace=packages/gogcli-mcp-tasks` pass.
- [ ] Repeat for the other 10 packages (mechanical copies; edit only the per-package values in the table).
- [ ] Edit `release-please-config.json` and the 10 existing `mint.yaml` comments, then run root `npm install`.
- [ ] Verify: `node scripts/check-runner-gog-version.mjs` prints `21 mint.yaml gog pins >= MIN_GOG_VERSION 0.48.2`. `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY npm test` passes (all 21 workspaces). `npm run typecheck` and `npm run build` pass, and `packages/gogcli-mcp-*/dist/index.js` exists for all 11.
- [ ] Verify `node -e 'JSON.parse(require("fs").readFileSync("release-please-config.json"))'` and count 77 new extra-files entries (11 × 7).
- [ ] Commit: `build: scaffold 11 new gog service packages (auth-only)`.

---

## Task 1: Base: new service registrars, run vets, path guard, API blocks, base docs

**Goal:** add `packages/gogcli-mcp/src/tools/<svc>.ts` for the 10 new non-tasks services. Each holds a `gog_<svc>_run` (with a vet where a dedicated tool gates something), and forms.ts also holds the 3 read tools. Wire them into `BASE_TOOL_REGISTRARS` and lib. Teach the run path guard and `gog_api_call` about the new gated actions. Update base docs and counts. Also move the calendar focus-time refusal to the new dedicated tool.

**Context:** read the root `CLAUDE.md` sections "Escape hatches and safety flags", "Dispatch confirmation", "Server-side paths" and "Adding a new Google service to base". `registerRunTool` lives in `src/tools/utils.ts:135`. Its `examples` are validated at registration, so every example must be a subcommand the tool runs. Helpers: `refusedInRun`, `gatedElsewhere`, `hasCommandWord`, `flagValue`, `hasTrueFlag` (all in `src/dispatch-confirmation.ts`). Copy the vet model from `vetCalendarRun` in `src/tools/calendar.ts`. Follow the §0.7 conventions.

**Files:**
- Create: `src/tools/{forms,keep,photos,youtube,searchconsole,sites,groups,admin,adsense,analytics}.ts`, each exporting `register<Svc>Tools(server)` and, where listed, `vet<Svc>Run`.
- Modify: `src/server.ts` (import, add to `BASE_TOOL_REGISTRARS` in alphabetical position, re-export), and `src/lib.ts` (re-export the 10 registrars and the vets).
- Modify: `src/run-path-guard.ts`:
  - `POSITIONAL_PATH_SUBCOMMANDS.photos = { upload: 'gog_photos_upload', up: 'gog_photos_upload' }`.
  - Add a per-service path-flag map, so `service-account` is a path flag for `keep`.
  - `searchconsole --request` accepts `@file`, `-`, a plain path OR inline JSON. Treat a value starting with `{` or `[` as inline JSON (pass), refuse `-`, and confine anything else (strip a leading `@`).
- Modify: `src/tools/api.ts`, adding to `DISPATCH_API_BLOCKED` (and `API_LABELS`). Verify method names with `gog api describe <api> --json`:
  - `forms`: `/(?:^|\.)forms\.setpublishsettings$/i` (names `forms.setPublishSettings`) does "publishes the form to respondents", tool `gog_forms_publish`. `/(?:^|\.)forms\.watches\.create$/i` does "sends form events to a Pub/Sub topic", tool `gog_forms_watch_create`.
  - `youtube`: `playlists.delete` → `gog_youtube_playlists_delete`; `playlists.insert` → `gog_youtube_playlists_create`.
  - `keep`: `notes.delete` → `gog_keep_delete`.
  - `admin` (directory_v1): `users.insert` → `gog_admin_users_create`; `users.delete` → `gog_admin_users_delete`; `users.update|patch` → `gog_admin_users_suspend` ("can suspend or change an account"); `members.insert` → `gog_admin_groups_members_add`; `members.delete` → `gog_admin_groups_members_remove`.
- Modify: `src/tools/calendar.ts` `vetCalendarRun`. The focus-time branch now returns `gatedElsewhere(what, via, 'auto-declines invitations and notifies their organizers (gog defaults --auto-decline to all)', 'gog_calendar_focus_time')`. Keep `--auto-decline=none` passing.
- Tests: `tests/tools/{forms,…}.test.ts` (new, one per service). Extend `tests/tools/run-vets.test.ts` (or a new `run-vets-new-services.test.ts`), `tests/run-path-guard.test.ts`, `tests/tools/api.test.ts`, `tests/tools/run-tool-examples.test.ts` (the new registrars register without throwing), and `tests/tool-annotations.test.ts`.
- Docs: `packages/gogcli-mcp/manifest.json`, `README.md` and `SKILL.md`. Do NOT touch `src/tools/tasks.ts` or `tests/tools/tasks.test.ts` (owned by T2).

**Tools:**

| tool | gog argv | params | annotation | notes |
|---|---|---|---|---|
| `gog_forms_get` | `forms get <formId>` | formId, account | read | profile ro=true |
| `gog_forms_responses_list` | `forms responses list <formId>` | formId, filter?, max? (gog default 20), pageToken/page | read | no `--all` in gog: hand-declare max+pageToken |
| `gog_forms_responses_get` | `forms responses get <formId> <responseId>` | formId, responseId | read | |
| `gog_forms_run` | run | examples `"get", "responses", "questions"` | run (destructive) | `vetFormsRun`: `publish` without `--unpublish` → `gatedElsewhere(..., 'gog_forms_publish')`. `watch`/`watches` with a create word (`create,new,add`) → `gog_forms_watch_create`. |
| `gog_keep_run` | run | examples `"list", "get", "search"` | run | `vetKeepRun`: `delete` → `gog_keep_delete`. Path guard confines `--service-account`. |
| `gog_photos_run` | run | examples `"list", "search", "albums"` | run | `vetPhotosRun`: `picker` + `--open` refused ("opens a browser on the gog host"). Any `--out` value `-` refused. `upload`/`up` refused by the path guard. |
| `gog_youtube_run` | run | examples `"search", "videos", "channels"` | run | `vetYoutubeRun`: `playlists`/`playlist` + `delete|del` → `gog_youtube_playlists_delete`. `playlists` + `create` with `--privacy` set to `public` or `unlisted` → `gog_youtube_playlists_create`. If the flag is absent, the call passes, because gog defaults to `private`. |
| `gog_searchconsole_run` | run | examples `"sites", "query", "sitemaps"` | run | no vet; the path guard handles `--request` |
| `gog_sites_run` | run | examples `"list", "search", "get"` | run | no vet |
| `gog_groups_run` | run | examples `"list", "members"` | run | no vet |
| `gog_admin_run` | run | examples `"users", "groups", "orgunits"` | run | `vetAdminRun`: `users` + `create|add|new` → `gog_admin_users_create`. `users` + `delete|rm|del|remove` → `gog_admin_users_delete`. `users` + `suspend` → `gog_admin_users_suspend`. `groups` + `members` + `add|invite` → `gog_admin_groups_members_add`. `groups` + `members` + `remove|rm|del|delete` → `gog_admin_groups_members_remove`. (Accept the service aliases `org-units`/`ou` where relevant; the subcommand is the first word after the service.) |
| `gog_adsense_run` | run | examples `"accounts", "reports", "payments"` | run | no vet |
| `gog_analytics_run` | run | examples `"accounts", "report"` | run | no vet |

**Base counts after this task:** 116 + 13 = **129 tools**, destructive 49 + 10 = **59** (each run tool is destructive). Measure before asserting. README/SKILL per-service rows to add (the label must normalise to the tool prefix): `| **Forms** | 4 | get, responses list/get, run |`, then one `| **<Label>** | 1 | run |` row each for `Keep`, `Photos`, `YouTube`, `Search Console`, `Sites`, `Groups`, `Admin`, `AdSense`, `Analytics`. Update the `## Tools (129)` heading and the opening "Includes 129 tools across 23 services" sentence. `tests/server.test.ts` enforces all three.

**Steps:**
- [ ] Failing tests first, then implementation, for each of:
  - The forms reads (argv with `pos()`, pagination flags, account forwarding).
  - Every vet branch: each alias refused and each allowed counterpart passing. Use both `--flag=v` and `--flag v` spellings for `--unpublish`, `--privacy` and `--open`.
  - The path-guard additions: `photos upload <path>` refused; `keep list --service-account=/outside` refused; `--service-account` inside the roots passes; `searchconsole query --request={"a":1}` passes; `--request=-` refused; `--request=/etc/x` refused.
  - Each `DISPATCH_API_BLOCKED` row (`refusedApiCall('admin','users.delete')` names the tool, and `gog_api_call`'s description lists the new `names`).
  - The calendar focus-time vet message naming `gog_calendar_focus_time`.
- [ ] Register in `server.ts`/`lib.ts`. Update `tests/tool-annotations.test.ts` to `{ tools: 129, destructive: 59 }` (measured).
- [ ] Update base `manifest.json` (13 new tool entries), `README.md` and `SKILL.md`.
- [ ] Verify: `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY npm test --workspace=packages/gogcli-mcp` and `npm run typecheck --workspace=packages/gogcli-mcp`. Because the base is bundled into every package, also run root `npm test` and `npm run typecheck`.
- [ ] Commit: `feat: add gog_<service>_run escape hatches and Forms reads for ten new services`.

---

## Task 2: Tasks package (`packages/gogcli-mcp-tasks`) + base tasks flags

**Goal:** the tasks package serves the base tasks tools plus extras covering every `gog tasks` command, and the base tasks tools gain the flags they currently ignore.

**Context:** the base `src/tools/tasks.ts` already registers `gog_tasks_lists/list/get/add/done/delete/run`. This task alone owns that file and `tests/tools/tasks.test.ts`. Follow the §0.7 conventions.

**Files:** `packages/gogcli-mcp-tasks/src/index.ts` (tools: `[authToolsFor('tasks'), registerTasksTools, registerExtraTasksTools]`), `src/tools/tasks-extra.ts`, `tests/tools/tasks-extra.test.ts`, `tests/tool-annotations.test.ts` (same registrar list), `tests/manifest.test.ts` and `tests/docs.test.ts` (same registrar list), `manifest.json`, `README.md` and `SKILL.md`. Base: `packages/gogcli-mcp/src/tools/tasks.ts` and `packages/gogcli-mcp/tests/tools/tasks.test.ts`.

**Base tool changes (names and counts unchanged):**
- `gog_tasks_lists`: add `paginationParams` → `--max/--page/--all`.
- `gog_tasks_list`: add `paginationParams`, plus `showCompleted?` (gog default true → `--show-completed=false`), `showDeleted?`, `showHidden?`, `showAssigned?` (default true), `dueMin?`, `dueMax?`, `completedMin?`, `completedMax?`, `updatedMin?`.
- `gog_tasks_add`: add `parent?`, `previous?`, `repeat?` (enum daily|weekly|monthly|yearly), `repeatCount?` (int), `repeatUntil?` and `recurRrule?`.

**Extra tools:**

| tool | gog argv | params | annotation | confirm | --force |
|---|---|---|---|---|---|
| `gog_tasks_update` | `tasks update <list> <task>` | tasklistId, taskId, title?, notes?, due? (empty string clears → `--due=`), status? enum(needsAction, completed) | destructiveHint false (agent-safe true) | no | no |
| `gog_tasks_undo` | `tasks undo <list> <task>` | tasklistId, taskId | false (agent-safe true) | no | no |
| `gog_tasks_clear` | `tasks clear <list> --force` | tasklistId | **true** (agent-safe false) | no: hides completed tasks in the user's own list, which reaches no one | **yes** (`tasks_items.go:567`) |
| `gog_tasks_lists_create` | `tasks lists create <title>` | title | false (agent-safe true) | no | no |
| `gog_tasks_raw` | `tasks raw <list> <task>` | tasklistId, taskId | read, `lossless: true` | no | no |

Expected package surface: 8 auth + 7 base + 5 extras = **20 tools**. Measure the destructive count.

**Steps:**
- [ ] Failing tests for the 3 base changes in `packages/gogcli-mcp/tests/tools/tasks.test.ts`, then implement.
- [ ] Failing tests for each extra (exact argv incl. `pos()`, `--force` last for clear, the empty-due clear path, the lossless option), then implement.
- [ ] Update the index registrar list, the 3 package tests' registrar lists and expectations, `manifest.json`, and the README/SKILL tool lists and `## Tools (20)`.
- [ ] Verify: package test + typecheck, AND `npm test --workspace=packages/gogcli-mcp` + its typecheck (the base file changed).
- [ ] Commit: `feat(tasks): add gogcli-mcp-tasks with update, undo, clear, list create and raw`.

---

## Task 3: Forms package (`packages/gogcli-mcp-forms`)

**Goal:** dedicated tools for every `gog forms` command not already in base (T1 added `gog_forms_get`, `gog_forms_responses_list`, `gog_forms_responses_get` and `gog_forms_run`).

**Context:** follow the §0.7 conventions. `registerFormsTools` is exported from lib by T1. index.ts uses `[authToolsFor('forms'), registerFormsTools, registerExtraFormsTools]`. gog's `forms add-question` and `forms questions add` are the same Go struct; wrap the `questions` form. The dispatch-confirmation model is `gog_calendar_delete_calendar` in `packages/gogcli-mcp-calendar/src/tools/calendar-extra.ts`.

**Tools (`src/tools/forms-extra.ts`):**

| tool | gog argv | params | annotation | confirm | --force |
|---|---|---|---|---|---|
| `gog_forms_raw` | `forms raw <formId>` | formId | read, `lossless: true` | | |
| `gog_forms_create` | `forms create --title=` | title, description? | **true** (agent-safe `forms.create: false`; the oracle governs) | | |
| `gog_forms_update` | `forms update <formId>` | formId, title?, description?, quiz? boolean → `--quiz=true\|false` | true (agent-safe false) | | |
| `gog_forms_publish` | `forms publish <formId>` [+`--unpublish`] [+`--accepting-responses=false`] | formId, unpublish?, acceptingResponses? (default true) | true (agent-safe false) | **yes, unless `unpublish`**. Preview from a fresh `forms get`: title, responderUri, current publish state, the new state, acceptingResponses. revision = form `revisionId`. action `forms.publish`. | |
| `gog_forms_questions_add` | `forms questions add <formId> --title=` | formId, title, type? enum(text, paragraph, radio, checkbox, dropdown, scale, date, time), description?, required?, options? string[] (repeat `--option=`), index? int, points? int, correct? string[] (repeat `--correct=`), scaleLow?, scaleHigh?, scaleLowLabel?, scaleHighLabel?, includeTime?, includeYear?, duration? | true (agent-safe `add-question: false`) | | |
| `gog_forms_questions_delete` | `forms questions delete <formId> <index> --force` | formId, index int | true | no (form structure; responses are kept) | **yes** (`forms_modify.go:281`) |
| `gog_forms_questions_move` | `forms questions move <formId> <old> <new>` | formId, oldIndex, newIndex | false (agent-safe `move-question: true`) | | |
| `gog_forms_watch_create` | `forms watch create <formId> --topic=` | formId, topic (`projects/{p}/topics/{t}`), eventType? enum(RESPONSES, SCHEMA) | true (`forms.watch: false` blanket; judgement: sends data to a third-party sink) | **yes**: preview form title, topic, event type, and "Google will publish an event to this Pub/Sub topic for every new response for 7 days". action `forms.watch.create`. | |
| `gog_forms_watch_list` | `forms watch list <formId>` | formId | read (judgement; blanket parent) | | |
| `gog_forms_watch_renew` | `forms watch renew <formId> <watchId>` | formId, watchId | false | | |
| `gog_forms_watch_delete` | `forms watch delete <formId> <watchId>` | formId, watchId | false (judgement: stops notifications; recreatable) | | not gated in gog |

Numeric positionals are passed as `pos(String(n))`.

Expected surface: 8 + 4 + 11 = **23**.

**Steps:**
- [ ] Failing tests per tool. For publish, test both the gated and the unpublish (ungated) paths. Mock `runOrDiagnose` to answer the preview read, assert `requireDispatchConfirmation` is reached (follow the elicitation-decline pattern in `packages/gogcli-mcp-classroom/tests/tools/classroom-extra-gates.test.ts`), and assert nothing is written when declined. Do the same for watch_create.
- [ ] Implement, then update index, the 3 package tests, manifest, README/SKILL (`## Tools (23)`, every tool in backticks). The README must say responses need `forms.responses.readonly`, which `--services forms` grants.
- [ ] Verify: package test + typecheck.
- [ ] Commit: `feat(forms): add gogcli-mcp-forms`.

---

## Task 4: Keep package (`packages/gogcli-mcp-keep`)

**Goal:** wrap all 6 `gog keep` commands.

**Context:** Keep is Workspace-only and needs a service account with domain-wide delegation, stored out of band by `gog auth keep --key <sa.json> <email>`. gog selects it by `--account`. Do NOT expose `--service-account` (decision §0.2-2). Expose `impersonate?` (string → `--impersonate=`) on every tool. index.ts: `[authToolsFor('people'), registerKeepTools, registerExtraKeepTools]`. Follow the §0.7 conventions.

| tool | gog argv | params | annotation | confirm | --force |
|---|---|---|---|---|---|
| `gog_keep_list` | `keep list` | `paginationParams` (gog default max 100, has `--all`), filter? | read | | |
| `gog_keep_get` | `keep get <noteId>` | noteId | read | | |
| `gog_keep_search` | `keep search <query>` | query, max? (gog default 500) | read (client-side text match) | | |
| `gog_keep_create` | `keep create` | title?, text?, items? string[] (repeat `--item=`; checklist, which is mutually exclusive with text: refuse both with `assertNotBoth`) | false (agent-safe true) | no | |
| `gog_keep_delete` | `keep delete <noteId> --force` | noteId, confirmToken | true | **yes**: preview from a fresh `keep get` (title + first 200 chars of the body). action `keep.delete`, "permanently deletes the note". | **yes** (`keep.go:399`) |
| `gog_keep_attachment` | `keep attachment <attachmentName> --out=<path>` | attachmentName, out? (confinePath; default `join(defaultFileRoot(), <basename of attachmentName>)`, and refuse `-`), mimeType? | readOnlyHint **false** (writes a file). destructiveHint: read `keep.go` around line 244. If gog overwrites an existing file → `true`, else `false`. Record which in a code comment. | | |

Expected surface: 8 + 1 + 6 = **15**. The annotations test `local` is just `LOCAL_AUTH_TOOLS`.

Steps: TDD per tool (delete: gated path + declined path; attachment: default-out path, confined out, `-` refused). README/SKILL explain the service-account setup and that consumer accounts cannot use Keep. Verify package test + typecheck. Commit `feat(keep): add gogcli-mcp-keep`.

---

## Task 5: Photos package (`packages/gogcli-mcp-photos`)

**Goal:** wrap all 13 `gog photos` commands, with hosted-capable uploads.

**Context:** the Photos Library API now only sees **app-created** media and albums. Reads need `photoslibrary.readonly.appcreateddata` (from `--services photos`). Writes (`upload`, `albums create`) need `photoslibrary.appendonly`, which the caller requests through `gog_auth_add_url`'s `extraScopes`. The Picker tools need `--services photospicker`. index.ts: `[authToolsFor('photos,photospicker'), registerPhotosTools, registerExtraPhotosTools, registerUploadTools]` (upload slots, as in `packages/gogcli-mcp-drive/src/index.ts`). For the upload input, copy `gog_drive_upload` in `packages/gogcli-mcp-drive/src/tools/drive-extra.ts`: exactly one of `localPaths` / `blobKeys` / `content`, using `assertOneFileSource`, `confineUploadPaths`, `readBlobFiles`/`releaseBlobs` (blobs deleted only on success) and `inlineFileArg`. CLAUDE.md "Outbound attachments" and "Hosted uploads" are required reading. Follow the §0.7 conventions.

| tool | gog argv | params | annotation | notes |
|---|---|---|---|---|
| `gog_photos_list` | `photos list` | max? (gog default 25), pageToken/page | read | no `--all` |
| `gog_photos_search` | `photos search` | album?, from?, to?, includeArchived?, mediaType? enum(ALL_MEDIA, PHOTO, VIDEO), order? enum(asc, desc), max?, pageToken/page | read | |
| `gog_photos_get` | `photos get <id>` | mediaItemId | read | `baseUrl` is the product; no `stripMedia` |
| `gog_photos_download` | `photos download <id> --out=` | mediaItemId, out? (confined; default `defaultFileRoot()` directory; refuse `-`), overwrite?, video? | readOnly false, destructive **true** (can overwrite; same as `gog_drive_download`) | |
| `gog_photos_upload` | `photos upload <file>... [--album= --description=]` | localPaths? string[], blobKeys? (`blobKeysParam`), content?+name?, album?, description? | false (adds to the user's own library) | not gated (reaches no one). Each file is `pos(path)`, or a `GogFileArg` with `positional`. Delete blobs only when the result is not `isError`. |
| `gog_photos_albums_list` | `photos albums list` | max?, pageToken/page | read | |
| `gog_photos_albums_create` | `photos albums create <title>` | title | false | |
| `gog_photos_picker_create` | `photos picker create` | maxItems? int ≤ 2000 | false | never pass `--open`. The description tells the model to give the user the returned `pickerUri`, then call `gog_photos_picker_wait`. |
| `gog_photos_picker_get` | `photos picker get <sessionId>` | sessionId | read | |
| `gog_photos_picker_wait` | `photos picker wait <sessionId> --timeout=<n>s` | sessionId, timeoutSeconds? int 1–25 (default 25) | read | stays under the runner's 30 s default timeout. The description says "call again if not done". |
| `gog_photos_picker_list` | `photos picker list <sessionId>` | `paginationParams` (default max 50) | read | |
| `gog_photos_picker_download` | `photos picker download <sessionId> <mediaItemId> --out=` | sessionId, mediaItemId, out?, overwrite? | readOnly false, destructive true | same out rules as download |
| `gog_photos_picker_delete` | `photos picker delete <sessionId>` | sessionId | false (judgement: ends a picking session; the user's media are untouched) | not gated |

None of these is in the safety profiles; all annotations are judgement. Expected surface: 8 + 1 + 13 + 1 (`gog_upload_slots`) = **23**. Add `gog_upload_slots` to the annotation test `local`.

Steps: TDD per tool. For upload, cover each source, the two-source refusal, hosted refusal of a non-existent localPath (mock `isHostedDeployment` the way `packages/gogcli-mcp/tests/tools/upload-blobkeys.test.ts` does), and blob release only on success. For downloads, cover the default out path and the `-` refusal. README/SKILL cover the app-created-only limitation, the extra scope for writes, the picker flow, and upload slots. Verify. Commit `feat(photos): add gogcli-mcp-photos`.

---

## Task 6: YouTube package (`packages/gogcli-mcp-youtube`)

**Goal:** wrap all 14 `gog youtube` commands.

**Context:** reads use OAuth `youtube.readonly` when an account is selected (`--account` or `GOG_ACCOUNT`); otherwise they fall back to gog's configured `youtube_api_key`. `GOG_YOUTUBE_API_KEY` is stripped by the runner's `_KEY` rule and is deliberately not passed through. Comments and every write need `youtube.force-ssl`. gog's error already names the fix (`gog auth add … --extra-scopes https://www.googleapis.com/auth/youtube.force-ssl`). Repeat it in the write tools' descriptions and point at `gog_auth_add_url`'s `extraScopes`. index.ts: `[authToolsFor('youtube'), registerYoutubeTools, registerExtraYoutubeTools]`. Follow the §0.7 conventions.

| tool | gog argv | params | annotation | confirm | --force |
|---|---|---|---|---|---|
| `gog_youtube_search` | `youtube search list <query>` | query, channelId?, type? (comma list: video, channel, playlist), order? enum(date, rating, relevance, title, videoCount, viewCount), max?, pageToken/page | read | | |
| `gog_youtube_videos_list` | `youtube videos list` | id?, chart? (`mostPopular`), region?, myRating? enum(like, dislike), parts?, max?, pageToken/page | read | | |
| `gog_youtube_channels_list` | `youtube channels list` | id?, mine?, max?, pageToken/page | read | | |
| `gog_youtube_activities_list` | `youtube activities list` | channelId?, mine?, max?, pageToken/page | read | | |
| `gog_youtube_comments_list` | `youtube comments list` | videoId?, channelId?, max?, pageToken/page | read | | |
| `gog_youtube_playlists_list` | `youtube playlists list` | channelId?, mine?, max?, pageToken/page | read | | |
| `gog_youtube_playlists_items_list` | `youtube playlists items list` | playlistId, `paginationParams` | read | | |
| `gog_youtube_playlists_create` | `youtube playlists create --title=` | title, description?, privacy? enum(private, public, unlisted) (gog default private) | false | **yes when privacy is public or unlisted** (publishes under the user's channel). Preview: title, description, privacy. action `youtube.playlists.create`. | |
| `gog_youtube_playlists_add` | `youtube playlists add --playlist-id= --video-id=` | playlistId, videoId, position? | false | no | |
| `gog_youtube_playlists_remove` | `youtube playlists remove … --force` | itemId? OR (playlistId + videoId); refuse neither/both | true | no (re-addable) | **yes** (`youtube.go:460-494`) |
| `gog_youtube_playlists_delete` | `youtube playlists delete <id> --force` | playlistId, confirmToken | true | **yes**: preview from a fresh `youtube playlists list --id`-equivalent read. If none exists, use `gog_api_call`-style `api call youtube v3 playlists.list` with `{part:'snippet,status,contentDetails', id}`, the same way calendar-extra reads `calendars.get`. Show title, privacy, item count. action `youtube.playlists.delete`. | **yes** (`youtube.go:527`) |
| `gog_youtube_subscriptions_list` | `youtube subscriptions list` | `paginationParams` | read | | |
| `gog_youtube_subscriptions_subscribe` | `youtube subscriptions subscribe --channel-id=` | channelId | false | no (decision §0.2-4) | |
| `gog_youtube_subscriptions_unsubscribe` | `youtube subscriptions unsubscribe … --force` | channelId? OR id?; exactly one | true | no | **yes** (`youtube.go:916-946`) |

None is in the safety profiles; annotations are judgement. Expected surface: 8 + 1 + 14 = **23**.

Steps: TDD (gated/ungated create, delete gate + `--force`, remove/unsubscribe exclusivity). Verify. Commit `feat(youtube): add gogcli-mcp-youtube`.

---

## Task 7: Search Console package (`packages/gogcli-mcp-searchconsole`)

**Context:** gog's `searchconsole query` and `searchconsole searchanalytics query` are the same struct; wrap `query`. gog's `--request` accepts a file path as well as inline JSON, so this tool takes `request` as a JSON **object** (`z.record(z.string(), z.unknown())`) and passes `--request=${JSON.stringify(request)}`. It never passes a string through. index.ts: `[authToolsFor('searchconsole'), registerSearchconsoleTools, registerExtraSearchconsoleTools]`. Follow the §0.7 conventions.

| tool | gog argv | params | annotation | --force |
|---|---|---|---|---|
| `gog_searchconsole_sites_list` | `searchconsole sites list` | (none) | read | |
| `gog_searchconsole_sites_get` | `searchconsole sites get <siteUrl>` | siteUrl | read | |
| `gog_searchconsole_query` | `searchconsole query <siteUrl>` | siteUrl, from?, to?, dimensions? (comma list), type? enum(WEB, IMAGE, VIDEO, NEWS, DISCOVER, GOOGLE_NEWS), filters? string[] (repeat `--filter=`, `dimension:operator:expression`), aggregation? enum(AUTO, BY_PROPERTY, BY_PAGE, BY_NEWS_SHOWCASE_PANEL), dataState? enum(FINAL, ALL, HOURLY_ALL), max? (default 1000), offset?, request? object | read | |
| `gog_searchconsole_inspect` | `searchconsole inspect <siteUrl> <url>` | siteUrl, url, language? | read | |
| `gog_searchconsole_sitemaps_list` | `searchconsole sitemaps list <siteUrl>` | siteUrl, sitemapIndex? | read | |
| `gog_searchconsole_sitemaps_get` | `searchconsole sitemaps get <siteUrl> <feedpath>` | siteUrl, feedpath | read | |
| `gog_searchconsole_sitemaps_submit` | `searchconsole sitemaps submit <siteUrl> <feedpath>` | siteUrl, feedpath | false (resubmittable; reaches no one) | |
| `gog_searchconsole_sitemaps_delete` | `searchconsole sitemaps delete <siteUrl> <feedpath> --force` | siteUrl, feedpath | true | **yes** (`searchconsole.go:398`) |

No dispatch gates. Expected surface: 8 + 1 + 8 = **17**. Steps: TDD per tool (include the request-object serialisation, and that a string `request` fails schema validation). Verify. Commit `feat(searchconsole): add gogcli-mcp-searchconsole`.

---

## Task 8: AdSense package (`packages/gogcli-mcp-adsense`)

**Context:** all 25 commands are reads (scope `adsense.readonly`; `adsense` is an opt-in service, `user:false`, so it must be named explicitly). None is in the safety profiles; all are `readOnlyHint: true` by judgement. "List" commands that have `--all` (accounts list/children, adclients list, adunits list, adunits linkedcustomchannels, customchannels list/linkedadunits, policyissues list, reports saved list, sites list, urlchannels list) use `paginationParams` (gog default max 50). `alerts list` and `payments list` have no pagination. index.ts: `[authToolsFor('adsense'), registerAdsenseTools, registerExtraAdsenseTools]`. Follow the §0.7 conventions. Resource names (`accounts/pub-…/adclients/…`) are positionals → `pos()`.

Tools (gog argv in parentheses): `gog_adsense_accounts_list` (accounts list), `gog_adsense_accounts_get` (accounts get `<account>`), `gog_adsense_accounts_children` (accounts children `<parent>`), `gog_adsense_adclients_list` (adclients list `<account>`), `gog_adsense_adclients_get` (`<name>`), `gog_adsense_adclients_adcode` (`<name>`), `gog_adsense_adunits_list` (`<adclient>`), `gog_adsense_adunits_get` (`<name>`), `gog_adsense_adunits_adcode` (`<name>`), `gog_adsense_adunits_linked_custom_channels` (adunits linkedcustomchannels `<adunit>`), `gog_adsense_alerts_list` (`<account>`, language?), `gog_adsense_customchannels_list` (`<adclient>`), `gog_adsense_customchannels_get` (`<name>`), `gog_adsense_customchannels_linked_adunits` (customchannels linkedadunits `<customchannel>`), `gog_adsense_payments_list` (`<account>`), `gog_adsense_policyissues_list` (`<account>`), `gog_adsense_policyissues_get` (`<name>`), `gog_adsense_reports_query` (reports query `<account>`: dateRange? enum(TODAY, YESTERDAY, MONTH_TO_DATE, YEAR_TO_DATE, LAST_7_DAYS, LAST_30_DAYS), from?, to?, dimensions?, metrics?, filters? string[], orderBy? string[], currency?, language?, timezone?, max?), `gog_adsense_reports_saved_list` (`<account>`), `gog_adsense_reports_saved_get` (`<name>`), `gog_adsense_reports_saved_query` (`<name>`: dateRange?, from?, to?, currency?, language?, timezone?), `gog_adsense_sites_list` (`<account>`), `gog_adsense_sites_get` (`<name>`), `gog_adsense_urlchannels_list` (`<adclient>`), `gog_adsense_urlchannels_get` (`<name>`).

Expected surface: 8 + 1 + 25 = **34**, with destructive count 3 (auth) + 1 (run) = 4. Steps: TDD (a table-driven test over the 25 tools is fine, plus explicit tests for the two report tools' flag building). Verify. Commit `feat(adsense): add gogcli-mcp-adsense`.

---

## Task 9: Admin package (`packages/gogcli-mcp-admin`)

**Context:** the Admin SDK Directory API needs a Workspace admin, and gog documents that it needs a service account with domain-wide delegation (`internal/googleapi/admin_directory.go:14`), configured out of band with `gog auth service-account set`, which this wrapper does not expose. The safety profiles block `admin` wholesale (a blanket, not a verdict), so every annotation here is judgement: reads → `readOnlyHint: true`; every write → `destructiveHint: true` except `orgunits_create`. index.ts: `[authToolsFor('admin'), registerAdminTools, registerExtraAdminTools]`. Follow the §0.7 conventions, and the confirmation model in `packages/gogcli-mcp-calendar/src/tools/calendar-extra.ts` (`gog_calendar_delete_calendar`).

| tool | gog argv | params | annotation | confirm | --force |
|---|---|---|---|---|---|
| `gog_admin_users_list` | `admin users list` | domain?, `paginationParams` | read | | |
| `gog_admin_users_get` | `admin users get <email>` | userEmail | read | | |
| `gog_admin_users_create` | `admin users create <email>` | email, given?, family?, orgUnit?, recoveryEmail?, recoveryPhone?, admin? (super admin), suspended?, archived?, changePassword? (default **true** → pass `--change-password` unless false). NO password/hashFunction (§0.2-3). | true | **yes**: preview email, names, orgUnit, `superAdmin: admin === true` called out, and the note "creates a licensed Workspace account (may be billed)". action `admin.users.create`. Test and document what `generatedPassword` looks like after redaction. | |
| `gog_admin_users_delete` | `admin users delete <email> --force` | userEmail | true | **yes**: fresh `admin users get` preview (name, orgUnit, isAdmin, lastLoginTime) | **yes** (`admin_users.go:327`) |
| `gog_admin_users_suspend` | `admin users suspend <email> --force` | userEmail | true | **yes**: fresh `users get`, plus a note that this wrapper cannot unsuspend | **yes** (`admin_users.go:369`) |
| `gog_admin_groups_list` | `admin groups list` | domain?, `paginationParams` | read | | |
| `gog_admin_groups_members_list` | `admin groups members list <group>` | groupEmail, `paginationParams` | read | | |
| `gog_admin_groups_members_add` | `admin groups members add <group> <member>` | groupEmail, memberEmail, role? enum(MEMBER, MANAGER, OWNER) | true | **yes**: preview group, member, role, "grants this person the group's access" | |
| `gog_admin_groups_members_remove` | `admin groups members remove <group> <member> --force` | groupEmail, memberEmail | true | **yes** | **yes** (`admin_groups.go:275`) |
| `gog_admin_orgunits_list` | `admin orgunits list` | parent? (default `/`), type? enum(all, allIncludingParent, children) | read | | |
| `gog_admin_orgunits_get` | `admin orgunits get <path>` | path | read | | |
| `gog_admin_orgunits_create` | `admin orgunits create <name>` | name, parent?, description? | **false** (an empty OU changes nobody's policy) | no | |
| `gog_admin_orgunits_update` | `admin orgunits update <path>` | path, name?, description?, parent? | true (re-parenting changes inherited policy for every user in it) | no (decision §0.2-4) | |
| `gog_admin_orgunits_delete` | `admin orgunits delete <path> --force` | path | true | no (only an empty OU can be deleted, and it is recreatable) | **yes** (`admin_orgunits.go:210`) |

`<path>` positionals are `pos()`-wrapped (they start with `/`, never `-`). Expected surface: 8 + 1 + 14 = **23**.

Steps: TDD. For each gated tool, test the gate firing, a declined elicitation writing nothing, and `--force` last. Test `changePassword: false` omitting the flag. Verify. Commit `feat(admin): add gogcli-mcp-admin`.

---

## Task 10: Sites, Groups and Analytics packages

Three tiny read-only packages, in one task because each is 2–4 tools. Touch only `packages/gogcli-mcp-sites/`, `packages/gogcli-mcp-groups/` and `packages/gogcli-mcp-analytics/`. Follow the §0.7 conventions. All tools are `readOnlyHint: true` (sites and groups are `true` in the readonly profile; analytics is unclassified → judgement read). No gates, no `--force`.

**Sites** (index: `[authToolsFor('sites'), registerSitesTools, registerExtraSitesTools]`; Sites are Drive files):
- `gog_sites_list` (`sites list`): query?, drive?, allDrives? (gog default true → `--all-drives=false`), max? (gog default 20), pageToken/page.
- `gog_sites_search` (`sites search <query>`): query (one `pos()` string), rawQuery? → `--raw-query`, drive?, allDrives?, max?, pageToken/page.
- `gog_sites_get` (`sites get <siteId>`): siteId, fields?. This is a Drive field mask on a passthrough. Document it as gog's, not a `view` enum.
- `gog_sites_url` (`sites url <siteId>...`): siteIds string[] (each `pos()`). Hits Drive, so `openWorldHint: true`.
- Surface: 8 + 1 + 4 = **13**.

**Groups** (index: `[authToolsFor('groups'), registerGroupsTools, registerExtraGroupsTools]`; Workspace-only: gog itself refuses consumer accounts with a clear error (`groups.go:153`), so nothing extra is needed):
- `gog_groups_list` (`groups list`): `paginationParams`.
- `gog_groups_members` (`groups members <groupEmail>`): groupEmail, `paginationParams`.
- Surface: 8 + 1 + 2 = **11**.

**Analytics** (index: `[authToolsFor('analytics'), registerAnalyticsTools, registerExtraAnalyticsTools]`; GA4):
- `gog_analytics_accounts` (`analytics accounts`): `paginationParams`.
- `gog_analytics_report` (`analytics report <property>`): property (e.g. `properties/123` or `123`), from? (default `7daysAgo`), to? (default `today`), dimensions? (default `date`), metrics? (default `activeUsers`), max? (default 100), offset?.
- Surface: 8 + 1 + 2 = **11**.

Steps: TDD per tool in each package. Update each package's index, 3 package tests, manifest and README/SKILL. Verify all three: `npm test --workspace=packages/gogcli-mcp-{sites,groups,analytics}` + typecheck each. Commit `feat: add gogcli-mcp-sites, -groups and -analytics`.

---

## Task 11: Calendar gaps (`packages/gogcli-mcp-calendar`)

**Goal:** wrap the 14 unwrapped `gog calendar` commands. Touch only `packages/gogcli-mcp-calendar/`.

**Context:** add the tools to `src/tools/calendar-extra.ts`. `gog_calendar_out_of_office` in that file is the exact model for `gog_calendar_focus_time`'s gate. T1 already changed base `vetCalendarRun` so `gog_calendar_run focus-time` points at `gog_calendar_focus_time`. Do not touch base. Follow the §0.7 conventions.

| tool | gog argv | params | annotation (oracle) | confirm | --force |
|---|---|---|---|---|---|
| `gog_calendar_create_calendar` | `calendar create-calendar <summary>` | summary, description?, location?, timezone? | false (agent true) | | |
| `gog_calendar_update_calendar` | `calendar update-calendar <calendarId> … --force` | calendarId, summary?, description?, location?, timezone?, check? (`--check`: read-only timezone divergence report; with check, do not add `--force`) | false (agent true) | no; the description warns that changing timezone retroactively shifts the UTC offsets the API reports for existing events | **yes** (`calendar_update_calendar.go:168`) except with `check` |
| `gog_calendar_subscribe` | `calendar subscribe <calendarId>` | calendarId, colorId?, hidden?, selected? (gog default true → `--selected=false`) | **true** (agent false) | no | |
| `gog_calendar_conflicts` | `calendar conflicts` | from?, to?, today?, week?, days?, weekStart?, cal? string[] (repeat `--cal=`), calendars?, all? | read | | |
| `gog_calendar_team` | `calendar team <groupEmail>` | groupEmail, from?, to?, today?, tomorrow?, week?, days?, weekStart?, query?, max?, freebusy?, noDedup? | read | Workspace only, needs the `groups` scope as well (description says so) | |
| `gog_calendar_users` | `calendar users` | `paginationParams` | read | needs the directory scope from `--services contacts` (description says so) | |
| `gog_calendar_time` | `calendar time` | calendar?, timezone? | read | | |
| `gog_calendar_alias_list` | `calendar alias list` | none (no account: local config) | read, **openWorldHint false** | | |
| `gog_calendar_alias_set` | `calendar alias set <alias> <calendarId>` | alias, calendarId | false (judgement; parent-only profile entry), **openWorldHint false** (`calendar_alias.go:44` never calls the API) | | |
| `gog_calendar_alias_unset` | `calendar alias unset <alias>` | alias | false, **openWorldHint false** | | |
| `gog_calendar_focus_time` | `calendar focus-time [<calendarId>] --from= --to=` | from, to, calendarId?, summary?, autoDecline? enum(none, all, new) (gog default all), declineMessage?, chatStatus? enum(available, doNotDisturb), rrule? string[] | false (agent true) | **yes unless autoDecline is none**: copy `gog_calendar_out_of_office`. action `calendar.focus-time`. | |
| `gog_calendar_working_location` | `calendar working-location [<calendarId>] --from= --to= --type=` | from, to, type enum(home, office, custom), calendarId?, officeLabel?, buildingId?, floorId?, deskId?, customLabel? | **true** (agent false) | no | |
| `gog_calendar_propose_time` | `calendar propose-time <calendarId> <eventId>` | calendarId, eventId only. Never `--decline`, `--comment` or `--open`; the description says declining goes through `gog_calendar_respond`. | false (agent true) | no (generates a URL only) | |
| `gog_calendar_raw` | `calendar raw <calendarId> <eventId>` | calendarId, eventId | read, `lossless: true` | | |

Check the alias tools against `runOrDiagnose`'s account handling: pass no account (gog's alias commands ignore it), and do not declare `accountParam` on them. Add the 3 alias tools to `tests/tool-annotations.test.ts` `local`. Update `manifest.json`, README and SKILL (counts + names), and the annotation test's tools/destructive counts (measured).

Steps: TDD per tool (focus_time: gated `all`/`new`, ungated `none`; update_calendar: `--force` present, absent with `check`). Verify package test + typecheck. Commit `feat(calendar): wrap calendar create/update/subscribe, conflicts, team, users, time, aliases, focus time, working location, propose-time and raw`.

---

## Task 12: Sheets, Slides, Docs and Contacts gaps

Touch only `packages/gogcli-mcp-{sheets,slides,docs,contacts}/`. Each package: add tools to its `src/tools/<svc>-extra.ts`, then tests, manifest, README/SKILL counts and annotation-test counts. Follow the §0.7 conventions.

| package | tool | gog argv | params | annotation |
|---|---|---|---|---|
| sheets | `gog_sheets_duplicate_tab` | `sheets duplicate-tab <spreadsheetId> <sourceTab> <newName>` | spreadsheetId, sourceTab, newName, index? int | **true** (agent false) |
| sheets | `gog_sheets_raw` | `sheets raw <spreadsheetId>` | spreadsheetId, sheet?, includeGridData? | read, `lossless: true` |
| slides | `gog_slides_paragraph_style` | `slides paragraph-style <presentationId> <objectId>` | presentationId, objectId, align? enum(START, CENTER, END, JUSTIFIED) (verify in `internal/cmd/slides_*`), direction? (verify enum), indentStart?/indentEnd?/indentFirstLine? number, lineSpacing? number, spaceAbove?/spaceBelow? number, range? string, row?/col? int (table cell) | **true** (agent false) |
| docs | `gog_docs_insert_file_chip` | `docs insert-file-chip <docId> --file-id=` | docId, fileId, index? int, atEnd?, tab?, batch? (same `batch` description as `gog_docs_insert_person`; the docs package HAS `gog_batch_*`) | **true** (unclassified; mirrors `gog_docs_insert_person`) |
| contacts | `gog_contacts_directory_search` | `contacts directory search <query>` | query, `paginationParams` (default max 50) | read |
| contacts | `gog_contacts_raw` | `contacts raw <identifier>` | identifier, personFields? | read, `lossless: true` |

Not added (§0.2-6): `sheets links get` (already `gog_sheets_links`), `docs tabs *` (aliases of the wrapped tab tools), and `chat messages react` (= `gog_chat_reactions_create`). Add a one-line code comment near `gog_sheets_links` recording that it runs `links get` by default.

Note for the integration task: the docs, sheets and slides packages are **hosted on mcp-host**. Their new tools stay withheld until `npm run sync:mcp-host-tools` runs after the release has been followed (CLAUDE.md "Hosted registrations"). Do not run it here.

Steps: TDD per tool per package. Verify all 4 packages (test + typecheck). Commit `feat: wrap sheets duplicate-tab/raw, slides paragraph-style, docs insert-file-chip, contacts directory search/raw`.

---

## Task 13: Maps gaps (`packages/gogcli-mcp-maps`)

**Goal:** wrap `gog maps directions`, `gog maps distance` and `gog maps reverse-geocode`, and correct the stale header comment in `src/places-gog.ts`. Touch only `packages/gogcli-mcp-maps/`.

**Context:** this package is deliberately different. It opens no network connection itself, and a test (`tests/no-network.test.ts`) forbids `fetch(`, http imports and `googleapis.com` hosts in `src/`. It calls gog through `run()` with a `Spawner` for DI (`src/places-gog.ts`). Its Places results go through a ToS policy-bounded cache. **Do not cache directions, distances or reverse-geocode results** (Maps Platform terms): pass them through. `tests/docs.test.ts` forbids certain words in README/SKILL/manifest/package/server/mint text (`/\bhours\b/i`, `/\bphone/i`, `/opening hours/i`, `/closures?\b/i`, `/maps\/dir\//`, …) and requires README to keep saying the trip map is pins, "not a route". Write the new docs without those words. Example: describe durations as "travel time", never "hours". Read that test before editing docs.

**Changes:**
- `src/places-gog.ts`: replace "gog 0.48+ offers exactly three read commands" with an accurate header. It wraps `places search|details` and `geocode` for the cache; `directions`, `distance` and `reverse-geocode` exist (since 0.48.0) and are wrapped uncached in `src/tools/routes.ts`. Add `directions(origin, destination, opts)`, `distanceMatrix(origins, destinations, opts)` and `reverseGeocode(lat, lng, opts)`, each returning gog's parsed JSON.
- New `src/tools/routes.ts` exporting `routesTools(deps?)` (same factory shape as `placesTools`), registering:

| tool | gog argv | params | annotation |
|---|---|---|---|
| `gog_maps_directions` | `maps directions --origin= --destination=` | origin, destination, mode? enum(driving, walking, bicycling, transit), language?, region? | read |
| `gog_maps_distance` | `maps distance --origins= --destinations=` | origins, destinations (pipe-separated per Google; say so), mode?, units? enum(metric, imperial), language?, region? | read |
| `gog_maps_reverse_geocode` | `maps reverse-geocode --lat= --lng=` | lat number, lng number (stringified), language?, region? | read |

  All three are flag-only (no positionals). Each description says it is a billed Google request through gog's `places_api_key`, and that directions/distance use the **legacy** Directions / Distance Matrix APIs, which must be enabled for that key. Return through `minifiedResult` with `redactSecrets` applied to errors, like places.ts.
- `src/index.ts`: add `routesTools()` to the tools list. Update `tests/manifest.test.ts`, `tests/docs.test.ts` and `tests/tool-annotations.test.ts` registrar lists (12 → **15** tools; measure destructive, expected unchanged at 4).
- `manifest.json`, README and SKILL: add the 3 tools (backticked) and bump `## Tools (15)`. `mint.yaml`'s egress comment: mention directions/distance/reverse-geocode on `maps.googleapis.com` (already allowed).

Steps: TDD with the existing fake spawner (`tests/support/fake-maps.ts`): argv shape, JSON passthrough, error redaction, no cache writes (assert the cache file is untouched). Verify package test + typecheck. Commit `feat(maps): add directions, distance matrix and reverse geocoding`.

---

## Task 14: Integration, docs, full verification and live smoke

**Goal:** reconcile every shared doc and count, prove the whole tree builds and tests green, and smoke one read tool per package against real gog.

**Files:**
- Root `README.md`: rewrite the Packages table to list all 21 packages with real tool counts (from each package's `## Tools (N)`).
- `CLAUDE.md` **and** `AGENTS.md` (keep them identical in the edited spans):
  - Add the 11 packages to the Packages table.
  - "all ten `packages/*/mint.yaml`" → "all twenty-one".
  - Add the new escape-hatch vets (`vetFormsRun`, `vetKeepRun`, `vetPhotosRun`, `vetYoutubeRun`, `vetAdminRun`) and the new path-guard rules to "Escape hatches and safety flags".
  - Add the new gated tools to the "Dispatch confirmation" list.
  - Add the newly found gated deletes to the `--force` Gotcha conventions.
  - Fix the `node-workspace` claim in "Versioning" to match `release-please-config.json` (extra-files), and report this in the final summary (§0.5).
- `docs/submissions/README.md`: "10 packages" → 21, rows for the 11, and matrix counts. All 11 new packages ship `server.json` and `.claude-plugin/`, so the server.json/plugin count goes from 7 to 18.
- `docs/auth-scopes.md`: add the scopes and enable-API notes for forms, youtube (+force-ssl), photos (+appendonly, photospicker), searchconsole, analytics, adsense, groups, admin and keep (service account).
- `TODO.md`: remove the Forms/Keep/YouTube/Sites/Groups/Analytics/Search Console/Admin entries now covered, or mark them done.
- Fold in anything T2–T13 reported as needing a shared-file change.

**Steps:**
- [ ] `env -u GOG_ACCOUNT -u GOG_PATH -u GOG_READONLY npm test` (root: gog-pin check + all 21 workspaces at 100% coverage). It must pass.
- [ ] `npm run typecheck` (all workspaces) and `npm run build` (all 21 `dist/index.js`). Both must pass.
- [ ] Built-surface annotation check: for each of the 21 packages, spawn `node packages/<pkg>/dist/index.js` and `tools/list` over stdio. Assert the count equals the README number, every write has a boolean `destructiveHint`, and no read claims destructive. Use the driver from the repo's `/verify` skill (`.claude/skills/verify/SKILL.md`).
- [ ] **Live smoke** (needs §0.4 re-auth by the user first; if the scopes are missing, report and skip rather than run `gog auth add` yourself). Follow the `/verify` recipe: `npm run build`, `gog auth list --json`, then a JSON-RPC stdio driver per package calling ONE read tool:
  - `gog_tasks_lists`, `gog_forms_get` (on a temp form created via `gog forms create --title "smoke (temp)"`), `gog_youtube_search {query:"gogcli"}`, `gog_photos_albums_list`, `gog_searchconsole_sites_list`, `gog_sites_list`, `gog_analytics_accounts`.
  - `gog_groups_list`: expect gog's Workspace-required error on a consumer account. Confirm it surfaces cleanly.
  - `gog_admin_users_list` and `gog_keep_list`: expect the documented auth errors on a consumer account.
  - `gog_adsense_accounts_list` (only if an AdSense account exists).
  - `gog_calendar_time`, `gog_calendar_conflicts {today:true}`, `gog_sheets_raw` and `gog_contacts_directory_search` (Workspace only; else expect the error), and `gog_maps_reverse_geocode {lat:40.7484,lng:-73.9857}` (only if `places_api_key` is set).
  - Probe ONE gated delete end-to-end to prove `--force` is right. Use `gog_tasks_clear` on a temp list created via `gog tasks lists create "smoke (temp)"`, then delete the list.
  - Clean up every temp fixture.
- [ ] Commit: `docs: document the eleven new packages and the newly wrapped gog commands`.
- [ ] Ship (orchestrator): one PR. Write the title as the release decision, e.g. `feat: wrap every remaining gog command (11 new service packages)`. The PR has many commits, so the title wins on squash. Labels `enhancement`. Do not add `ready-to-merge` or `release-ready`. Post-merge reminders for the user: first npm publish / trusted-publisher setup for the 11 new names (§0.4), `npm view <pkg> version` after the release, and `npm run sync:mcp-host-tools` after mcp-host follows the release (~04:17Z next day) for the hosted docs, sheets and slides connectors.
