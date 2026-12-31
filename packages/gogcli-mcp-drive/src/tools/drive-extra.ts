import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { rawTextResult, readEnvVar } from '@chrischall/mcp-utils';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  paginationParams,
  pushPaginationFlags,
  pageTokenParam,
  pageAliasParam,
  resolvePageToken,
  inlineFileArg,
  pos,
  confinePath,
  confineUploadPath,
  fileRoots,
  readBlobFiles,
  releaseBlobs,
  singleBlobKeyParam,
  bodyPreview,
  commentMentions,
  commentSnapshot,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
  resultText,
  shareTargetMeta,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// --- shared by the poll and bulk tools -------------------------------------

/** A filesystem-safe component of a default poll-state filename. */
export function stateSlug(value: string): string {
  return value.replace(/[^A-Za-z0-9._@-]/g, '_');
}

/**
 * Where a one-shot poll keeps its cursor when the caller names no state file:
 * under the FIRST configured file root (so an operator who narrowed
 * GOG_FILE_ROOTS is never written outside it), keyed on the account so two
 * accounts never share one cursor.
 */
function defaultStateFile(name: string, account: string | undefined): string {
  const who = account ?? readEnvVar('GOG_ACCOUNT') ?? 'default';
  return join(fileRoots()[0]!, 'state', `${name}-${stateSlug(who)}.json`);
}

/** The JSON object gog printed, or `{}` for anything else. */
function jsonObject(raw: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** The `request` a gog `--dry-run` echoes (its resolved scope), else its raw text. */
function dryRunScope(raw: string): unknown {
  return jsonObject(raw).request ?? raw;
}

type SharingFinding = {
  fileId?: string; fileName?: string; path?: string; permissionId?: string; role?: string; inherited?: boolean;
  permissionDetails?: { inheritedFrom?: string };
};

// A prompt that lists five hundred files is not read; past this the count says the rest.
const BULK_PREVIEW_MAX = 50;

export function registerExtraDriveTools(server: McpServer): void {
  server.registerTool('gog_drive_download', {
    description: 'Download a Drive file to the local filesystem. A shortcut downloads (or exports) the file it points to. For Google Docs formats, specify an export format (pdf, csv, xlsx, pptx, txt, png, docx, md).',
    // Writes a file on the gog host and can overwrite one: not read-only (audit SEC-4).
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID to download'),
      out: z.string().optional().describe('Output file path (default: gogcli config dir)'),
      format: z.string().optional().describe('Export format for Google Docs: pdf, csv, xlsx, pptx, txt, png, docx, md (default: inferred)'),
      overwrite: z.boolean().optional().describe('Overwrite the output file if it already exists (gog refuses otherwise)'),
      maxBytes: z.number().int().positive().optional().describe('Fail, leaving no file behind, if the download is larger than this many bytes. Cannot be combined with overwrite.'),
      account: accountParam,
    }),
  }, async ({ fileId, out, format, overwrite, maxBytes, account }) => {
    if (maxBytes !== undefined && overwrite) throw new Error('maxBytes cannot be combined with overwrite: a bounded download only writes a new file.');
    if (out) confinePath(out, 'out');
    const args: GogArg[] = ['drive', 'download', pos(fileId)];
    if (out) args.push(`--out=${out}`);
    if (format) args.push(`--format=${format}`);
    if (overwrite) args.push('--overwrite');
    if (maxBytes !== undefined) args.push(`--max-bytes=${maxBytes}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_upload', {
    description:
      'Upload a file to Drive. Supply it as EXACTLY ONE of: localPath (a path on the gog server\'s own filesystem — local ' +
      'stdio deployments only); blobKeys (a file you uploaded with gog_upload_slots — the way to hand a hosted server a ' +
      'photo or any sizeable file, up to 25 MiB); or content (the bytes, base64-encoded, carried with the request — small ' +
      'files only). The last two are what work when this server runs remotely from you and no path you can name exists on it. ' +
      'Use replace to replace the content of an existing file (preserves link/permissions), ' +
      'or convert to auto-convert to a Google format. ' +
      'Pair replace with ifVersion to make the overwrite conditional: gog sends an atomic If-Match precondition and reports ' +
      'a conflict — applying nothing — if the file changed since you read it, instead of silently clobbering a concurrent edit. ' +
      'Read the version number immediately before uploading with ' +
      'gog_drive_raw { fileId: "<fileId>", fields: "version" } — it comes back as a JSON string, so pass it on as a number. ' +
      'Conditional replacement refuses Google Workspace files (Docs/Sheets/Slides), which have no replaceable binary content.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      localPath: z.string().optional().describe('Path to the file to upload, resolved ON THE GOG SERVER\'s filesystem — NOT this client\'s. Only usable when gog runs on the same machine you do (local stdio); on a hosted deployment (e.g. mcp-host) this path does not exist and the call is refused — use blobKeys (gog_upload_slots) or content there. Exactly one of localPath / blobKeys / content is required. Must be inside the server\'s GOG_FILE_ROOTS directories (default ~/gogcli-mcp-files).'),
      content: z.string().optional().describe('The file\'s bytes, base64-encoded (standard alphabet, with padding) — upload a file you hold without it existing anywhere on the gog server. This is the only route that works when the caller and gog share no filesystem. Requires name (there is no path to take a filename from). Max 8 MiB; for anything larger use blobKeys (hosted) or localPath (local). Exactly one of localPath / blobKeys / content is required — supplying two is an error, not a precedence rule.'),
      blobKeys: singleBlobKeyParam,
      name: z.string().optional().describe('Override filename (create) or rename target (replace)'),
      parent: z.string().optional().describe('Destination folder ID (create only)'),
      replace: z.string().optional().describe('Replace content of an existing Drive file ID (preserves link/permissions). Unconditional unless ifVersion is set.'),
      ifVersion: z.number().int().positive().optional().describe(
        'Replace only if the Drive file is still at this version (requires replace). On mismatch nothing is written and gog reports a conflict — re-read the file and reapply your edit. ' +
        'Read the current version with gog_drive_raw { fileId: "<fileId>", fields: "version" } — which answers {"version":"35"}, '
        + 'a JSON STRING (the Drive API serializes its int64 fields as strings). Convert it to a number before passing it here, or this param rejects it.',
      ),
      includeCommittedRevision: z.boolean().optional().describe('Also return the revision this upload committed and its checksums, to prove what was written (requires ifVersion)'),
      mimeType: z.string().optional().describe('Override MIME type inference'),
      keepRevisionForever: z.boolean().optional().describe('Keep the new head revision forever (binary files only)'),
      convert: z.boolean().optional().describe('Auto-convert to native Google format based on file extension (create only)'),
      convertTo: z.string().optional().describe('Convert to a specific Google format: doc | sheet | slides (create only)'),
      account: accountParam,
    }),
  }, async ({ localPath, content, blobKeys, name, parent, replace, ifVersion, includeCommittedRevision, mimeType, keepRevisionForever, convert, convertTo, account }) => {
    if (includeCommittedRevision && ifVersion === undefined) {
      throw new Error('includeCommittedRevision requires ifVersion: gog reports the committed revision only for a conditional replace.');
    }
    if (ifVersion !== undefined && !replace) {
      throw new Error('ifVersion requires replace: a version precondition only applies when replacing an existing Drive file.');
    }
    // Explicit either/or, never a precedence rule: a caller who sends both has
    // two different files in mind and silently picking one would upload the
    // wrong bytes under the right name.
    const sources = [localPath !== undefined, content !== undefined, (blobKeys?.length ?? 0) > 0].filter(Boolean).length;
    if (sources !== 1) {
      throw new Error(
        'Pass exactly one of localPath, content or blobKeys. localPath reads a file on the GOG SERVER\'s filesystem '
        + '(local stdio deployments only); blobKeys takes a file you uploaded with gog_upload_slots, and content carries '
        + 'small files\' bytes with the request, base64-encoded — those two are what work when this server runs remotely from you.',
      );
    }
    const blobs = await readBlobFiles(blobKeys, 'localPath', { positional: true });
    // The positional <localPath> argument: either the caller's real server-side
    // path, or a temp file the executor materializes next to gog from the bytes
    // they sent. gog cannot tell the two apart, which is the point.
    let pathArg: GogArg;
    if (localPath !== undefined) {
      pathArg = confineUploadPath(localPath, 'localPath', 'or, for a small file, its bytes base64-encoded in `content`');
    } else if (blobs.length > 0) {
      // The temp file carries the slot's filename, so Drive titles it that by default.
      pathArg = blobs[0]!.arg;
    } else {
      if (!name) {
        throw new Error('content requires name: there is no path to derive the Drive filename from.');
      }
      pathArg = inlineFileArg(
        'localPath',
        { filename: name, contentBase64: content as string },
        { positional: true, where: 'content' },
      ).arg;
    }
    const args: GogArg[] = ['drive', 'upload', typeof pathArg === 'string' ? pos(pathArg) : pathArg];
    if (name) args.push(`--name=${name}`);
    if (parent) args.push(`--parent=${parent}`);
    if (replace) args.push(`--replace=${replace}`);
    if (ifVersion !== undefined) args.push(`--if-version=${ifVersion}`);
    if (includeCommittedRevision) args.push('--include-committed-revision');
    if (mimeType) args.push(`--mime-type=${mimeType}`);
    if (keepRevisionForever) args.push('--keep-revision-forever');
    if (convert) args.push('--convert');
    if (convertTo) args.push(`--convert-to=${convertTo}`);
    return releaseBlobs(await runOrDiagnose(args, { account }), blobs);
  });

  server.registerTool('gog_drive_sync_push', {
    description: 'Recursively push a local directory\'s contents into an existing Drive folder — uploads new files, updates changed ones (matched by name + MD5), and creates missing subfolders. One-way and additive: it never deletes anything on Drive. Use dryRun to preview the planned actions first.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      localPath: z.string().describe('Local directory to push (its contents are mirrored into the parent folder). Must be inside the server\'s GOG_FILE_ROOTS directories (default ~/gogcli-mcp-files).'),
      parent: z.string().describe('Existing destination Drive folder ID'),
      dryRun: z.boolean().optional().describe('Preview the planned actions without making any changes'),
      allDrives: z.boolean().optional().describe('Include shared drives (default: true; set false for My Drive only)'),
      account: accountParam,
    }),
  }, async ({ localPath, parent, dryRun, allDrives, account }) => {
    confinePath(localPath, 'localPath');
    const args: GogArg[] = ['drive', 'sync', 'push', pos(localPath), `--parent=${parent}`];
    if (dryRun) args.push('--dry-run');
    if (allDrives === false) args.push('--no-all-drives');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_copy', {
    description: 'Copy a Drive file to a new file with the given name.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID to copy'),
      name: z.string().describe('Name for the new copy'),
      parent: z.string().optional().describe('Destination folder ID'),
      account: accountParam,
    }),
  }, async ({ fileId, name, parent, account }) => {
    const args: GogArg[] = ['drive', 'copy', pos(fileId), pos(name)];
    if (parent) args.push(`--parent=${parent}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_url', {
    description: 'Print shareable web URLs for one or more Drive files.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileIds: z.array(z.string()).min(1).describe('One or more file IDs to get URLs for'),
      account: accountParam,
    }),
  }, async ({ fileIds, account }) => {
    return runOrDiagnose(['drive', 'url', ...fileIds.map(pos)], { account });
  });

  server.registerTool('gog_drive_permissions', {
    description: 'List permissions on a Drive file.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      max: z.number().optional().describe('Max results (default: 100)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ fileId, max, pageToken, page, account }) => {
    const args: GogArg[] = ['drive', 'permissions', pos(fileId)];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_unshare', {
    description: 'Remove a permission from a Drive file. Get the permissionId from gog_drive_permissions.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      permissionId: z.string().describe('Permission ID to remove'),
      account: accountParam,
    }),
  }, async ({ fileId, permissionId, account }) => {
    return runOrDiagnose(['drive', 'unshare', pos(fileId), pos(permissionId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_drive_drives_list', {
    description: 'List shared drives (Team Drives) accessible to the account.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      max: z.number().optional().describe('Max results (default: 100, max allowed: 100)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      query: z.string().optional().describe('Search query for filtering shared drives'),
      account: accountParam,
    }),
  }, async ({ max, pageToken, page, all, query, account }) => {
    const args: GogArg[] = ['drive', 'drives'];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    if (query) args.push(`--query=${query}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_comments_list', {
    description: 'List comments on a Drive file.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      since: z.string().optional().describe('Only return comments modified at or after this RFC3339 timestamp (e.g. 2026-06-01T00:00:00Z)'),
      includeQuoted: z.boolean().optional().describe('Include the quoted content each comment is anchored to'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ fileId, since, includeQuoted, max, page, all, account }) => {
    const args: GogArg[] = ['drive', 'comments', 'list', pos(fileId)];
    if (since) args.push(`--since=${since}`);
    if (includeQuoted) args.push('--include-quoted');
    pushPaginationFlags(args, { max, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_comments_get', {
    description: 'Get a single comment on a Drive file by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      commentId: z.string().describe('Comment ID'),
      account: accountParam,
    }),
  }, async ({ fileId, commentId, account }) => {
    return runOrDiagnose(['drive', 'comments', 'get', pos(fileId), pos(commentId)], { account });
  });

  server.registerTool('gog_drive_comments_add', {
    description: 'Add a new comment to a Drive file. Drive notifies the file\'s owner and everyone the text +mentions, so '
      + 'this reads the file and asks the MCP host to show the user a confirmation prompt with the file, the text and who '
      + 'is mentioned first; nothing is posted unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      content: z.string().describe('Comment text'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ fileId, content, account, confirmToken }, ctx) => {
    const got = await runOrDiagnose(['drive', 'get', pos(fileId)], { account });
    if (got.isError) return got;
    const { name } = shareTargetMeta(resultText(got));
    const file = { id: fileId, ...(name !== undefined ? { name } : {}) };
    const mentions = commentMentions(content);
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'drive.comment-add',
      message: 'Review and confirm this comment — the file\'s owner and anyone mentioned are notified:',
      confirmationLabel: 'Confirm that this comment should be posted now.',
      details: { file, textPreview: bodyPreview(content), mentions },
      unsupportedNote: 'Ask the user to comment from Google Drive.',
      fallback: {
        args: { fileId, content, account },
        tool: 'gog_drive_comments_add',
        account,
        confirmToken,
        subject: () => {
          const view = { file, text: content, mentions };
          return { target: fileId, payload: view, preview: view };
        },
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['drive', 'comments', 'create', pos(fileId), pos(content)], { account });
  });

  server.registerTool('gog_drive_comments_update', {
    description: 'Update the text of an existing comment.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      commentId: z.string().describe('Comment ID to update'),
      content: z.string().describe('New comment text'),
      account: accountParam,
    }),
  }, async ({ fileId, commentId, content, account }) => {
    return runOrDiagnose(['drive', 'comments', 'update', pos(fileId), pos(commentId), pos(content)], { account });
  });

  server.registerTool('gog_drive_comments_delete', {
    description: 'Delete a comment from a Drive file.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      commentId: z.string().describe('Comment ID to delete'),
      account: accountParam,
    }),
  }, async ({ fileId, commentId, account }) => {
    return runOrDiagnose(['drive', 'comments', 'delete', pos(fileId), pos(commentId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_drive_comments_reply', {
    description: 'Reply to an existing comment on a Drive file. Pass `action: "resolve"` or `"reopen"` to atomically flip the parent comment\'s resolved state via the Drive API\'s Reply.action field — avoids the older workaround of deleting the comment (which destroys review-thread context). '
      + 'Everyone on the thread and anyone the reply +mentions is notified, so this reads the file and the comment and '
      + 'asks the MCP host to show the user a confirmation prompt with both and the reply first; nothing is posted unless '
      + 'they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      commentId: z.string().describe('Comment ID to reply to'),
      content: z.string().describe('Reply text'),
      action: z.enum(['resolve', 'reopen']).optional().describe('Optional action on the parent comment alongside the reply'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ fileId, commentId, content, action, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['drive', 'comments', 'reply', pos(fileId), pos(commentId), pos(content)];
    if (action) args.push(`--action=${action}`);
    const got = await runOrDiagnose(['drive', 'get', pos(fileId)], { account });
    if (got.isError) return got;
    const thread = await runOrDiagnose(['drive', 'comments', 'get', pos(fileId), pos(commentId)], { account });
    if (thread.isError) return thread;
    const { name } = shareTargetMeta(resultText(got));
    const file = { id: fileId, ...(name !== undefined ? { name } : {}) };
    const replyingTo = commentSnapshot(resultText(thread));
    const mentions = commentMentions(content);
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'drive.comment-reply',
      message: 'Review and confirm this reply — everyone on the thread and anyone mentioned is notified:',
      confirmationLabel: 'Confirm that this reply should be posted now.',
      details: { file, replyingTo, textPreview: bodyPreview(content), mentions, ...(action ? { action } : {}) },
      unsupportedNote: 'Ask the user to reply from Google Drive.',
      fallback: {
        args: { fileId, commentId, content, action, account },
        tool: 'gog_drive_comments_reply',
        account,
        confirmToken,
        subject: () => {
          const view = { file, replyingTo, text: content, mentions, ...(action ? { action } : {}) };
          return { target: `${fileId}/${commentId}`, payload: view, preview: view };
        },
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_comments_resolve', {
    description: 'Resolve a comment on a Drive file (mark as done) without posting a reply. To resolve while replying, use gog_drive_comments_reply with action: "resolve".',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      commentId: z.string().describe('Comment ID to resolve'),
      account: accountParam,
    }),
  }, async ({ fileId, commentId, account }) => {
    return runOrDiagnose(['drive', 'comments', 'resolve', pos(fileId), pos(commentId)], { account });
  });

  server.registerTool('gog_drive_comments_reopen', {
    description: 'Reopen a previously resolved comment on a Drive file. To reopen while replying, use gog_drive_comments_reply with action: "reopen".',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      commentId: z.string().describe('Comment ID to reopen'),
      account: accountParam,
    }),
  }, async ({ fileId, commentId, account }) => {
    return runOrDiagnose(['drive', 'comments', 'reopen', pos(fileId), pos(commentId)], { account });
  });

  // --- gog 0.19.0 ---

  server.registerTool('gog_drive_du', {
    description: 'Summarize Drive folder sizes (disk-usage style) starting from a folder.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      parent: z.string().optional().describe('Folder ID to start from (default: root)'),
      depth: z.number().optional().describe('Depth for folder totals (default: 1)'),
      max: z.number().optional().describe('Max folders to return (0 = unlimited; default: 50)'),
      sort: z.enum(['size', 'path', 'files']).optional().describe('Sort key (default: size)'),
      order: z.enum(['asc', 'desc']).optional().describe('Sort order (default: desc)'),
      noAllDrives: z.boolean().optional().describe('My Drive only — exclude shared drives (shared drives are included by default)'),
      account: accountParam,
    }),
  }, async ({ parent, depth, max, sort, order, noAllDrives, account }) => {
    const args: GogArg[] = ['drive', 'du'];
    if (parent) args.push(`--parent=${parent}`);
    if (depth !== undefined) args.push(`--depth=${depth}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (sort) args.push(`--sort=${sort}`);
    if (order) args.push(`--order=${order}`);
    if (noAllDrives) args.push('--no-all-drives');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_tree', {
    description: 'Print a read-only folder tree starting from a folder.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      parent: z.string().optional().describe('Folder ID to start from (default: root)'),
      depth: z.number().optional().describe('Max depth (0 = unlimited; default: 2)'),
      max: z.number().optional().describe('Max items to return (0 = unlimited; default: 0)'),
      noAllDrives: z.boolean().optional().describe('My Drive only — exclude shared drives (shared drives are included by default)'),
      account: accountParam,
    }),
  }, async ({ parent, depth, max, noAllDrives, account }) => {
    const args: GogArg[] = ['drive', 'tree'];
    if (parent) args.push(`--parent=${parent}`);
    if (depth !== undefined) args.push(`--depth=${depth}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (noAllDrives) args.push('--no-all-drives');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_changes_start_token', {
    description: 'Get a Drive changes start page token — the cursor you pass to gog_drive_changes_list to enumerate changes since this point.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      drive: z.string().optional().describe('Shared drive ID for a shared-drive change log'),
      account: accountParam,
    }),
  }, async ({ drive, account }) => {
    const args: GogArg[] = ['drive', 'changes', 'start-token'];
    if (drive) args.push(`--drive=${drive}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_changes_list', {
    description: 'List Drive changes since a page token (for sync/automation). Get the initial token from gog_drive_changes_start_token; the response includes a newStartPageToken to persist for the next poll.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      token: z.string().describe('Start page token or next page token'),
      max: z.number().optional().describe('Max results (default: 100)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      includeRemoved: z.boolean().optional().describe('Include removed changes'),
      drive: z.string().optional().describe('Shared drive ID for a shared-drive change log'),
      account: accountParam,
    }),
  }, async ({ token, max, pageToken, page, all, includeRemoved, drive, account }) => {
    const args: GogArg[] = ['drive', 'changes', 'list', `--token=${token}`];
    if (max !== undefined) args.push(`--max=${max}`);
    // NOT `token` — this tool already binds that name to the start-page token
    // it takes as a required arg, which is a different value entirely.
    const cursor = resolvePageToken({ pageToken, page });
    if (cursor) args.push(`--page=${cursor}`);
    if (all) args.push('--all');
    if (includeRemoved) args.push('--include-removed');
    if (drive) args.push(`--drive=${drive}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_revisions_list', {
    description: 'List a file\'s revision history — paged revision metadata plus provider export links for each revision.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ fileId, max, page, all, account }) => {
    const args: GogArg[] = ['drive', 'revisions', 'list', pos(fileId)];
    pushPaginationFlags(args, { max, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_revisions_get', {
    description: 'Get one revision of a Drive file by revision ID (metadata + export links). Find revision IDs with gog_drive_revisions_list.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      revisionId: z.string().describe('Revision ID'),
      account: accountParam,
    }),
  }, async ({ fileId, revisionId, account }) => {
    return runOrDiagnose(['drive', 'revisions', 'get', pos(fileId), pos(revisionId)], { account });
  });

  server.registerTool('gog_drive_shortcut_create', {
    description: 'Create a Drive shortcut to a file or folder inside a destination folder. Shortcuts are classified distinctly in listing/tree output and are never followed by tree scans.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      targetId: z.string().describe('File or folder ID the shortcut points to'),
      parent: z.string().describe('Destination folder ID for the shortcut'),
      name: z.string().optional().describe('Shortcut name (default: the target\'s name)'),
      account: accountParam,
    }),
  }, async ({ targetId, parent, name, account }) => {
    const args: GogArg[] = ['drive', 'shortcut', 'create', pos(targetId), `--parent=${parent}`];
    if (name) args.push(`--name=${name}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_labels_list', {
    description: 'List Drive label schemas available to the account.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      language: z.string().optional().describe('BCP-47 language code'),
      view: z.enum(['LABEL_VIEW_BASIC', 'LABEL_VIEW_FULL']).optional().describe('Label view (default: LABEL_VIEW_BASIC)'),
      minimumRole: z.string().optional().describe('Minimum role filter (e.g. READER, APPLIER, ORGANIZER)'),
      publishedOnly: z.boolean().optional().describe('Only list published labels'),
      adminAccess: z.boolean().optional().describe('Use admin access for Workspace admin accounts'),
      max: z.number().int().optional().describe('Max results'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ language, view, minimumRole, publishedOnly, adminAccess, max, pageToken, page, account }) => {
    const args: GogArg[] = ['drive', 'labels', 'list'];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (language) args.push(`--language=${language}`);
    if (view) args.push(`--view=${view}`);
    if (minimumRole) args.push(`--minimum-role=${minimumRole}`);
    if (publishedOnly) args.push('--published-only');
    if (adminAccess) args.push('--admin-access');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_labels_get', {
    description: 'Get a single Drive label schema by name (e.g. "labels/abc123").',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      name: z.string().describe('Label schema name (e.g. labels/abc123)'),
      language: z.string().optional().describe('BCP-47 language code'),
      view: z.enum(['LABEL_VIEW_BASIC', 'LABEL_VIEW_FULL']).optional().describe('Label view (default: LABEL_VIEW_FULL)'),
      adminAccess: z.boolean().optional().describe('Use admin access for Workspace admin accounts'),
      account: accountParam,
    }),
  }, async ({ name, language, view, adminAccess, account }) => {
    const args: GogArg[] = ['drive', 'labels', 'get', pos(name)];
    if (language) args.push(`--language=${language}`);
    if (view) args.push(`--view=${view}`);
    if (adminAccess) args.push('--admin-access');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_labels_file_list', {
    description: 'List labels applied to a Drive file.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      max: z.number().optional().describe('Max results (default: 100)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ fileId, max, pageToken, page, account }) => {
    const args: GogArg[] = ['drive', 'labels', 'file', 'list', pos(fileId)];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_labels_file_apply', {
    description: 'Apply or update a label on a Drive file, optionally setting field values. Each field flag takes "fieldId=value" entries (repeatable). selection/integer/date/user values may be comma-separated within one entry for multi-valued fields; a text value is taken whole, commas included.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      labelId: z.string().describe('Label ID to apply'),
      text: z.array(z.string()).optional().describe('Text fields as fieldId=value (repeatable); the value may contain commas'),
      selection: z.array(z.string()).optional().describe('Selection fields as fieldId=choiceId[,choiceId] (repeatable)'),
      integer: z.array(z.string()).optional().describe('Integer fields as fieldId=123[,456] (repeatable)'),
      date: z.array(z.string()).optional().describe('Date fields as fieldId=YYYY-MM-DD[,YYYY-MM-DD] (repeatable)'),
      user: z.array(z.string()).optional().describe('User fields as fieldId=email[,email] (repeatable)'),
      unset: z.array(z.string()).optional().describe('Field IDs to unset (repeatable)'),
      fieldsJson: z.string().optional().describe('Simple JSON object of fieldId to string/number/bool/string-array values'),
      account: accountParam,
    }),
  }, async ({ fileId, labelId, text, selection, integer, date, user, unset, fieldsJson, account }) => {
    const args: GogArg[] = ['drive', 'labels', 'file', 'apply', pos(fileId), pos(labelId)];
    if (text) for (const t of text) args.push(`--text=${t}`);
    if (selection) for (const s of selection) args.push(`--selection=${s}`);
    if (integer) for (const i of integer) args.push(`--integer=${i}`);
    if (date) for (const d of date) args.push(`--date=${d}`);
    if (user) for (const u of user) args.push(`--user=${u}`);
    if (unset) for (const u of unset) args.push(`--unset=${u}`);
    if (fieldsJson) args.push(`--fields-json=${fieldsJson}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_labels_file_remove', {
    description: 'Remove a label from a Drive file.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      labelId: z.string().describe('Label ID to remove'),
      account: accountParam,
    }),
  }, async ({ fileId, labelId, account }) => {
    return runOrDiagnose(['drive', 'labels', 'file', 'remove', pos(fileId), pos(labelId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_drive_activity', {
    description: 'Query the Drive Activity API for audit events (edits, creates, deletes, moves, shares, etc.) scoped to a file or folder and/or time range.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      file: z.string().optional().describe('Drive file ID to query'),
      folder: z.string().optional().describe('Drive folder ID; includes descendants'),
      actions: z.string().optional().describe('Comma-separated action filters: edit,create,delete,move,rename,restore,comment,share,label,dlp,reference,settings'),
      from: z.string().optional().describe('Lower activity time bound (RFC3339)'),
      to: z.string().optional().describe('Upper activity time bound (RFC3339)'),
      filter: z.string().optional().describe('Raw Drive Activity filter expression appended with AND'),
      max: z.number().optional().describe('Page size (default: 10)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      consolidate: z.boolean().optional().describe('Use Drive Activity legacy consolidation strategy'),
      account: accountParam,
    }),
  }, async ({ file, folder, actions, from, to, filter, max, pageToken, page, all, consolidate, account }) => {
    const args: GogArg[] = ['drive', 'activity', 'query'];
    if (file) args.push(`--file=${file}`);
    if (folder) args.push(`--folder=${folder}`);
    if (actions) args.push(`--actions=${actions}`);
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (filter) args.push(`--filter=${filter}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    if (consolidate) args.push('--consolidate');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_audit_sharing', {
    description: 'Audit Drive sharing without mutation — find public (anyone-with-link) or external permissions across a folder tree or a single file.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      file: z.string().optional().describe('Audit one file ID instead of a folder tree'),
      parent: z.string().optional().describe('Folder ID to scan (default: root)'),
      depth: z.number().optional().describe('Max folder depth (0 = unlimited; default: 2)'),
      max: z.number().optional().describe('Max files/folders to scan (0 = unlimited; default: 500)'),
      internalDomain: z.array(z.string()).optional().describe('Domains treated as internal (defaults to account email domain)'),
      publicOnly: z.boolean().optional().describe('Only report anyone-with-link/public permissions'),
      externalOnly: z.boolean().optional().describe('Only report external user/group/domain permissions'),
      noAllDrives: z.boolean().optional().describe('My Drive only — exclude shared drives (shared drives are included by default)'),
      account: accountParam,
    }),
  }, async ({ file, parent, depth, max, internalDomain, publicOnly, externalOnly, noAllDrives, account }) => {
    const args: GogArg[] = ['drive', 'audit', 'sharing'];
    if (file) args.push(`--file=${file}`);
    if (parent) args.push(`--parent=${parent}`);
    if (depth !== undefined) args.push(`--depth=${depth}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (internalDomain) for (const d of internalDomain) args.push(`--internal-domain=${d}`);
    if (publicOnly) args.push('--public-only');
    if (externalOnly) args.push('--external-only');
    if (noAllDrives) args.push('--no-all-drives');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_audit_user', {
    description: 'Audit Drive sharing without mutation — find permissions granted to a specific user across a folder tree or a single file.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      user: z.string().describe('User email to audit permissions for'),
      file: z.string().optional().describe('Audit one file ID instead of a folder tree'),
      parent: z.string().optional().describe('Folder ID to scan (default: root)'),
      depth: z.number().optional().describe('Max folder depth (0 = unlimited; default: 2)'),
      max: z.number().optional().describe('Max files/folders to scan (0 = unlimited; default: 500)'),
      noAllDrives: z.boolean().optional().describe('My Drive only — exclude shared drives (shared drives are included by default)'),
      account: accountParam,
    }),
  }, async ({ user, file, parent, depth, max, noAllDrives, account }) => {
    const args: GogArg[] = ['drive', 'audit', 'user', pos(user)];
    if (file) args.push(`--file=${file}`);
    if (parent) args.push(`--parent=${parent}`);
    if (depth !== undefined) args.push(`--depth=${depth}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (noAllDrives) args.push('--no-all-drives');
    return runOrDiagnose(args, { account });
  });

  // --- gog 0.48: raw, inventory, bulk, changes poll/watch/stop ---

  server.registerTool('gog_drive_raw', {
    description: 'Dump the raw Google Drive API response (Files.Get) as JSON — the lossless file resource, verbatim. '
      + 'With no fields, gog requests every field (*) but removes thumbnailLink, webContentLink, exportLinks, '
      + 'resourceKey, appProperties and properties; naming fields returns exactly those, unredacted. '
      + 'Use it for fields no other tool surfaces, such as the file\'s version number (fields: "version"). '
      + 'gog_drive_get is the friendlier view.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      fileId: z.string().describe('File ID'),
      fields: z.string().optional().describe('Drive API field mask, e.g. "id,name,version" (default: * with the sensitive fields above removed)'),
      pretty: z.boolean().optional().describe('Pretty-print the JSON (default: compact single line)'),
      account: accountParam,
    }),
  }, async ({ fileId, fields, pretty, account }) => {
    const args: GogArg[] = ['drive', 'raw', pos(fileId)];
    if (fields) args.push(`--fields=${fields}`);
    if (pretty) args.push('--pretty');
    // Verbatim by contract: see the `lossless` note on runOrDiagnose.
    return runOrDiagnose(args, { account, lossless: true });
  });

  server.registerTool('gog_drive_inventory', {
    description: 'Export a read-only inventory of every file under a folder (path, size, type, owners, modified time), '
      + 'sorted by path, size or modified time. Shared drives are included unless allDrives is false.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      parent: z.string().optional().describe('Folder ID to start from (default: root)'),
      depth: z.number().int().min(0).optional().describe('Max depth (0 = unlimited; default: 0)'),
      max: z.number().int().min(0).optional().describe('Max items to return (0 = unlimited; default: 500)'),
      sort: z.enum(['path', 'size', 'modified']).optional().describe('Sort key (default: path)'),
      order: z.enum(['asc', 'desc']).optional().describe('Sort order (default: asc)'),
      allDrives: z.boolean().optional().describe('Include shared drives (default: true; false = My Drive only)'),
      account: accountParam,
    }),
  }, async ({ parent, depth, max, sort, order, allDrives, account }) => {
    const args: GogArg[] = ['drive', 'inventory'];
    if (parent) args.push(`--parent=${parent}`);
    if (depth !== undefined) args.push(`--depth=${depth}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (sort) args.push(`--sort=${sort}`);
    if (order) args.push(`--order=${order}`);
    if (allDrives === false) args.push('--all-drives=false');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_bulk_remove_public', {
    description: 'Remove every "anyone with the link" (public) permission across a folder tree, or from one file. '
      + 'Everyone who relied on the public link loses access, so this first runs a fresh dry-run of the same command and '
      + 'a public-only sharing audit of the same scope, and asks the MCP host to show the user a confirmation prompt '
      + 'listing the permissions it would remove; nothing changes unless they accept. Only permissions set directly on '
      + 'an item in the scanned tree are removed. An INHERITED public permission is never removed by this call: the file '
      + 'stays public until the link is removed where it is set (inheritedFrom) — which this removes only if that folder '
      + 'is itself in the scanned tree, and never on the scan root, a shared drive, or a folder outside the scope. The '
      + 'prompt lists those separately. With nothing removable it returns without asking.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      file: z.string().optional().describe('Update one file ID instead of a folder tree'),
      parent: z.string().optional().describe('Folder ID to scan (default: root)'),
      depth: z.number().int().min(0).optional().describe('Max folder depth (0 = unlimited; default: 2)'),
      max: z.number().int().min(0).optional().describe('Max files/folders to scan (0 = unlimited; default: 500)'),
      allDrives: z.boolean().optional().describe('Include shared drives (default: true; false = My Drive only)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ file, parent, depth, max, allDrives, account, confirmToken }, ctx) => {
    const scope: string[] = [];
    if (file) scope.push(`--file=${file}`);
    if (parent) scope.push(`--parent=${parent}`);
    if (depth !== undefined) scope.push(`--depth=${depth}`);
    if (max !== undefined) scope.push(`--max=${max}`);
    if (allDrives === false) scope.push('--all-drives=false');
    const args: GogArg[] = ['drive', 'bulk', 'remove-public', ...scope];
    // Read on every call: gog's --dry-run only echoes the resolved scope, so the
    // audit (same scope, same "type is anyone" rule) is what names the
    // permissions; on the token fallback's phase 2 both are the re-read the
    // token is checked against.
    const dry = await runOrDiagnose([...args, '--dry-run'], { account });
    if (dry.isError) return dry;
    const audit = await runOrDiagnose(['drive', 'audit', 'sharing', ...scope, '--public-only'], { account });
    if (audit.isError) return audit;
    const found = jsonObject(resultText(audit));
    const readable = Array.isArray(found.findings);
    const findings = (readable ? found.findings : []) as SharingFinding[];
    const entry = (f: SharingFinding) => ({
      file: f.path ?? f.fileName ?? f.fileId,
      fileId: f.fileId,
      permissionId: f.permissionId,
      role: f.role,
    });
    // gog's delete loop skips every inherited permission (`if plan.Inherited
    // { continue }`), so only the directly-set ones are what this removes.
    const permissions = findings.filter((f) => !f.inherited).map(entry);
    const removedIds = new Set(permissions.map((p) => p.fileId));
    const inherited = findings.filter((f) => f.inherited).map((f) => {
      const from = f.permissionDetails?.inheritedFrom;
      return {
        ...entry(f),
        inheritedFrom: from ?? 'unknown',
        // Removing the link where it is set ends the inheritance; that only
        // happens here when the source is itself one of the removals.
        sourceRemovedToo: from !== undefined && removedIds.has(from),
      };
    });
    const view = {
      scope: dryRunScope(resultText(dry)),
      ...(readable ? {} : { audit: 'unreadable: the public permissions in this scope could not be listed' }),
      publicPermissions: permissions.length,
      ...(typeof found.scannedFileCount === 'number' ? { scannedFiles: found.scannedFileCount } : {}),
      ...(typeof found.truncated === 'boolean' ? { truncated: found.truncated } : {}),
      permissions: permissions.slice(0, BULK_PREVIEW_MAX),
      ...(permissions.length > BULK_PREVIEW_MAX ? { notShown: permissions.length - BULK_PREVIEW_MAX } : {}),
      ...(inherited.length > 0 ? {
        inheritedNotRemoved: inherited.slice(0, BULK_PREVIEW_MAX),
        ...(inherited.length > BULK_PREVIEW_MAX ? { inheritedNotShown: inherited.length - BULK_PREVIEW_MAX } : {}),
        inheritedNote: 'These files are public through a folder or shared drive (inheritedFrom) and are NOT changed by this '
          + 'call; they stay public unless sourceRemovedToo is true. Remove the link where it is set to end it.',
      } : {}),
    };
    // A readable audit with nothing directly set: there is nothing to approve.
    if (readable && permissions.length === 0) {
      return rawTextResult(JSON.stringify({ ...view, removed: 0, note: 'No public permission in this scope is set directly on a file, so there is nothing to remove.' }));
    }
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'drive.bulk-remove-public',
      message: 'Review and confirm removing these public ("anyone with the link") permissions — everyone using the link on these files loses access:',
      confirmationLabel: 'Confirm that these public permissions should be removed now.',
      details: view,
      unsupportedNote: 'Ask the user to remove link sharing from Google Drive.',
      fallback: {
        args: { file, parent, depth, max, allDrives, account },
        tool: 'gog_drive_bulk_remove_public',
        account,
        confirmToken,
        // EVERY permission, not the capped preview: one that appears between
        // the phases is a changed payload.
        subject: () => ({ target: file ?? parent ?? 'root', payload: { scope: view.scope, permissions, inherited }, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose([...args, '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_drive_bulk_update_role', {
    description: 'Change the role of every matching Drive permission across a folder tree (or on one file): each '
      + 'permission whose role is `from` (optionally also of `type`, and/or for `target`) becomes `to`. Raising a role '
      + '(reader → writer) widens who can edit; lowering one cuts collaborators off. gog cannot list the matches without '
      + 'acting, so this runs a fresh dry-run of the same command and asks the MCP host to show the user a confirmation '
      + 'prompt with the change and its resolved scope; nothing changes unless they accept. To see the affected sharing '
      + 'first, use gog_drive_audit_sharing or gog_drive_audit_user.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      from: z.enum(['reader', 'commenter', 'writer']).describe('Current role to match'),
      to: z.enum(['reader', 'commenter', 'writer']).describe('New role (must differ from from)'),
      type: z.enum(['user', 'group', 'domain', 'anyone']).optional().describe('Only permissions of this type'),
      target: z.string().optional().describe('Only permissions for this email or domain'),
      file: z.string().optional().describe('Update one file ID instead of a folder tree'),
      parent: z.string().optional().describe('Folder ID to scan (default: root)'),
      depth: z.number().int().min(0).optional().describe('Max folder depth (0 = unlimited; default: 2)'),
      max: z.number().int().min(0).optional().describe('Max files/folders to scan (0 = unlimited; default: 500)'),
      allDrives: z.boolean().optional().describe('Include shared drives (default: true; false = My Drive only)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ from, to, type, target, file, parent, depth, max, allDrives, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['drive', 'bulk', 'update-role'];
    if (file) args.push(`--file=${file}`);
    if (parent) args.push(`--parent=${parent}`);
    if (depth !== undefined) args.push(`--depth=${depth}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (allDrives === false) args.push('--all-drives=false');
    args.push(`--from=${from}`, `--to=${to}`);
    if (type) args.push(`--type=${type}`);
    if (target) args.push(`--target=${target}`);
    // Fresh on every call (gog also validates the roles here, before anything is asked).
    const dry = await runOrDiagnose([...args, '--dry-run'], { account });
    if (dry.isError) return dry;
    const view = {
      change: `${from} → ${to}`,
      scope: dryRunScope(resultText(dry)),
      rewrites: `every permission in this scope whose role is ${from}`
        + (type ? ` and whose type is ${type}` : '')
        + (target ? ` and that is for ${target}` : '')
        + ` becomes ${to}`,
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'drive.bulk-update-role',
      message: 'Review and confirm this bulk permission change — it rewrites sharing on every matching file in the scope:',
      confirmationLabel: 'Confirm that these permission roles should be changed now.',
      details: view,
      unsupportedNote: 'Ask the user to change sharing from Google Drive.',
      fallback: {
        args: { from, to, type, target, file, parent, depth, max, allDrives, account },
        tool: 'gog_drive_bulk_update_role',
        account,
        confirmToken,
        subject: () => ({ target: file ?? parent ?? 'root', payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose([...args, '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_drive_changes_poll', {
    description: 'Return the Drive changes since the previous call, once (a single poll — never a long-running loop or '
      + 'a local hook). The cursor persists in a small state file on the gog server, so each call returns only what is '
      + 'new; the FIRST call for a state file only records the starting point and returns nothing. Without stateFile, '
      + 'a per-account, per-drive file under the server\'s first GOG_FILE_ROOTS directory is used. '
      + 'For a cursor you manage yourself, use gog_drive_changes_start_token + gog_drive_changes_list.',
    // Writes the state file on the gog host (bookkeeping only; nothing on Google changes).
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      stateFile: z.string().optional().describe('JSON file on the gog server that stores the Drive page token. Must be inside GOG_FILE_ROOTS (default ~/gogcli-mcp-files). Default: <first root>/state/drive-changes-<drive|my>-<account>.json'),
      drive: z.string().optional().describe('Shared drive ID for a shared-drive change log (default: My Drive). Must match the drive the state file was created for.'),
      filterFile: z.string().optional().describe('Only return changes to this Drive FILE ID (an ID, not a path)'),
      max: z.number().int().positive().optional().describe('Max changes per API page (default: 100)'),
      includeRemoved: z.boolean().optional().describe('Include removed changes (default: true)'),
      account: accountParam,
    }),
  }, async ({ stateFile, drive, filterFile, max, includeRemoved, account }) => {
    const statePath = stateFile !== undefined
      ? confinePath(stateFile, 'stateFile')
      : defaultStateFile(`drive-changes-${stateSlug(drive ?? 'my')}`, account);
    // One iteration, always: --interval/--on-change/--max-iterations=0 would
    // turn a tool call into a daemon running local shell hooks.
    const args: GogArg[] = ['drive', 'changes', 'poll', `--state-file=${statePath}`, '--max-iterations=1'];
    if (drive) args.push(`--drive=${drive}`);
    if (filterFile) args.push(`--filter-file=${filterFile}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (includeRemoved === false) args.push('--include-removed=false');
    const result = await runOrDiagnose(args, { account });
    if (result.isError || resultText(result).trim() !== '') return result;
    // gog prints nothing for an empty batch.
    return rawTextResult(JSON.stringify({
      changes: [],
      stateFile: statePath,
      note: 'No new changes since the previous poll (or this was the first poll, which only records the starting point).',
    }));
  });

  server.registerTool('gog_drive_changes_watch', {
    description: 'Register a webhook channel: Google will POST a notification to webhookUrl whenever anything in the '
      + 'account\'s Drive (or the named shared drive) changes, from the given page token on, until the channel expires or '
      + 'is stopped with gog_drive_changes_stop (pass the channel id and resourceId this returns). The URL is a third party '
      + 'learning when the account\'s files change, so this asks the MCP host to show the user a confirmation prompt with '
      + 'the URL first; nothing is registered unless they accept. Get a token from gog_drive_changes_start_token.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      token: z.string().describe('Start page token or next page token to watch from'),
      webhookUrl: z.string().regex(/^https:\/\/[^/\s]/i, 'webhookUrl must be an absolute HTTPS URL').describe('Absolute HTTPS URL that receives the change notifications'),
      channelId: z.string().optional().describe('Webhook channel ID (default: generated)'),
      channelToken: z.string().optional().describe('Opaque token Google echoes in every notification, so the receiver can verify it'),
      drive: z.string().optional().describe('Shared drive ID for a shared-drive change log (default: My Drive)'),
      expirationMs: z.number().int().positive().optional().describe('When the channel should expire, as Unix epoch milliseconds (default: Google\'s)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ token, webhookUrl, channelId, channelToken, drive, expirationMs, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['drive', 'changes', 'watch', `--token=${token}`, `--webhook-url=${webhookUrl}`];
    if (channelId) args.push(`--channel-id=${channelId}`);
    if (channelToken) args.push(`--channel-token=${channelToken}`);
    if (drive) args.push(`--drive=${drive}`);
    if (expirationMs !== undefined) args.push(`--expiration-ms=${expirationMs}`);
    const view = {
      webhookUrl,
      token,
      drive: drive ?? 'My Drive',
      ...(channelId ? { channelId } : {}),
      ...(channelToken ? { channelToken: 'provided' } : {}),
      ...(expirationMs !== undefined ? { expiresAt: new Date(expirationMs).toISOString() } : {}),
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'drive.changes-watch',
      message: 'Review and confirm sending this account\'s Drive change notifications to this URL:',
      confirmationLabel: 'Confirm that Drive should notify this URL of changes.',
      details: view,
      unsupportedNote: 'Ask the user to set up the webhook outside this server.',
      fallback: {
        args: { token, webhookUrl, channelId, channelToken, drive, expirationMs, account },
        tool: 'gog_drive_changes_watch',
        account,
        confirmToken,
        // channelToken's VALUE is bound through `args` (both rails bind the
        // arguments), so the preview need only say one was provided.
        subject: () => ({ target: webhookUrl, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_drive_changes_stop', {
    description: 'Stop a Drive changes webhook channel (from gog_drive_changes_watch), so Google stops notifying its URL.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      channelId: z.string().describe('Webhook channel ID'),
      resourceId: z.string().describe('Webhook resource ID returned by gog_drive_changes_watch'),
      account: accountParam,
    }),
  }, async ({ channelId, resourceId, account }) => {
    return runOrDiagnose(['drive', 'changes', 'stop', pos(channelId), pos(resourceId)], { account });
  });
}
