---
name: gogcli-mcp-admin
description: Use when a Google Workspace administrator asks to list, create, update, suspend or delete users, manage groups and their members, or manage org units. Requires a Workspace admin and a service account with domain-wide delegation. Requires gogcli (`gog`) installed and authorised for the `admin` service.
---

# gogcli-mcp-admin

Google Workspace Admin MCP server via [gogcli](https://github.com/openclaw/gogcli) — auth + Workspace users, groups, group members and org units (Admin SDK Directory API).

- **Source:** [github.com/chrischall/gogcli-mcp](https://github.com/chrischall/gogcli-mcp)

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated: `gog auth add your@gmail.com --services admin`
- Node.js 22 or later

The Admin SDK Directory API needs a **Google Workspace administrator** and, as gog uses it, a service account with domain-wide delegation, configured once outside this server:

```bash
gog auth service-account set --key /path/to/service-account.json admin@yourdomain.com
```

`admin` is an opt-in service, so name it explicitly in `--services`.

## Setup

```json
{
  "mcpServers": {
    "gogcli-admin": {
      "command": "npx",
      "args": ["-y", "gogcli-mcp-admin"],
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
