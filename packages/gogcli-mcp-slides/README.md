# gogcli-mcp-slides

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Extended Google Slides [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli). Includes auth tools plus 48 dedicated Slides tools for creating, editing, and exporting presentations (markdown-driven creation, template substitution, speaker notes, slide images, and more).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services slides
```

## Installation

```bash
npm install -g gogcli-mcp-slides
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-slides": {
      "command": "gogcli-mcp-slides",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-slides -- gogcli-mcp-slides
```

## Slides Tools

The package registers **57** tools: 41 Slides authoring tools, 7 base Slides tools, 8 auth tools, and `gog_upload_slots`. The table below covers the most-used; `manifest.json` lists every one.

| Tool | Description |
|------|-------------|
| `gog_slides_export` | Export a presentation to a local file (pdf or pptx) |
| `gog_slides_info` | Get metadata for a presentation |
| `gog_slides_create` | Create a new presentation, optionally from a template |
| `gog_slides_create_from_markdown` | Create a new presentation from markdown content |
| `gog_slides_create_from_template` | Create from a template with placeholder replacements |
| `gog_slides_copy` | Copy a presentation |
| `gog_slides_add_slide` | Add a new slide from a local image |
| `gog_slides_list_slides` | List slides in a presentation |
| `gog_slides_delete_slide` | Delete a slide |
| `gog_slides_skip_slide` | Skip a slide when presenting (keeps it in the deck) |
| `gog_slides_unskip_slide` | Include a previously skipped slide again |
| `gog_slides_read_slide` | Read the content of a slide |
| `gog_slides_update_notes` | Update speaker notes on a slide |
| `gog_slides_paragraph_style` | Set paragraph alignment, direction, indentation and spacing on one element |
| `gog_slides_replace_slide` | Replace the image content of an existing slide |

## Files on a hosted deployment

When this server is hosted (remote), it cannot read paths on your machine. Call
`gog_upload_slots` with `files: [{filename}]`, PUT each file to its `uploadUrl`
with the slot's `curl` command, then pass the returned `blobKeys` to `gog_slides_add_slide`, `gog_slides_insert_image` and `gog_slides_replace_slide` (instead of `image`).
Files up to 25 MiB; each is deleted from the upload store after the call succeeds
and kept if it fails. On a local install, pass a path as before.

## License

MIT
