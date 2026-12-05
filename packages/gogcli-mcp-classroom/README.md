# gogcli-mcp-classroom

> [!WARNING]
> **AI-developed project.** This codebase was built and is actively maintained by [Claude Code](https://www.anthropic.com/claude). Review all code and tool permissions before use.

Extended Google Classroom [MCP](https://modelcontextprotocol.io) server via [gogcli](https://github.com/openclaw/gogcli). Includes auth tools plus dedicated Classroom tools covering courses, rosters, coursework, submissions (grading), announcements, topics, invitations, and profiles.

## Requirements

- [gogcli](https://github.com/openclaw/gogcli) installed and authenticated
- Node.js 22+

```bash
brew install gogcli
gog auth add your@gmail.com --services classroom
```

## Installation

```bash
npm install -g gogcli-mcp-classroom
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gogcli-classroom": {
      "command": "gogcli-mcp-classroom",
      "env": {
        "GOG_ACCOUNT": "you@gmail.com"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add gogcli-classroom -- gogcli-mcp-classroom
```

## Tools (68)

The 8 auth tools (`gog_auth_*`; the re-auth tools default `services` to `classroom`), the `gog_classroom_run` escape hatch, and 59 dedicated Classroom tools.

| Namespace | Tools |
|-----------|-------|
| Courses | `gog_classroom_courses_list`, `gog_classroom_courses_get`, `gog_classroom_courses_create`, `gog_classroom_courses_update`, `gog_classroom_courses_delete`, `gog_classroom_courses_archive`, `gog_classroom_courses_unarchive`, `gog_classroom_courses_join`, `gog_classroom_courses_leave`, `gog_classroom_courses_url` |
| Students | `gog_classroom_students_list`, `gog_classroom_students_get`, `gog_classroom_students_add`, `gog_classroom_students_remove` |
| Teachers | `gog_classroom_teachers_list`, `gog_classroom_teachers_get`, `gog_classroom_teachers_add`, `gog_classroom_teachers_remove` |
| Roster | `gog_classroom_roster` (combined students + teachers) |
| Coursework | `gog_classroom_coursework_list`, `gog_classroom_coursework_get`, `gog_classroom_coursework_create`, `gog_classroom_coursework_update`, `gog_classroom_coursework_delete`, `gog_classroom_coursework_assignees` |
| Submissions | `gog_classroom_submissions_list`, `gog_classroom_submissions_get`, `gog_classroom_submissions_grade`, `gog_classroom_submissions_return`, `gog_classroom_submissions_turn_in`, `gog_classroom_submissions_reclaim` |
| Announcements | `gog_classroom_announcements_list`, `gog_classroom_announcements_get`, `gog_classroom_announcements_create`, `gog_classroom_announcements_update`, `gog_classroom_announcements_delete`, `gog_classroom_announcements_assignees` |
| Materials | `gog_classroom_materials_list`, `gog_classroom_materials_get`, `gog_classroom_materials_create`, `gog_classroom_materials_update`, `gog_classroom_materials_delete` |
| Topics | `gog_classroom_topics_list`, `gog_classroom_topics_get`, `gog_classroom_topics_create`, `gog_classroom_topics_update`, `gog_classroom_topics_delete` |
| Invitations | `gog_classroom_invitations_list`, `gog_classroom_invitations_get`, `gog_classroom_invitations_create`, `gog_classroom_invitations_accept`, `gog_classroom_invitations_delete` |
| Guardians | `gog_classroom_guardians_list`, `gog_classroom_guardians_get`, `gog_classroom_guardians_delete` |
| Guardian invitations | `gog_classroom_guardian_invitations_list`, `gog_classroom_guardian_invitations_get`, `gog_classroom_guardian_invitations_create` |
| Profile | `gog_classroom_profile_get` |

Tools that reach someone ask the MCP host to show the user a confirmation prompt first: posting or publishing coursework, announcements and materials (anything but an unscheduled DRAFT), assigning an item to more students (`mode: ALL_STUDENTS` or `addStudents`), adding or removing someone other than yourself (`students_add`, `teachers_add`, `courses_join`/`courses_leave` with `user`), invitations and guardian invitations, returning a submission, transferring ownership, removing a guardian, and the permanent deletes of courses, coursework and materials.

### Escape hatch

`gog_classroom_run` runs any Classroom subcommand not covered above. It refuses what would reach students without the user being asked — publishing an announcement, coursework or material (`--state=PUBLISHED` or `--scheduled`), assigning an item to more students (`--mode=ALL_STUDENTS` or `--add-student`), roster adds and removals of someone else, submission returns, guardian invitations and guardian removals — and names the dedicated tool that asks instead.

Example: `{ "subcommand": "courses", "args": ["list", "--state=ACTIVE"] }`.

## License

MIT
