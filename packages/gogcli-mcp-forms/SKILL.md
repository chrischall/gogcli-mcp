---
name: gogcli-mcp-forms
description: Use when the user asks to create, edit, publish or read Google Forms, add or reorder questions, or read form responses. Requires gogcli (`gog`) installed and authorised for the `forms` service.
---

# gogcli-mcp-forms

Google Forms MCP server via [gogcli](https://github.com/openclaw/gogcli) — auth + forms, questions, publishing, responses and response watches.

- **Source:** [github.com/chrischall/gogcli-mcp](https://github.com/chrischall/gogcli-mcp)

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated: `gog auth add your@gmail.com --services forms`
- Node.js 22 or later

## Setup

```json
{
  "mcpServers": {
    "gogcli-forms": {
      "command": "npx",
      "args": ["-y", "gogcli-mcp-forms"],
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
