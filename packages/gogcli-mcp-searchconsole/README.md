# gogcli-mcp-searchconsole

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Search Console [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + sites, search analytics queries, sitemaps and URL inspection.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services searchconsole
```

## Installation

```bash
npm install -g gogcli-mcp-searchconsole
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-searchconsole": {
      "command": "gogcli-mcp-searchconsole",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-searchconsole -- gogcli-mcp-searchconsole
```

## Tools (17)

The auth tools plus the Search Console tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `searchconsole`.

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
| `gog_searchconsole_sites_list` | List the Search Console properties the account can access |
| `gog_searchconsole_sites_get` | Get one Search Console property and your permission level |
| `gog_searchconsole_query` | Query search analytics (clicks, impressions, CTR, position) by dimension |
| `gog_searchconsole_inspect` | Inspect a URL's Google index status under a property |
| `gog_searchconsole_sitemaps_list` | List the sitemaps submitted for a property |
| `gog_searchconsole_sitemaps_get` | Get one submitted sitemap's status, errors and counts |
| `gog_searchconsole_sitemaps_submit` | Submit (or resubmit) a sitemap for a property |
| `gog_searchconsole_sitemaps_delete` | Remove a submitted sitemap from a property |
| `gog_searchconsole_run` | Run any gog searchconsole subcommand (escape hatch) |

## License

MIT
