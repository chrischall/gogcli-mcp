# gogcli-mcp-youtube

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

YouTube [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + videos, channels, playlists, comments, subscriptions and search (YouTube Data API v3).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services youtube
```

Reads use the `youtube.readonly` scope. Comments and every write (playlists, subscriptions) need `youtube.force-ssl`: add `--extra-scopes https://www.googleapis.com/auth/youtube.force-ssl` to `gog auth add`, or pass it as `extraScopes` to `gog_auth_add_url`.

## Installation

```bash
npm install -g gogcli-mcp-youtube
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-youtube": {
      "command": "gogcli-mcp-youtube",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-youtube -- gogcli-mcp-youtube
```

## Tools (8)

The auth tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `youtube`.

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
