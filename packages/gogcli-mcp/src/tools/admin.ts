import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';
import { gatedElsewhere, hasCommandWord } from '../dispatch-confirmation.js';

// gog 0.48.2 spellings (`gog schema --json`) under `admin users` and
// `admin groups members`. `orgunits` (`org-units`, `ou`) is not gated.
const USER_ACTIONS: ReadonlyArray<{ words: ReadonlySet<string>; does: string; tool: string }> = [
  { words: new Set(['create', 'add', 'new']), does: 'creates a new (billed) Workspace account', tool: 'gog_admin_users_create' },
  { words: new Set(['delete', 'del', 'remove', 'rm']), does: 'deletes a Workspace account and its data', tool: 'gog_admin_users_delete' },
  { words: new Set(['suspend']), does: 'locks a person out of their account', tool: 'gog_admin_users_suspend' },
];
const MEMBER_ACTIONS: ReadonlyArray<{ words: ReadonlySet<string>; does: string; tool: string }> = [
  { words: new Set(['add', 'invite']), does: 'grants a person a group\'s access', tool: 'gog_admin_groups_members_add' },
  { words: new Set(['remove', 'rm', 'del', 'delete']), does: 'revokes a person\'s group access', tool: 'gog_admin_groups_members_remove' },
];
const MEMBERS = new Set(['members']);

/**
 * gog_admin_run must not create, delete or suspend a user, or change a group's
 * membership: the dedicated gog_admin_* tools ask the user first.
 */
export function vetAdminRun(subcommand: string, args: readonly string[]): string | undefined {
  const sub = subcommand.toLowerCase();
  const via = 'gog_admin_run';
  let actions: typeof USER_ACTIONS = [];
  let what = `gog admin ${sub}`;
  if (sub === 'users') {
    actions = USER_ACTIONS;
  } else if (sub === 'groups' && hasCommandWord(args, MEMBERS)) {
    actions = MEMBER_ACTIONS;
    what = `${what} members`;
  }
  for (const { words, does, tool } of actions) {
    const word = hasCommandWord(args, words);
    if (word) return gatedElsewhere(`${what} ${word.toLowerCase()}`, via, does, tool);
  }
  return undefined;
}

export function registerAdminTools(server: McpServer): void {
  registerRunTool(server, { service: 'admin', examples: '"users", "groups", "orgunits"', vet: vetAdminRun });
}
