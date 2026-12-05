import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { join } from 'node:path';
import { readEnvVar, rawTextResult } from '@chrischall/mcp-utils';
import {
  runOrDiagnose,
  accountParam,
  confinePath,
  fileRoots,
  pos,
  requireDispatchConfirmation,
  resultText,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// A backup walks a whole mailbox / Drive and then commits and pushes with git,
// so the runner's 30 s default would kill every real run. runOrDiagnose's
// declared options type omits `timeout`, but it hands this same object to
// run() unchanged (runProjected), which honours it — tests/tools/
// backup-timeout.test.ts pins that pass-through against the real seam.
const BACKUP_TIMEOUT_MS = 600_000;

function runLong(args: GogArg[], account?: string, lossless?: boolean) {
  const options = lossless
    ? { account, timeout: BACKUP_TIMEOUT_MS, lossless: true }
    : { account, timeout: BACKUP_TIMEOUT_MS };
  return runOrDiagnose(args, options);
}

// gog's --services for `backup push` (internal/cmd/backup_dispatch.go
// backupSupportedServicesHelp). `all` expands to every one of them.
const BACKUP_SERVICES = [
  'all', 'admin', 'appscript', 'calendar', 'chat', 'classroom', 'contacts', 'drive', 'gmail',
  'gmail-settings', 'groups', 'keep', 'tasks', 'workspace',
] as const;

/**
 * The gate for a write tool. A push is confirmed. A noPush call that names a
 * remote is confirmed too: gog stores that remote as the repository's origin
 * (and init saves it in the backup config), and a later push sends the backup
 * there, so storing it is where the destination is really chosen. So is a
 * noPush call that names recipients: push commits shards encrypted to those
 * keys into the local history, and the next push sends every earlier commit
 * with it (while its preview shows only the config's recipients); init saves
 * them in the backup config, where every later push encrypts to them.
 */
async function gateWrite(
  ctx: Parameters<typeof requireDispatchConfirmation>[0],
  action: string,
  args: GogArg[],
  flags: { noPush?: boolean; remote?: string; recipients?: string[]; account?: string },
  what: string,
) {
  if (!flags.noPush) return confirmPush(ctx, action, args, flags.account, what);
  if (!flags.remote && !flags.recipients?.length) return undefined;
  return confirmPush(ctx, action, args, flags.account,
    'storing this remote and/or these recipients for the backup repository (nothing is pushed now, but a later push '
    + 'sends the backup there, encrypted to them)', true);
}

const SHELL_NOTE = ' A large mailbox or Drive can outrun this tool\'s 10-minute limit: back it up from a shell '
  + '(`gog backup push`) instead; an interrupted Gmail run resumes from gog\'s local cache.';

/**
 * A git remote is a URL, an scp-style `host:path`, or a LOCAL path (bare or
 * `file://`). The last is a path on the gog host like any other and is
 * confined to the file roots. `<transport>::<address>` hands the address to a
 * git remote helper — `ext::` runs it as a command — so it is refused outright.
 */
export function confineRemote(remote: string): string {
  // gog runs `git clone <remote> <repo>` with no `--`, so a leading `-` makes
  // the remote a git option (`-u<cmd>` / `--upload-pack=<cmd>` runs a command).
  if (remote.trim().startsWith('-')) {
    throw new Error(`remote ${JSON.stringify(remote)} starts with "-", which git would read as an option. `
      + 'Use an https://, ssh:// or host:path remote.');
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*::/.test(remote)) {
    throw new Error(`remote ${JSON.stringify(remote)} names a git transport helper ("<transport>::"), which this `
      + 'server does not pass to git. Use an https://, ssh:// or host:path remote.');
  }
  if (/^file:\/\//i.test(remote)) {
    return `file://${confinePath(remote.slice('file://'.length), 'remote')}`;
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(remote)) return remote;
  // scp-like `[user@]host:path`: a colon before any slash, and not a Windows drive (`C:\`).
  if (/^[^/\\:]+:/.test(remote) && !/^[A-Za-z]:[\\/]/.test(remote)) return remote;
  return confinePath(remote, 'remote');
}

// readOnlyHint stays true (nothing in the account or the remote changes), but
// the pull/clone does write local files, so the description says so.
const PULL_NOTE = ' Unless noPull, first pulls the backup repository from the config\'s remote (or clones it '
  + 'if it is missing), which writes the local repository; the remote itself is never changed.';

const pathDesc = (what: string) => `${what}, inside the allowed file roots (default: gog's own location)`;

// The read tools take no `remote`, and their schemas are strict so one passed
// anyway is refused, not silently dropped. With no local repository a read
// clones it (gog's cloneReadRepo), and the clone's origin is the remote named
// here; a later push goes to that origin while its confirmation shows only the
// config's remote. So the push destination is chosen only on the gated tools.
const readParams = {
  config: z.string().optional().describe(pathDesc('Backup config file path')),
  repo: z.string().optional().describe(pathDesc('Local backup repository path')),
  identity: z.string().optional().describe(pathDesc('Local age identity (private key) path')),
  noPull: z.boolean().optional().describe('Use the local repository as it is, without pulling from the remote first'),
};

const writeParams = {
  config: readParams.config,
  repo: readParams.repo,
  remote: z.string().optional().describe('Backup git remote URL (default: from the backup config). A local path must be inside the allowed file roots.'),
  identity: readParams.identity,
  recipients: z.array(z.string()).optional().describe('Public age recipients the shards are encrypted to (default: from the config, else the identity\'s own key)'),
  noPush: z.boolean().optional().describe('Commit to the local repository only and do not push to the remote. Nothing leaves this machine, so no confirmation is asked, unless remote or recipients is also given: a remote is stored on the repository (and, for init, in the backup config), where a later push uses it; recipients encrypt commits that a later push sends too (and, for init, are saved in the config). Either is confirmed like a push.'),
};

interface CommonFlags {
  config?: string;
  repo?: string;
  remote?: string;
  identity?: string;
  recipients?: string[];
  noPush?: boolean;
  noPull?: boolean;
}

function pushCommonFlags(args: GogArg[], f: CommonFlags): void {
  if (f.config) args.push(`--config=${confinePath(f.config, 'config')}`);
  if (f.repo) args.push(`--repo=${confinePath(f.repo, 'repo')}`);
  if (f.remote) args.push(`--remote=${confineRemote(f.remote)}`);
  if (f.identity) args.push(`--identity=${confinePath(f.identity, 'identity')}`);
  for (const r of f.recipients ?? []) args.push(`--recipient=${r}`);
  if (f.noPush) args.push('--no-push');
  if (f.noPull) args.push('--no-pull');
}

interface DryRunRequest {
  services?: unknown;
  repo?: unknown;
  remote?: unknown;
  identity?: unknown;
  recipients?: unknown;
}

// gog pushes to the repository's `origin` (commitAndPush), and only adds the
// configured remote when the repository has no origin yet (ensureRepo), so an
// origin already on the repository wins. The wrapper cannot run git to read it,
// so every preview says so rather than claim a destination it cannot see.
const ORIGIN_NOTE = 'An origin remote already set on the backup repository takes precedence over the remote '
  + 'shown here: gog pushes to the repository\'s existing origin.';
const NO_REMOTE = '(none in the backup config: pushes to the repository\'s existing origin remote if it has one, '
  + 'otherwise commits locally only)';

/**
 * What a push will send where, resolved by gog itself: the same argv with
 * `--dry-run` reads the backup config and reports the repo, the (credential-
 * redacted) remote and the recipients actually in effect, which may come from
 * the config rather than from this call. Read fresh on every call. The
 * repository's own origin is NOT in the dry run, hence ORIGIN_NOTE.
 */
function pushPreview(text: string): Record<string, unknown> {
  let request: DryRunRequest | undefined;
  try {
    request = (JSON.parse(text) as { request?: DryRunRequest }).request;
  } catch {
    request = undefined;
  }
  if (!request) return { remote: '(unknown)', originNote: ORIGIN_NOTE, encryptedFor: '(unknown)', plan: text };
  const recipients = Array.isArray(request.recipients) && request.recipients.length > 0 ? request.recipients : undefined;
  return {
    ...(request.services !== undefined ? { services: request.services } : {}),
    remote: typeof request.remote === 'string' && request.remote !== ''
      ? request.remote
      : NO_REMOTE,
    originNote: ORIGIN_NOTE,
    encryptedFor: recipients ?? `the backup identity's own key (${String(request.identity)})`,
    repo: request.repo,
    plan: request,
  };
}

async function confirmPush(
  ctx: Parameters<typeof requireDispatchConfirmation>[0],
  action: string,
  args: GogArg[],
  account: string | undefined,
  what: string,
  storesRemoteOnly = false,
) {
  const dry = await runLong([...args, '--dry-run'], account);
  if (dry.isError) return dry;
  const preview = pushPreview(resultText(dry));
  const details = action === 'backup.init'
    ? preview
    : { account: account ?? readEnvVar('GOG_ACCOUNT') ?? '(default account)', ...preview };
  // Elicitation-only (no token fallback): this hands the whole account's data,
  // or the repository that will receive it, to a remote and recipient key the
  // caller named. A client that cannot show the prompt is refused.
  return requireDispatchConfirmation(ctx, {
    action,
    message: `Review and confirm ${what}:`,
    confirmationLabel: storesRemoteOnly
      ? 'Confirm that this remote and these recipients should be stored for the backup: a later push sends the '
        + 'encrypted backup there.'
      : 'Confirm that this backup should be pushed to that remote, encrypted to those recipients.',
    details,
    unsupportedNote: storesRemoteOnly
      ? 'Ask the user to run it from a shell with `gog backup`, or omit remote and recipients to commit locally only.'
      : 'Ask the user to run it from a shell with `gog backup`, or pass noPush (without remote or recipients) to commit '
        + 'locally only.',
  });
}

export function registerExtraBackupTools(server: McpServer): void {
  server.registerTool('gog_backup_status', {
    description: 'Inspect the encrypted gog backup without decrypting it: repository, export time, services, '
      + 'account hashes, shard count and per-kind row counts.' + PULL_NOTE,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.strictObject(readParams),
  }, async (flags) => {
    const args: GogArg[] = ['backup', 'status'];
    pushCommonFlags(args, flags);
    return runLong(args);
  });

  server.registerTool('gog_backup_verify', {
    description: 'Decrypt every shard of the gog backup with the local age identity and check it against the '
      + 'manifest (hashes, sizes, row counts).' + PULL_NOTE,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.strictObject(readParams),
  }, async (flags) => {
    const args: GogArg[] = ['backup', 'verify'];
    pushCommonFlags(args, flags);
    return runLong(args);
  });

  server.registerTool('gog_backup_init', {
    description: 'Set up the encrypted gog backup: create the age identity if missing, save the backup config '
      + '(repo, remote, recipients), create the local git repository and push its first commit to the remote. '
      + 'Resolves the effective remote and recipients with a dry run and asks the MCP host to show the user a '
      + 'confirmation prompt first, unless noPush without remote or recipients; a client that cannot show that prompt is refused.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object(writeParams),
  }, async (flags, ctx) => {
    const args: GogArg[] = ['backup', 'init'];
    pushCommonFlags(args, flags);
    const gate = await gateWrite(ctx, 'backup.init', args, { noPush: flags.noPush, remote: flags.remote, recipients: flags.recipients },
      'setting up an encrypted backup repository on this remote');
    if (gate) return gate;
    return runLong(args);
  });

  server.registerTool('gog_backup_push', {
    description: 'Export Google services into age-encrypted shards in the backup repository, commit, and push to the '
      + 'backup remote. Default service: gmail. Resolves the effective remote and recipients with a dry run and asks the '
      + 'MCP host to show the user a confirmation prompt first, unless noPush without remote or recipients; a client that cannot show '
      + 'that prompt is refused.' + SHELL_NOTE,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      services: z.array(z.enum(BACKUP_SERVICES)).optional().describe('Services to back up (gog default: gmail). "all" means every one.'),
      query: z.string().optional().describe('Gmail search query bounding the export, e.g. after:2026/01/01'),
      max: z.number().int().min(0).optional().describe('Max Gmail messages to export (gog default 0: all)'),
      includeSpamTrash: z.boolean().optional().describe('Include Gmail spam and trash (gog default: true)'),
      shardMaxRows: z.number().int().min(1).optional().describe('Max rows per encrypted shard (gog default: 1000)'),
      driveContents: z.boolean().optional().describe('Download/export Drive file contents into the shards (gog default: true)'),
      driveBinaryContents: z.boolean().optional().describe('Also include the bytes of non-Google (binary) Drive files'),
      driveContentMaxBytes: z.number().int().min(0).optional().describe('Skip Drive files larger than this many bytes (gog default 0: no limit)'),
      driveCollaboration: z.boolean().optional().describe('Back up Drive permissions, comments and revision metadata (gog default: true)'),
      driveContentTimeoutSeconds: z.number().int().min(1).optional().describe('Per-file Drive export/download timeout in seconds (gog default: 120)'),
      workspaceNative: z.boolean().optional().describe('Also fetch the full native Docs/Sheets/Slides API JSON'),
      workspaceMaxFiles: z.number().int().min(0).optional().describe('Max Docs/Sheets/Slides files per type for native metadata (gog default 0: all)'),
      gmailRefreshCache: z.boolean().optional().describe('Refetch Gmail messages even when gog\'s local backup cache has them'),
      bestEffort: z.boolean().optional().describe('Record an optional service\'s error as a backup row and continue (gog default: true)'),
      ...writeParams,
      account: accountParam,
    }),
  }, async (input, ctx) => {
    const args: GogArg[] = ['backup', 'push'];
    if (input.services?.length) args.push(`--services=${input.services.join(',')}`);
    if (input.query) args.push(`--query=${input.query}`);
    if (input.max !== undefined) args.push(`--max=${input.max}`);
    if (input.includeSpamTrash === false) args.push('--include-spam-trash=false');
    if (input.shardMaxRows !== undefined) args.push(`--shard-max-rows=${input.shardMaxRows}`);
    if (input.driveContents === false) args.push('--drive-contents=false');
    if (input.driveBinaryContents) args.push('--drive-binary-contents');
    if (input.driveContentMaxBytes !== undefined) args.push(`--drive-content-max-bytes=${input.driveContentMaxBytes}`);
    if (input.driveCollaboration === false) args.push('--drive-collaboration=false');
    if (input.driveContentTimeoutSeconds !== undefined) args.push(`--drive-content-timeout=${input.driveContentTimeoutSeconds}s`);
    if (input.workspaceNative) args.push('--workspace-native');
    if (input.workspaceMaxFiles !== undefined) args.push(`--workspace-max-files=${input.workspaceMaxFiles}`);
    if (input.gmailRefreshCache) args.push('--gmail-refresh-cache');
    if (input.bestEffort === false) args.push('--best-effort=false');
    pushCommonFlags(args, input);
    const gate = await gateWrite(ctx, 'backup.push', args, input, 'pushing an encrypted backup of this account to this remote');
    if (gate) return gate;
    return runLong(args, input.account);
  });

  server.registerTool('gog_backup_gmail_push', {
    description: 'Export Gmail only into age-encrypted shards in the backup repository, commit, and push to the backup '
      + 'remote. Resolves the effective remote and recipients with a dry run and asks the MCP host to show the user a '
      + 'confirmation prompt first, unless noPush without remote or recipients; a client that cannot show that prompt is refused.'
      + SHELL_NOTE,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      query: z.string().optional().describe('Gmail search query bounding the export, e.g. after:2026/01/01'),
      max: z.number().int().min(0).optional().describe('Max messages to export (gog default 0: all)'),
      includeSpamTrash: z.boolean().optional().describe('Include spam and trash (gog default: true)'),
      shardMaxRows: z.number().int().min(1).optional().describe('Max messages per encrypted shard (gog default: 1000)'),
      gmailRefreshCache: z.boolean().optional().describe('Refetch messages even when gog\'s local backup cache has them'),
      ...writeParams,
      account: accountParam,
    }),
  }, async (input, ctx) => {
    const args: GogArg[] = ['backup', 'gmail', 'push'];
    if (input.query) args.push(`--query=${input.query}`);
    if (input.max !== undefined) args.push(`--max=${input.max}`);
    if (input.includeSpamTrash === false) args.push('--include-spam-trash=false');
    if (input.shardMaxRows !== undefined) args.push(`--shard-max-rows=${input.shardMaxRows}`);
    if (input.gmailRefreshCache) args.push('--gmail-refresh-cache');
    pushCommonFlags(args, input);
    const gate = await gateWrite(ctx, 'backup.gmail-push', args, input,
      'pushing an encrypted Gmail backup of this account to this remote');
    if (gate) return gate;
    return runLong(args, input.account);
  });

  server.registerTool('gog_backup_export', {
    description: 'Decrypt the gog backup into a local PLAINTEXT export directory (Gmail as .eml and/or Markdown, '
      + 'other services as JSON). Existing export files for the same shards are replaced. The directory must be '
      + 'outside the backup repository.',
    // gog removes and rewrites each shard's export target (resetExportTargets),
    // so a re-export into the same directory replaces files: a local write that
    // can destroy data.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.strictObject({
      out: z.string().optional().describe('Export directory, inside the allowed file roots (default: gog-backup-export in the first file root)'),
      gmailFormat: z.enum(['eml', 'markdown', 'both']).optional().describe('Gmail message format (gog default: eml)'),
      gmailAttachments: z.enum(['extract', 'none']).optional().describe('Gmail attachments for markdown/both: extract to files or skip (gog default: extract)'),
      ...readParams,
    }),
  }, async ({ out, gmailFormat, gmailAttachments, ...flags }) => {
    if (out === '-') throw new Error('out "-" (stdout) is not supported: an export is a directory of files. Pass a directory path.');
    // Never gog's own default (~/Documents/gog-backup-export), which is outside the roots.
    const target = confinePath(out ?? join(fileRoots()[0]!, 'gog-backup-export'), 'out');
    const args: GogArg[] = ['backup', 'export', `--out=${target}`];
    if (gmailFormat) args.push(`--gmail-format=${gmailFormat}`);
    if (gmailAttachments) args.push(`--gmail-attachments=${gmailAttachments}`);
    pushCommonFlags(args, flags);
    return runLong(args);
  });

  server.registerTool('gog_backup_cat', {
    description: 'Decrypt one backup shard (a manifest shard path from gog_backup_status) and return its JSONL '
      + 'rows, or write them to a file with out. Returned rows are gog\'s output as is (no timestamp rewriting or '
      + 'minifying), but pass through secret redaction; write to out for the exact bytes. An existing file at out '
      + 'is overwritten.',
    // `out` overwrites a local file (os.WriteFile), so this is not a read.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.strictObject({
      shard: z.string().describe('Manifest shard path, e.g. data/gmail/<hash>/messages-0001.jsonl.gz.age'),
      pretty: z.boolean().optional().describe('Pretty-print each JSONL row'),
      out: z.string().optional().describe('Write the decrypted JSONL to this file (inside the allowed file roots) instead of returning it'),
      ...readParams,
    }),
  }, async ({ shard, pretty, out, ...flags }) => {
    if (out === '-') throw new Error('out "-" (stdout) is not supported; omit out to get the rows back.');
    const args: GogArg[] = ['backup', 'cat'];
    if (pretty) args.push('--pretty');
    if (out) args.push(`--out=${confinePath(out, 'out')}`);
    pushCommonFlags(args, flags);
    args.push(pos(shard));
    // lossless: the decrypted rows are the backup's ground truth, so no
    // timestamp normalization or minifying (a one-row shard is valid JSON).
    const result = await runLong(args, undefined, true);
    // With --out gog prints nothing; say where the rows went.
    if (out && !result.isError) return rawTextResult(JSON.stringify({ shard, out }));
    return result;
  });
}
