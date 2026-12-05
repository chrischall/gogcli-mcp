# gogcli-mcp-forms

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Forms [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + forms, questions, publishing, responses and response watches.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services forms
```

## Installation

```bash
npm install -g gogcli-mcp-forms
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-forms": {
      "command": "gogcli-mcp-forms",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-forms -- gogcli-mcp-forms
```

## Tools (8)

The auth tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `forms`.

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
