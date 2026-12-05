# gogcli-mcp-backup

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google account backups [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + encrypted Google account backups (gog backup: init, push, status, verify, export).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services gmail,drive
```

Backups are encrypted to the `age` recipients you choose and pushed to a git remote you name; that remote is yours to host. A large mailbox or Drive is better backed up from a shell (`gog backup push`) than through a tool call.

## Installation

```bash
npm install -g gogcli-mcp-backup
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-backup": {
      "command": "gogcli-mcp-backup",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-backup -- gogcli-mcp-backup
```

## Tools (15)

The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `gmail,drive`. `gog backup push` backs up Gmail by default; for other services, authorise them too.

Pushing sends the whole account's data, encrypted, to a remote. `gog_backup_init`, `gog_backup_push` and `gog_backup_gmail_push` first run a dry run to find the remote and recipients actually in effect (they may come from the backup config), then ask the MCP host to show the user a confirmation prompt. A client that cannot show that prompt is refused; there is no token fallback. With `noPush` everything stays in the local repository and nothing is asked, unless `remote` or `recipients` is also given: gog stores that remote on the repository (init also saves it in the backup config) and a later push sends the backup there; shards committed encrypted to those recipients go out with the next push's history (whose prompt shows only the config's recipients), and init saves them in the config. Either is confirmed too. gog pushes to the repository's existing `origin` when it has one, whatever the config says, and the wrapper cannot read that origin, so every prompt says it takes precedence. The read tools (`gog_backup_status`, `gog_backup_verify`, `gog_backup_export`, `gog_backup_cat`) refuse `remote`: with no local repository they clone it, and the clone's `origin` (which a later push uses, ahead of the config) would be whatever remote the read named, so the destination is chosen only on the confirmed tools. Unless `noPull`, `status` and `verify` pull (or clone) the repository first, which writes local files. A `remote` starting with `-` (a git option) or naming a `<transport>::` helper is refused. Every path (`config`, `repo`, `identity`, `out`, and a local-path `remote`) must be inside `GOG_FILE_ROOTS`; `gog_backup_export` writes under the first file root by default, never gog's `~/Documents`. Backup tools run with a 10-minute timeout.

| Tool | Description |
|------|-------------|
| `gog_backup_status` | Inspect the encrypted backup without decrypting it: repo, services, shard and row counts |
| `gog_backup_verify` | Decrypt and verify every backup shard against the manifest |
| `gog_backup_init` | Set up the encrypted backup (identity, config, repo, remote); confirmation-gated unless `noPush` without `remote` or `recipients` |
| `gog_backup_push` | Export Google services into encrypted shards and push to the backup remote; confirmation-gated unless `noPush` without `remote` or `recipients` |
| `gog_backup_gmail_push` | Export Gmail only into encrypted shards and push to the backup remote; confirmation-gated unless `noPush` without `remote` or `recipients` |
| `gog_backup_export` | Decrypt the backup into a local plaintext export directory (Gmail as eml/Markdown) |
| `gog_backup_cat` | Decrypt one backup shard and return its JSONL rows, or write them to a file |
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
