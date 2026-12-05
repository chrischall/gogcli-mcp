---
name: gogcli-mcp-config
description: Use when the user asks to read or change gogcli's own configuration (`gog config`), or to manage the per-account Gmail no-send guard. Requires gogcli (`gog`) installed; the auth tools default to the `gmail` service.
---

# gogcli-mcp-config

gogcli configuration MCP server via [gogcli](https://github.com/openclaw/gogcli) — auth + gog config (get, set, list, keys, path, per-account Gmail no-send guards).

- **Source:** [github.com/chrischall/gogcli-mcp](https://github.com/chrischall/gogcli-mcp)

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated: `gog auth add your@gmail.com --services gmail`
- Node.js 22 or later

## Setup

```json
{
  "mcpServers": {
    "gogcli-config": {
      "command": "npx",
      "args": ["-y", "gogcli-mcp-config"],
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
