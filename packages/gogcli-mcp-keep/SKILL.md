---
name: gogcli-mcp-keep
description: Use when the user asks to list, search, read, create or delete Google Keep notes on a Google Workspace account. Keep works only through a Workspace service account with domain-wide delegation, configured out of band with `gog auth keep`. Requires gogcli (`gog`) installed and authorised for the `people` service (Keep itself: `gog auth keep --key <sa.json> <email>`).
---

# gogcli-mcp-keep

Google Keep MCP server via [gogcli](https://github.com/openclaw/gogcli) — auth + notes and attachments (Workspace only, via a service account with domain-wide delegation).

- **Source:** [github.com/chrischall/gogcli-mcp](https://github.com/chrischall/gogcli-mcp)

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated: `gog auth keep --key /path/to/service-account.json you@yourdomain.com`
- Node.js 22 or later

Keep is **Google Workspace only**. The Keep API accepts no consumer OAuth: it works only through a service account with domain-wide delegation, which you configure once, outside this server:

```bash
gog auth keep --key /path/to/service-account.json you@yourdomain.com
```

This server never takes a key path. The re-auth tools default to the `people` service (gog cannot request a `keep` scope through `gog auth add`, and an empty service list would request every scope).

## Setup

```json
{
  "mcpServers": {
    "gogcli-keep": {
      "command": "npx",
      "args": ["-y", "gogcli-mcp-keep"],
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
