---
name: gogcli-mcp-youtube
description: Use when the user asks to search YouTube, read video, channel, playlist or comment details, or manage their own playlists and subscriptions. Requires gogcli (`gog`) installed and authorised for the `youtube` service.
---

# gogcli-mcp-youtube

YouTube MCP server via [gogcli](https://github.com/openclaw/gogcli) — auth + videos, channels, playlists, comments, subscriptions and search (YouTube Data API v3).

- **Source:** [github.com/chrischall/gogcli-mcp](https://github.com/chrischall/gogcli-mcp)

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated: `gog auth add your@gmail.com --services youtube`
- Node.js 22 or later

Reads use the `youtube.readonly` scope. Comments and every write (playlists, subscriptions) need `youtube.force-ssl`: add `--extra-scopes https://www.googleapis.com/auth/youtube.force-ssl` to `gog auth add`, or pass it as `extraScopes` to `gog_auth_add_url`.

## Setup

```json
{
  "mcpServers": {
    "gogcli-youtube": {
      "command": "npx",
      "args": ["-y", "gogcli-mcp-youtube"],
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

## Tools (8)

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
