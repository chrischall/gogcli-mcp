# gogcli-mcp

Monorepo of MCP servers wrapping [gogcli](https://github.com/openclaw/gogcli) — gives Claude read/write access to Google Workspace (Sheets, Docs, Gmail, Calendar, Drive, Slides, Classroom, Tasks, Contacts). Each package is a standalone MCP server using stdio transport.

## Packages

All under `packages/*` as an npm workspace. Single source of truth for version: root `package.json` (all packages share it).

| Package | Path | Scope |
|---------|------|-------|
| `gogcli-mcp` | `packages/gogcli-mcp` | Base — common subset of every service, plus `gog_<service>_run` escape hatches |
| `gogcli-mcp-sheets` | `packages/gogcli-mcp-sheets` | Auth + Sheets (base + extras: tabs, formatting, named ranges, …) |
| `gogcli-mcp-docs` | `packages/gogcli-mcp-docs` | Auth + Docs (base + extras: insert, export, sed, comments, …) |
| `gogcli-mcp-drive` | `packages/gogcli-mcp-drive` | Auth + Drive (base + extras: upload, permissions, shared drives, …) |
| `gogcli-mcp-slides` | `packages/gogcli-mcp-slides` | Auth + Slides (base + authoring extras) |
| `gogcli-mcp-classroom` | `packages/gogcli-mcp-classroom` | Auth + Classroom (base + CRUD/admin extras) |
| `gogcli-mcp-gmail` | `packages/gogcli-mcp-gmail` | Auth + Gmail (base + threads, labels, drafts, bulk ops) |
| `gogcli-mcp-contacts` | `packages/gogcli-mcp-contacts` | Auth + Contacts (base + People API extras) |
| `gogcli-mcp-calendar` | `packages/gogcli-mcp-calendar` | Auth + Calendar (base + Meet space management) |
| `gogcli-mcp-maps` | `packages/gogcli-mcp-maps` | Auth + Google Places/Geocoding through `gog maps` (policy-bounded cache) + directions/distance + trip stops as map pins (KML/CSV in Drive) |
| `gogcli-mcp-tasks` | `packages/gogcli-mcp-tasks` | Auth + Tasks (base + update, undo, clear, list create, raw) |
| `gogcli-mcp-forms` | `packages/gogcli-mcp-forms` | Auth + Forms (base reads + authoring, questions, publish, responses, watches) |
| `gogcli-mcp-keep` | `packages/gogcli-mcp-keep` | Auth (`authToolsFor('people')`) + Keep notes/attachments — Workspace service account with DWD only |
| `gogcli-mcp-photos` | `packages/gogcli-mcp-photos` | Auth + Photos (app-created media/albums, uploads, Picker) |
| `gogcli-mcp-youtube` | `packages/gogcli-mcp-youtube` | Auth + YouTube Data API v3 (videos, channels, playlists, comments, subscriptions, search) |
| `gogcli-mcp-searchconsole` | `packages/gogcli-mcp-searchconsole` | Auth + Search Console (sites, search analytics, sitemaps, URL inspection) |
| `gogcli-mcp-sites` | `packages/gogcli-mcp-sites` | Auth + new Google Sites (listed/read as Drive files) |
| `gogcli-mcp-groups` | `packages/gogcli-mcp-groups` | Auth + Google Groups via Cloud Identity (Workspace only) |
| `gogcli-mcp-admin` | `packages/gogcli-mcp-admin` | Auth + Admin SDK Directory: users, groups, members, org units (Workspace admin only) |
| `gogcli-mcp-adsense` | `packages/gogcli-mcp-adsense` | Auth + read-only AdSense (accounts, ad units, channels, payments, reports) |
| `gogcli-mcp-analytics` | `packages/gogcli-mcp-analytics` | Auth + read-only GA4 (account summaries, reports) |
| `gogcli-mcp-backup` | `packages/gogcli-mcp-backup` | Auth + encrypted account backups (`gog backup`); no `_run` hatch, not in base |
| `gogcli-mcp-config` | `packages/gogcli-mcp-config` | Auth + gog's own config (`gog config`, Gmail no-send guards); no `_run` hatch, not in base |

## Commands

```bash
npm install                                          # install all workspaces
npm run build                                        # tsc --noEmit + esbuild bundle for every package
npm test                                             # vitest across all packages (100% coverage gate)
npm run typecheck                                    # tsc --noEmit across all packages

# Single package
npm run build --workspace=packages/gogcli-mcp-sheets
npm test  --workspace=packages/gogcli-mcp-docs
```

Run locally (requires a built bundle and `gog` on PATH):
```bash
GOG_ACCOUNT=you@gmail.com node packages/gogcli-mcp/dist/index.js
```

## Tool naming

All tools are prefixed `gog_` and namespaced by service (e.g. `gog_sheets_read`, `gog_gmail_send`, `gog_drive_list`). Each service also exposes `gog_<service>_run` as an escape hatch for unmapped subcommands.

## Architecture

```
packages/gogcli-mcp/
  src/
    index.ts               # bin entry — runMcp({ name, version, tools: BASE_TOOL_REGISTRARS }) from @chrischall/mcp-utils
    server.ts              # BASE_TOOL_REGISTRARS list + VERSION constant (injected by esbuild)
    runner.ts              # only module touching child_process; exports run() with Spawner DI
    lib.ts                 # barrel export consumed by sub-packages
    tools/
      api.ts appscript.ts auth.ts calendar.ts chat.ts classroom.ts contacts.ts
      docs.ts drive.ts gmail.ts sheets.ts slides.ts tasks.ts uploads.ts
      forms.ts keep.ts photos.ts youtube.ts searchconsole.ts sites.ts
      groups.ts admin.ts adsense.ts analytics.ts   # run hatch (+ vet); forms.ts also the base Forms reads
      utils.ts             # accountParam, runOrDiagnose, errorText, ids, paginationParams, registerRunTool
  tests/                   # drive tools through createTestHarness from @chrischall/mcp-utils/test

packages/gogcli-mcp-<service>/
  src/
    index.ts               # runMcp({ ..., tools: [registerAuthTools, registerXxxTools, registerExtra<Xxx>Tools] })
    tools/<service>-extra.ts
  tests/tools/<service>-extra.test.ts
```

Sub-packages import from `gogcli-mcp/src/lib.js` (NOT the published `gogcli-mcp/lib`) — `tsconfig.json` includes `../gogcli-mcp/src/**/*` so esbuild bundles the source directly. There is no inter-package build dependency.

`runner.ts` always injects `--json --no-input --color=never`, strips `GOG_ACCESS_TOKEN` and other ambient `*_TOKEN`/`*_SECRET`/`*_KEY`/`*_CREDENTIALS` env vars from the child, augments PATH with Homebrew/`~/.local/bin`/`~/go/bin`, and redacts secrets from output and error text surfaced to the MCP client with mcp-utils `redactSecrets` alone (which covers Google's `ya29.`/`1//` token shapes since 2.12); the local `redactGoogleTokens` runs only for `redactMode: 'tokens'`, which must leave an OAuth consent URL intact. Default timeout: 30 s.

## Environment

```
GOG_ACCOUNT=<email>   # default account passed as --account to every gog call (per-tool override available)
GOG_PATH=<path>       # absolute path to the gog binary; defaults to `gog` on PATH
GOG_READONLY=1        # block all mutating gog API requests (injects gog's --readonly); set to 0/false/no/off (or unset) to allow writes
DISPLAY_TZ=<IANA>     # zone for *Display fields and for interpreting naive gog values; defaults to America/New_York
GOG_TIMEZONE=<IANA>   # zone gog formats naive dates in; unset, runner.ts hands gog DISPLAY_TZ so the two cannot diverge
GOG_GMAIL_TRUSTED_DOMAINS=<csv> # additional domains excluded from external-recipient audit alerts
MCP_CONFIRM_MODE=<mode>         # fleet-wide: ask-user (default) | auto | refuse — what a gated dispatch does on a client with no elicitation
MCP_CONFIRM_ELICITATION=off     # fleet-wide: never prompt; every fallback-capable gate takes the MCP_CONFIRM_MODE path and a gate with no fallback (forwarding filter) is refused (clients whose prompt never shows, e.g. opencode 2.0.x)
MCP_CONFIRM_TTL_SECONDS=<n>     # fleet-wide: confirmToken lifetime (default 600)
MCP_CONFIRM_SECRET=<secret>     # fleet-wide: confirmToken HMAC key (default: random per process); stripped from gog's env by the _SECRET rule
MCP_CONFIRM_SKIP_TO=<csv>       # this repo, Gmail only: exact addresses; a send / drafts_send / drafts_copy_to whose To+Cc+Bcc are ALL listed skips confirmation (CONFIRM_SKIPPABLE_OPS in src/gmail-dispatch-guard.ts; fails closed on unparseable recipients)
GOG_FILE_ROOTS=<dirs>  # ':'-separated dirs every server-side path param (attach/localPath/file/out/outDir/dir) must resolve inside; default ~/gogcli-mcp-files
GOG_CLIENT_ID=<id>          # startup auth bootstrap: OAuth client id, imported into gog's keyring
GOG_CLIENT_SECRET=<secret>  # startup auth bootstrap: OAuth client secret
GOG_REFRESH_TOKEN=<token>   # startup auth bootstrap: refresh token for GOG_ACCOUNT (`gog auth tokens export`)
GOG_KEYRING_BACKEND=file    # gog's own var; `file` on a headless host with no OS keychain
GOG_KEYRING_PASSWORD=<pw>   # gog's own var; encrypts the file keyring — required with the file backend
GOG_PLACES_API_KEY=<key>    # gog's own var; the Places/Geocoding key `gog maps` uses — the one *_KEY the runner passes through
```

`bootstrapGogAuth()` (`src/bootstrap-auth.ts`) runs once at startup, before any
tool is served: with all four of `GOG_CLIENT_ID` / `GOG_CLIENT_SECRET` /
`GOG_REFRESH_TOKEN` / `GOG_ACCOUNT` set, it feeds them to `gog auth credentials
set` and `gog auth tokens import` as temp files — `GOG_CLIENT_SECRET` and
`GOG_REFRESH_TOKEN` are stripped from every spawned `gog`'s env (the `_SECRET` /
`_TOKEN` rule; `GOG_CLIENT_ID` is not a secret and passes), so files are the only
way in. A sha256
of the four is kept at `~/.gogcli-mcp/auth-bootstrap.sha256`: an unchanged secret
is not re-imported, a rotated one is. It never throws — a broken bootstrap still
leaves the auth tools reachable. Set none of them and it does nothing (local
installs authorise with `gog auth add` as before); set some and it logs what is
missing and skips.

**Dispatch confirmation.** `requireDispatchConfirmation` (`src/dispatch-confirmation.ts`) is the one rail every
tool that reaches another person goes through: Gmail (via the `requireGmailDispatchConfirmation` wrapper in
`src/gmail-dispatch-guard.ts`), Chat send, DM and member-seeded space create, Drive share (and `gog_trip_map`'s trip-folder share), Drive/Docs comments, Docs suggestions (`gog_docs_suggestions_insert`),
Classroom announcement, invitation, roster add, course ownership transfer (`courses_update` with `owner`), coursework create and submission return (and an
announcement/coursework update that publishes: state PUBLISHED or a schedule), guest-visible Calendar
create/update/respond/move/delete, Out of Office with auto-decline, Gmail vacation enable and send-as create, Apps
Script run, billed Connected Sheets datasource add/update/refresh, atomic Sheets structural batches
(`gog_sheets_batch_request`, `gog_sheets_batch_end`), permanent deletes (Drive, Gmail batch, Contacts batch,
calendars, courses, coursework, Keep notes, YouTube playlists, Workspace users), Forms publish and response watches (`gog_forms_publish`, `gog_forms_watch_create`), a YouTube playlist created public/unlisted, Calendar Focus Time that auto-declines (`gog_calendar_focus_time` unless `autoDecline: none`), Admin user create (billed; its result carries gog's `generatedPassword`) and suspend, Admin group member add/remove, Drive bulk role update / public-link removal (preview = a fresh `--dry-run`) and change-notification watches, Classroom guardian invitations and guardian deletes, materials that publish and material deletes, assignee changes that widen, `courses_join`/`courses_leave` for anyone but `me`, a config change that weakens a rail (`gmail_no_send` off, any `keyring_backend` change, `gog_config_no_send_remove`), and — elicitation-only, no token fallback — Gmail forwarding create, auto-forward enable, delegate add, Pub/Sub watch start and a backup init/push that leaves the machine (`gog_backup_*` unless `noPush` without `remote`/`recipients`), and every `gog_api_call` write (`allowWrite` without `dryRun`), previewed as the
exact api/version/method/params/body. A new tool that posts, shares, invites, notifies, runs code, bills or destroys
data for good belongs on it. Its escape hatches must refuse the same action: a `vet` on the service's `registerRunTool` covering every gog alias and every flag spelling (`vetChatRun`, `vetCalendarRun`, `vetFormsRun`, `vetKeepRun`, `vetYoutubeRun`, `vetAdminRun`, …; `flagValue` reads both `--f=v` and `--f v`), and, where a dedicated tool exists with the better preview, an entry in `DISPATCH_API_BLOCKED` (`src/tools/api.ts`) for the raw API method — with its `names`, which `gog_api_call`'s description lists, so the table and the description cannot drift (methods with no entry, such as the permanent deletes, get the generic raw-write prompt); otherwise the model forwards the subcommand and nobody is asked (#400). The run vets also refuse what they should not run unpreviewed — `drive bulk`, `drive changes watch`, `drive unshare`, `propose-time --decline`, guardian invitations and deletes, publishing materials, widening assignees and `courses join|leave --user` for someone else — naming the dedicated confirmed tool (`gog_drive_bulk_*`, `gog_classroom_guardian_invitations_create`, …) or, with none, Classroom/Calendar (`refusedInRun`); an auto-declining `focus-time` now points at `gog_calendar_focus_time`. `vetPhotosRun` refuses `photos picker --open` (a browser on the gog host) and `--out=-` (bytes on the JSON channel). A vet that PERMITS on a flag value reads the LAST occurrence (`lastFlagValue`, `lastBoolFlagIsTrue`), because gog does; one that refuses checks every occurrence (`flagValues`, `hasTrueFlag`).
Elicitation is primary. When the client declares none AND the call site passes a `DispatchTokenFallback`,
`MCP_CONFIRM_MODE` decides (ask-user by default, auto, or refuse), through mcp-utils' `confirmationFromEnv` +
`requireConfirmationWithFallback`. The token mechanism and the env layer both live there, shared with the whole
fleet; `src/send-confirm-token.ts` only holds this server's spent-token store. The fallback's `subject()` is called lazily, so an extra read there
(`gog_gmail_forward` fetches the original) never touches the elicitation path. It must rebuild the payload from a
**fresh** read on every call, because phase 2 is only as good as that re-read. A draft binds its messageId and an
event binds its etag as the token's `revision`. The forwarding-filter call site deliberately passes no fallback.
A read a sub-package makes through a base helper must take the sub-package's `runOrDiagnose` (see `readCourse`),
or the sub-package's `lib.js` mock misses it and the unit test spawns the real `gog`.

`runner.ts` treats unresolved `.mcpb` placeholders (`${user_config.xxx}`) and empty strings as unset — useful for desktop clients that pass blank user-config fields through literally.

### Decoded message content (`src/gmail-mime.ts`)

`gog_gmail_get` and `gog_gmail_drafts_get` default to `format: "text"`: the MIME tree is walked here
(gog's own text renderer only runs on its human output) and the result carries the reader headers,
the decoded plain body (an HTML-only message goes through `htmlToText`), and attachments by name.
`raw` on drafts_get / `full` on gmail_get is gog's JSON as before. The reads pass
`opaqueFields: ['data', 'attachmentId']` so a base64url part cannot be cut by redaction mid-blob;
the DECODED text is then redacted as prose (`decodedMessageView`). The one exception is a
read-modify-write (`gog_gmail_drafts_update` patch mode, `gog_gmail_drafts_copy_to`): the stored
text is used unredacted because it is written or sent back, and redacting it would destroy the draft.
`markdownToHtml` (paragraphs, lists, bold, italic, quotes nested at most `MAX_QUOTE_DEPTH`) builds the
HTML part a draft update no longer has to hand-write. Every scan in the module is linear; the 200 KB
timing tests are in `tests/gmail-mime.test.ts`. Keep them that way.

### Redaction vs. binary payloads

Redaction is for **prose**. A base64 blob is uniformly-distributed bytes over a
64-character alphabet, so given enough of it, it *will* spell a short secret
shape by chance — `1//` (a Google refresh token) has an expected ~0.37
occurrences in a 72 KiB attachment, i.e. it corrupted roughly **30%** of inline
attachments and surfaced as an MCP `-32602 "Invalid Base64 string"` at the
client. Two defences, both needed:

1. **`TOKEN_LEFT_BOUNDARY`** — every Google token pattern is anchored on a
   non-base64 character (or start of string) to its left. A real token is always
   delimited; a mid-blob false positive never is.
2. **`RunOptions.opaqueFields`** — names JSON fields whose values are opaque
   payloads (`contentBase64`), lifted out before redaction and restored after.
   Only values that are *entirely* base64 alphabet qualify, it is opt-in per
   call, and it never applies on the error path. This covers the class, so a new
   pattern added to mcp-utils cannot silently re-break attachments.

When adding a tool that returns caller-requested bytes through `run()`, pass
`opaqueFields`. Bytes that would still be invalid must never reach an `image`/
`resource` block — validate and degrade to a path/Drive delivery instead, since
an SDK base64 rejection is a protocol fault the caller cannot act on.

### Outbound attachments (`src/attachments.ts`)

Every gog attachment input is a **path resolved where gog runs**, which is
unreachable whenever the caller and gog share no filesystem (any hosted
connector). `attachInline` / `content` carry the bytes
instead, riding the existing `GogFileArg` temp-file seam — now with
`encoding: 'base64'`, an exact `filename` (gog reads an attachment's MIME
filename off the path), and `positional` for `gog drive upload <localPath>`.
Ceilings are enforced in the tool layer so the error names the file rather than
arriving from somewhere the caller cannot see. They are this wrapper's own caps
(they began as the retired remote runner's limits and were kept): 8 MiB per file,
and a per-message total computed backwards from a 32 MiB request budget spelled
base64-encoded — a limit stated in decoded bytes has to absorb the 4/3 inflation
or it documents a size the budget rejects.

The budget belongs to the **request**, not to the attachments: a mail body over
`PAYLOAD_INLINE_MAX` becomes a `GogFileArg` riding in that same JSON body, so
`inlineAttachmentArgs` measures the sibling args it is handed rather than
assuming they are small. Pass the args assembled so far when calling it —
otherwise "every input was inside its own documented limit" can still add up to
an over-budget request. Each payload is materialized into its **own** numbered subdirectory, so
repeated `--attach` with colliding basenames is safe.

### Hosted uploads (`src/upload-slots.ts`, `gog_upload_slots`)

`attachInline` caps at 8 MiB and rides in the MCP request, which mcp-host caps
at ~9.9 MiB; it cannot carry a batch of photos. The slot route takes the bytes
out of the request: `gog_upload_slots` (`src/tools/uploads.ts`, registered in
the base list and in the gmail/drive/slides/docs packages) mints signed PUT
URLs with mcp-utils' `mintUploadSlot`, the caller `curl`s each file, and the
file-taking tool's `blobKeys` param turns each key into a base64 `GogFileArg`
under the slot's filename, so the existing temp-file seam hands gog a plain
path. Only keys of the `uploads/<uuid>/<name>` shape are accepted
(`uploadFileNameFromKey`), so `blobKeys` cannot point at a download object.

- **Deletion is `get` → run → `delete`, never `consume`.** `readBlobFiles`
  reads every blob BEFORE any confirmation gate (the gate binds each blob's
  SHA-256 through `attachmentDetails`' third argument), and `releaseBlobs`
  deletes them only when the gog result is not `isError`. On failure the blobs
  are kept and the result says the keys can be reused; a failed delete is a
  `WARNING` content block beside the success, never an error (the write
  happened; a retry would duplicate it). The token fallback's phase 1 therefore
  deletes nothing, and a blob re-PUT before phase 2 changes the payload hash
  and is refused as `DRAFT_CHANGED`.
- **Blob args go after `inlineAttachmentArgs`.** They never ride in the MCP
  request, so they must not count against its wire budget. `appendReplyFlags`
  and the drafts' `appendDraftFlags` take the already-read `BlobFile[]` as an
  argument (the read is async; the builders are sync).
- **25 MiB per file** (`MAX_BLOB_FILE_BYTES`): Gmail's message ceiling, the
  fleet upload cap, and a bound on child memory (bytes + base64 held at once).
- **Hosted detection** is `isHostedDeployment()`: `MCP_DATA_DIR` (every gog
  registration uses `--data-dir`) or the blob env `blob-urls.ts` already reads.
  `confineUploadPath(s)` wraps `confinePath(s)` for the binary inputs (attach,
  `drive upload` localPath, `gmail import` file, Slides `image`, Docs `file`):
  locally identical; hosted, a path outside the roots or not on disk is refused
  with the slot route instead of a confinement error or gog's ENOENT, while a
  file that really is on the server (one gog downloaded there) still passes.
- The signed DOWNLOAD URLs (`blob-urls.ts`, `blob-upload.ts`) predate mcp-utils'
  `BlobStore` and are a separate implementation of the same signing; not yet
  migrated.
- A new hosted tool is served as soon as a registration follows the release:
  the registrations hide only `*_run` (see Hosted registrations).

Every gog response passes through `normalizeTimestamps` (`src/timestamps.ts`) on the `runOrDiagnose` seam, which rewrites allowlisted timestamp fields to ISO-8601 with an explicit offset and adds a `<field>Display` sibling. Both the key and the value shape must match before anything is rewritten — a name-only match would corrupt spreadsheet cell data. See [`docs/timestamps.md`](docs/timestamps.md).

### Response whitespace

The same seam then **minifies**, via `minifiedResult` from `@chrischall/mcp-utils`. gog pretty-prints its `--json` output and that indentation is roughly a fifth of a large response while carrying nothing a caller reads: measured at **18.6%** of a 19 KB `drive ls` (~900 tokens per call) and 38% of a small deeply-nested one. For a passthrough wrapper — a tool's output *is* gog's JSON — this is the largest token saving available, because there is no projection to make instead.

Three properties are load-bearing and tested in `tests/tools/utils.test.ts`:

- **Only FORMATTING whitespace goes.** `JSON.stringify` with no indent leaves whitespace *inside* a value untouched — the blank line between paragraphs of a mail body, the indentation of a quoted block. Never replace this with a regex over the serialised text or a `\s+` collapse; those corrupt exactly the payloads it exists to shrink.
- **Key order is preserved.** gog emits `nextPageToken` before its data array, and a truncated read still has to see it.
- **Non-JSON passes through byte-for-byte.** `gog auth list` is plain text and an empty body is legal; a mangled non-answer is worse than a large one. The guard mirrors `normalizeTimestamps`' so the two agree on what counts as JSON.

`lossless: true` is exempt and stays indented. That mirrors the fleet's `raw` rung, which `mcp-utils`' `viewResult` also leaves indented: it is the rung a *person* reaches for when a payload is not what they expected, and indentation is most of what makes an unfamiliar shape legible.

### The `view` enum

`gog_drive_ls` and `gog_calendar_events` register `view: 'compact' | 'full'` (`viewParam`/`resolveView` from mcp-utils), defaulting to **compact**. Compact is a real projection because gog passes `--fields` through to Google as an API field mask — it is not a local reshape.

Two rules govern any new one:

1. **The mask MUST name the response envelope's paging field, first.** A mask of `files(...)` or `items(...)` alone makes Google drop `nextPageToken`, so a compact read returns page one with an empty cursor and reads as "there is nothing more". Silent truncation, verified live on gog 0.39.0 for both Drive and Calendar. Each mask constant is asserted to start with `nextPageToken`.
2. **Choose the dropped fields from the DATA.** `drive ls` drops `thumbnailLink` (4,998 B at ONE distinct value over 25 rows), `owners`, `parents` and `hasThumbnail` — all near-constant. `calendar events` drops `description` (5,951 B) and `attendees` (3,145 B), the fat blobs `full` exists to return. Savings: **48%** and **66%**.

A rejected mask is not fatal: `runOrDiagnose` retries **unprojected** on a Google `invalidParameter` and says so on stderr, which is `projectOrRaw`'s role for a projection that happens across the network. Only a rejected mask is retried — a missing file is not a bad mask.

Only **9** gog commands accept `--fields` at all (`gog schema --json`), nearly all Drive plus `calendar events`, so this is the whole addressable set. `drive get` is excluded deliberately: its default set is already narrow and a mask saves 7%, which is below the bar for a parameter and a failure mode — "a tool whose output is already narrower than the projection takes no `view` at all".

**Not `raw`.** For a passthrough wrapper `raw` and `full` are the same bytes, and advertising both is the aliasing lie `fleet-conventions.md` forbids. Note also that this repo's `lossless` is NOT the fleet's `raw`: `lossless` skips normalization to give the `*_raw` dumps verbatim ground truth, whereas fleet `raw` means "no projection" and explicitly still normalizes.

**Two mechanisms, one vocabulary.** `compact` is served two different ways, and a caller never has to know which:

| mechanism | where | tools |
|---|---|---|
| `--fields` mask (Google projects it) | upstream | `gog_drive_ls`, `gog_calendar_events` |
| `stripMediaUrls` (we project it) | local, via `runOrDiagnose`'s `stripMedia` | `gog_drive_search`, `gog_drive_get` |

The local strip exists because only 9 gog commands accept `--fields`. It drops `thumbnailLink` and friends — URLs a model cannot see, cannot fetch, and would not benefit from if it could — and is verified end-to-end at **27.8%** on `gog_drive_search` and **27.5%** on `gog_drive_get`, with `webViewLink` (the URL a caller acts on, sitting in the same object) intact.

It is **opt-in per tool**, never applied at the seam by default, because a tool whose PRODUCT is the image must never strip — the tool's own name is the test. `gog_drive_ls` deliberately does not use it: its mask already drops `thumbnailLink` upstream, and applying it to `full` would contradict what `full` means.

This needed mcp-utils **0.23.0**: 0.22.0's `MEDIA_KEY` was anchored to a bare noun (`^photos?$`) while every Google API suffixes (`thumbnailLink`, `iconUri`, `photoUrl`), so it matched nothing here and measured 0.0%. Fixed upstream in chrischall/mcp-utils#192.

**Every other read tool takes no `view`, deliberately.** Per `fleet-conventions.md`, a tool registers only rungs it can honour, and without a field mask `compact` and `full` would be byte-identical — the aliasing lie. Adding `view` to a tool whose gog subcommand has no `--fields` would advertise a saving that does not exist.

**Server-side paths.** Every tool param naming a path on the gog host (`attach`, `localPath`, `file`, `contentFile`, `notesFile`, `image`, `bodyHtmlFile`, `signatureFile`, `out`, `dir`, an `@file` JSON input) goes through `confinePath` (`src/file-roots.ts`, mcp-utils `assertPathWithinRoots`, symlink-resolved) against `GOG_FILE_ROOTS` plus the private attachment download root — a new path param must too. Every gog `--attach` is `sep:"none"` since 0.50 (a comma is part of the file name), but older gog split send / drafts / chat `--attach` on `,` and nothing checks the binary's version at runtime, so `confinePaths` and the run guard accept a comma path whole only when that exact file exists and otherwise confine every segment too; the reply family and photos' positionals, which never split, pass `commaSeparated: false`. Attachment downloads default to `ATTACHMENT_DOWNLOAD_ROOT` (`src/attachment-root.ts`): per-user under the OS temp dir, verified 0700/owned/not-a-symlink before each use, staging copies deleted after inline/Drive/URL delivery, the rest swept after 24 h. A tool that writes a file is never `readOnlyHint: true` (this overrides the "never downgrade" rule below); the read tools that used to `--download` (`thread_get`, `thread_attachments`, `drafts_get`) now refuse it and point at `gog_gmail_attachment`.

**Escape hatches and safety flags.** `gog_<service>_run` and `gog_api_call` forward model-supplied args, and gog takes the LAST value of a repeated flag, so `src/arg-guard.ts` refuses any forwarded arg that is `--` or is exactly (alone or with `=value`, case-insensitive) `--readonly`, `--enable-commands[-exact]`, `--disable-commands`, `--access-token`, `--home`, `--account`/`--acct`/`-a`, `--client`, `--gmail-no-send` or `--no-input`/`--non-interactive`; the runner refuses the same flags anywhere before `--` as a backstop. Exact names, never prefixes: the backstop sees every tool's argv, and a prefix match refused `gog_zoom_auth_setup`'s `--account-id`/`--client-id`/`--client-secret`. `src/run-path-guard.ts` applies `GOG_FILE_ROOTS` to every `gog_<service>_run`: path flags (`--out`, `--out-dir`, `--attach`, `--file`, `--*-file`, `--key`, `--cert`, `@file` in `--*-json`) are confined, `-o`/`-f` short forms and command-running flags (`--on-change`, `--on-new`, `--mmdc`, and `--deploy`, which makes `gmail track setup` run wrangler) are refused, keep's `--service-account` (a key JSON) and `docs sync`'s `--manifest`/`--state` are confined, searchconsole's `--request` passes as inline JSON and is otherwise confined as a path (`@path` or bare; stdin `-` refused), and subcommands whose local path is positional (`drive upload`/`sync`, `gmail import`, `appscript pull`, `photos upload`/`up`, `slides add-slide`/`insert-image`/`replace-slide`) are refused in favour of their dedicated tools. `gog_auth_run` only runs what `AUTH_RUN_SUBCOMMANDS` (`src/tools/auth.ts`) lists — `list`/`status`/`services`/`alias`/`check-operation` (offline); `remove` is deliberately absent. `gog_gmail_run` and `gog_api_call` always run with gog's `--gmail-no-send` and refuse forwarding, filter, delegate and `*.send` paths — sending goes through the confirmed tools. gog also accepts `filters`/`forwarding`/`autoforward`/`delegates` directly under `gmail` (not listed in `gog schema`), so `vetGmailRun` refuses them as the subcommand as well as anywhere in a `settings` call's args. Each refusal names the dedicated tool that replaces it (`gog_gmail_forwarding_create`, `gog_gmail_autoforward_update`, `gog_gmail_delegates_add`, `gog_gmail_filters_*`, `gog_gmail_watch_*`, `gog_gmail_track_*`). `gmail track` and `watch` stay refused in the hatch too; `track setup --deploy` / `track key rotate` (wrangler) and `watch serve|pull` (long-running hook runners) are refused as outside this server, and no tool wraps them — likewise `drive changes serve`. `vetClassroomRun` refuses `courses join|enroll --user=<anyone but me>` (the roster add) and `courses update --owner` (ownership transfer, gated in `gog_classroom_courses_update`). `vetFormsRun` refuses `forms publish` (unless gog will really read `--unpublish` as true) and `forms watch create`; `vetKeepRun` refuses `keep delete`; `vetYoutubeRun` refuses `playlists delete` and a `playlists create` with any public/unlisted `--privacy`; `vetAdminRun` refuses `admin users create|delete|suspend` and `admin groups members add|remove` (every gog alias), each pointing at its confirmed tool. `DISPATCH_API_BLOCKED` carries the matching Forms, YouTube, Keep and Admin directory_v1 methods.

`GOG_READONLY` is a global kill-switch: when set to any value other than `0`/`false`/`no`/`off`, `runner.ts` adds gog's `--readonly` flag to every call so mutating API requests are refused at runtime. gog has no native env binding for `--readonly`, so the wrapper translates the env var into the flag; callers can also opt in per-call via the `readonly` option on `RunOptions`.

### Required gog version

`runner.ts` exports `MIN_GOG_VERSION` — the minimum gogcli (`gog`) binary version the wrapper's tools assume. It's the single source of truth (keep this section in sync). When a change starts relying on a newer `gog` flag/subcommand, bump `MIN_GOG_VERSION` and label the PR **`gogcli-bump`** so the requirement change surfaces in its own release-notes section (`.github/release.yml`). Current floor: **gog ≥ 0.52.0**. A bump must also move **the `tag:` in all twenty-three `packages/*/mint.yaml` `dependencies` blocks** — those pin the `gog` release a hosted install provisions, so leaving them behind hands the child a binary older than the floor its tools assume. `scripts/check-runner-gog-version.mjs` checks those against the floor and fails `npm test` on any pin below it, so a missed one is a red build.

A third pin set lives outside this repo: the `dependencies` pin stored on each live mcp-host registration (an exact tag + asset + sha256). mcp-host re-pins it from the **new** version's `mint.yaml` whenever the package pin moves — the follow cron, update-all, or the portal's Upgrade button (chrischall/mcp-host#1140). So the `mint.yaml` bump above is what moves the registrations below; nothing is run by hand. It fails closed: if the new `tag:` does not resolve (a typo, a release without the `gogcli_*_linux_amd64.tar.gz` asset), the registration stays on its old version and the cron retries nightly. Only that one log line says so, so check `mcp-host get <id>` after the follow when a bump matters.

To move a pin without a release (or before mcp-host#1140 is deployed):

```sh
mcp-host set <id> --dep 'github:openclaw/gogcli@v<NEW>:gogcli_*_linux_amd64.tar.gz#gog'
```

(`set --dep` replaces the whole list, which is fine — gog is the only one.)

### Hosted registrations (mcp-host)

Nineteen sub-packages are registered on mcp-host as their own connectors —
`gog-adsense`, `gog-analytics`, `gog-backup`, `gog-calendar`, `gog-classroom`,
`gog-config`, `gog-contacts`, `gog-docs`, `gog-drive`, `gog-forms`, `gog-gmail`,
`gog-maps`, `gog-photos`, `gog-searchconsole`, `gog-sheets`, `gog-sites`,
`gog-slides`, `gog-tasks`, `gog-youtube`. `groups`, `keep` and `admin` are
deliberately NOT registered: they need a Google Workspace account, and the hosted
`GOG_ACCOUNT` is a consumer one. All of them share one `GOG_REFRESH_TOKEN`, so a
service works only once that token carries its scopes and its API is enabled in the
OAuth client's Google Cloud project; a registration that starts proves neither.

Each is `--npm`, `--follow` and `--data-dir`, with the
`openclaw/gogcli` dependency and the auth secrets. mcp-host installs `gog` onto
the child's PATH, the child spawns it locally with `$HOME` on the persistent data
dir, and `bootstrapGogAuth()` seeds gog's file keyring there from the secrets at
startup. That is exactly what `mint.yaml` declares, so a registration has no
standing `unmet` manifest asks. Registering a new one mirrors the others:

```sh
mcp-host register --slug gog-<service> --npm gogcli-mcp-<service> \
  --name 'gog <service>' --follow --data-dir \
  --dep 'github:openclaw/gogcli@v0.52.0:gogcli_*_linux_amd64.tar.gz#gog' \
  --env GOG_KEYRING_BACKEND=file \
  --secret-env GOG_CLIENT_ID=GOG_CLIENT_ID \
  --secret-env GOG_CLIENT_SECRET=GOG_CLIENT_SECRET \
  --secret-env GOG_REFRESH_TOKEN=GOG_REFRESH_TOKEN \
  --secret-env GOG_ACCOUNT=GOG_ACCOUNT \
  --secret-env GOG_KEYRING_PASSWORD=GOG_KEYRING_PASSWORD \
  --disable-tools '*_run'
```

The `--dep` tag is the current `MIN_GOG_VERSION` — see [Required gog version](#required-gog-version).

**Rotating auth.** Two paths, and the marker decides between them. Either update
the `GOG_REFRESH_TOKEN` secret (a fresh one comes from `gog auth tokens export`
on a machine where the account is authorised) and restart the child — the
changed fingerprint makes the bootstrap re-import it — or re-auth in-connector
with `gog_auth_add_url` → `gog_auth_add_complete`. The in-connector token lands
in the keyring on the data dir and survives restarts, because the bootstrap only
re-imports when the *secret* changes; the next secret rotation then overrides
it.

**Tools: everything except `*_run`.** A hosted connector must not offer the
`gog_<service>_run` escape hatches (arbitrary `gog` subcommands), and should
offer everything else. Every registration says that with mcp-host's deny list
(>= 2.44.0): `disabledTools: ["*_run"]` and no `enabledTools` allowlist
(`mcp-host set <id> --all-tools --disable-tools '*_run'`). A tool a later
release adds is served as soon as the registration follows to it; a hatch a new
service adds is hidden by the same glob. The registrations used to carry an
allowlist of every tool but the hatches instead, which held each new tool back
(flagged "Needs you" in the portal) until someone re-saved it after every
release; that is what the deny list replaced on 2026-12-05.

Every package's `mint.yaml` proposes the same policy as `tools.disable:
["*_run"]`, and `scripts/check-mint-tools.mjs` (on `npm test`) fails if one
does not, or proposes a `tools.enable` allowlist. The manifest is only a
proposal: mcp-host never applies it to an existing registration, so a new
registration still needs the `--disable-tools` above.

`scripts/sync-mcp-host-tools.mjs` checks the live registrations against the
policy. It judges each one on its config, so the child does not have to be up,
and names the hatches a drifted config would serve or the tools it would
withhold. `--apply` writes the policy (`enabledTools: null`, `disabledTools:
["*_run"]`) where it drifted.

```sh
npm run check:mcp-host-tools     # report drift, exit 1 if any
npm run sync:mcp-host-tools      # write the policy where it drifted
```

It also rides `npm test` as `--if-configured`, which **skips** (exit 0) when
`MCP_HOST_URL` / `MCP_HOST_ADMIN_TOKEN` are absent or the host is unreachable —
this is the one check here that talks to a live deployment, so it must be a
no-op in CI rather than a red build. Drift found by a check that *completed* is
never downgraded.

**After a release, check the follow.** The follow cron moves each pin ~04:17Z
daily, and a follow can leave two things behind: the gog `dependencies` pin, if
it read the new version's `mint.yaml` before the CDN served it (re-pin with `set
--dep`, above), and the prebuilt install (`artifact: missing` in `mcp-host
list`; `mcp-host build <id>` queues it). `mcp-host status <id>` shows a child
that refused a bad artifact.

## Tool placement

The split between base and sub-package extras matters:

- **Base** = common operations every service exposes (read, list, get, grade, accept, send — daily writes a user reaches for) plus the `run` escape hatch.
- **Sub-package extras** = service-specific authoring, admin, CRUD that's intentionally niche enough to keep out of the kitchen-sink bundle.

When adding a tool, ask: does a user opening the all-services base package want this exposed by default? Yes → base. No → extras.

## Adding tools to a sub-package

1. Register in `packages/<pkg>/src/tools/<service>-extra.ts`.
2. Add a test in `packages/<pkg>/tests/tools/<service>-extra.test.ts` using the shared harness:
   ```ts
   import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
   import { rawTextResult } from '@chrischall/mcp-utils';
   ```
   Tool calls go through the real MCP RPC path (`harness.callTool(name, args)`), so zod
   input validation applies and thrown handler errors surface as `isError: true` results.
3. Import `accountParam` / `runOrDiagnose` from `../../../gogcli-mcp/src/lib.js`.
4. Inline `if (flag) args.push(\`--flag=\${val}\`)` — no helpers.
   Wrap every caller-supplied **positional** value (an ID, a query, a range, a name) in `pos()` from `lib.js` — `['gmail', 'search', pos(query)]`, `args.push(pos(calendarId))`, `...ids.map(pos)`. The runner moves marked values after a single `--` at the end of the argv, so a value starting with `-` (`-in:spam`, `--readonly=false`) is data, never a gog flag. Command words and flags stay bare strings; flags always use the `--flag=value` form.
5. Use `z.enum([...])` for closed-set CLI flags (states, types, roles), not `z.string()` with values in `.describe()`.
6. Annotations: **every tool declares one — "unannotated" is not neutral**, and the answer is MEASURED rather than judged. `destructiveHint` defaults to TRUE in the spec, so leaving a tool unannotated (which this list used to tell you to do) publishes it as destructive, and a client that must raise the same alarm for `gog_gmail_drafts_forward` as for `gog_gmail_send` has told the reader nothing. **The oracle is `gogcli/safety-profiles/`**, whose two profiles classify gog's own subcommands: `readonly: true` → `readOnlyHint: true`; `readonly: false` + `agent-safe: true` → `destructiveHint: false`; `agent-safe: false` → `destructiveHint: true`. The middle bucket is RECOVERABILITY, not "only additive" — `drive rename`, `calendar move`, `sheets rename-tab` and `gmail drafts update` relocate or overwrite and are still `false`, because the question this field answers is *should the client stop and ask a human*, and "can this be undone" is the better test of that than "does it only append". Anything the profiles do not classify EXACTLY stays as it is: a PARENT entry never classifies its children (`sheets.links: true` is the read, not `sheets links set` — that shipped as a write marked read-only, #381), a service-root `false` is a blanket block rather than a verdict (`classroom: false`), and an existing `readOnlyHint: true` is never downgraded. Verify what you actually published by reading `tools/list` off the BUILT server — the source is easy to mis-grep, an annotation may come from a shared registrar, and a handler that reads before it writes must be classified by its most dangerous call, not its first.
7. Gated deletes need `--force`: if the `gog` subcommand prompts for confirmation, append `--force` to the args — the runner always injects `--no-input`, so without it gog refuses (`refusing to delete … without --force (non-interactive)`). Not every delete is gated; confirm against a real `gog` (the mocked tests can't catch a missing `--force`). See [Gotchas](#gotchas).
8. Add the new tool to the sub-package's `manifest.json`.
9. Nothing to do on mcp-host: once the release ships and a registration follows to it
   (~04:17Z the next day), the new tool is served, because the registrations hide only
   `*_run`. A new `*_run` hatch is hidden by the same glob. See
   [Hosted registrations](#hosted-registrations-mcp-host).

## Auth & re-auth

`gog auth add` uses a **user-owned** OAuth client (`gog` has no built-in shared client). If that
client's consent screen is in **"Testing"** publishing status, Google expires every refresh token
**7 days** after authorization — surfacing as an account-wide `invalid_grant` roughly weekly. The
durable fix is to **publish the consent screen to "In production"** in the owning Google Cloud
project. Full write-up: [`docs/auth-invalid-grant-diagnosis.md`](docs/auth-invalid-grant-diagnosis.md).

Wrapper support for this:

- **`gog_auth_health`** — live per-account validity (`gog auth list --check`), token age, and a
  pre-expiry warning near the 7-day cliff. Unlike `gog_auth_status`, it makes a real refresh call.
- **`gog_auth_add_url` → `gog_auth_add_complete`** — the two-step remote/headless re-auth (gog
  `--remote --step 1/2`). Works over the hosted connector, where interactive `gog_auth_add`
  cannot. Pass the same `services` to both; step 2 must run within 10 min of step 1.
- **`diagnose()`** maps `invalid_grant` to a distinct, actionable error (cause + durable fix +
  both re-auth paths) on every service.
- **Least-privilege scopes.** The re-auth tools default `services` to only what the package wraps
  (`authToolsFor('<service>')`); the base all-services package keeps `all`. This avoids
  `invalid_scope` (Google rejects the whole request if any one scope is for a non-enabled API — and
  the wrapper can't catch that, since it happens in the user's browser, not at URL-build time).
  Overridable per call. Offender scopes → APIs to enable: [`docs/auth-scopes.md`](docs/auth-scopes.md).
- **`redactMode: 'tokens'`** on `run()` — for output that carries no token but that the shared
  redactor would corrupt (a step-1 consent URL's scope names); applies only the `ya29.`/`1//`
  token shapes. Default stays `'full'`.

## Adding a new Google service to base

1. Create `packages/gogcli-mcp/src/tools/<service>.ts` exporting `registerXxxTools(server: McpServer)`.
2. Add tests in `packages/gogcli-mcp/tests/tools/<service>.test.ts`.
3. Wire it into `BASE_TOOL_REGISTRARS` in `packages/gogcli-mcp/src/server.ts` and re-export from `src/lib.ts`.
4. Add the tools to `packages/gogcli-mcp/manifest.json`.
5. Same annotation/enum/inline-style rules as above.

## Testing

```bash
npm test                                            # all packages
npm test --workspace=packages/gogcli-mcp -- runner  # single file
```

`vitest.config.ts` enforces 100% line/branch/function/statement coverage on `src/**` (excluding `src/index.ts`). No real `gog` invocations — `runOrDiagnose` is mocked via `vi.mock('.../lib.js', ...)`; the runner has its own tests with a `Spawner` stub.

## Versioning

**Single source of truth:** root `package.json` → `"version"`. All workspaces share it. The build script (`scripts/bundle.js`) injects it into bundles at build time via `--define:GOGCLI_VERSION`.

Files that store the version, bumped in one release PR:

1. `release-please-config.json` has ONE release-please package (`.`, the root `package.json`) and no plugins — there is no `node-workspace` plugin. Every other version-bearing file is an `extra-files` entry on that root package.
2. Those entries cover each `packages/*/package.json` plus the package's `manifest.json`, `server.json`, `.claude-plugin/{plugin,marketplace}.json`. Not every package ships every asset; e.g. `gogcli-mcp-calendar`, `gogcli-mcp-contacts` and `gogcli-mcp-gmail` list only `package.json` + `manifest.json`. A new package must add its own entries, or its version silently stays behind.

### Important

Do NOT manually bump versions or create tags unless the user explicitly asks. release-please owns versioning.

### Release workflow

release-please (`.github/workflows/release-please.yml`) opens / updates a single combined release PR whenever Conventional-Commit-style commits accumulate on `main` (`feat:`, `fix:`, etc.). Merging the release PR creates one `v<NEXT>` tag for all sub-packages (linked-versions); the second job in the same workflow then builds `.mcpb` bundles + `.skill` files, publishes every sub-package to npm via Trusted-Publisher OIDC, publishes each `server.json` to the MCP Registry, publishes skills to ClawHub (when `CLAWHUB_TOKEN` is set), and attaches all artifacts to the GitHub Release release-please authored.

<!-- pr-workflow:v3 -->
## Pull requests & release notes

Fleet policy — Conventional-Commit PR titles, labels, the auto-review /
auto-merge ladder, auto-review follow-up issues, PR timing, and release PRs —
lives in `~/.claude/CLAUDE.md`. Don't restate it here; the copies drifted.

Shared technical conventions (publishing, bundling, versioning guards,
write-verification, transport archetypes, testing traps) live in
[`chrischall/workflows`](https://github.com/chrischall/workflows):
`docs/fleet-conventions.md`, plus `README.md` for the CI pipeline contract.

## gogcli notes

- `gog schema --json` outputs the machine-readable command/flag schema for every subcommand — use it to look up flags before adding new tools.
- `gog sheets update` / `gog sheets append` accept `--values-json=<JSON 2D array>` for structured input.
- All commands take `--account <email>` for multi-account targeting.
- `--no-input` suppresses interactive prompts; `--json` ensures parseable output; `--color=never` strips ANSI codes. The runner always sets all three.

## Gotchas

- **ESM + NodeNext**: imports must use `.js` extensions even for `.ts` source (e.g. `import { run } from './runner.js'`).
- **Sub-packages bundle base source directly**: each sub-package's `tsconfig.json` includes `../gogcli-mcp/src/**/*` and esbuild inlines it. Don't try to import from the published `gogcli-mcp/lib` path inside the workspace.
- **Registrar lists, not server factories**: every package's `index.ts` boots via `runMcp` from `@chrischall/mcp-utils` with a registrar list. Sub-packages assemble their own list from `lib.js` registrars; only the base bin uses `BASE_TOOL_REGISTRARS`.
- **stdio transport**: stdout is reserved for JSON-RPC — never `console.log` from request handlers. Log to stderr.
- **Secrets in env**: `runner.ts` strips `GOG_ACCESS_TOKEN`, `GOOGLE_APPLICATION_CREDENTIALS`, and any var ending in `_TOKEN`/`_SECRET`/`_KEY`/`_CREDENTIALS` before spawning `gog`. `_PASSWORD` is deliberately NOT on it: `GOG_KEYRING_PASSWORD` decrypts gog's own file keyring, so that rule would strip the one credential the child needs. `GOG_PLACES_API_KEY` is the one exemption from `_KEY` (gog's own name for its Maps key; `GOOGLE_PLACES_API_KEY` stays stripped). Adding new ambient credentials? Audit the regex with a control case for anything the child legitimately reads.
- **PATH augmentation**: desktop MCP clients spawn with a stripped PATH; the runner re-adds `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/go/bin`. If `gog` lives elsewhere, set `GOG_PATH`.
- **Coverage gate**: 100% on `src/**` (excluding each package's `src/index.ts`). New code without tests fails CI.
- **`--force` on gated destructive commands**: gog gates MOST destructive commands behind a confirmation, and the runner always injects `--no-input`, so without `--force` they fail at runtime with `refusing to … without --force (non-interactive)`. Assume a new delete/remove/clear-style subcommand is gated unless proven otherwise — the authoritative check is `confirmDestructive`/`dryRunAndConfirmDestructive` call sites in gogcli's `internal/cmd/`, or probe live with fake IDs: `gog <cmd> fakeid --no-input` (the gate fires before any API call — but beware commands that resolve names via the API *first*; those show an API error on fake IDs even when gated, e.g. `sheets delete-tab`, `gmail labels delete`). Conventions: append `--force` as the LAST arg; conditional gates get a conditional push (`drive share` only for `to=anyone`, `api call` only with `allowWrite`, `gmail filters create` only with `forward`, `docs insert-image`/`replace-image` only with a local `file`, `contacts dedupe` only with `apply`, `calendar update-calendar` unless `check`). Gated deletes found for the new packages (all take `--force`): `tasks clear`, `forms questions delete`, `keep delete`, `youtube playlists delete`/`remove` (item), `youtube subscriptions unsubscribe`, `searchconsole sitemaps delete`, `admin users delete`/`suspend`, `admin groups members remove`, `admin orgunits delete`. Exception: `gog_gmail_drafts_delete` and `gog_gmail_batch_delete` deliberately expose `force` as a tool param instead of auto-appending — permanent deletions that bypass Trash keep the extra friction. Known non-gated (leave alone): `docs table-row/column delete`, `docs named-range delete`, `docs delete`, `docs clear`, `sheets named-ranges delete`, `sheets clear`, `sheets validation clear`, `classroom courses archive`, `gmail batch trash`. The mocked unit tests only assert the arg array, so a missing `--force` passes CI but breaks live.
- **Plugin assets**: `.claude-plugin/{plugin,marketplace}.json`, `manifest.json`, `server.json`, `SKILL.md` are distribution artifacts — they're not part of the runtime but their versions are synced at release time. Don't bump them by hand.
- **Exactly ONE copy of the MCP SDK** — tools use the modular SDK v2 `@modelcontextprotocol/server`, and it must resolve to the same physical copy here and inside `@chrischall/mcp-utils`; `packages/gogcli-mcp/tests/sdk-single-copy.test.ts` is the guard. `McpServer` carries private state, so a second copy produces nominal `TS2322` errors with no source-level API mismatch. Read the resolved paths in those errors before changing registrar signatures. Nothing in the tree needs the legacy `@modelcontextprotocol/sdk` v1 any more; do not reintroduce it.
- **Exactly ONE `zod` in the tree, for the same reason** — `packages/gogcli-mcp/tests/zod-single-copy.test.ts` is the guard. Any dependency that pins zod can take the hoisted root slot that `@chrischall/mcp-utils` (peer `^4.4.0`) and the MCP SDK resolve zod from; once a workspace asks for a newer zod than that pin, each nests its own copy. `ZodType` carries brand-bearing internals, so TypeScript compares the two **nominally**, and every schema handed to `registerTool` fails `TS2322: Type 'ZodString' is not assignable to type 'AnySchema'` — dependabot #333 produced **11,024** such errors from one patch-level bump, with nothing wrong in the source. Today nothing pins zod and the root `overrides` carries no `zod` entry; if a new dependency splits the tree, add one (dev-tree only, never published) and bump it with zod.
