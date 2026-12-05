# gogcli-mcp-admin

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Google Workspace Admin [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli) — auth + Workspace users, groups, group members and org units (Admin SDK Directory API).

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
```

The Admin SDK Directory API needs a **Google Workspace administrator** and, as gog uses it, a service account with domain-wide delegation, configured once outside this server:

```bash
gog auth service-account set admin@yourdomain.com --key /path/to/service-account.json
```

gog refuses `admin` in `gog auth add --services`, so the service account is the only way in. This server never takes a key path. The re-auth tools default to the `people` service (gog cannot request an `admin` scope through `gog auth add`, and an empty service list would request every scope).

## Installation

```bash
npm install -g gogcli-mcp-admin
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-admin": {
      "command": "gogcli-mcp-admin",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-admin -- gogcli-mcp-admin
```

## Tools (23)

### Auth (8)

The auth tools. The re-auth tools (`gog_auth_add_url` → `gog_auth_add_complete`) default `services` to `people` (gog refuses `admin` there; Admin access comes from the service account).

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

### Admin (15)

Users, groups, group members and org units through the Admin SDK Directory API. Every tool needs a Workspace administrator (see Requirements). `gog_admin_users_list` and `gog_admin_groups_list` require `domain`.

The writes that reach a person ask first: the server shows the user a confirmation prompt (or, on a client without one, returns a preview and a `confirmToken` to call again with) before `gog_admin_users_create`, `gog_admin_users_delete`, `gog_admin_users_suspend`, `gog_admin_groups_members_add` and `gog_admin_groups_members_remove`. Org-unit writes are not gated.

**`gog_admin_users_create` returns the new account's initial password.** gog generates it (16 characters) and the tool passes it back as `generatedPassword`; treat the result as a secret. The user must change it at first sign-in. The tool takes no password of its own, and cannot grant admin roles (gog refuses `--admin`): assign those in the Admin console. If output redaction ever alters the password, the result says so and the password must be reset in the Admin console.

Suspending is one-way here: gog has no unsuspend, so restore a suspended account in the Admin console. `gog_admin_run` refuses user create/delete/suspend and group member add/remove, pointing at these tools.

| Tool | Description |
|------|-------------|
| `gog_admin_users_list` | List the Workspace users in a domain |
| `gog_admin_users_get` | Get one Workspace user (name, org unit, admin, suspended, last sign-in) |
| `gog_admin_users_create` | Create a Workspace user; the result contains the generated initial password (confirmation-gated) |
| `gog_admin_users_delete` | Permanently delete a Workspace user and their data (confirmation-gated) |
| `gog_admin_users_suspend` | Suspend a Workspace user; cannot be undone here (confirmation-gated) |
| `gog_admin_groups_list` | List the Google Groups in a Workspace domain |
| `gog_admin_groups_members_list` | List the members of a Workspace group |
| `gog_admin_groups_members_add` | Add a person to a Workspace group (confirmation-gated) |
| `gog_admin_groups_members_remove` | Remove a person from a Workspace group (confirmation-gated) |
| `gog_admin_orgunits_list` | List Workspace organizational units |
| `gog_admin_orgunits_get` | Get one Workspace organizational unit |
| `gog_admin_orgunits_create` | Create an (empty) Workspace organizational unit |
| `gog_admin_orgunits_update` | Rename, re-describe or move a Workspace organizational unit |
| `gog_admin_orgunits_delete` | Delete an empty Workspace organizational unit |
| `gog_admin_run` | Run any gog admin subcommand not covered by the other tools |

## License

MIT
