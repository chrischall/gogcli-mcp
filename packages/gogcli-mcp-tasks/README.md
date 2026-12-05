# gogcli-mcp-tasks

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Tasks [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + task lists and tasks (add, update, complete, move, clear).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services tasks
```

## Installation

```bash
npm install -g gogcli-mcp-tasks
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-tasks": {
      "command": "gogcli-mcp-tasks",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-tasks -- gogcli-mcp-tasks
```

## Tools (20)

The auth tools, the base tasks tools and the Tasks extras. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `tasks`.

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
| `gog_tasks_lists` | List Google Task lists |
| `gog_tasks_list` | List tasks in a task list, with completion/due/updated filters |
| `gog_tasks_get` | Get a task by ID |
| `gog_tasks_add` | Add a task, optionally as a subtask or as repeated occurrences |
| `gog_tasks_done` | Mark a task as completed |
| `gog_tasks_delete` | Delete a task |
| `gog_tasks_run` | Run any gog tasks subcommand (escape hatch) |
| `gog_tasks_update` | Update a task's title, notes, due date or status |
| `gog_tasks_undo` | Mark a completed task as not completed |
| `gog_tasks_clear` | Clear completed tasks from a task list |
| `gog_tasks_lists_create` | Create a task list |
| `gog_tasks_raw` | Dump the raw Google Tasks API response for one task |

## License

MIT
