# OAuth scopes: `invalid_scope`, least-privilege, and the `services` default

## Symptom

Re-authorizing with the headless flow and `services="all"` failed:

```
Error 400: invalid_scope
Some requested scopes were invalid. {valid=[…/userinfo.email, …/adwords], invalid=[…]}
```

Requesting a narrower set (`gmail,drive,sheets,docs`) succeeded.

## Why one bad scope breaks the whole flow

Google rejects the **entire** authorization request if **any** requested scope is invalid
(unregistered on the OAuth consent screen, or for an API not enabled in the client's GCP project).
So a single bad scope in a big bundle poisons the whole re-auth.

**The wrapper cannot catch this and retry.** `gog_auth_add_url` (step 1) builds the consent URL
**locally** — no network call. Google only rejects when the *user's browser* opens the URL, and
since consent then fails there's no `code`, so `gog_auth_add_complete` (step 2) never runs either.
Neither wrapper step ever receives Google's `valid`/`invalid` lists. The only resilient fix
available to the wrapper is **preflight: don't request a scope that will be rejected** — i.e.
least-privilege.

## The fix: least-privilege `services` defaults

`gog`'s `services="all"` (identical to `user`/`all-user` in gog 0.34.1) expands to **47 scopes**,
including scopes for ~9 services this wrapper has **no tools for**. Those are exactly the ones that
trip `invalid_scope` when their API isn't enabled.

Each package/connector now defaults `services` to only what it wraps
(`registerAuthTools` → `authToolsFor('<service>')` in `src/tools/auth.ts`):

| Package / connector agent | default `services` |
|---|---|
| gmail | `gmail` |
| drive | `drive,driveactivity,drivelabels` |
| sheets | `sheets` |
| docs | `docs` |
| slides | `slides` |
| calendar | `calendar` (Meet tools need `meet` — request it explicitly) |
| contacts | `contacts` |
| classroom | `classroom` |
| tasks | `tasks` |
| forms | `forms` |
| photos | `photos,photospicker` (uploads/album create also need `photoslibrary.appendonly` as `extraScopes`) |
| youtube | `youtube` (comments and every write also need `youtube.force-ssl` as `extraScopes`) |
| searchconsole | `searchconsole` |
| sites | `sites` (the `drive` scope: new Sites are Drive files) |
| analytics | `analytics` |
| adsense | `adsense` (opt-in in gog: it is not part of `all`) |
| keep, groups, admin | `people` — see "Service-account-only services" below |
| backup | `gmail,drive` (what `gog backup push` exports by default) |
| config | `gmail` (config itself never calls Google; the auth tools need a default) |
| **base (all-services)** | **`all`** (unchanged) |

`services` is always overridable per call — widen when a niche tool needs more
(`gog_auth_add_url(email, services="drive,meet")`). The base all-services package still requests
`all`; if you use it, the APIs below must be enabled or its re-auth will `invalid_scope`.

A Gmail-package re-auth now requests **6 scopes** (`email, gmail.modify, gmail.settings.basic,
gmail.settings.sharing, userinfo.email, openid`) instead of 47 — least-privilege, and immune to an
unregistered scope for a service it doesn't touch.

## Scopes dropped from a per-service request (enable the API to use them via `all`)

These are in `all` but are not requested by any package's least-privilege default (Forms, Photos, YouTube, Search Console and Analytics used to be listed here; each now has its own package, above); they're the
likely `invalid_scope` offenders. To use `services="all"` you must **enable each API** in the GCP
project *and* register its scope on the OAuth consent screen:

| Scope(s) | Enable this API |
|---|---|
| `adwords` | Google Ads API |
| `chat.memberships`, `chat.messages`, `chat.messages.reactions.create`, `chat.messages.reactions.readonly`, `chat.spaces`, `chat.users.readstate.readonly` | Google Chat API |
| `meetings.space.created`, `meetings.space.readonly`, `meetings.space.settings` | Google Meet API |
| `script.deployments`, `script.processes`, `script.projects` | Apps Script API |

Two of these now DO have tools, in the base all-services package only (gog ≥ 0.38.0):

- **Chat** (`gog_chat_*`) — needs the Google Chat API enabled, and is **Workspace-only** on top of
  that: on a consumer `@gmail.com` account gog refuses every `chat` call with *"chat requires a
  Google Workspace account (non-gmail.com)"* no matter which scopes the token carries. Enabling the
  API does not change that; the account is the constraint.
  One Chat scope sits outside gog's `chat` service set: `gog_chat_messages_search` with
  `view="full"` returns each hit's `spaceMuteSetting` only with
  **`https://www.googleapis.com/auth/chat.users.spacesettings`**, which `services="chat"` never
  requests — pass it as `extraScopes` (below) if you need it. The sibling `read` field needs
  `chat.users.readstate.readonly`, which the `chat` set *does* include. Either field is **omitted**
  when its scope is missing, so an absent `read` means unknown, not unread.
- **Apps Script** (`gog_appscript_*`) — needs the Apps Script API enabled. gog's error names the
  exact console URL for the OAuth client's project, so read it rather than guessing at scopes.

> The authoritative `invalid=[...]` list for a specific project can only be read from Google's
> browser error page (or by inspecting enabled APIs in the console) — the connector never receives
> it. The table lists the un-toolable scopes that are dropped by least-privilege regardless; the
> actual offender(s) for this project are a subset.

## Scopes and APIs for the service packages

Each of these packages requests only its own service by default (table above). Enable the API in
the OAuth client's GCP project, and register the scope on the consent screen, before re-authorizing,
or Google rejects the whole request as `invalid_scope`:

| Package | Scope(s) | Enable this API | Notes |
|---|---|---|---|
| forms | `forms.body`, `forms.responses.readonly` | Google Forms API | `gog_forms_watch_create` also needs a Pub/Sub topic the Forms service account can publish to |
| youtube | `youtube.readonly` (+ `youtube.force-ssl` via `extraScopes`) | YouTube Data API v3 | reads fall back to gog's `youtube_api_key` config when no account is set |
| photos | `photoslibrary.readonly.appcreateddata` (+ `photoslibrary.appendonly` via `extraScopes`), `photospicker.mediaitems.readonly` | Photos Library API, Photos Picker API | the Library API only sees media this app created; `photospicker` is opt-in in gog |
| searchconsole | `webmasters` | Google Search Console API | |
| analytics | `analytics.readonly` | Google Analytics Admin API, Google Analytics Data API | |
| adsense | `adsense.readonly` | AdSense Management API | needs an AdSense account; opt-in (`--services adsense`) |
| sites | `drive` | Google Drive API | no Sites API: new Sites are listed and read as Drive files |
| tasks | `tasks` | Google Tasks API | |

### Service-account-only services: keep, groups, admin

gog refuses `keep`, `groups` and `admin` in `gog auth add --services`; they are Workspace-only and
work through a **service account with domain-wide delegation**, configured once, outside the
wrapper (`gog auth keep --key <sa.json> <email>` for Keep, `gog auth service-account set <email>
--key <sa.json>` for Groups/Admin). The dedicated tools take no key path; the one exception is
`gog_keep_run`, which forwards Keep's `--service-account <sa.json>` only after confining it to
`GOG_FILE_ROOTS` like every other path flag.

| Package | Scope(s) the service account is delegated | Enable this API |
|---|---|---|
| keep | `keep` | Google Keep API |
| groups | `cloud-identity.groups.readonly` | Cloud Identity API |
| admin | `admin.directory.user`, `admin.directory.group`, `admin.directory.group.member` | Admin SDK API (Directory) — and the delegated user must be a Workspace admin |

Their re-auth tools default `services` to **`people`** (just the `profile` scope), not to the
service's own name: a `services` list gog filters down to nothing falls back to EVERY user scope
(`internal/googleauth/service.go`), which is the `invalid_scope` trap this page is about. On a
consumer `@gmail.com` account their tools fail with gog's Workspace-required/service-account error.

## Note on `include_granted_scopes`

The flow sets `include_granted_scopes=true`, so a narrow re-auth is incremental: it adds the
requested scopes to any the account previously granted rather than replacing them. Narrowing the
default therefore doesn't strip access the user already consented to — it only controls what the
*new* consent screen asks for.

## Scopes no `services` value can request: `extraScopes`

Some scopes belong to no gog service at all, so no `services` string reaches them. The one that
matters here is **`https://www.googleapis.com/auth/bigquery.readonly`**, which Google requires
whenever a Sheets API response *contains* BigQuery Connected Sheets data — i.e. for every
`gog_sheets_datasource_*` tool — the reads (gog ≥ 0.37.0) and the add/update/refresh/delete writes
(gog ≥ 0.38.0) alike. Ordinary `sheets` authorization deliberately does not
ask for it, so an account that reads every other part of the spreadsheet still gets a permission
error there.

`gog_auth_add`, `gog_auth_add_url` and `gog_auth_add_complete` take an `extraScopes` string
(comma-separated scope URIs) appended after the service scopes:

```
gog_auth_add_url(email, services="sheets",
                 extraScopes="https://www.googleapis.com/auth/bigquery.readonly")
```

Two things to keep right:

- **Keep the account's existing `services` selection.** Narrowing it to `sheets` while adding the
  scope re-consents only Sheets. (`include_granted_scopes=true` means previously granted scopes
  survive, but the consent screen the user sees is built from what you ask for.)
- **Pass the same `extraScopes` to both remote steps.** Step 2 has to describe the same grant as
  step 1, exactly as `services` does.

`gog_auth_add` adds `--force-consent` automatically when `extraScopes` is set: Google re-prompts for
a *new* scope only when consent is forced, so without it the flow can report success and still leave
the scope ungranted. The two remote steps already force consent unconditionally.

The `invalid_scope` caveat above applies unchanged — an extra scope whose API is not enabled on the
OAuth client's project makes Google reject the whole authorization, in the user's browser, where the
wrapper cannot see it. Enable the **BigQuery API** in the GCP project before asking for its scope.
