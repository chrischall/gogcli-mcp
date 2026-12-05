# TODO

Remaining Google services exposed by `gog` that don't yet have dedicated MCP coverage. Each entry sketches scope, fit, and prerequisites for adding it.

## High-value next candidates

### Chat → new sub-package `gogcli-mcp-chat`

Google Chat is the closest analog to gmail in shape (messages/threads/spaces) and is the highest-leverage missing service. Agents that already know how to summarize emails and reply could do the same in Chat with minimal additional skill development.

- **`gog chat`** subcommands to verify with `gog chat --help`:
  - `spaces` (list, get, create) — DMs, group chats, named spaces
  - `messages` (list, get, send, update, delete) — text and card messages
  - `members` (list, add, remove) — space membership
  - `attachments` — read/download files attached to messages
  - `search` — across accessible spaces
- **Tool count estimate:** ~18–22 dedicated + `gog_chat_run` escape hatch.
- **Notable**: card/rich messaging support may need a JSON-string param like `--card-json`.
- **Pattern**: mirror `gogcli-mcp-gmail` — focused sub-package with dedicated tools per common operation.

## Lower priority

### Done: Tasks, Forms, Keep, Photos, YouTube, Search Console, Sites, Groups, Admin, AdSense, Analytics

Each now has its own sub-package (`packages/gogcli-mcp-<service>`) wrapping every `gog <service>` command in gog 0.48.2, plus a `gog_<service>_run` escape hatch in base (Forms also has base reads). Keep, Groups and Admin are Workspace-only and need a service account with domain-wide delegation; see `docs/auth-scopes.md`.

With the exceptions below, every `gog` command in those services, plus classroom guardians/guardian invitations/materials/`courses join|leave|url`/assignees, drive `raw`/`inventory`/`bulk`/`changes watch|poll|stop`, docs `comments poll`, gmail `settings forwarding|delegates|autoforward|watch|filters export` and `track`, and the top-level `backup` and `config` commands (their own packages, `gogcli-mcp-backup` and `gogcli-mcp-config`), now has a dedicated tool. (`people`, `meet` and `zoom` were already wrapped.)

Deliberately **not** wrapped, and refused in the `_run` hatches:

- `drive changes serve`, `gmail settings watch serve`, `gmail settings watch pull` — long-running servers/consumers that execute local hooks (`--on-change`/`--on-new`); an MCP tool call cannot host them. The poll tools are one-shot instead (`--max-iterations=1`, state file under the file root).
- `gmail track key rotate` — re-deploys the tracking Worker with wrangler; with `--no-deploy` it breaks every existing tracker until a manual deploy. Likewise `gog_gmail_track_setup` never passes `--deploy`.
- The flags `--on-change`, `--on-new`, `--deploy` and `--show-secrets` are exposed on no tool.

### Apps Script → developer niche

Project management, deployments, script execution. Useful for power users automating Workspace, but niche.

- **Tool count estimate:** ~8 tools.
- **Decision**: skip until requested. Could pair with a future Sites/Forms wrapper as a "Workspace power-user" bundle.

## Blocked on upstream gogcli

- **#11 `gog_docs_insert_table`** — needs a `gog docs insert-table` subcommand. `gog docs --help` has no insert-table primitive. Implementing in MCP would require bypassing the gog binary to call Docs API `InsertTableRequest` directly, which breaks the wrapper contract.
- **#14 `gog_sheets_reorder_tab`** — needs a `gog sheets reorder-tab` (or batch-update primitive). `gog sheets --help` doesn't expose either. Same wrapper-contract concern as #11.
- **Docs headings + page breaks** (subset of #10) — needs `gog docs format --heading-level` and `gog docs insert-page-break`. Format covers text/paragraph attrs, but namedStyleType/page-break operations aren't exposed.
- **Markdown read** (subset of #9) — `gog docs export --format=md` writes to a file (no stdout sink). Once gog supports stdout export (e.g. `--out=-`), add `format: "markdown"` to `gog_docs_read`.
- **#18 `gog_docs_append` markdown: 3+ tables reorders trailing paragraph punctuation** — upstream [openclaw/gogcli#607](https://github.com/openclaw/gogcli/issues/607). Wrapper-side workaround would mean splitting input at table boundaries and making N calls; not worth the complexity until upstream fix lands.
- **#19 `gog_docs_append` markdown: inline `**bold**` / `*italic*` / `` `code` `` inside table cells renders literally** — upstream [openclaw/gogcli#608](https://github.com/openclaw/gogcli/issues/608). Workaround documented in tool description: apply formatting via `gog_docs_format` after the append.
- **#20 `gog_docs_append` markdown: empty-header tables leak last row as literal pipe text** — upstream [openclaw/gogcli#609](https://github.com/openclaw/gogcli/issues/609). Workaround documented: always supply a non-empty header.

When tracking, reopen the matching closed GitHub issue rather than filing new ones.

## Cross-cutting follow-ups

- **Meet conferences attached to events**: when `gog calendar create` is enhanced to attach a Meet space, it's a one-flag change (likely `--add-meet`). Verify the flag name with `gog calendar create --help` first.
- **Track + autoreply observability**: `gog_gmail_autoreply` adds a dedupe label on threads. Worth a recipe in the gmail README showing how to combine `gog_gmail_autoreply` with `gog_gmail_search` to inspect what was auto-replied to.
- **Manifest description drift**: ~45 of 84 base-package tool descriptions in `packages/gogcli-mcp/manifest.json` are slightly different from the source `description:` in `src/tools/*.ts`. Same for sub-package manifests. Build a `scripts/sync-manifest-descriptions.js` that reads source, extracts (tool, description) pairs, and updates each manifest. Needs special handling for the dynamic `gog_<service>_run` factory descriptions (they aren't string literals in source). Once written, run it once to sync, then add a CI check to flag future drift.

## Conventions for new wrappers

See **Tool placement** + **Adding Tools to a Sub-Package** in CLAUDE.md for the
authoritative pattern. Key points:

1. Verify the gogcli surface with `gog <service> --help` and `gog <service> <cmd> --help`.
2. TDD: write the test file first against the expected argv shape. Use the
   shared `extras-harness.ts` helper (see CLAUDE.md).
3. Use `accountParam` + `runOrDiagnose` from `./utils.js` (base) or `../../../gogcli-mcp/src/lib.js` (sub-packages).
4. Inline `if (flag) args.push(\`--flag=\${val}\`)` — no generic helpers.
5. `z.enum([...])` for closed-set flags; `z.string()` only for free-form input.
6. Split base vs extras by the "common operations vs specialty" rule
   (slides/classroom/contacts/calendar refactor in v2.0.5+ is the model).
7. 100% coverage threshold enforced by vitest config.
8. Update both base and sub-package `manifest.json` files when a tool moves.
9. Update `CLAUDE.md` packages table if tool counts or scope changes.
