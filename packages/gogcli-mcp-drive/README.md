# gogcli-mcp-drive

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Extended Google Drive [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli). Includes auth tools plus 38 additional dedicated Drive tools for upload/download, permissions, comments, shared drives, and more.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services drive
```

## Installation

```bash
npm install -g gogcli-mcp-drive
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-drive": {
      "command": "gogcli-mcp-drive",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-drive -- gogcli-mcp-drive
```

## Extra Drive Tools (38)

Plus 8 auth tools, 11 base Drive tools (ls, search, extract-text, read-bytes, get, mkdir, rename, move, delete, share, run) and `gog_upload_slots` — 58 in all. The table below covers the most-used; `manifest.json` lists every one. Base `gog_drive_delete` accepts `permanent=true` for irreversible deletes.

| Tool | Description |
|------|-------------|
| `gog_drive_download` | Download a file (exports Google Docs formats: pdf, docx, xlsx, etc.) |
| `gog_drive_upload` | Upload a local file, optionally replacing an existing file (unconditionally or only at a given version) or converting to Google format |
| `gog_drive_sync_push` | Recursively push a local directory's contents into a Drive folder (additive; no remote deletes) |
| `gog_drive_copy` | Copy a file to a new file with the given name |
| `gog_drive_url` | Print shareable web URLs for one or more files |
| `gog_drive_permissions` | List permissions on a file |
| `gog_drive_unshare` | Remove a permission from a file |
| `gog_drive_drives_list` | List shared drives (Team Drives) |
| `gog_drive_comments_list` | List comments on a file |
| `gog_drive_comments_get` | Get a single comment by ID |
| `gog_drive_comments_add` | Add a new comment to a file |
| `gog_drive_comments_update` | Update a comment's text |
| `gog_drive_comments_delete` | Delete a comment |
| `gog_drive_comments_reply` | Reply to an existing comment |
| `gog_drive_raw` | Dump the raw Drive API file resource as lossless JSON (e.g. its version number) |
| `gog_drive_inventory` | Read-only inventory of every file under a folder, sorted by path, size or modified time |
| `gog_drive_bulk_remove_public` | Remove every public link permission across a tree or one file (asks first, listing them) |
| `gog_drive_bulk_update_role` | Change matching permission roles across a tree or one file (asks first, with a fresh dry-run) |
| `gog_drive_changes_poll` | Return Drive changes since the previous call (one poll; a state file keeps the cursor) |
| `gog_drive_changes_watch` | Notify an HTTPS webhook of Drive changes (asks first, naming the URL) |
| `gog_drive_changes_stop` | Stop a Drive changes webhook channel |

## Files on a hosted deployment

When this server is hosted (remote), it cannot read paths on your machine. Call
`gog_upload_slots` with `files: [{filename}]`, PUT each file to its `uploadUrl`
with the slot's `curl` command, then pass the returned `blobKeys` to `gog_drive_upload` (instead of `localPath` or `content`).
Files up to 25 MiB; each is deleted from the upload store after the call succeeds
and kept if it fails. On a local install, pass a path as before.

## License

MIT
