# gogcli-mcp-config

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

gogcli configuration [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + gog config (get, set, list, keys, path, per-account Gmail no-send guards).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services gmail
```

`gog config` reads and writes gog's local config file and never calls Google; the auth tools are included only so the server can report and repair the account it runs as.

## Installation

```bash
npm install -g gogcli-mcp-config
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-config": {
      "command": "gogcli-mcp-config",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-config -- gogcli-mcp-config
```

## Tools (8)

The auth tools only, for now; the config tools land in a follow-up. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `gmail`.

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
