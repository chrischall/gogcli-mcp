import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { basename, join } from 'node:path';
import {
  runOrDiagnose,
  paginationParams,
  pushPaginationFlags,
  pos,
  confinePath,
  fileRoots,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
  resultText,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Keep is Workspace-only and works only through a service account with
// domain-wide delegation, stored out of band by `gog auth keep --key <sa.json>
// <email>`. gog looks that key up by --account and impersonates the account
// itself (internal/cmd/keep.go getKeepService), so `account` IS the user acted
// as. gog's --service-account takes a key file path and is deliberately not
// exposed; --impersonate is read only together with --service-account, so it
// would be a silent no-op here and is not exposed either.
const keepAccountParam = z.string().optional()
  .describe('Workspace user to act as (default: GOG_ACCOUNT). A service-account key must be stored for this email with `gog auth keep`.');

const PREVIEW_CHARS = 200;

interface KeepNote {
  name?: unknown;
  title?: unknown;
  updateTime?: unknown;
  body?: {
    text?: { text?: unknown };
    list?: { listItems?: Array<{ text?: { text?: unknown }; checked?: unknown }> };
  };
}

export interface NoteSnapshot {
  name: string;
  title?: string;
  body?: string;
  revision?: string;
}

/**
 * What a person needs to recognise a note before it is deleted for good:
 * its name, title and the start of its body (a checklist rendered as
 * `[x] item` lines). `updateTime` is the note's revision — Keep returns no
 * etag — so an edit between the token fallback's phases is DRAFT_CHANGED.
 */
export function noteSnapshot(text: string, noteId: string): NoteSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { name: noteId };
  }
  const outer = (parsed ?? {}) as { note?: KeepNote } & KeepNote;
  const note: KeepNote = outer.note ?? outer;
  const snap: NoteSnapshot = { name: typeof note.name === 'string' ? note.name : noteId };
  if (typeof note.title === 'string') snap.title = note.title;
  const bodyText = note.body?.text?.text;
  const items = note.body?.list?.listItems;
  let body: string | undefined;
  if (typeof bodyText === 'string') body = bodyText;
  else if (Array.isArray(items)) {
    body = items.map((i) => `[${i.checked === true ? 'x' : ' '}] ${typeof i.text?.text === 'string' ? i.text.text : ''}`).join('\n');
  }
  if (body !== undefined) snap.body = body.length > PREVIEW_CHARS ? `${body.slice(0, PREVIEW_CHARS)}…` : body;
  if (typeof note.updateTime === 'string') snap.revision = note.updateTime;
  return snap;
}

/**
 * gog's `--item` is a kong `[]string` with the default ',' separator, so an
 * unescaped comma splits one checklist entry into several. kong's
 * SplitEscaped turns `\,` into a literal comma and keeps every other
 * backslash as written, so escaping each comma is exact, with one hole: a
 * literal backslash directly before a comma has no spelling kong decodes back
 * to `\,`, so that entry is refused rather than silently changed.
 */
function escapeKongListItem(item: string, position: number): string {
  if (item.trim() === '') throw new Error(`Checklist item ${position} is blank.`);
  if (item.includes('\\,')) {
    throw new Error(`Checklist item ${position} has a backslash immediately before a comma, which gog cannot `
      + 'receive intact (its list parser treats "\\," as an escaped comma). Rephrase that item.');
  }
  return item.replaceAll(',', '\\,');
}

export function registerExtraKeepTools(server: McpServer): void {
  server.registerTool('gog_keep_list', {
    description: 'List Google Keep notes (Workspace accounts only, via a service account with domain-wide delegation). '
      + 'gog returns 100 per page by default.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      ...paginationParams,
      filter: z.string().optional().describe('Keep API filter expression, e.g. create_time > "2024-01-01T00:00:00Z" or trashed = true'),
      account: keepAccountParam,
    }),
  }, async ({ max, pageToken, page, all, filter, account }) => {
    const args: GogArg[] = ['keep', 'list'];
    pushPaginationFlags(args, { max, pageToken, page, all });
    if (filter) args.push(`--filter=${filter}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_keep_get', {
    description: 'Get one Google Keep note: title, body or checklist items, timestamps and attachment names.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      noteId: z.string().describe('Note ID or name (e.g. abc123 or notes/abc123)'),
      account: keepAccountParam,
    }),
  }, async ({ noteId, account }) => {
    return runOrDiagnose(['keep', 'get', pos(noteId)], { account });
  });

  server.registerTool('gog_keep_search', {
    description: 'Search Google Keep notes for text in the title or body. The match is case-insensitive and runs '
      + 'client-side over every note gog fetches (the Keep API has no text search).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      query: z.string().describe('Text to find in note titles and bodies'),
      max: z.number().int().optional().describe('Notes fetched per page before filtering (gog default: 500)'),
      account: keepAccountParam,
    }),
  }, async ({ query, max, account }) => {
    const args: GogArg[] = ['keep', 'search'];
    if (max !== undefined) args.push(`--max=${max}`);
    args.push(pos(query));
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_keep_create', {
    description: 'Create a Google Keep note: either a text note (text) or a checklist (items), not both.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      title: z.string().optional().describe('Note title'),
      text: z.string().optional().describe('Note body text (a text note; not with items)'),
      items: z.array(z.string()).optional().describe('Checklist entries, one per item (a checklist note; not with text). '
        + 'Commas inside an entry are kept; a backslash directly before a comma is not supported.'),
      account: keepAccountParam,
    }),
  }, async ({ title, text, items, account }) => {
    if (text !== undefined && items !== undefined) {
      throw new Error('text and items are mutually exclusive — a Keep note is either a text note or a checklist.');
    }
    if ((text === undefined || text.trim() === '') && (items === undefined || items.length === 0)) {
      throw new Error('Pass text (a text note) or items (a checklist with at least one entry).');
    }
    const args: GogArg[] = ['keep', 'create'];
    if (title) args.push(`--title=${title}`);
    if (text !== undefined) args.push(`--text=${text}`);
    (items ?? []).forEach((item, i) => args.push(`--item=${escapeKongListItem(item, i + 1)}`));
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_keep_delete', {
    description: 'Permanently delete a Google Keep note (it does not go to the trash). Reads the note and asks the MCP '
      + 'host to show the user a confirmation prompt with its title and the start of its body; nothing is deleted '
      + 'unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      noteId: z.string().describe('Note ID or name (e.g. abc123 or notes/abc123)'),
      account: keepAccountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ noteId, account, confirmToken }, ctx) => {
    const got = await runOrDiagnose(['keep', 'get', pos(noteId)], { account });
    if (got.isError) return got;
    const { revision, ...note } = noteSnapshot(resultText(got), noteId);
    const view = { note, deletes: 'permanently deletes the note' };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'keep.delete',
      message: 'Review and confirm PERMANENTLY deleting this Keep note:',
      confirmationLabel: 'Confirm that this note should be deleted now.',
      details: view,
      unsupportedNote: 'Ask the user to delete the note in Google Keep themselves.',
      fallback: {
        args: { noteId, account },
        tool: 'gog_keep_delete',
        account,
        confirmToken,
        subject: () => ({ target: note.name, revision, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    // gog gates this op (keep.go dryRunAndConfirmDestructive); the runner's --no-input refuses without --force.
    return runOrDiagnose(['keep', 'delete', pos(noteId), '--force'], { account });
  });

  server.registerTool('gog_keep_attachment', {
    description: 'Download a Google Keep note attachment to a file on the gog host and return its path and size. '
      + 'Attachment names come from gog_keep_get (notes/<noteId>/attachments/<attachmentId>). An existing file at '
      + 'the output path is overwritten.',
    // gog writes through createUserOutputFile, which opens with Overwrite: true
    // (internal/cmd/output_file_helpers.go), so an existing file at `out` is
    // replaced: a local write that can destroy data, hence destructiveHint true.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      attachmentName: z.string().describe('Attachment name, e.g. notes/abc123/attachments/xyz789'),
      out: z.string().optional().describe('Output file path, inside the allowed file roots (default: the first file root, named after the attachment ID)'),
      mimeType: z.string().optional().describe('MIME type to download the attachment as, e.g. image/jpeg (gog default: application/octet-stream)'),
      account: keepAccountParam,
    }),
  }, async ({ attachmentName, out, mimeType, account }) => {
    if (out === '-') throw new Error('out "-" (stdout) is not supported: the bytes would land in the JSON response. Pass a file path.');
    const target = confinePath(out ?? join(fileRoots()[0]!, basename(attachmentName)), 'out');
    const args: GogArg[] = ['keep', 'attachment', `--out=${target}`];
    if (mimeType) args.push(`--mime-type=${mimeType}`);
    args.push(pos(attachmentName));
    return runOrDiagnose(args, { account });
  });
}
