# gogcli-mcp-photos

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Photos [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + app-created media and albums, uploads, and the Photos Picker.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services photos,photospicker
```

Since Google's 2025 Photos Library API change, the Library API sees only media and albums **this app created**. To choose from the rest of your library, use the Photos Picker tools (`photospicker`, an explicit opt-in service).

Uploading and creating albums need the `photoslibrary.appendonly` scope: add `--extra-scopes https://www.googleapis.com/auth/photoslibrary.appendonly` to `gog auth add`, or pass it as `extraScopes` to `gog_auth_add_url`.

## Installation

```bash
npm install -g gogcli-mcp-photos
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-photos": {
      "command": "gogcli-mcp-photos",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-photos -- gogcli-mcp-photos
```

## Tools (23)

The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `photos,photospicker`.

### Library (app-created media only)

| Tool | Description |
|------|-------------|
| `gog_photos_list` | List media items, newest first |
| `gog_photos_search` | Search media by album, date range (`from`/`to`, YYYY-MM-DD), media type, archive state and order |
| `gog_photos_get` | Get one media item's metadata, including its short-lived `baseUrl` |
| `gog_photos_download` | Download a media item's bytes to a file on the gog server (default: the first `GOG_FILE_ROOTS` directory) |
| `gog_photos_upload` | Upload photos/videos — `localPaths`, `blobKeys` or `content` + `name` — optionally into an album, with a description (needs `photoslibrary.appendonly`) |
| `gog_photos_albums_list` | List albums |
| `gog_photos_albums_create` | Create an album (needs `photoslibrary.appendonly`) |

### Picker (the user's whole library)

| Tool | Description |
|------|-------------|
| `gog_photos_picker_create` | Start a Picker session; returns a `pickerUri` for the user to open in their own browser |
| `gog_photos_picker_get` | Get a session's state (`mediaItemsSet` once the user is done) |
| `gog_photos_picker_wait` | Wait up to 25 s (`timeoutSeconds`) for the user to finish; call again if not done |
| `gog_photos_picker_list` | List the picked media items |
| `gog_photos_picker_download` | Download one picked item to a file on the gog server |
| `gog_photos_picker_delete` | End the session (the user's photos are untouched) |

The flow: `gog_photos_picker_create` → give the user the `pickerUri` → `gog_photos_picker_wait` (repeat until done) → `gog_photos_picker_list` → `gog_photos_picker_download`.

### Other

| Tool | Description |
|------|-------------|
| `gog_photos_run` | Run any `gog photos` subcommand (escape hatch; refuses `picker --open` and `--out=-`) |
| `gog_upload_slots` | Get signed upload URLs so a hosted (remote) server can receive files you hold |

### Auth

| Tool | Description |
|------|-------------|
| `gog_auth_add` | Authorize a Google account via browser-based OAuth |
| `gog_auth_health` | Live per-account token health: validity, age, and pre-expiry warnings (detects invalid_grant) |
| `gog_auth_add_url` | Begin remote/headless OAuth (step 1): return a sign-in URL to open in any browser |
| `gog_auth_add_complete` | Complete remote/headless OAuth (step 2): exchange the pasted redirect URL and store the token |
| `gog_auth_list` | List all Google accounts stored in gogcli |
| `gog_auth_status` | Show gogcli auth configuration |
| `gog_auth_services` | List Google services and OAuth scopes supported by gogcli |
| `gog_auth_run` | Run any gog auth subcommand (escape hatch) |

## Files on a hosted deployment

When this server is hosted (remote), it cannot read paths on your machine. Call
`gog_upload_slots` with `files: [{filename}]`, PUT each file to its `uploadUrl`
with the slot's `curl` command, then pass the returned `blobKeys` to `gog_photos_upload`
(instead of `localPaths` or `content`). Files up to 25 MiB each; they are deleted from the
upload store after the call succeeds and kept if it fails. On a local install, pass paths as before.

## License

MIT
