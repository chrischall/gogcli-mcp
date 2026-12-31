# gogcli-mcp-docs

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Extended Google Docs [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli). Includes auth tools plus 70 additional dedicated Docs tools for editing, exporting, comments, and more.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services docs,drive
```

## Installation

```bash
npm install -g gogcli-mcp-docs
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-docs": {
      "command": "gogcli-mcp-docs",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-docs -- gogcli-mcp-docs
```

## Extra Docs Tools (73)

Plus 8 auth tools, 7 base Docs tools (info, cat, create, write, find-replace, structure, run) and `gog_upload_slots` — 86 in all. The table below covers the most-used; `manifest.json` lists every one.

| Tool | Description |
|------|-------------|
| `gog_docs_append` | Append text or markdown to the end of a doc |
| `gog_docs_copy` | Copy a document |
| `gog_docs_delete` | Delete content by character index range |
| `gog_docs_edit` | Find and replace with case-sensitivity control |
| `gog_docs_export` | Export as PDF, TXT, HTML, DOCX, RTF, ODT, or EPUB |
| `gog_docs_suggestions_insert` | Propose inserting text as a pending suggestion (asks first) |
| `gog_docs_fetch` | Save many Docs as resumable JSON snapshots on the gog server |
| `gog_docs_sync` | Push local Markdown files into tabs of a Doc from a manifest (previews by default) |
| `gog_docs_format` | Apply character / paragraph formatting (bold, color, alignment, …) |
| `gog_docs_insert` | Insert text at a specific position |
| `gog_docs_insert_file_chip` | Insert a native Drive file smart chip for a Drive file ID |
| `gog_docs_list_dropdowns` | List the doc's dropdown definitions and their options |
| `gog_docs_insert_dropdown` | Insert a dropdown chip from an existing dropdown definition |
| `gog_docs_list_tabs` | List all document tabs |
| `gog_docs_read` | Read doc as plain text or raw JSON |
| `gog_docs_sed` | Stream-edit with sed-like regex expressions |
| `gog_docs_trash` | Move a doc to Drive trash |
| `gog_docs_update` | Update document content at a specific position |
| `gog_docs_comments_list` | List comments (open or resolved), optionally with each comment's tab and index ranges |
| `gog_docs_comments_get` | Get a comment with its replies |
| `gog_docs_comments_add` | Add a comment with optional quoted text |
| `gog_docs_comments_reply` | Reply to a comment |
| `gog_docs_comments_resolve` | Resolve a comment |
| `gog_docs_comments_delete` | Delete a comment |
| `gog_docs_comments_poll` | Return comments added or modified since the previous call (one poll; a state file keeps the watermark) |

## Known limitations: `gog_docs_append` with `markdown: true`

These bugs live in gogcli's upstream markdown → Docs converter; the wrapper just passes `--markdown` through. Tracked upstream:

| Symptom | Workaround | Upstream |
|---------|-----------|----------|
| 3+ tables in one call reorders the trailing punctuation of the paragraph before the 3rd table | Split into multiple calls with ≤2 tables each | [openclaw/gogcli#607](https://github.com/openclaw/gogcli/issues/607) |
| Inline `**bold**` / `*italic*` / `` `code` `` inside table cells renders as literal characters | Insert plain cell text, then apply formatting via `gog_docs_format` | [openclaw/gogcli#608](https://github.com/openclaw/gogcli/issues/608) |
| Tables with an empty header row leak the last data row as literal pipe text | Always supply a non-empty header row | [openclaw/gogcli#609](https://github.com/openclaw/gogcli/issues/609) |

## Files on a hosted deployment

When this server is hosted (remote), it cannot read paths on your machine. Call
`gog_upload_slots` with `files: [{filename}]`, PUT each file to its `uploadUrl`
with the slot's `curl` command, then pass the returned `blobKeys` to `gog_docs_insert_image` and `gog_docs_replace_image` (instead of `file`).
Files up to 25 MiB; each is deleted from the upload store after the call succeeds
and kept if it fails. On a local install, pass a path as before.

## License

MIT
