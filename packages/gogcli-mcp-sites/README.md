# gogcli-mcp-sites

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Sites [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + new Google Sites, listed and read as Drive files.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services sites
```

## Installation

```bash
npm install -g gogcli-mcp-sites
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-sites": {
      "command": "gogcli-mcp-sites",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-sites -- gogcli-mcp-sites
```

## Tools (13)

The auth tools, the `gog_sites_run` escape hatch, and four read-only Sites tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `sites`.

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
| `gog_sites_run` | Run any gog sites subcommand not covered by the other tools |
| `gog_sites_list` | List the new Google Sites visible in Drive (shared drives included by default) |
| `gog_sites_search` | Search Google Sites by text, or by a Drive query still limited to Sites |
| `gog_sites_get` | Get a Google Site's Drive metadata, optionally with a Drive field mask |
| `gog_sites_url` | Resolve the web URLs for one or more Google Sites |

## License

MIT
