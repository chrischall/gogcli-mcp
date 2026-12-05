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

## Tools (23)

The auth tools, plus every `gog forms` command. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `forms`.

Reading responses needs the `forms.responses.readonly` scope, which `--services forms` grants along with `forms.body`.

Two writes ask the user first (an MCP elicitation prompt, or the `confirmToken` two-phase fallback on a client without one): `gog_forms_publish` when publishing (unpublishing asks nothing), naming the form and its responder link; and `gog_forms_watch_create`, naming the form and the Pub/Sub topic its events will go to. `gog_forms_run` refuses both, pointing at these tools.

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
| `gog_forms_get` | Get a Google Form: its title, settings and questions |
| `gog_forms_responses_list` | List the responses submitted to a Google Form |
| `gog_forms_responses_get` | Get one response submitted to a Google Form |
| `gog_forms_run` | Run any gog forms subcommand not covered by the other tools |
| `gog_forms_raw` | Dump the raw Forms API response for a form (lossless JSON) |
| `gog_forms_create` | Create a new, empty Google Form |
| `gog_forms_update` | Update a form's title, description or quiz mode |
| `gog_forms_publish` | Publish a form to respondents (confirmation-gated) or unpublish it |
| `gog_forms_questions_add` | Add a question (text, paragraph, choice, scale, date, time; quiz answers and points) |
| `gog_forms_questions_delete` | Delete a question by index (responses are kept) |
| `gog_forms_questions_move` | Move a question to a new position |
| `gog_forms_watch_create` | Send a form's response or schema events to a Pub/Sub topic for 7 days (confirmation-gated) |
| `gog_forms_watch_list` | List a form's Pub/Sub watches |
| `gog_forms_watch_renew` | Renew a form watch for another 7 days |
| `gog_forms_watch_delete` | Delete a form watch, stopping its notifications |

## License

MIT
