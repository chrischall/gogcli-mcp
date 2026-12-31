import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { rawTextResult, readEnvVar } from '@chrischall/mcp-utils';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  paginationParams,
  pushPaginationFlags,
  payloadArg,
  pos,
  confinePath,
  fileRoots,
  assertOneFileSource,
  confineUploadPath,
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
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Many documents or tabs, one API round trip each: the runner's 30 s default is too short.
const DOCS_BULK_TIMEOUT_MS = 300_000;

const URL_ALTERNATIVE = 'or pass a public HTTPS image `url`';
const IMAGE_BLOB_NOTE = ' On a hosted deployment, where no path on your machine exists, upload the image with gog_upload_slots and pass blobKeys instead of file.';

/** A filesystem-safe component of a default poll-state filename. */
export function stateSlug(value: string): string {
  return value.replace(/[^A-Za-z0-9._@-]/g, '_');
}

/**
 * The Doc ID gog will act on: a docs.google.com / drive.google.com URL is
 * reduced to its ID the way gog's normalizeGoogleID does, so the same doc
 * passed as a URL and as an ID shares one default poll-state file.
 */
export function googleDocId(input: string): string {
  const s = input.trim();
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return s;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'docs.google.com' && host !== 'drive.google.com') return s;
  const queryId = host === 'drive.google.com' ? u.searchParams.get('id') : null;
  if (queryId) return queryId;
  const parts = u.pathname.replace(/^\/+|\/+$/g, '').split('/');
  for (let i = 0; i + 1 < parts.length; i++) {
    if (parts[i] === 'd' && parts[i + 1] !== '') return parts[i + 1]!;
  }
  return s;
}

/** A Doc's title from `gog docs info`, for a comment's prompt. Unreadable output names nothing. */
export function docTitle(raw: string): string | undefined {
  try {
    const parsed = JSON.parse(raw) as { title?: unknown; document?: { title?: unknown } } | null;
    const title = parsed?.document?.title ?? parsed?.title;
    return typeof title === 'string' ? title : undefined;
  } catch {
    return undefined;
  }
}

export function registerExtraDocsTools(server: McpServer): void {
  server.registerTool('gog_docs_copy', {
    description: 'Copy a Google Doc to a new document with the given title.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      title: z.string().describe('Title for the new copy'),
      parent: z.string().optional().describe('Parent folder ID to place the copy in'),
      account: accountParam,
    }),
  }, async ({ docId, title, parent, account }) => {
    const args: GogArg[] = ['docs', 'copy', pos(docId), pos(title)];
    if (parent) args.push(`--parent=${parent}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_delete', {
    description: 'Delete content within a Google Doc by character index range. To remove the entire document (move to Drive trash), use gog_docs_trash.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      start: z.number().optional().describe('Start index (character position, 1-based). Required unless `at` is set.'),
      end: z.number().optional().describe('End index (character position, exclusive). Required unless `at` is set.'),
      at: z.string().optional().describe('Anchor by literal text and delete that matched range, instead of supplying start/end indices.'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tabId: z.string().optional().describe('Tab ID to delete content from (for multi-tab docs)'),
      segment: z.string().optional().describe('Target an exact header, footer, or footnote segment ID (header/footer IDs come from gog_docs_header_list / gog_docs_footer_list; footnote segment IDs appear in gog_docs_read json mode) instead of the document body.'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, start, end, at, occurrence, matchCase, tabId, segment, batch, account }) => {
    const args: GogArg[] = ['docs', 'delete'];
    if (start !== undefined) args.push(`--start=${start}`);
    if (end !== undefined) args.push(`--end=${end}`);
    args.push(pos(docId));
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tabId) args.push(`--tab=${tabId}`);
    if (segment) args.push(`--segment=${segment}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_trash', {
    description: 'Move an entire Google Doc to Drive trash. Convenience wrapper around `gog drive delete` so docs-only users can clean up without installing gogcli-mcp-drive. The doc remains recoverable from Drive trash for ~30 days.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID to move to trash'),
      account: accountParam,
    }),
  }, async ({ docId, account }) => {
    return runOrDiagnose(['drive', 'delete', pos(docId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_docs_edit', {
    description: 'Edit a Google Doc by finding and replacing text (stream-edit style).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      find: z.string().describe('Text to find'),
      replace: z.string().describe('Replacement text'),
      matchCase: z.boolean().optional().describe('Case-sensitive matching'),
      account: accountParam,
    }),
  }, async ({ docId, find, replace, matchCase, account }) => {
    const args: GogArg[] = ['docs', 'edit', pos(docId), pos(find), pos(replace)];
    if (matchCase) args.push('--match-case');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_read', {
    description: 'Read the content of a Google Doc. Default: plain text body. Use format="json" for the raw Google Docs API response (lossless, includes character indices needed for index-based gog_docs_insert / gog_docs_delete calls). For markdown output, use gog_docs_export with format="md" — it writes to a file. Use gog_docs_structure to see paragraph-by-paragraph layout with indices.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      format: z.enum(['text', 'json']).optional().describe('Output format (default: text)'),
      tab: z.string().optional().describe('Target tab title or ID. In json mode, returns that one tab in the legacy top-level Document shape.'),
      allTabs: z.boolean().optional().describe('Show all tabs. In json mode, returns the canonical Document response with all tab content populated.'),
      maxBytes: z.number().optional().describe('Max bytes to read in text mode (0 = unlimited; default 2000000)'),
      suggestionsView: z.enum(['default', 'inline', 'without', 'accepted']).optional().describe('How json mode shows pending suggestions: inline, without them, or as if accepted (default: Google\'s choice for your access). Use inline for indexes and the revisionId to pass to gog_docs_suggestions_insert.'),
      chips: z.boolean().optional().describe('Render Google Docs smart chips (people, dates, rich links) inline in text mode; ignored in json mode'),
      account: accountParam,
    }),
  }, async ({ docId, format, tab, allTabs, maxBytes, suggestionsView, chips, account }) => {
    if (suggestionsView && format !== 'json') throw new Error('suggestionsView requires format "json".');
    if (format === 'json') {
      const args: GogArg[] = ['docs', 'raw', pos(docId), '--pretty'];
      if (tab) args.push(`--tab=${tab}`);
      if (allTabs) args.push('--all-tabs');
      if (suggestionsView) args.push(`--suggestions-view=${suggestionsView}`);
      // Verbatim by contract: see the `lossless` note on runOrDiagnose.
      return runOrDiagnose(args, { account, lossless: true });
    }
    const args: GogArg[] = ['docs', 'cat', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    if (allTabs) args.push('--all-tabs');
    if (maxBytes !== undefined) args.push(`--max-bytes=${maxBytes}`);
    if (chips) args.push('--chips');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_format', {
    description: 'Apply text or paragraph formatting to a Google Doc. Use `match` to format a specific text occurrence, `matchAll` to format every occurrence, or omit both to format the whole doc. Boolean flags (bold/italic/etc.) set the attribute; negated flags (noBold/noItalic/etc.) clear it.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      match: z.string().optional().describe('Format only the first text match'),
      matchAll: z.boolean().optional().describe('Format all matches instead of only the first'),
      matchCase: z.boolean().optional().describe('Case-sensitive matching'),
      tab: z.string().optional().describe('Target tab title or ID'),
      fontFamily: z.string().optional().describe('Font family (e.g. Arial, Georgia)'),
      fontSize: z.number().optional().describe('Font size in points'),
      textColor: z.string().optional().describe('Text color as #RRGGBB or #RGB'),
      bgColor: z.string().optional().describe('Text background color as #RRGGBB or #RGB'),
      bold: z.boolean().optional().describe('Set bold'),
      noBold: z.boolean().optional().describe('Clear bold'),
      italic: z.boolean().optional().describe('Set italic'),
      noItalic: z.boolean().optional().describe('Clear italic'),
      underline: z.boolean().optional().describe('Set underline'),
      noUnderline: z.boolean().optional().describe('Clear underline'),
      strikethrough: z.boolean().optional().describe('Set strikethrough'),
      noStrikethrough: z.boolean().optional().describe('Clear strikethrough'),
      code: z.boolean().optional().describe('Apply code style (Courier New monospace + grey background)'),
      link: z.string().optional().describe('Set a hyperlink on the matched text. Accepts http://, https://, mailto:, #bookmarkId, or #heading-slug.'),
      noLink: z.boolean().optional().describe('Clear any hyperlink on the matched text'),
      alignment: z.enum(['left', 'center', 'right', 'justify', 'start', 'end', 'justified']).optional().describe('Paragraph alignment'),
      lineSpacing: z.number().optional().describe('Line spacing percentage (e.g. 100 for single, 150 for 1.5x, 200 for double)'),
      headingLevel: z.number().int().optional().describe('Set paragraph named style to HEADING_1..HEADING_6 (shortcut for namedStyle=HEADING_N)'),
      namedStyle: z.enum(['NORMAL_TEXT', 'TITLE', 'SUBTITLE', 'HEADING_1', 'HEADING_2', 'HEADING_3', 'HEADING_4', 'HEADING_5', 'HEADING_6']).optional().describe('Set paragraph named style explicitly'),
      bullets: z.boolean().optional().describe('Turn the matched paragraphs into a bulleted list with the default disc preset'),
      bulletPreset: z.string().optional().describe('Create a bulleted list with a specific Google Docs bullet glyph preset (e.g. BULLET_DISC_CIRCLE_SQUARE)'),
      ordered: z.boolean().optional().describe('Turn the matched paragraphs into a numbered list with the default decimal preset'),
      noBullets: z.boolean().optional().describe('Remove bullets or numbering from the matched paragraphs'),
      indentStart: z.number().optional().describe('Paragraph start indentation in points'),
      indentEnd: z.number().optional().describe('Paragraph end indentation in points'),
      indentFirstLine: z.number().optional().describe('Paragraph first-line indentation in points'),
      spaceAbove: z.number().optional().describe('Space above the paragraph in points'),
      spaceBelow: z.number().optional().describe('Space below the paragraph in points'),
      spacingMode: z.enum(['NEVER_COLLAPSE', 'COLLAPSE_LISTS']).optional().describe('Paragraph spacing collapse behavior: NEVER_COLLAPSE always keeps space-above/space-below; COLLAPSE_LISTS collapses spacing between list items'),
      keepLinesTogether: z.boolean().optional().describe('Keep all lines of the paragraph on one page/column (true) or clear that setting (false)'),
      keepWithNext: z.boolean().optional().describe('Keep the paragraph with the next paragraph (true) or clear that setting (false)'),
      segment: z.string().optional().describe('Target an exact header, footer, or footnote segment ID (header/footer IDs come from gog_docs_header_list / gog_docs_footer_list; footnote segment IDs appear in gog_docs_read json mode) instead of the document body.'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async (args) => {
    const a = args as {
      docId: string;
      match?: string;
      matchAll?: boolean;
      matchCase?: boolean;
      tab?: string;
      fontFamily?: string;
      fontSize?: number;
      textColor?: string;
      bgColor?: string;
      bold?: boolean; noBold?: boolean;
      italic?: boolean; noItalic?: boolean;
      underline?: boolean; noUnderline?: boolean;
      strikethrough?: boolean; noStrikethrough?: boolean;
      code?: boolean;
      link?: string; noLink?: boolean;
      alignment?: string;
      batch?: string;
      lineSpacing?: number;
      headingLevel?: number;
      namedStyle?: string;
      bullets?: boolean; bulletPreset?: string; ordered?: boolean; noBullets?: boolean;
      indentStart?: number; indentEnd?: number; indentFirstLine?: number;
      spaceAbove?: number; spaceBelow?: number; spacingMode?: string;
      keepLinesTogether?: boolean; keepWithNext?: boolean;
      segment?: string;
      account?: string;
    };
    const argv: GogArg[] = ['docs', 'format', pos(a.docId)];
    if (a.match) argv.push(`--match=${a.match}`);
    if (a.matchAll) argv.push('--match-all');
    if (a.matchCase) argv.push('--match-case');
    if (a.tab) argv.push(`--tab=${a.tab}`);
    if (a.fontFamily) argv.push(`--font-family=${a.fontFamily}`);
    if (a.fontSize !== undefined) argv.push(`--font-size=${a.fontSize}`);
    if (a.textColor) argv.push(`--text-color=${a.textColor}`);
    if (a.bgColor) argv.push(`--bg-color=${a.bgColor}`);
    if (a.bold) argv.push('--bold');
    if (a.noBold) argv.push('--no-bold');
    if (a.italic) argv.push('--italic');
    if (a.noItalic) argv.push('--no-italic');
    if (a.underline) argv.push('--underline');
    if (a.noUnderline) argv.push('--no-underline');
    if (a.strikethrough) argv.push('--strikethrough');
    if (a.noStrikethrough) argv.push('--no-strikethrough');
    if (a.code) argv.push('--code');
    if (a.link) argv.push(`--link=${a.link}`);
    if (a.noLink) argv.push('--no-link');
    if (a.alignment) argv.push(`--alignment=${a.alignment}`);
    if (a.lineSpacing !== undefined) argv.push(`--line-spacing=${a.lineSpacing}`);
    if (a.headingLevel !== undefined) argv.push(`--heading-level=${a.headingLevel}`);
    if (a.namedStyle) argv.push(`--named-style=${a.namedStyle}`);
    if (a.bullets) argv.push('--bullets');
    if (a.bulletPreset) argv.push(`--bullet-preset=${a.bulletPreset}`);
    if (a.ordered) argv.push('--ordered');
    if (a.noBullets) argv.push('--no-bullets');
    if (a.indentStart !== undefined) argv.push(`--indent-start=${a.indentStart}`);
    if (a.indentEnd !== undefined) argv.push(`--indent-end=${a.indentEnd}`);
    if (a.indentFirstLine !== undefined) argv.push(`--indent-first-line=${a.indentFirstLine}`);
    if (a.spaceAbove !== undefined) argv.push(`--space-above=${a.spaceAbove}`);
    if (a.spaceBelow !== undefined) argv.push(`--space-below=${a.spaceBelow}`);
    if (a.spacingMode) argv.push(`--spacing-mode=${a.spacingMode}`);
    if (a.keepLinesTogether !== undefined) argv.push(a.keepLinesTogether ? '--keep-lines-together' : '--no-keep-lines-together');
    if (a.keepWithNext !== undefined) argv.push(a.keepWithNext ? '--keep-with-next' : '--no-keep-with-next');
    if (a.segment) argv.push(`--segment=${a.segment}`);
    if (a.batch) argv.push(`--batch=${a.batch}`);
    return runOrDiagnose(argv, { account: a.account });
  });

  server.registerTool('gog_docs_suggestions_list', {
    description: 'List pending suggestions (suggested text insertions and deletions) in a Google Doc, with exact UTF-16 ranges and segment context. Read-only; does not accept or reject suggestions.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().optional().describe('Tab title or ID (omit for the first tab)'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'suggestions', 'list', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_suggestions_insert', {
    description: 'Propose inserting plain text into a Google Doc as a pending suggestion, which someone then accepts or rejects in '
      + 'Docs. The Doc itself does not change. Read the Doc first with gog_docs_read (format "json", suggestionsView "inline") '
      + 'for the index and revisionId; if the Doc has changed since, nothing is suggested. The owner and collaborators can be '
      + 'notified, so this asks the MCP host to show the user a confirmation prompt with the Doc and the text; nothing is '
      + 'suggested unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().min(1).describe('Plain text to suggest'),
      index: z.number().int().min(1).describe('UTF-16 offset in the tab body to insert at'),
      revision: z.string().min(1).describe('revisionId from the same read as the index'),
      tabId: z.string().optional().describe('Exact tab ID (default: the first tab)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ docId, text, index, revision, tabId, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['docs', 'suggestions', 'insert', pos(docId), pos(text), `--index=${index}`, `--revision=${revision}`];
    if (tabId) args.push(`--tab-id=${tabId}`);
    const got = await runOrDiagnose(['docs', 'info', pos(docId)], { account });
    if (got.isError) return got;
    const title = docTitle(resultText(got));
    const doc = { id: docId, ...(title !== undefined ? { title } : {}) };
    const at = { index, ...(tabId ? { tabId } : {}) };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'docs.suggestion-insert',
      message: 'Review and confirm this suggestion — the Doc\'s owner and collaborators will see it and can be notified:',
      confirmationLabel: 'Confirm that this suggestion should be posted now.',
      details: { doc, ...at, textPreview: bodyPreview(text) },
      unsupportedNote: 'Ask the user to suggest the edit from Google Docs.',
      fallback: {
        args: { docId, text, index, revision, tabId, account },
        tool: 'gog_docs_suggestions_insert',
        account,
        confirmToken,
        subject: () => {
          const view = { doc, ...at, text };
          return { target: docId, revision, payload: view, preview: view };
        },
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_fetch', {
    description: 'Save many Google Docs as JSON snapshots (plain text of every tab, title and revision), one <docId>.json per Doc, '
      + 'on the gog server\'s filesystem. A repeat call reuses the snapshots it already has and fetches only what is missing. '
      + 'Returns the file for each Doc and any errors, not the text: to read a Doc use gog_docs_read. On a hosted deployment '
      + 'you cannot read that filesystem.',
    // Writes files on the gog host: not read-only (audit SEC-4). It only creates or refreshes its own snapshots.
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docIds: z.array(z.string().min(1)).min(1).describe('Doc IDs or URLs'),
      outputDir: z.string().optional().describe('Snapshot directory, which must be private (mode 0700; created that way if missing) and inside the server\'s GOG_FILE_ROOTS directories. Default: doc-snapshots in the first of them.'),
      refresh: z.boolean().optional().describe('Fetch every Doc again. Without it an existing snapshot is reused even if the Doc has changed.'),
      account: accountParam,
    }),
  }, async ({ docIds, outputDir, refresh, account }) => {
    const dir = outputDir ?? join(fileRoots()[0]!, 'doc-snapshots');
    confinePath(dir, 'outputDir');
    const args: GogArg[] = ['docs', 'fetch', { kind: 'file', flag: 'ids-file', contents: `${docIds.join('\n')}\n` }, `--output-dir=${dir}`];
    if (refresh) args.push('--refresh');
    return runOrDiagnose(args, { account, timeout: DOCS_BULK_TIMEOUT_MS, includeStdoutOnError: true });
  });

  server.registerTool('gog_docs_sync', {
    description: 'Push local Markdown files into tabs of an existing Google Doc, one file per tab, as listed in a JSON manifest on the '
      + 'gog server\'s filesystem: {"tabs":[{"file":"intro.md","title":"Intro"},{"file":"api.md","tab":"t.abc123"}]}, with file '
      + 'paths relative to the manifest. Previews by default; set apply to replace the content of those tabs. Other tabs are '
      + 'never touched. A tab edited in Docs since the last sync is refused unless overwriteRemote is set. Local installs only.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID or URL'),
      manifest: z.string().describe('Path to the manifest JSON, inside the server\'s GOG_FILE_ROOTS directories'),
      state: z.string().optional().describe('File recording the last sync, also inside GOG_FILE_ROOTS (default: the manifest path plus .state.json)'),
      apply: z.boolean().optional().describe('Write the tabs (default: preview only)'),
      createTabs: z.boolean().optional().describe('Create tabs named by title that do not exist yet'),
      overwriteRemote: z.boolean().optional().describe('Replace tabs even if they were edited in Docs since the last sync; those edits are lost'),
      account: accountParam,
    }),
  }, async ({ docId, manifest, state, apply, createTabs, overwriteRemote, account }) => {
    confinePath(manifest, 'manifest');
    // The default is checked too: a symlink could sit where gog will write it.
    confinePath(state ?? `${manifest}.state.json`, 'state');
    const args: GogArg[] = ['docs', 'sync', pos(docId), `--manifest=${manifest}`];
    if (state) args.push(`--state=${state}`);
    if (apply) args.push('--apply');
    if (createTabs) args.push('--create-tabs');
    if (overwriteRemote) args.push('--overwrite-remote');
    return runOrDiagnose(args, { account, timeout: DOCS_BULK_TIMEOUT_MS });
  });

  server.registerTool('gog_docs_export', {
    description: 'Export a Google Doc as PDF, plain text, HTML, DOCX, or other format.',
    // Writes a file on the gog host and can overwrite one: not read-only (audit SEC-4).
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      format: z.string().optional().describe('Export format: pdf, txt, html, docx, rtf, odt, epub (default: pdf)'),
      out: z.string().optional().describe('Output file path'),
      overwrite: z.boolean().optional().describe('Overwrite the output file if it already exists (gog refuses otherwise)'),
      account: accountParam,
    }),
  }, async ({ docId, format, out, overwrite, account }) => {
    if (out) confinePath(out, 'out');
    const args: GogArg[] = ['docs', 'export', pos(docId)];
    if (format) args.push(`--format=${format}`);
    if (out) args.push(`--out=${out}`);
    if (overwrite) args.push('--overwrite');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert', {
    description: 'Insert text at a specific character index in a Google Doc. When `index` is omitted, gog defaults to 1 (the very beginning), NOT the end — sequential inserts without an explicit index produce reversed output. To append at the end of the doc, use gog_docs_append (which uses `gog docs write --append` and is the right tool for iterative document construction). To find a valid index for mid-document inserts, call gog_docs_structure or gog_docs_read first.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      content: z.string().optional().describe('Text content to insert'),
      index: z.number().optional().describe('Character index to insert at (1-based; default: 1 = start of doc). Prefer gog_docs_append when you want to add at the end.'),
      file: z.string().optional().describe('Path to a file whose content to insert'),
      at: z.string().optional().describe('Anchor by literal text and insert at the start of the matched range, instead of computing an index.'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tabId: z.string().optional().describe('Tab ID to insert into (for multi-tab docs)'),
      segment: z.string().optional().describe('Target an exact header, footer, or footnote segment ID (header/footer IDs come from gog_docs_header_list / gog_docs_footer_list; footnote segment IDs appear in gog_docs_read json mode) instead of the document body.'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, content, index, file, at, occurrence, matchCase, tabId, segment, batch, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'insert', pos(docId)];
    if (content) args.push(pos(content));
    if (index !== undefined) args.push(`--index=${index}`);
    if (file) args.push(`--file=${file}`);
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tabId) args.push(`--tab=${tabId}`);
    if (segment) args.push(`--segment=${segment}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_append', {
    description: 'Append text to the end of a Google Doc. This is the right tool for iterative document construction — multiple sequential calls produce content in the order they were called. Use gog_docs_insert only when you need to insert at a specific character position. Known markdown=true limitations (tracked upstream): (a) 3+ tables in one call reorders the trailing punctuation of the paragraph before the 3rd table — split into multiple calls with ≤2 tables each (openclaw/gogcli#607); (b) inline **bold** / *italic* / `code` inside table cells renders as literal characters — pre-format cell text separately or apply formatting after the append via gog_docs_format (openclaw/gogcli#608); (c) tables with an empty header row leak the last data row as literal pipe text — always supply a non-empty header (openclaw/gogcli#609).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().optional().describe('Text content to append'),
      file: z.string().optional().describe('Path to a text file to append, read on the gog server. gog also accepts "-" for stdin, but this server never writes to gog\'s stdin, so "-" would hang until the call times out.'),
      markdown: z.boolean().optional().describe('Convert markdown to Google Docs formatting (headings, bold, lists, etc.). See the tool description for known upstream limitations around tables.'),
      tab: z.string().optional().describe('Target tab title or ID (for multi-tab docs)'),
      account: accountParam,
    }),
  }, async ({ docId, text, file, markdown, tab, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'write', pos(docId), '--append'];
    if (text) args.push(`--text=${text}`);
    if (file) args.push(`--file=${file}`);
    if (markdown) args.push('--markdown');
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_list_tabs', {
    description: 'List all tabs in a Google Doc.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      account: accountParam,
    }),
  }, async ({ docId, account }) => {
    return runOrDiagnose(['docs', 'list-tabs', pos(docId)], { account });
  });

  server.registerTool('gog_docs_sed', {
    description: 'Stream-edit a Google Doc with sed-like regex expressions (s/find/replace/ syntax).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      expression: z.string().optional().describe('Single sed expression (e.g. "s/old/new/g")'),
      expressions: z.array(z.string()).optional().describe('Multiple sed expressions'),
      file: z.string().optional().describe('Path to a sed script file'),
      tab: z.string().optional().describe('Tab name to edit'),
      account: accountParam,
    }),
  }, async ({ docId, expression, expressions, file, tab, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'sed', pos(docId)];
    if (expression) args.push(pos(expression));
    if (expressions) {
      for (const expr of expressions) {
        args.push(`--expressions=${expr}`);
      }
    }
    if (file) args.push(`--file=${file}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_update', {
    description: 'Update a Google Doc — insert or replace text at a specific position.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().optional().describe('Text content to write'),
      file: z.string().optional().describe('Path to a file whose content to use'),
      index: z.number().optional().describe('Character index to insert at'),
      replaceRange: z.string().optional().describe('Replace a UTF-16 Docs API range START:END (e.g. "25:40") instead of inserting at index. The replacement text/file content overwrites the range.'),
      markdown: z.boolean().optional().describe('Convert markdown in the text/file to Google Docs formatting (headings, bold, lists, etc.) instead of inserting it literally.'),
      at: z.string().optional().describe('Anchor by literal text and replace that matched range, instead of supplying an index or replaceRange.'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tabId: z.string().optional().describe('Tab ID for multi-tab docs'),
      segment: z.string().optional().describe('Target an exact header, footer, or footnote segment ID (header/footer IDs come from gog_docs_header_list / gog_docs_footer_list; footnote segment IDs appear in gog_docs_read json mode) instead of the document body.'),
      pageless: z.boolean().optional().describe('Set document to pageless format'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, text, file, index, replaceRange, markdown, at, occurrence, matchCase, tabId, segment, pageless, batch, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'update', pos(docId)];
    if (text) args.push(`--text=${text}`);
    if (file) args.push(`--file=${file}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (replaceRange) args.push(`--replace-range=${replaceRange}`);
    if (markdown) args.push('--markdown');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tabId) args.push(`--tab=${tabId}`);
    if (segment) args.push(`--segment=${segment}`);
    if (pageless) args.push('--pageless');
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  // Comment-thread tools
  server.registerTool('gog_docs_comments_list', {
    description:
      'List comments on a Google Doc. Returns open comments by default; set includeResolved=true to include resolved comments. ' +
      'Set locate=true (or pass tab) to attach each comment\'s tab and Docs index ranges as location.matches[] plus location.orphaned — ' +
      'that costs one extra document fetch, but only one for the whole listing, where gog_docs_comments_locate costs one per comment. ' +
      'Either flag additionally requires the Docs scope; the plain listing needs only Drive. ' +
      'matches[] always spans every tab, so a quote appearing in two tabs is visible as an ambiguity rather than silently resolved. ' +
      'tab keeps only comments with a match in that tab, which drops orphaned comments and comments that quote nothing.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      includeResolved: z.boolean().optional().describe('Include resolved comments (default: false, open only)'),
      since: z.string().optional().describe('Only return comments modified at or after this RFC3339 timestamp (e.g. 2026-06-01T00:00:00Z)'),
      locate: z.boolean().optional().describe('Attach each comment\'s tab and Docs index ranges (location.matches[] + location.orphaned) using one extra document fetch shared across the whole listing'),
      tab: z.string().optional().describe('Only return comments whose quoted text resolves inside this tab (title or ID). Implies locate, and drops orphaned and unquoted comments.'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ docId, includeResolved, since, locate, tab, max, page, all, account }) => {
    const args: GogArg[] = ['docs', 'comments', 'list', pos(docId)];
    if (includeResolved) args.push('--include-resolved');
    if (since) args.push(`--since=${since}`);
    if (locate) args.push('--locate');
    if (tab) args.push(`--tab=${tab}`);
    pushPaginationFlags(args, { max, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_comments_get', {
    description: 'Get a single comment by ID, including its replies.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      commentId: z.string().describe('Comment ID'),
      account: accountParam,
    }),
  }, async ({ docId, commentId, account }) => {
    return runOrDiagnose(['docs', 'comments', 'get', pos(docId), pos(commentId)], { account });
  });

  server.registerTool('gog_docs_comments_add', {
    description:
      'Add a comment to a Google Doc. Use at (literal text) or range to anchor it to a passage, which needs edit access and '
      + 'highlights the passage in Docs; an anchored comment can also be assigned to someone. '
      + 'The Doc\'s owner and everyone the text +mentions are notified, so this reads the Doc and asks the MCP host to show '
      + 'the user a confirmation prompt with the Doc, the text, the anchor, the assignee and who is mentioned first; nothing is posted unless they '
      + 'accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      content: z.string().describe('Comment text'),
      quoted: z.string().optional().describe('Quoted text to store with the comment. It does not anchor the comment; use at or range for that. Not with at or range.'),
      at: z.string().min(1).optional().describe('Anchor to this literal text in the document body'),
      range: z.string().optional().describe('Anchor to START:END instead of at (UTF-16 indexes, end exclusive, e.g. "25:40")'),
      occurrence: z.number().int().min(1).optional().describe('Use the Nth `at` match (1-based; needed when it matches more than once)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Tab title or ID for at or range (default: the first tab)'),
      assignee: z.string().optional().describe('Email address to assign the comment to, which may notify them (needs at or range)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ docId, content, quoted, at, range, occurrence, matchCase, tab, assignee, account, confirmToken }, ctx) => {
    if (at !== undefined && range !== undefined) throw new Error('Pass at or range, not both.');
    const anchored = at !== undefined || range !== undefined;
    if (anchored && quoted) throw new Error('quoted cannot be combined with at or range.');
    if (!anchored && (tab || assignee)) throw new Error('tab and assignee require at or range.');
    if (at === undefined && (occurrence !== undefined || matchCase)) throw new Error('occurrence and matchCase require at.');
    const args: GogArg[] = ['docs', 'comments', 'add', pos(docId), pos(content)];
    if (quoted) args.push(`--quoted=${quoted}`);
    if (at !== undefined) args.push(`--at=${at}`);
    if (range !== undefined) args.push(`--range=${range}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    if (assignee) args.push(`--assignee=${assignee}`);
    const anchor = anchored ? { anchor: { at, range, occurrence, matchCase, tab } } : {};
    const assigned = assignee ? { assignee } : {};
    const got = await runOrDiagnose(['docs', 'info', pos(docId)], { account });
    if (got.isError) return got;
    const title = docTitle(resultText(got));
    const doc = { id: docId, ...(title !== undefined ? { title } : {}) };
    const mentions = commentMentions(content);
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'docs.comment-add',
      message: 'Review and confirm this comment — the Doc\'s owner and anyone mentioned are notified:',
      confirmationLabel: 'Confirm that this comment should be posted now.',
      details: { doc, textPreview: bodyPreview(content), quoted, ...anchor, ...assigned, mentions },
      unsupportedNote: 'Ask the user to comment from Google Docs.',
      fallback: {
        args: { docId, content, quoted, at, range, occurrence, matchCase, tab, assignee, account },
        tool: 'gog_docs_comments_add',
        account,
        confirmToken,
        subject: () => {
          const view = { doc, text: content, quoted, ...anchor, ...assigned, mentions };
          return { target: docId, payload: view, preview: view };
        },
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_comments_reply', {
    description: 'Reply to an existing comment on a Google Doc. Everyone on the thread and anyone the reply +mentions is '
      + 'notified, so this reads the Doc and the comment and asks the MCP host to show the user a confirmation prompt '
      + 'with both and the reply first; nothing is posted unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      commentId: z.string().describe('Comment ID to reply to'),
      content: z.string().describe('Reply text'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ docId, commentId, content, account, confirmToken }, ctx) => {
    const got = await runOrDiagnose(['docs', 'info', pos(docId)], { account });
    if (got.isError) return got;
    const thread = await runOrDiagnose(['docs', 'comments', 'get', pos(docId), pos(commentId)], { account });
    if (thread.isError) return thread;
    const title = docTitle(resultText(got));
    const doc = { id: docId, ...(title !== undefined ? { title } : {}) };
    const replyingTo = commentSnapshot(resultText(thread));
    const mentions = commentMentions(content);
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'docs.comment-reply',
      message: 'Review and confirm this reply — everyone on the thread and anyone mentioned is notified:',
      confirmationLabel: 'Confirm that this reply should be posted now.',
      details: { doc, replyingTo, textPreview: bodyPreview(content), mentions },
      unsupportedNote: 'Ask the user to reply from Google Docs.',
      fallback: {
        args: { docId, commentId, content, account },
        tool: 'gog_docs_comments_reply',
        account,
        confirmToken,
        subject: () => {
          const view = { doc, replyingTo, text: content, mentions };
          return { target: `${docId}/${commentId}`, payload: view, preview: view };
        },
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['docs', 'comments', 'reply', pos(docId), pos(commentId), pos(content)], { account });
  });

  server.registerTool('gog_docs_comments_resolve', {
    description: 'Resolve a comment (mark as done). Optionally include a closing message.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      commentId: z.string().describe('Comment ID to resolve'),
      message: z.string().optional().describe('Optional message to include when resolving'),
      account: accountParam,
    }),
  }, async ({ docId, commentId, message, account }) => {
    const args: GogArg[] = ['docs', 'comments', 'resolve', pos(docId), pos(commentId)];
    if (message) args.push(`--message=${message}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_comments_delete', {
    description: 'Delete a comment from a Google Doc. This action is permanent.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      commentId: z.string().describe('Comment ID to delete'),
      account: accountParam,
    }),
  }, async ({ docId, commentId, account }) => {
    // --force: gog refuses this delete under the runner's --no-input without it.
    return runOrDiagnose(['docs', 'comments', 'delete', pos(docId), pos(commentId), '--force'], { account });
  });

  server.registerTool('gog_docs_comments_reopen', {
    description: 'Reopen a previously resolved comment (flip resolved → open).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      commentId: z.string().describe('Comment ID to reopen'),
      account: accountParam,
    }),
  }, async ({ docId, commentId, account }) => {
    return runOrDiagnose(['docs', 'comments', 'reopen', pos(docId), pos(commentId)], { account });
  });

  server.registerTool('gog_docs_comments_locate', {
    description: 'Locate a comment\'s anchor in a Google Doc — resolves the comment\'s quoted text to its current Docs API index range, or reports the comment as orphaned if the quote can no longer be found (e.g. the anchored text was edited away). Read-only; useful before an index-based edit near a comment.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      commentId: z.string().describe('Comment ID to locate'),
      matchCase: z.boolean().optional().describe('Case-sensitive matching of the comment quote'),
      normalizeWhitespace: z.boolean().optional().describe('Collapse whitespace while matching the comment quote'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, commentId, matchCase, normalizeWhitespace, tab, account }) => {
    const args: GogArg[] = ['docs', 'comments', 'locate', pos(docId), pos(commentId)];
    if (matchCase) args.push('--match-case');
    if (normalizeWhitespace) args.push('--normalize-whitespace');
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_comments_poll', {
    description: 'Return the comments added or modified on a Google Doc since the previous call, once (a single poll — '
      + 'never a long-running loop or a local hook). A watermark persists in a small state file on the gog server, so '
      + 'each call returns only what is new; the FIRST call for a state file only records the starting point and returns '
      + 'nothing. Without stateFile, a per-doc, per-account file under the server\'s first GOG_FILE_ROOTS directory is used '
      + '(a separate one when includeResolved is set: gog refuses a state file kept with the other setting). '
      + 'Each comment is one JSON line. For a one-off listing use gog_docs_comments_list with since.',
    // Writes the state file on the gog host (bookkeeping only; nothing on Google changes).
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL) or the Doc URL'),
      includeResolved: z.boolean().optional().describe('Include resolved comments (default: false). Must match the setting the state file was created with.'),
      max: z.number().int().positive().optional().describe('Max comments per API page (default: 100)'),
      stateFile: z.string().optional().describe('JSON file on the gog server that stores the comment watermark. Must be inside GOG_FILE_ROOTS (default ~/gogcli-mcp-files). Default: <first root>/state/docs-comments-<docId>[-resolved]-<account>.json'),
      account: accountParam,
    }),
  }, async ({ docId, includeResolved, max, stateFile, account }) => {
    const statePath = stateFile !== undefined
      ? confinePath(stateFile, 'stateFile')
      : join(fileRoots()[0]!, 'state',
        `docs-comments-${stateSlug(googleDocId(docId))}${includeResolved ? '-resolved' : ''}-${stateSlug(account ?? readEnvVar('GOG_ACCOUNT') ?? 'default')}.json`);
    // One iteration, always: --interval/--on-new/--max-iterations=0 would turn
    // a tool call into a daemon running local shell hooks.
    const args: GogArg[] = ['docs', 'comments', 'poll', `--state-file=${statePath}`, '--max-iterations=1'];
    if (includeResolved) args.push('--include-resolved');
    if (max !== undefined) args.push(`--max=${max}`);
    args.push(pos(docId));
    const result = await runOrDiagnose(args, { account });
    if (result.isError || resultText(result).trim() !== '') return result;
    // gog prints nothing when no comment is new.
    return rawTextResult(JSON.stringify({
      comments: [],
      stateFile: statePath,
      note: 'No new or modified comments since the previous poll (or this was the first poll, which only records the starting point).',
    }));
  });

  server.registerTool('gog_docs_find_range', {
    description: 'Map literal text in a Google Doc to its Docs API UTF-16 index range(s). Read-only helper for computing the start/end indices that index-based tools (gog_docs_delete, gog_docs_update --replace-range) need. Returns the first match by default; use occurrence to pick a specific one or all to return every match.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().describe('Literal text to locate'),
      occurrence: z.number().int().optional().describe('Return the Nth occurrence (1-based; default: first)'),
      matchCase: z.boolean().optional().describe('Case-sensitive matching'),
      normalizeWhitespace: z.boolean().optional().describe('Collapse whitespace while matching'),
      all: z.boolean().optional().describe('Return all matches instead of just one'),
      failEmpty: z.boolean().optional().describe('Treat no matches as an error instead of returning an empty result'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      segment: z.string().optional().describe('Target an exact header, footer, or footnote segment ID (header/footer IDs come from gog_docs_header_list / gog_docs_footer_list; footnote segment IDs appear in gog_docs_read json mode) instead of the document body.'),
      account: accountParam,
    }),
  }, async ({ docId, text, occurrence, matchCase, normalizeWhitespace, all, failEmpty, tab, segment, account }) => {
    const args: GogArg[] = ['docs', 'find-range', pos(docId), pos(text)];
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (normalizeWhitespace) args.push('--normalize-whitespace');
    if (all) args.push('--all');
    if (failEmpty) args.push('--fail-empty');
    if (tab) args.push(`--tab=${tab}`);
    if (segment) args.push(`--segment=${segment}`);
    return runOrDiagnose(args, { account });
  });

  // Persisted, revision-locked Docs request batches (gog 0.25): begin a batch,
  // run docs mutation tools with batch=<id> to compose requests locally, then
  // end to submit them atomically against the locked revision.
  server.registerTool('gog_batch_begin', {
    description: 'Open a persisted, revision-locked request batch for a Google Doc. Subsequent docs mutation tools called with batch=<batchId> append their requests locally instead of applying them; gog_batch_end submits everything atomically. Returns the batchId.',
    annotations: { destructiveHint: false, openWorldHint: false },
    inputSchema: z.object({
      docId: z.string().describe('Google Doc ID the batch is locked to'),
      name: z.string().optional().describe('Optional batch label'),
      account: accountParam,
    }),
  }, async ({ docId, name, account }) => {
    const args: GogArg[] = ['batch', 'begin', `--doc=${docId}`];
    if (name) args.push(`--name=${name}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_batch_end', {
    description: 'Submit a persisted batch: applies every composed request to the doc in one atomic batchUpdate against the locked revision. Atomic by default — set autoSplit to submit >500-request batches as ordered chunks (non-atomic), or continueOnError to retry individually after an atomic validation failure, retaining failures in the batch.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      batchId: z.string().describe('Batch ID (from gog_batch_begin)'),
      autoSplit: z.boolean().optional().describe('Submit batches over 500 requests as ordered chunks (non-atomic)'),
      continueOnError: z.boolean().optional().describe('After an atomic validation failure, submit requests individually and retain failures'),
      account: accountParam,
    }),
  }, async ({ batchId, autoSplit, continueOnError, account }) => {
    const args: GogArg[] = ['batch', 'end', pos(batchId)];
    if (autoSplit) args.push('--auto-split');
    if (continueOnError) args.push('--continue-on-error');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_batch_abort', {
    description: 'Discard a persisted batch and its composed requests without applying anything to the doc.',
    annotations: { destructiveHint: true, openWorldHint: false },
    inputSchema: z.object({
      batchId: z.string().describe('Batch ID to discard'),
      account: accountParam,
    }),
  }, async ({ batchId, account }) => {
    return runOrDiagnose(['batch', 'abort', pos(batchId)], { account });
  });

  server.registerTool('gog_batch_list', {
    description: 'List persisted Docs request batches (id, doc, label, request count, status).',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: z.object({
      account: accountParam,
    }),
  }, async ({ account }) => {
    return runOrDiagnose(['batch', 'list'], { account });
  });

  server.registerTool('gog_batch_show', {
    description: 'Show one persisted batch: its doc, locked revision, and the composed requests awaiting submission.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: z.object({
      batchId: z.string().describe('Batch ID'),
      account: accountParam,
    }),
  }, async ({ batchId, account }) => {
    return runOrDiagnose(['batch', 'show', pos(batchId)], { account });
  });

  server.registerTool('gog_batch_prune', {
    description: 'Delete stale persisted batches (not updated within olderThan).',
    annotations: { destructiveHint: true, openWorldHint: false },
    inputSchema: z.object({
      olderThan: z.string().optional().describe('Delete batches not updated within this duration (e.g. 72h, 7d)'),
      account: accountParam,
    }),
  }, async ({ olderThan, account }) => {
    const args: GogArg[] = ['batch', 'prune'];
    if (olderThan) args.push(`--older-than=${olderThan}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_column_width', {
    description: 'Set a fixed width (in points) for a table column, or reset columns to Docs-managed even distribution. Target the table by 1-based index in document order (negative counts from the end) and the column by 1-based number. Pass evenlyDistributed without col to reset every column in the table.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      col: z.number().int().optional().describe('1-based column number. Omit with evenlyDistributed to reset all columns.'),
      width: z.number().optional().describe('Fixed column width in points (minimum 5pt). Mutually exclusive with evenlyDistributed.'),
      evenlyDistributed: z.boolean().optional().describe('Reset the selected column (or all columns when col is omitted) to Docs-managed equal width.'),
      tableIndex: z.number().int().optional().describe('1-based table index in document order; negative counts from the end (default: 1)'),
      tab: z.string().optional().describe('Target tab title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, col, width, evenlyDistributed, tableIndex, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'table-column-width', pos(docId)];
    if (col !== undefined) args.push(`--col=${col}`);
    if (width !== undefined) args.push(`--width=${width}`);
    if (evenlyDistributed) args.push('--evenly-distributed');
    if (tableIndex !== undefined) args.push(`--table-index=${tableIndex}`);
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  // Shared describe for the --table selector used by the table-row/column/merge
  // tools (a richer addressing scheme than the older tableIndex param).
  const tableSelectorParam = z.string().optional().describe('Table selector: 1-based index (negative from the end), exact first-cell text, * for the only table, or text:VALUE for numeric/syntax-looking first-cell text (default: 1)');

  server.registerTool('gog_docs_table_row_insert', {
    description: 'Insert a row into a native Google Docs table, optionally populated from a JSON string array. Inserts before the 1-based position given by `at` (negative counts from the end; "end" appends — the default).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      table: tableSelectorParam,
      at: z.string().optional().describe('Insert before this 1-based row, a negative index from the end, or "end" to append (default: end)'),
      valuesJson: z.string().optional().describe('JSON string array with the new row\'s cell values, e.g. ["Name","Qty"]'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, table, at, valuesJson, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-row', 'insert', pos(docId)];
    if (table) args.push(`--table=${table}`);
    if (at) args.push(`--at=${at}`);
    if (valuesJson) args.push(`--values-json=${valuesJson}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_row_delete', {
    description: 'Delete a row from a native Google Docs table by 1-based row number (negative counts from the end). The row\'s cell content is lost.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      row: z.number().int().describe('1-based row number; negative indexes count from the end'),
      table: tableSelectorParam,
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, row, table, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-row', 'delete', pos(docId), `--row=${row}`];
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_column_insert', {
    description: 'Insert a column into a native Google Docs table. Inserts before the 1-based position given by `at` (negative counts from the end; "end" appends — the default).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      table: tableSelectorParam,
      at: z.string().optional().describe('Insert before this 1-based column, a negative index from the end, or "end" to append (default: end)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, table, at, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-column', 'insert', pos(docId)];
    if (at) args.push(`--at=${at}`);
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_column_delete', {
    description: 'Delete a column from a native Google Docs table by 1-based column number (negative counts from the end). The column\'s cell content is lost.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      col: z.number().int().describe('1-based column number; negative indexes count from the end'),
      table: tableSelectorParam,
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, col, table, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-column', 'delete', pos(docId), `--col=${col}`];
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_merge', {
    description: 'Merge a rectangular cell range in a native Google Docs table. Content of non-first cells in the range is absorbed/discarded by the merge — use gog_docs_table_unmerge to split back.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      range: z.string().describe('1-based cell range r1,c1:r2,c2 (e.g. "1,1:2,3")'),
      table: tableSelectorParam,
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, range, table, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-merge', pos(docId), `--range=${range}`];
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_unmerge', {
    description: 'Unmerge (split) the merged region containing a given cell in a native Google Docs table.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      cell: z.string().describe('1-based cell r,c inside the merged region (e.g. "1,1")'),
      table: tableSelectorParam,
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, cell, table, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-unmerge', pos(docId), `--cell=${cell}`];
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_named_range_create', {
    description: 'Create a named range — a durable, tab-aware anchor over a span of document text that survives subsequent edits (unlike raw indices). Anchor by literal text (`at`) or explicit UTF-16 start/end indices. Pair with gog_docs_named_range_replace for repeatable templated updates.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      name: z.string().describe('Unique named range name'),
      at: z.string().optional().describe('Create the range around this literal matched text, instead of start/end indices'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      start: z.number().int().optional().describe('Range start UTF-16 index (inclusive). Required with end unless `at` is set.'),
      end: z.number().int().optional().describe('Range end UTF-16 index (exclusive). Required with start unless `at` is set.'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, name, at, occurrence, matchCase, start, end, tab, account }) => {
    const args: GogArg[] = ['docs', 'named-range', 'create', pos(docId), `--name=${name}`];
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (start !== undefined) args.push(`--start=${start}`);
    if (end !== undefined) args.push(`--end=${end}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_named_range_list', {
    description: 'List named ranges in a Google Doc, optionally filtered by name.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      name: z.string().optional().describe('Only return ranges with this name'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, name, tab, account }) => {
    const args: GogArg[] = ['docs', 'named-range', 'list', pos(docId)];
    if (name) args.push(`--name=${name}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_named_range_delete', {
    description: 'Delete a named range (the anchor only — the underlying document text is untouched).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      nameOrId: z.string().describe('Named range name or ID'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, nameOrId, tab, account }) => {
    const args: GogArg[] = ['docs', 'named-range', 'delete', pos(docId), pos(nameOrId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_named_range_replace', {
    description: 'Replace the text inside a named range with new content (inline or from a file), keeping the anchor for future updates — the templated-update workhorse.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      nameOrId: z.string().describe('Named range name or ID'),
      text: z.string().optional().describe('Replacement text'),
      file: z.string().optional().describe('Path to a file with the replacement text'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, nameOrId, text, file, tab, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'named-range', 'replace', pos(docId), pos(nameOrId)];
    if (text !== undefined) args.push(`--text=${text}`);
    if (file) args.push(`--file=${file}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_tables_list', {
    description: 'Enumerate the native tables in a Google Doc (dimensions, position) — the index/first-cell-text it reports feeds the `table` selector on the table-row/column/merge tools.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().optional().describe('Tab title or ID (omit for default)'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'tables', 'list', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_images_list', {
    description: 'Enumerate inline/positioned images in a Google Doc.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().optional().describe('Tab title or ID (omit for default)'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'images', 'list', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_headings_list', {
    description: 'Enumerate headings in a Google Doc (a lightweight outline view), optionally filtered to one heading level.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      level: z.number().int().optional().describe('Only return this heading level (1-6)'),
      tab: z.string().optional().describe('Tab title or ID (omit for default)'),
      account: accountParam,
    }),
  }, async ({ docId, level, tab, account }) => {
    const args: GogArg[] = ['docs', 'headings', 'list', pos(docId)];
    if (level !== undefined) args.push(`--level=${level}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_paragraphs_list', {
    description: 'Enumerate paragraphs in a Google Doc with emptiness, text-run ranges, styles, and links — richer than gog_docs_structure when you need per-run detail. Optionally filter to one named style.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      style: z.string().optional().describe('Only return this named style (e.g. NORMAL_TEXT or HEADING_2)'),
      tab: z.string().optional().describe('Tab title or ID (omit for default)'),
      account: accountParam,
    }),
  }, async ({ docId, style, tab, account }) => {
    const args: GogArg[] = ['docs', 'paragraphs', 'list', pos(docId)];
    if (style) args.push(`--style=${style}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_page_break', {
    description: 'Insert a Google Docs page break via InsertPageBreakRequest — the only path for multi-page deliverables (markdown has no page-break construct). Specify `index` for a precise character position, or `atEnd` for end-of-doc.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      index: z.number().int().optional().describe('Character index to insert at (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Insert at end-of-doc/tab (mutually exclusive with index)'),
      at: z.string().optional().describe('Anchor by literal text and insert the page break at the start of the matched range, instead of an index.'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, index, atEnd, at, occurrence, matchCase, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-page-break', pos(docId)];
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_page_layout', {
    description: 'Toggle the page layout (pageless | pages) of an existing Google Doc. Sibling to the --pageless flag on docs create/write/update for docs that were already created (e.g. by Drive markdown conversion) without the desired layout.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      layout: z.enum(['pageless', 'pages']).optional().describe('Page layout (default: pageless)'),
      pageSize: z.enum(['A3', 'A4', 'A5', 'Letter', 'Legal', 'Tabloid']).optional().describe('Named page size preset (only applies in paged layout)'),
      pageWidth: z.string().optional().describe('Page width (points by default; supports pt, in, cm, mm — e.g. "8.5in")'),
      pageHeight: z.string().optional().describe('Page height (points by default; supports pt, in, cm, mm)'),
      marginTop: z.string().optional().describe('Top page margin (points by default; supports pt, in, cm, mm)'),
      marginBottom: z.string().optional().describe('Bottom page margin (points by default; supports pt, in, cm, mm)'),
      marginLeft: z.string().optional().describe('Left page margin (points by default; supports pt, in, cm, mm)'),
      marginRight: z.string().optional().describe('Right page margin (points by default; supports pt, in, cm, mm)'),
      account: accountParam,
    }),
  }, async ({ docId, layout, pageSize, pageWidth, pageHeight, marginTop, marginBottom, marginLeft, marginRight, account }) => {
    const args: GogArg[] = ['docs', 'page-layout', pos(docId)];
    if (layout) args.push(`--layout=${layout}`);
    if (pageSize) args.push(`--page-size=${pageSize}`);
    if (pageWidth) args.push(`--page-width=${pageWidth}`);
    if (pageHeight) args.push(`--page-height=${pageHeight}`);
    if (marginTop) args.push(`--margin-top=${marginTop}`);
    if (marginBottom) args.push(`--margin-bottom=${marginBottom}`);
    if (marginLeft) args.push(`--margin-left=${marginLeft}`);
    if (marginRight) args.push(`--margin-right=${marginRight}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_table', {
    description: 'Insert a native Google Docs table via InsertTableRequest, bypassing the markdown writer. Use this instead of writing a markdown table when you need precise dimensions or to avoid the markdown writer\'s table limitations. `valuesJson` is a JSON 2D string array whose dimensions must match rows x cols.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      rows: z.number().int().min(1).describe('Number of rows (>=1)'),
      cols: z.number().int().min(1).describe('Number of columns (>=1)'),
      index: z.number().int().optional().describe('Character index to insert at (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Insert at end-of-doc/tab (mutually exclusive with index)'),
      valuesJson: z.string().optional().describe('Cell values as a JSON 2D string array; dimensions must match rows x cols when supplied'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, rows, cols, index, atEnd, valuesJson, tab, account }) => {
    const args: GogArg[] = ['docs', 'insert-table', pos(docId), `--rows=${rows}`, `--cols=${cols}`];
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (valuesJson !== undefined) args.push(`--values-json=${valuesJson}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_cell_update', {
    description: 'Replace (or append to) the content of a single table cell, addressed by table / row / column — non-destructive to the rest of the table, unlike index-based edits that shift on every change. Provide content inline or read it from contentFile. Note: row/col/tableIndex are 1-based here; the sibling gog_docs_cell_style uses 0-based addressing.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      row: z.number().int().describe('1-based row number'),
      col: z.number().int().describe('1-based column number'),
      content: z.string().optional().describe('Replacement content (omit when using contentFile). Pass an empty string to clear the cell. Large values are written to a temp file and passed to gog as --content-file automatically.'),
      contentFile: z.string().optional().describe('Read replacement content from a file instead of content. Mutually exclusive with content — gog rejects both together.'),
      append: z.boolean().optional().describe('Append inside the cell instead of replacing existing cell content'),
      format: z.enum(['markdown', 'plain']).optional().describe('Content format (default: markdown)'),
      tableIndex: z.number().int().optional().describe('1-based table index in document order; negative counts from the end (default: 1)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, row, col, content, contentFile, append, format, tableIndex, tab, account }) => {
    if (contentFile) confinePath(contentFile, 'contentFile');
    // gog HARD-ERRORS on both forms ("cannot use both --content and
    // --content-file"), so reject here with a clearer message before gog runs.
    // (The slides commands are the opposite: they accept both and the file
    // wins — see the note in slides-extra.ts.)
    if (content !== undefined && contentFile) {
      throw new Error(
        'gog_docs_cell_update accepts content or contentFile, not both — gog refuses the combination ' +
        '("cannot use both --content and --content-file"). Drop one of them.',
      );
    }
    const args: GogArg[] = ['docs', 'cell-update', pos(docId), `--row=${row}`, `--col=${col}`];
    // `content !== undefined` (not truthiness) is deliberate: an empty string is
    // a meaningful value that clears the cell, so it must reach gog as
    // `--content=`. contentFile stays on truthiness — an empty path is nothing.
    if (content !== undefined) args.push(payloadArg('content', 'content-file', content, 'md'));
    if (contentFile) args.push(`--content-file=${contentFile}`);
    if (append) args.push('--append');
    if (format) args.push(`--format=${format}`);
    if (tableIndex !== undefined) args.push(`--table-index=${tableIndex}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_cell_style', {
    description: 'Apply background color and/or inline text styling (bold, italic, underline, colors) to one or more table cells, addressed by 0-based row/column with optional spans. Sibling to gog_docs_cell_update, which changes cell content rather than styling. Note: row/col/tableIndex are 0-based here; gog_docs_cell_update uses 1-based addressing.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      row: z.number().int().describe('0-based row number'),
      col: z.number().int().describe('0-based column number'),
      rowSpan: z.number().int().optional().describe('Number of rows to style (default: 1)'),
      colSpan: z.number().int().optional().describe('Number of columns to style (default: 1)'),
      backgroundColor: z.string().optional().describe('Cell background color as #RRGGBB or #RGB'),
      textColor: z.string().optional().describe('Text color as #RRGGBB or #RGB'),
      bold: z.boolean().optional().describe('Set cell text bold'),
      italic: z.boolean().optional().describe('Set cell text italic'),
      underline: z.boolean().optional().describe('Set cell text underline'),
      borderAll: z.string().optional().describe('All borders as WIDTH[,COLOR[,SOLID|DOT|DASH]] (e.g. 1pt,#000,DASH)'),
      borderTop: z.string().optional().describe('Top border (same format as borderAll); overrides borderAll'),
      borderBottom: z.string().optional().describe('Bottom border (same format as borderAll); overrides borderAll'),
      borderLeft: z.string().optional().describe('Left border (same format as borderAll); overrides borderAll'),
      borderRight: z.string().optional().describe('Right border (same format as borderAll); overrides borderAll'),
      paddingAll: z.string().optional().describe('All cell padding (points by default; supports pt, in, cm, mm)'),
      paddingTop: z.string().optional().describe('Top cell padding; overrides paddingAll'),
      paddingBottom: z.string().optional().describe('Bottom cell padding; overrides paddingAll'),
      paddingLeft: z.string().optional().describe('Left cell padding; overrides paddingAll'),
      paddingRight: z.string().optional().describe('Right cell padding; overrides paddingAll'),
      contentAlign: z.enum(['top', 'middle', 'bottom']).optional().describe('Vertical content alignment within the cell'),
      tableIndex: z.number().int().optional().describe('0-based table index in document order (default: 0)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, row, col, rowSpan, colSpan, backgroundColor, textColor, bold, italic, underline, borderAll, borderTop, borderBottom, borderLeft, borderRight, paddingAll, paddingTop, paddingBottom, paddingLeft, paddingRight, contentAlign, tableIndex, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'cell-style', pos(docId), `--row=${row}`, `--col=${col}`];
    if (rowSpan !== undefined) args.push(`--row-span=${rowSpan}`);
    if (colSpan !== undefined) args.push(`--col-span=${colSpan}`);
    if (backgroundColor) args.push(`--background-color=${backgroundColor}`);
    if (textColor) args.push(`--text-color=${textColor}`);
    if (bold) args.push('--bold');
    if (italic) args.push('--italic');
    if (underline) args.push('--underline');
    if (borderAll) args.push(`--border-all=${borderAll}`);
    if (borderTop) args.push(`--border-top=${borderTop}`);
    if (borderBottom) args.push(`--border-bottom=${borderBottom}`);
    if (borderLeft) args.push(`--border-left=${borderLeft}`);
    if (borderRight) args.push(`--border-right=${borderRight}`);
    if (paddingAll) args.push(`--padding-all=${paddingAll}`);
    if (paddingTop) args.push(`--padding-top=${paddingTop}`);
    if (paddingBottom) args.push(`--padding-bottom=${paddingBottom}`);
    if (paddingLeft) args.push(`--padding-left=${paddingLeft}`);
    if (paddingRight) args.push(`--padding-right=${paddingRight}`);
    if (contentAlign) args.push(`--content-align=${contentAlign}`);
    if (tableIndex !== undefined) args.push(`--table-index=${tableIndex}`);
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_image', {
    description: 'Insert an image into a Google Doc from a local file or a public HTTPS URL. file: uploaded to Drive, temporarily shared so Docs can fetch it, inserted, then the public permission is revoked. url: inserted directly with no Drive upload or temporary sharing. Replaces placeholder text (at) or appends at end-of-doc.' + IMAGE_BLOB_NOTE,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      file: z.string().optional().describe('PNG, JPEG, or GIF image on the gog server to upload and insert (exactly one of file, url or blobKeys)'),
      url: z.string().optional().describe('Public HTTPS image URL to insert directly — no Drive upload or temporary public sharing (exactly one of file, url or blobKeys)'),
      blobKeys: singleBlobKeyParam,
      at: z.string().optional().describe('Placeholder text to replace, or "end" to append (default: end)'),
      before: z.string().optional().describe('Insert the image immediately before the first literal text match (no text is deleted)'),
      after: z.string().optional().describe('Insert the image immediately after the first literal text match (no text is deleted)'),
      width: z.number().optional().describe('Image width in points (default: 468)'),
      height: z.number().optional().describe('Image height in points (optional; width-only preserves aspect ratio)'),
      name: z.string().optional().describe('Override the uploaded Drive filename'),
      parent: z.string().optional().describe('Drive folder ID for the uploaded image'),
      onRestricted: z.enum(['error', 'link']).optional().describe('If public sharing is blocked: error out, or fall back to a linked image (default: error)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, file, url, blobKeys, at, before, after, width, height, name, parent, onRestricted, tab, account }) => {
    if (file) confineUploadPath(file, 'file', URL_ALTERNATIVE);
    assertOneFileSource({ file, url, blobKeys });
    const blobs = await readBlobFiles(blobKeys, 'file');
    const args: GogArg[] = ['docs', 'insert-image', pos(docId)];
    if (file) args.push(`--file=${file}`);
    for (const blob of blobs) args.push(blob.arg);
    if (url) args.push(`--url=${url}`);
    if (at) args.push(`--at=${at}`);
    if (before) args.push(`--before=${before}`);
    if (after) args.push(`--after=${after}`);
    if (width !== undefined) args.push(`--width=${width}`);
    if (height !== undefined) args.push(`--height=${height}`);
    if (name) args.push(`--name=${name}`);
    if (parent) args.push(`--parent=${parent}`);
    if (onRestricted) args.push(`--on-restricted=${onRestricted}`);
    if (tab) args.push(`--tab=${tab}`);
    if (file || blobs.length > 0) args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse (local files upload via a temporary public share)
    return releaseBlobs(await runOrDiagnose(args, { account }), blobs);
  });

  server.registerTool('gog_docs_insert_person', {
    description: 'Insert a native Google Docs person smart chip (the interactive @-mention chip) for an email address, at a character index or end-of-doc.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      email: z.string().describe('Email address for the person chip'),
      index: z.number().int().optional().describe('Character index to insert at. Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Insert at end-of-doc/tab (mutually exclusive with index)'),
      at: z.string().optional().describe('Anchor by literal text, delete the match, and insert the person chip there, instead of an index.'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, email, index, atEnd, at, occurrence, matchCase, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-person', pos(docId), `--email=${email}`];
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_file_chip', {
    description: 'Insert a native Google Docs Drive file smart chip (the interactive file-link chip) for a Drive file ID, at a character index or end-of-doc.',
    // Unclassified by gog's safety profiles; mirrors gog_docs_insert_person.
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      fileId: z.string().describe('Drive file ID to insert as a smart chip'),
      index: z.number().int().optional().describe('Character index to insert at. Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Insert at end-of-doc/tab (mutually exclusive with index)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, fileId, index, atEnd, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-file-chip', pos(docId), `--file-id=${fileId}`];
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_date_chip', {
    description: 'Insert a native Google Docs date smart chip, at a character index or end-of-doc.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      date: z.string().optional().describe('Date to insert as YYYY-MM-DD (default: today)'),
      format: z.enum(['abbreviated', 'full', 'iso']).optional().describe('Date display format (default: abbreviated)'),
      index: z.number().int().optional().describe('Character index to insert at. Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Insert at end-of-doc/tab (mutually exclusive with index)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, date, format, index, atEnd, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-date-chip', pos(docId)];
    if (date) args.push(`--date=${date}`);
    if (format) args.push(`--format=${format}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_list_dropdowns', {
    description: 'List the dropdown definitions in a Google Doc (per tab) with their options: the IDs, titles and values gog_docs_insert_dropdown takes.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().optional().describe('Only list dropdowns defined in this tab (title or ID)'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'list-dropdowns', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_dropdown', {
    description: 'Insert a native dropdown chip into a Google Doc from a dropdown definition the doc ALREADY has (see gog_docs_list_dropdowns; the Docs API cannot create a new definition). Placed at the end of the doc unless index or at says otherwise.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      definition: z.string().describe('Dropdown definition ID or title, defined in the tab being written to'),
      option: z.string().optional().describe('Option ID or display value to select (default: the definition\'s first option)'),
      index: z.number().int().optional().describe('Character index to insert at. Omit or use atEnd for end-of-doc.'),
      at: z.string().optional().describe('Anchor by literal text: the matched text is DELETED and the dropdown takes its place'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      atEnd: z.boolean().optional().describe('Insert at end-of-doc/tab (mutually exclusive with index)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID (default: the first tab)'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, definition, option, index, at, occurrence, matchCase, atEnd, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-dropdown', pos(docId), `--definition=${definition}`];
    if (option) args.push(`--option=${option}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (atEnd) args.push('--at-end');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_add_tab', {
    description: 'Add a tab to a Google Doc. Tabs partition a doc into independently-addressable sections (multi-tab docs). Optionally set the title, zero-based position, parent tab (for nesting), and an emoji icon.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      title: z.string().optional().describe('User-visible tab title'),
      index: z.number().int().optional().describe('Zero-based tab position within the parent'),
      parentTab: z.string().optional().describe('Parent tab title or ID to nest this tab under'),
      iconEmoji: z.string().optional().describe('Emoji icon for the tab'),
      account: accountParam,
    }),
  }, async ({ docId, title, index, parentTab, iconEmoji, account }) => {
    const args: GogArg[] = ['docs', 'add-tab', pos(docId)];
    if (title) args.push(`--title=${title}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (parentTab) args.push(`--parent-tab=${parentTab}`);
    if (iconEmoji) args.push(`--icon-emoji=${iconEmoji}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_rename_tab', {
    description: 'Rename a tab in a Google Doc. Identify the existing tab by title or ID and give it a new title.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().describe('Existing tab title or ID to rename'),
      title: z.string().describe('New user-visible tab title'),
      account: accountParam,
    }),
  }, async ({ docId, tab, title, account }) => {
    const args: GogArg[] = ['docs', 'rename-tab', pos(docId), `--tab=${tab}`, `--title=${title}`];
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_delete_tab', {
    description: 'Delete a tab (and its content) from a Google Doc. Identify the tab by title or ID. This permanently removes the tab and everything in it.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().describe('Existing tab title or ID to delete'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'delete-tab', pos(docId), `--tab=${tab}`, '--force']; // gog gates this op; without --force the runner's --no-input makes it refuse
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_clear', {
    description: 'Clear all content from a Google Doc, leaving an empty document. The doc itself is preserved (same ID/URL); only its body content is removed. To delete the whole doc instead, use gog_docs_trash.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      account: accountParam,
    }),
  }, async ({ docId, account }) => {
    return runOrDiagnose(['docs', 'clear', pos(docId)], { account });
  });

  // --- gog 0.30 structural authoring: footnotes, section breaks, rules, columns ---

  server.registerTool('gog_docs_insert_footnote', {
    description: 'Insert a footnote at a character index (or end-of-doc) and populate its text. The footnote reference mark is placed in the body; the footnote content goes in the new footnote segment.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().optional().describe('Footnote text'),
      file: z.string().optional().describe('Read footnote text from a file on the gog server. gog also accepts "-" for stdin, but this server never writes to gog\'s stdin, so "-" would hang until the call times out.'),
      index: z.number().int().optional().describe('Character index to place the reference mark at (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Target end-of-doc/tab (mutually exclusive with index and at)'),
      at: z.string().optional().describe('Anchor by literal text and place the reference mark at the start of the matched range'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, text, file, index, atEnd, at, occurrence, matchCase, tab, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'insert-footnote', pos(docId)];
    if (text !== undefined) args.push(`--text=${text}`);
    if (file) args.push(`--file=${file}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_section_break', {
    description: 'Insert a continuous or next-page section break at a character index (or end-of-doc). Section breaks enable per-section layout such as column counts (see gog_docs_section_columns).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      type: z.enum(['next-page', 'continuous']).optional().describe('Section break type (default: next-page)'),
      index: z.number().int().optional().describe('Character index to insert at (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Target end-of-doc/tab (mutually exclusive with index and at)'),
      at: z.string().optional().describe('Anchor by literal text and insert at the start of the matched range'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, type, index, atEnd, at, occurrence, matchCase, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-section-break', pos(docId)];
    if (type) args.push(`--type=${type}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_insert_horizontal_rule', {
    description: 'Insert a horizontal rule (paragraph border) at a character index (or end-of-doc).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      index: z.number().int().optional().describe('Character index to insert at (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Target end-of-doc/tab (mutually exclusive with index and at)'),
      at: z.string().optional().describe('Anchor by literal text and insert at the start of the matched range'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, index, atEnd, at, occurrence, matchCase, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'insert-horizontal-rule', pos(docId)];
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_section_columns', {
    description: 'Set the column count (1-3) for the document section containing the target position. Use count=1 to reset to a single column. Anchor by index, end-of-doc, or literal text.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      count: z.number().int().min(1).max(3).describe('Number of columns (1-3; 1 resets to one column)'),
      separator: z.enum(['none', 'between']).optional().describe('Column separator line: none or between'),
      index: z.number().int().optional().describe('Character index identifying the section (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Target end-of-doc/tab (mutually exclusive with index and at)'),
      at: z.string().optional().describe('Anchor by literal text and target the section at the start of the matched range'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      batch: z.string().optional().describe('Append this mutation to a persisted batch (from gog_batch_begin) instead of applying it — nothing changes in the doc until gog_batch_end submits the batch.'),
      account: accountParam,
    }),
  }, async ({ docId, count, separator, index, atEnd, at, occurrence, matchCase, tab, batch, account }) => {
    const args: GogArg[] = ['docs', 'section-columns', pos(docId), `--count=${count}`];
    if (separator) args.push(`--separator=${separator}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    if (batch) args.push(`--batch=${batch}`);
    return runOrDiagnose(args, { account });
  });

  // --- gog 0.30 header & footer lifecycle (segment IDs feed the segment param
  // on gog_docs_insert/update/delete/format/find-range) ---

  server.registerTool('gog_docs_header_list', {
    description: 'List a Google Doc\'s headers and their segment IDs. Use a segment ID with the segment param on gog_docs_insert / gog_docs_update / gog_docs_delete / gog_docs_format / gog_docs_find_range to edit inside a header.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().optional().describe('Limit results to a tab title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'header', 'list', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_header_create', {
    description: 'Create a header in a Google Doc and optionally populate its initial text. Returns the new header segment ID.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().optional().describe('Initial header text'),
      file: z.string().optional().describe('Read initial header text from a file on the gog server. gog also accepts "-" for stdin, but this server never writes to gog\'s stdin, so "-" would hang until the call times out.'),
      index: z.number().int().optional().describe('Character index identifying the section the header belongs to (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Target end-of-doc/tab (mutually exclusive with index and at)'),
      at: z.string().optional().describe('Anchor by literal text and target the section at the start of the matched range'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, text, file, index, atEnd, at, occurrence, matchCase, tab, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'header', 'create', pos(docId)];
    if (text !== undefined) args.push(`--text=${text}`);
    if (file) args.push(`--file=${file}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_header_delete', {
    description: 'Delete a header from a Google Doc by its segment ID (from gog_docs_header_list).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      headerId: z.string().describe('Header segment ID (from gog_docs_header_list)'),
      tab: z.string().optional().describe('Tab title or ID containing the header'),
      account: accountParam,
    }),
  }, async ({ docId, headerId, tab, account }) => {
    const args: GogArg[] = ['docs', 'header', 'delete', pos(docId), pos(headerId)];
    if (tab) args.push(`--tab=${tab}`);
    args.push('--force'); // gog refuses this delete under the runner's --no-input without it
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_footer_list', {
    description: 'List a Google Doc\'s footers and their segment IDs. Use a segment ID with the segment param on gog_docs_insert / gog_docs_update / gog_docs_delete / gog_docs_format / gog_docs_find_range to edit inside a footer.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      tab: z.string().optional().describe('Limit results to a tab title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, tab, account }) => {
    const args: GogArg[] = ['docs', 'footer', 'list', pos(docId)];
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_footer_create', {
    description: 'Create a footer in a Google Doc and optionally populate its initial text. Returns the new footer segment ID.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      text: z.string().optional().describe('Initial footer text'),
      file: z.string().optional().describe('Read initial footer text from a file on the gog server. gog also accepts "-" for stdin, but this server never writes to gog\'s stdin, so "-" would hang until the call times out.'),
      index: z.number().int().optional().describe('Character index identifying the section the footer belongs to (1 = beginning). Omit or use atEnd for end-of-doc.'),
      atEnd: z.boolean().optional().describe('Target end-of-doc/tab (mutually exclusive with index and at)'),
      at: z.string().optional().describe('Anchor by literal text and target the section at the start of the matched range'),
      occurrence: z.number().int().optional().describe('Use the Nth `at` match (1-based; required when `at` is ambiguous)'),
      matchCase: z.boolean().optional().describe('Case-sensitive `at` matching'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, text, file, index, atEnd, at, occurrence, matchCase, tab, account }) => {
    if (file) confinePath(file, 'file');
    const args: GogArg[] = ['docs', 'footer', 'create', pos(docId)];
    if (text !== undefined) args.push(`--text=${text}`);
    if (file) args.push(`--file=${file}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (atEnd) args.push('--at-end');
    if (at) args.push(`--at=${at}`);
    if (occurrence !== undefined) args.push(`--occurrence=${occurrence}`);
    if (matchCase) args.push('--match-case');
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_footer_delete', {
    description: 'Delete a footer from a Google Doc by its segment ID (from gog_docs_footer_list).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      footerId: z.string().describe('Footer segment ID (from gog_docs_footer_list)'),
      tab: z.string().optional().describe('Tab title or ID containing the footer'),
      account: accountParam,
    }),
  }, async ({ docId, footerId, tab, account }) => {
    const args: GogArg[] = ['docs', 'footer', 'delete', pos(docId), pos(footerId)];
    if (tab) args.push(`--tab=${tab}`);
    args.push('--force'); // gog refuses this delete under the runner's --no-input without it
    return runOrDiagnose(args, { account });
  });

  // --- gog 0.30 image replacement & table-row pin/style ---

  server.registerTool('gog_docs_replace_image', {
    description: 'Replace an existing image in a Google Doc in place — keeping its position and bounds — with a new image from a local file or public HTTPS URL. Target the image by exact object ID (from gog_docs_images_list), by alt-text substring, or leave both off to replace the only image in the doc/tab.' + IMAGE_BLOB_NOTE,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      file: z.string().optional().describe('PNG, JPEG, or GIF image on the gog server to upload and use (exactly one of file, url or blobKeys)'),
      url: z.string().optional().describe('Public HTTPS image URL to use directly — no Drive upload (exactly one of file, url or blobKeys)'),
      blobKeys: singleBlobKeyParam,
      objectId: z.string().optional().describe('Exact image object ID to replace (from gog_docs_images_list)'),
      matchAlt: z.string().optional().describe('Select the image whose alt text contains this value (case-insensitive)'),
      name: z.string().optional().describe('Override the uploaded Drive filename (file mode)'),
      parent: z.string().optional().describe('Drive folder ID for an uploaded local image (file mode)'),
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, file, url, blobKeys, objectId, matchAlt, name, parent, tab, account }) => {
    if (file) confineUploadPath(file, 'file', URL_ALTERNATIVE);
    assertOneFileSource({ file, url, blobKeys });
    const blobs = await readBlobFiles(blobKeys, 'file');
    const args: GogArg[] = ['docs', 'replace-image', pos(docId)];
    if (file) args.push(`--file=${file}`);
    for (const blob of blobs) args.push(blob.arg);
    if (url) args.push(`--url=${url}`);
    if (objectId) args.push(`--object-id=${objectId}`);
    if (matchAlt) args.push(`--match-alt=${matchAlt}`);
    if (name) args.push(`--name=${name}`);
    if (parent) args.push(`--parent=${parent}`);
    if (tab) args.push(`--tab=${tab}`);
    if (file || blobs.length > 0) args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse (local files upload via a temporary public share)
    return releaseBlobs(await runOrDiagnose(args, { account }), blobs);
  });

  server.registerTool('gog_docs_table_row_pin_header', {
    description: 'Pin (or unpin) leading rows of a native Google Docs table as repeating header rows. rows=N pins the first N rows; rows=0 unpins all header rows.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      rows: z.number().int().min(0).describe('Number of leading rows to pin as headers; 0 unpins all header rows'),
      table: tableSelectorParam,
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, rows, table, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-row', 'pin-header', pos(docId), `--rows=${rows}`];
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_docs_table_row_style', {
    description: 'Set native table row height and page-overflow behaviour. Target a 1-based row (negative counts from the end) or omit row to style every row in the table.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      docId: z.string().describe('Doc ID (from the URL)'),
      row: z.number().int().optional().describe('1-based row number; negative indexes count from the end; omit to style all rows'),
      minHeight: z.string().optional().describe('Minimum row height (points by default; supports pt, in, cm, mm)'),
      preventOverflow: z.boolean().optional().describe('Keep the row within one page or column (true) or clear that setting (false)'),
      table: tableSelectorParam,
      tab: z.string().optional().describe('Target a specific tab by title or ID'),
      account: accountParam,
    }),
  }, async ({ docId, row, minHeight, preventOverflow, table, tab, account }) => {
    const args: GogArg[] = ['docs', 'table-row', 'style', pos(docId)];
    if (row !== undefined) args.push(`--row=${row}`);
    if (minHeight) args.push(`--min-height=${minHeight}`);
    if (preventOverflow !== undefined) args.push(preventOverflow ? '--prevent-overflow' : '--no-prevent-overflow');
    if (table) args.push(`--table=${table}`);
    if (tab) args.push(`--tab=${tab}`);
    return runOrDiagnose(args, { account });
  });
}
