---
name: gogcli-mcp-adsense
description: Use when the user asks about their Google AdSense account — earnings reports, payments, ad clients, ad units, channels, sites, alerts or policy issues. Read-only. Requires gogcli (`gog`) installed and authorised for the `adsense` service.
---

# gogcli-mcp-adsense

Google AdSense MCP server via [gogcli](https://github.com/openclaw/gogcli) — auth + read-only AdSense accounts, ad units, channels, payments and reports.

- **Source:** [github.com/chrischall/gogcli-mcp](https://github.com/chrischall/gogcli-mcp)

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated: `gog auth add your@gmail.com --services adsense`
- Node.js 22 or later

Needs an AdSense account. `adsense` is an opt-in service (read-only scope), so name it explicitly in `--services`.

## Setup

```json
{
  "mcpServers": {
    "gogcli-adsense": {
      "command": "npx",
      "args": ["-y", "gogcli-mcp-adsense"],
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
