import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  paginationParams,
  pushPaginationFlags,
  pos,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
  resultText,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Google Workspace Admin (Admin SDK Directory API). gog reaches it through a
// service account with domain-wide delegation configured out of band
// (`gog auth service-account set`), so nothing here takes a key path.
//
// The safety profiles block `admin` wholesale — a blanket, not a verdict — so
// every annotation below is judgement: reads are read-only, every write is
// destructive except creating an (empty, policy-free) org unit.

const READ = { readOnlyHint: true, openWorldHint: true } as const;
const WRITE = { destructiveHint: true, openWorldHint: true } as const;

const ADMIN_CONSOLE = 'Ask the user to do it in the Google Admin console (admin.google.com).';

const memberRole = z.enum(['MEMBER', 'MANAGER', 'OWNER']);

/** Who a user is, from `gog admin users get --json`: what a delete/suspend prompt names. */
export function userSnapshot(text: string, userEmail: string): Record<string, unknown> {
  let user: Record<string, unknown> | null = null;
  try {
    user = JSON.parse(text) as Record<string, unknown> | null;
  } catch {
    // Not JSON: name the account by the address the caller gave.
  }
  if (!user) return { email: userEmail };
  return {
    email: user.email ?? userEmail,
    name: user.name,
    orgUnitPath: user.orgUnitPath,
    admin: user.admin,
    suspended: user.suspended,
    lastLoginTime: user.lastLoginTime,
  };
}

// The generated password rides through run()'s secret redactor like every
// other gog output. Of the shapes that redactor knows, gog's 16-character
// generator can spell only an access token (`ya29.` plus a run of token
// characters), at odds far below one in a billion
// (tests/generated-password.test.ts). If it ever does, the caller holds a
// mangled password for an account that now exists: say so.
const MANGLED_PASSWORD = /"generatedPassword"\s*:\s*"[^"]*\[REDACTED\]/;

export function registerExtraAdminTools(server: McpServer): void {
  async function readUser(userEmail: string, account: string | undefined): Promise<CallToolResult> {
    return runOrDiagnose(['admin', 'users', 'get', pos(userEmail)], { account });
  }

  server.registerTool('gog_admin_users_list', {
    description: 'List the Workspace users in a domain: email, name, suspended, admin. Needs a Workspace admin account.',
    annotations: READ,
    inputSchema: z.object({
      domain: z.string().describe('Domain to list users from (e.g. example.com); gog requires it'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ domain, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['admin', 'users', 'list', `--domain=${domain}`];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_users_get', {
    description: 'Get one Workspace user: name, org unit, suspended, admin, aliases, creation and last sign-in time.',
    annotations: READ,
    inputSchema: z.object({
      userEmail: z.string().describe('User email (e.g. ann@example.com)'),
      account: accountParam,
    }),
  }, async ({ userEmail, account }) => readUser(userEmail, account));

  server.registerTool('gog_admin_users_create', {
    description: 'Create a Google Workspace user account. Creates a licensed account, which may be billed. '
      + 'gog generates the initial password, and the RESULT CONTAINS THAT INITIAL PASSWORD as `generatedPassword`: '
      + 'treat the result as a secret and pass the password to the new user over a safe channel. The user must change '
      + 'it at first sign-in. Admin roles cannot be assigned here (gog refuses them); assign them in the Admin console '
      + 'afterwards. Asks the MCP host to show the user a confirmation prompt first; nothing is created unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: WRITE,
    inputSchema: z.object({
      email: z.string().describe('Primary email of the new account (e.g. new@example.com)'),
      given: z.string().describe('Given (first) name; gog requires it'),
      family: z.string().describe('Family (last) name; gog requires it'),
      orgUnit: z.string().optional().describe('Org unit path (default: the root, /)'),
      recoveryEmail: z.string().optional().describe('Recovery email address'),
      recoveryPhone: z.string().optional().describe('Recovery phone number in E.164 format (e.g. +15551234567)'),
      suspended: z.boolean().optional().describe('Create the account suspended'),
      archived: z.boolean().optional().describe('Create the account archived'),
      changePassword: z.boolean().optional().describe(
        'Require a password change at first sign-in (default true). gog always requires it for a generated password, '
        + 'which is the only kind this tool uses, so false does not lift it.'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ email, given, family, orgUnit, recoveryEmail, recoveryPhone, suspended, archived, changePassword, account, confirmToken }, ctx) => {
    const view = {
      email,
      givenName: given,
      familyName: family,
      orgUnit: orgUnit ?? '/',
      ...(recoveryEmail ? { recoveryEmail } : {}),
      ...(recoveryPhone ? { recoveryPhone } : {}),
      suspended: suspended === true,
      archived: archived === true,
      password: 'generated by gog and returned to you in the result (generatedPassword)',
      changePasswordAtFirstSignIn: true,
      note: 'creates a licensed Workspace account (may be billed)',
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'admin.users.create',
      message: 'Review and confirm creating this Google Workspace account:',
      confirmationLabel: 'Confirm that this account should be created now.',
      details: view,
      unsupportedNote: ADMIN_CONSOLE,
      fallback: {
        args: { email, given, family, orgUnit, recoveryEmail, recoveryPhone, suspended, archived, changePassword, account },
        tool: 'gog_admin_users_create',
        account,
        confirmToken,
        subject: () => ({ target: email, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    const args: GogArg[] = ['admin', 'users', 'create', pos(email), `--given=${given}`, `--family=${family}`];
    if (orgUnit) args.push(`--org-unit=${orgUnit}`);
    if (recoveryEmail) args.push(`--recovery-email=${recoveryEmail}`);
    if (recoveryPhone) args.push(`--recovery-phone=${recoveryPhone}`);
    if (suspended) args.push('--suspended');
    if (archived) args.push('--archived');
    if (changePassword !== false) args.push('--change-password');
    const result = await runOrDiagnose(args, { account });
    if (result.isError || !MANGLED_PASSWORD.test(resultText(result))) return result;
    return {
      ...result,
      content: [...result.content, {
        type: 'text',
        text: `WARNING: the account ${email} was created, but output redaction altered its generated password, so the `
          + 'password above is NOT usable. Reset it for this user in the Google Admin console (admin.google.com).',
      }],
    };
  });

  server.registerTool('gog_admin_users_delete', {
    description: 'Permanently delete a Workspace user account and its data. Reads the user and asks the MCP host to show '
      + 'the user a confirmation prompt naming them first; nothing is deleted unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: WRITE,
    inputSchema: z.object({
      userEmail: z.string().describe('Email of the user to delete'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ userEmail, account, confirmToken }, ctx) => {
    const got = await readUser(userEmail, account);
    if (got.isError) return got;
    const view = { user: userSnapshot(resultText(got), userEmail), deletes: 'the account and all of its data (mail, files, calendars)' };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'admin.users.delete',
      message: 'Review and confirm PERMANENTLY deleting this Workspace account:',
      confirmationLabel: 'Confirm that this account should be deleted now.',
      details: view,
      unsupportedNote: ADMIN_CONSOLE,
      fallback: {
        args: { userEmail, account },
        tool: 'gog_admin_users_delete',
        account,
        confirmToken,
        subject: () => ({ target: userEmail, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['admin', 'users', 'delete', pos(userEmail), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_admin_users_suspend', {
    description: 'Suspend a Workspace user: signs them out and blocks sign-in. This server cannot unsuspend; that is done '
      + 'in the Google Admin console. Reads the user and asks the MCP host to show the user a confirmation prompt naming '
      + 'them first; nothing changes unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: WRITE,
    inputSchema: z.object({
      userEmail: z.string().describe('Email of the user to suspend'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ userEmail, account, confirmToken }, ctx) => {
    const got = await readUser(userEmail, account);
    if (got.isError) return got;
    const view = {
      user: userSnapshot(resultText(got), userEmail),
      suspends: 'signs the person out everywhere and blocks sign-in',
      undo: 'this wrapper cannot unsuspend; restore the account in the Google Admin console',
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'admin.users.suspend',
      message: 'Review and confirm suspending this Workspace account:',
      confirmationLabel: 'Confirm that this account should be suspended now.',
      details: view,
      unsupportedNote: ADMIN_CONSOLE,
      fallback: {
        args: { userEmail, account },
        tool: 'gog_admin_users_suspend',
        account,
        confirmToken,
        subject: () => ({ target: userEmail, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['admin', 'users', 'suspend', pos(userEmail), '--force'], { account }); // gog gates this op
  });

  server.registerTool('gog_admin_groups_list', {
    description: 'List the Google Groups in a Workspace domain. Needs a Workspace admin account.',
    annotations: READ,
    inputSchema: z.object({
      domain: z.string().describe('Domain to list groups from (e.g. example.com); gog requires it'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ domain, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['admin', 'groups', 'list', `--domain=${domain}`];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_groups_members_list', {
    description: 'List the members of a Workspace group, with their roles.',
    annotations: READ,
    inputSchema: z.object({
      groupEmail: z.string().describe('Group email (e.g. eng@example.com)'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ groupEmail, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['admin', 'groups', 'members', 'list', pos(groupEmail)];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_groups_members_add', {
    description: "Add a person to a Workspace group, granting them the group's access (its mail, shared files and "
      + 'calendars). Asks the MCP host to show the user a confirmation prompt first; nothing changes unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: WRITE,
    inputSchema: z.object({
      groupEmail: z.string().describe('Group email'),
      memberEmail: z.string().describe('Email of the person (or group) to add'),
      role: memberRole.optional().describe('Member role (default MEMBER)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ groupEmail, memberEmail, role, account, confirmToken }, ctx) => {
    const view = {
      group: groupEmail,
      member: memberEmail,
      role: role ?? 'MEMBER',
      grants: "this person the group's access (its mail, shared files and calendars)",
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'admin.groups.members.add',
      message: 'Review and confirm adding this person to the group:',
      confirmationLabel: 'Confirm that this person should be added now.',
      details: view,
      unsupportedNote: ADMIN_CONSOLE,
      fallback: {
        args: { groupEmail, memberEmail, role, account },
        tool: 'gog_admin_groups_members_add',
        account,
        confirmToken,
        subject: () => ({ target: `${groupEmail}/${memberEmail}`, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    const args: GogArg[] = ['admin', 'groups', 'members', 'add', pos(groupEmail), pos(memberEmail)];
    if (role) args.push(`--role=${role}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_groups_members_remove', {
    description: "Remove a person from a Workspace group, revoking the access they had through it. Asks the MCP host to "
      + 'show the user a confirmation prompt first; nothing changes unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: WRITE,
    inputSchema: z.object({
      groupEmail: z.string().describe('Group email'),
      memberEmail: z.string().describe('Email of the member to remove'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ groupEmail, memberEmail, account, confirmToken }, ctx) => {
    const view = { group: groupEmail, member: memberEmail, revokes: "this person's access through the group" };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'admin.groups.members.remove',
      message: 'Review and confirm removing this person from the group:',
      confirmationLabel: 'Confirm that this person should be removed now.',
      details: view,
      unsupportedNote: ADMIN_CONSOLE,
      fallback: {
        args: { groupEmail, memberEmail, account },
        tool: 'gog_admin_groups_members_remove',
        account,
        confirmToken,
        subject: () => ({ target: `${groupEmail}/${memberEmail}`, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['admin', 'groups', 'members', 'remove', pos(groupEmail), pos(memberEmail), '--force'], { account }); // gog gates this op
  });

  server.registerTool('gog_admin_orgunits_list', {
    description: 'List Workspace organizational units under a parent (default: the direct children of the root, /).',
    annotations: READ,
    inputSchema: z.object({
      parent: z.string().optional().describe('Parent org unit path or ID (default /)'),
      type: z.enum(['all', 'allIncludingParent', 'children']).optional()
        .describe('children (default): direct children only; all: every descendant; allIncludingParent: every descendant plus the parent'),
      account: accountParam,
    }),
  }, async ({ parent, type, account }) => {
    const args: GogArg[] = ['admin', 'orgunits', 'list'];
    if (parent) args.push(`--parent=${parent}`);
    if (type) args.push(`--type=${type}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_orgunits_get', {
    description: 'Get one Workspace organizational unit by path or ID.',
    annotations: READ,
    inputSchema: z.object({
      path: z.string().describe('Org unit path (e.g. /Staff/Eng) or ID'),
      account: accountParam,
    }),
  }, async ({ path, account }) => runOrDiagnose(['admin', 'orgunits', 'get', pos(path)], { account }));

  server.registerTool('gog_admin_orgunits_create', {
    description: 'Create a Workspace organizational unit. A new org unit is empty, so it changes no one\'s policy until users are moved into it.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      name: z.string().describe('Org unit name'),
      parent: z.string().optional().describe('Parent org unit path (default /)'),
      description: z.string().optional().describe('Description'),
      account: accountParam,
    }),
  }, async ({ name, parent, description, account }) => {
    const args: GogArg[] = ['admin', 'orgunits', 'create', pos(name)];
    if (parent) args.push(`--parent=${parent}`);
    if (description) args.push(`--description=${description}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_orgunits_update', {
    description: 'Rename, re-describe or move a Workspace organizational unit. Moving it (parent) changes the policy every '
      + 'user in it inherits. Only the fields given are changed.',
    annotations: WRITE,
    inputSchema: z.object({
      path: z.string().describe('Org unit path or ID to update'),
      name: z.string().optional().describe('New name'),
      description: z.string().optional().describe('New description (an empty string clears it)'),
      parent: z.string().optional().describe('New parent org unit path'),
      account: accountParam,
    }),
  }, async ({ path, name, description, parent, account }) => {
    const args: GogArg[] = ['admin', 'orgunits', 'update', pos(path)];
    if (name !== undefined) args.push(`--name=${name}`);
    if (description !== undefined) args.push(`--description=${description}`);
    if (parent !== undefined) args.push(`--parent=${parent}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_admin_orgunits_delete', {
    description: 'Delete a Workspace organizational unit. Google deletes only an empty org unit (no users or child units).',
    annotations: WRITE,
    inputSchema: z.object({
      path: z.string().describe('Org unit path or ID to delete'),
      account: accountParam,
    }),
  }, async ({ path, account }) => runOrDiagnose(['admin', 'orgunits', 'delete', pos(path), '--force'], { account })); // gog gates this op
}
