# gogcli-mcp-groups

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Groups [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + Google Groups and their members via the Cloud Identity API (Workspace only).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth service-account set you@yourdomain.com --key /path/to/service-account.json
```

Groups is **Google Workspace only** (Cloud Identity API). gog refuses `groups` in `gog auth add --services`: it works only through a service account with domain-wide delegation, which you configure once, outside this server, with the command above.

This server never takes a key path. The re-auth tools default to the `people` service (gog cannot request a `groups` scope through `gog auth add`, and an empty service list would request every scope).

## Installation

```bash
npm install -g gogcli-mcp-groups
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-groups": {
      "command": "gogcli-mcp-groups",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-groups -- gogcli-mcp-groups
```

## Tools (11)

The auth tools, the `gog_groups_run` escape hatch, and two read-only Groups tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `people` (gog refuses `groups` there; Groups access comes from the service account).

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
| `gog_groups_run` | Run any gog groups subcommand not covered by the other tools |
| `gog_groups_list` | List the Google Groups you belong to (Workspace only) |
| `gog_groups_members` | List the members of a Google Group (Workspace only) |

## License

MIT
