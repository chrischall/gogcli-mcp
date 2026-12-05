# gogcli-mcp-admin

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Workspace Admin [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + Workspace users, groups, group members and org units (Admin SDK Directory API).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
```

The Admin SDK Directory API needs a **Google Workspace administrator** and, as gog uses it, a service account with domain-wide delegation, configured once outside this server:

```bash
gog auth service-account set admin@yourdomain.com --key /path/to/service-account.json
```

gog refuses `admin` in `gog auth add --services`, so the service account is the only way in. This server never takes a key path. The re-auth tools default to the `people` service (gog cannot request an `admin` scope through `gog auth add`, and an empty service list would request every scope).

## Installation

```bash
npm install -g gogcli-mcp-admin
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-admin": {
      "command": "gogcli-mcp-admin",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-admin -- gogcli-mcp-admin
```

## Tools (8)

The auth tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `people` (gog refuses `admin` there; Admin access comes from the service account).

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

## License

MIT
