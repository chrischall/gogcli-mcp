import { McpServer } from '@modelcontextprotocol/server';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { rawTextResult } from '@chrischall/mcp-utils';
import {
  accountParam,
  runOrDiagnose,
  run,
  diagnose,
  errorText,
  payloadArg,
  pos,
  confinePath,
  confineAtFile,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Linux caps ONE argv element at 128 KiB, and gog's only alternative to inline
// JSON here is an `@file`, so say so instead of failing as a bare E2BIG.
const INLINE_JSON_MAX = 100_000;
function assertInlineJsonFits(value: string, param: string): void {
  if (!value.startsWith('@') && Buffer.byteLength(value, 'utf8') > INLINE_JSON_MAX) {
    throw new Error(`${param} exceeds the 100 KB inline limit; split it across several calls.`);
  }
}

// Pull the text out of a single-text-block tool result; undefined for any
// other shape (error results are still text blocks, so they parse below).
function resultText(result: CallToolResult): string | undefined {
  const first = result.content[0];
  return first?.type === 'text' ? first.text : undefined;
}

/** A spreadsheet's title from `gog sheets metadata --select=properties.title`. Unreadable output names nothing. */
export function spreadsheetTitle(raw: string | undefined): string | undefined {
  try {
    const parsed = JSON.parse(String(raw)) as { properties?: { title?: unknown }; spreadsheet?: { properties?: { title?: unknown } } } | null;
    const title = parsed?.spreadsheet?.properties?.title ?? parsed?.properties?.title;
    return typeof title === 'string' ? title : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What a data source queries and who pays, from `gog sheets datasource describe`,
 * for a refresh's prompt. Best effort: only the fields found are named.
 */
export function dataSourceSnapshot(raw: string | undefined): { billingProject?: string; query?: string; table?: string } {
  type BigQuerySpec = {
    projectId?: unknown;
    querySpec?: { rawQuery?: unknown };
    tableSpec?: { tableProjectId?: unknown; datasetId?: unknown; tableId?: unknown };
  };
  let bq: BigQuerySpec | undefined;
  try {
    const parsed = JSON.parse(String(raw)) as ({ dataSource?: { spec?: { bigQuery?: BigQuerySpec } }; spec?: { bigQuery?: BigQuerySpec } }) | null;
    bq = (parsed?.dataSource ?? parsed)?.spec?.bigQuery;
  } catch {
    bq = undefined;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const t = bq?.tableSpec;
  const table = [t?.tableProjectId, t?.datasetId, t?.tableId].map(str).filter(Boolean).join('.');
  return {
    ...(str(bq?.projectId) ? { billingProject: str(bq?.projectId) } : {}),
    ...(str(bq?.querySpec?.rawQuery) ? { query: str(bq?.querySpec?.rawQuery) } : {}),
    ...(table ? { table } : {}),
  };
}

// Convert a CSS-style hex color ("#FFF5D9", "#FD9", "FFF5D9") to the
// {red, green, blue} 0-1 float triple that Sheets API CellFormat expects.
// Returns null on unparseable input — caller decides whether to fall back
// or error.
export function hexToRgb(hex: string): { red: number; green: number; blue: number } | null {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  const n = parseInt(h, 16);
  return {
    red: ((n >> 16) & 0xff) / 255,
    green: ((n >> 8) & 0xff) / 255,
    blue: (n & 0xff) / 255,
  };
}

// Issue #43: peek the target range before applying DATE / DATE_TIME number
// formatting. If every numeric cell is a small integer (< 10000), Sheets will
// render them as day-serials near 1899-12-30 — almost certainly not what the
// caller intended. Return a warning string in that case, otherwise null.
//
// Returns null (no warning) when:
//   - the peek fails / response isn't parseable JSON
//   - the range is empty
//   - any value is a non-integer number or a number >= 10000
//   - any value is a string (other than empty), boolean, etc.
// Nulls and empty strings are ignored.
async function checkDateFormatTarget(
  spreadsheetId: string,
  range: string,
  account: string | undefined,
): Promise<string | null> {
  const peek = await runOrDiagnose(
    ['sheets', 'get', pos(spreadsheetId), pos(range), '--render=UNFORMATTED_VALUE'],
    { account },
  );
  let parsed: { values?: unknown[][] };
  try {
    parsed = JSON.parse(resultText(peek) ?? '') as { values?: unknown[][] };
  } catch {
    return null;
  }
  const rows = parsed.values;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  let sawSmallInt = false;
  for (const row of rows) {
    for (const cell of row) {
      if (cell === null || cell === undefined || cell === '') continue;
      if (typeof cell !== 'number') return null;
      if (!Number.isInteger(cell)) return null;
      if (cell < 0) return null;
      if (cell >= 10000) return null;
      sawSmallInt = true;
    }
  }
  if (!sawSmallInt) return null;
  return (
    'Warning: applying DATE/DATE_TIME format to cells holding small integers (< 10000) ' +
    'will render them as dates near 1899-12-30 because Sheets interprets numeric values as ' +
    'day-serials from that epoch. If those integers are ordinals (1, 2, 3, ...) and not ' +
    'day offsets, this is almost certainly not what you want. Pass force:true to suppress ' +
    'this warning, or convert the cells to real dates / strings first.'
  );
}

/**
 * Fleet audit 2026-09-24 SEC-6: every datasource add / update / refresh starts
 * a BigQuery job billed to a project, so each asks first — naming the
 * spreadsheet by title, what will be queried and who pays.
 */
async function confirmBilledExecution(
  ctx: Parameters<typeof requireDispatchConfirmation>[0],
  o: {
    tool: string;
    action: string;
    /** The tool's arguments, bound into the confirmation (mcp-utils 3.0). */
    args: object;
    account: string | undefined;
    confirmToken: string | undefined;
    spreadsheetId: string;
    target: string;
    view: Record<string, unknown>;
  },
) {
  const got = await runOrDiagnose(['sheets', 'metadata', pos(o.spreadsheetId), '--select=properties.title'], { account: o.account });
  if (got.isError) return got;
  const title = spreadsheetTitle(resultText(got));
  const view = { spreadsheet: { id: o.spreadsheetId, ...(title !== undefined ? { title } : {}) }, ...o.view };
  return requireDispatchConfirmation(ctx, {
    action: o.action,
    message: 'Review and confirm starting a BigQuery execution — it is billed to the billing project:',
    confirmationLabel: 'Confirm that this billed BigQuery query should run now.',
    details: view,
    unsupportedNote: 'Ask the user to run it from Google Sheets (Data > Data connectors).',
    fallback: {
      args: o.args,
      tool: o.tool,
      account: o.account,
      confirmToken: o.confirmToken,
      subject: () => ({ target: o.target, payload: view, preview: view }),
    },
  });
}

export function registerExtraSheetsTools(server: McpServer): void {

  server.registerTool('gog_sheets_batch_begin', {
    description: 'Open a persisted, revision-locked Sheets request batch. Pass its returned batchId to gog_sheets_batch_request using batch=<id>; no spreadsheet changes are submitted until gog_sheets_batch_end.',
    annotations: { destructiveHint: false, openWorldHint: false },
    inputSchema: z.object({ spreadsheetId: z.string().describe('Spreadsheet ID the batch is locked to'), name: z.string().optional().describe('Optional batch label'), account: accountParam }),
  }, async ({ spreadsheetId, name, account }) => {
    const args: GogArg[] = ['batch', 'begin', `--service=sheets`, `--spreadsheet=${spreadsheetId}`];
    if (name) args.push(`--name=${name}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_batch_end', {
    description: 'Submit a persisted Sheets request batch atomically against its locked revision. The queued requests are shown for review and require confirmation before they are applied.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({ batchId: z.string().describe('Batch ID returned by gog_sheets_batch_begin'), account: accountParam, confirmToken: confirmTokenParam }),
  }, async ({ batchId, account, confirmToken }, ctx) => {
    const previewResult = await runOrDiagnose(['batch', 'show', pos(batchId)], { account });
    if (previewResult.isError) return previewResult;
    const preview = resultText(previewResult);
    if (preview === undefined) throw new Error('gog returned no queued batch preview; refusing to submit an unreviewed batch.');
    if (Buffer.byteLength(preview, 'utf8') > 100_000) throw new Error('The queued batch is too large to review safely through this tool; inspect and submit it with gog directly.');
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'sheets.batch-end',
      message: 'Review and confirm applying the queued Sheets requests:',
      confirmationLabel: 'Confirm applying this atomic Sheets batch.',
      details: { batchId, queuedBatch: preview },
      fallback: { args: { batchId, account }, tool: 'gog_sheets_batch_end', account, confirmToken, subject: () => ({ target: batchId, payload: { queuedBatch: preview }, preview: { batchId, queuedBatch: preview } }) },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['batch', 'end', pos(batchId), '--force'], { account });
  });

  server.registerTool('gog_sheets_list_tabs', {
    description: 'List tabs (sheets) in a spreadsheet with their titles, sheetIds, and indices. A friendlier view than gog_sheets_metadata when you only need the tab list — useful for restructuring a workbook over a long agent session without losing track of names.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID (from the URL)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, account }) => {
    // jq projection keeps the response compact: sheetId, title, index, gridProperties only.
    return runOrDiagnose(
      ['sheets', 'metadata', pos(spreadsheetId), '--select=sheets.properties.sheetId,sheets.properties.title,sheets.properties.index,sheets.properties.gridProperties'],
      { account },
    );
  });

  server.registerTool('gog_sheets_add_tab', {
    description: 'Add a new sheet tab to a spreadsheet.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID (from the URL)'),
      tabName: z.string().describe('Name for the new tab'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tabName, account }) => {
    return runOrDiagnose(['sheets', 'add-tab', pos(spreadsheetId), pos(tabName)], { account });
  });

  server.registerTool('gog_sheets_delete_tab', {
    description: 'Delete a sheet tab from a spreadsheet.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      tabName: z.string().describe('Name of the tab to delete'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tabName, account }) => {
    return runOrDiagnose(['sheets', 'delete-tab', pos(spreadsheetId), pos(tabName), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_sheets_rename_tab', {
    description: 'Rename a sheet tab.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      oldName: z.string().describe('Current tab name'),
      newName: z.string().describe('New tab name'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, oldName, newName, account }) => {
    return runOrDiagnose(['sheets', 'rename-tab', pos(spreadsheetId), pos(oldName), pos(newName)], { account });
  });

  server.registerTool('gog_sheets_duplicate_tab', {
    description: 'Duplicate a tab (with its contents and formatting) within the same spreadsheet under a new name.',
    // gog's agent-safe profile classifies duplicate-tab as false.
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      sourceTab: z.string().describe('Source tab title or numeric sheet ID'),
      newName: z.string().describe('Name for the duplicated tab'),
      index: z.number().int().optional().describe('Zero-based insertion index (default: directly after the source tab)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, sourceTab, newName, index, account }) => {
    const args: GogArg[] = ['sheets', 'duplicate-tab', pos(spreadsheetId), pos(sourceTab), pos(newName)];
    if (index !== undefined) args.push(`--index=${index}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_raw', {
    description: 'Dump the raw Google Sheets API response (Spreadsheets.Get) as JSON — lossless spreadsheet metadata: every sheet\'s properties, merges, protected ranges, charts, named ranges. Cell data is included only with includeGridData (payloads can be large). Use gog_sheets_metadata or gog_sheets_list_tabs for a friendlier view.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      sheet: z.string().optional().describe('Return only this sheet (exact tab title); spreadsheet-level metadata is still included'),
      includeGridData: z.boolean().optional().describe('Include cell-level grid data (off by default; can be very large and may expose formulas)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, sheet, includeGridData, account }) => {
    const args: GogArg[] = ['sheets', 'raw', pos(spreadsheetId)];
    if (sheet) args.push(`--sheet=${sheet}`);
    if (includeGridData) args.push('--include-grid-data');
    // Verbatim by contract: see the `lossless` note on runOrDiagnose.
    return runOrDiagnose(args, { account, lossless: true });
  });

  server.registerTool('gog_sheets_copy', {
    description: 'Copy a spreadsheet to a new spreadsheet with the given title.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID to copy'),
      title: z.string().describe('Title for the new copy'),
      parent: z.string().optional().describe('Parent folder ID to place the copy in'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, title, parent, account }) => {
    const args: GogArg[] = ['sheets', 'copy', pos(spreadsheetId), pos(title)];
    if (parent) args.push(`--parent=${parent}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_export', {
    description: 'Export a spreadsheet as CSV, TSV, or PDF.',
    // Writes a file on the gog host and can overwrite one: not read-only (audit SEC-4).
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      format: z.string().optional().describe('Export format: csv, tsv, pdf (default: csv)'),
      out: z.string().optional().describe('Output file path'),
      overwrite: z.boolean().optional().describe('Overwrite the output file if it already exists (gog refuses otherwise)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, format, out, overwrite, account }) => {
    if (out) confinePath(out, 'out');
    const args: GogArg[] = ['sheets', 'export', pos(spreadsheetId)];
    if (format) args.push(`--format=${format}`);
    if (out) args.push(`--out=${out}`);
    if (overwrite) args.push('--overwrite');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_freeze', {
    description: 'Freeze rows and/or columns in a sheet.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      rows: z.number().optional().describe('Number of rows to freeze'),
      cols: z.number().optional().describe('Number of columns to freeze'),
      sheet: z.string().optional().describe('Sheet tab name (default: first sheet)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, rows, cols, sheet, account }) => {
    const args: GogArg[] = ['sheets', 'freeze', pos(spreadsheetId)];
    if (rows !== undefined) args.push(`--rows=${rows}`);
    if (cols !== undefined) args.push(`--cols=${cols}`);
    if (sheet) args.push(`--sheet=${sheet}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_insert', {
    description: 'Insert rows or columns into a sheet. With after:false (default), the new dimension lands at start. With after:true, the new dimension lands at start+1 (the existing dimension at start is preserved).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      sheet: z.string().describe('Sheet tab name'),
      dimension: z.string().describe('Dimension to insert: ROWS or COLUMNS'),
      start: z.number().describe('Start index (0-based)'),
      count: z.number().optional().describe('Number of rows/columns to insert (default: 1)'),
      after: z.boolean().optional().describe('Insert after the start index instead of before. With after:true the new dimension lands at start+1, leaving the existing dimension at start untouched.'),
      inheritFromBefore: z.boolean().optional().describe('Inherit number format / styling from the row/column before the insertion. Defaults to true with after:true, false otherwise; pass false to inherit from the row/column after the insertion instead. Cannot inherit from before when inserting at the first row/column.'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, sheet, dimension, start, count, after, inheritFromBefore, account }) => {
    // gog's positional `<start>` is 1-based, and it rejects 0 ("start must be >= 1").
    // Without --after it inserts *before* the position, so API start_index = positional - 1;
    // with --after it inserts *after*, so API start_index = positional. Our `start` is 0-based,
    // and the contract is: after:false lands at start_index=start, after:true at start_index=start+1.
    // Both cases reduce to sending positional = start + 1 (issue #42 + the off-by-one this fixes).
    const effectiveStart = start + 1;
    const args: GogArg[] = ['sheets', 'insert', pos(spreadsheetId), pos(sheet), pos(dimension), pos(String(effectiveStart))];
    if (count !== undefined) args.push(`--count=${count}`);
    if (after) args.push('--after');
    if (inheritFromBefore !== undefined) args.push(`--inherit-from-before=${inheritFromBefore}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_copy_paste', {
    description: 'Copy a source range\'s values/formulas/format to a destination range via the Sheets CopyPasteRequest. A destination larger than the source tiles the source to fill it — the canonical way to fill formulas down or across with relative references adjusted (aliases: fill, copy-range). Use type to control what is pasted (NORMAL pastes everything; FORMULA fills formulas with adjusted references; VALUES/FORMAT/etc. paste only that aspect).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      source: z.string().describe('Source range (e.g. Sheet1!A2:H71)'),
      dest: z.string().describe('Destination range (e.g. Sheet1!A2:H120). Larger than the source tiles/fills it.'),
      type: z.enum(['NORMAL', 'VALUES', 'FORMAT', 'FORMULA', 'NO_BORDERS', 'DATA_VALIDATION', 'CONDITIONAL_FORMATTING']).optional().describe('Paste type (default: NORMAL pastes everything)'),
      transpose: z.boolean().optional().describe('Paste transposed (swap rows and columns)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, source, dest, type, transpose, account }) => {
    const args: GogArg[] = ['sheets', 'copy-paste', pos(spreadsheetId), pos(source), pos(dest)];
    if (type) args.push(`--type=${type}`);
    if (transpose) args.push('--transpose');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_merge', {
    description: 'Merge cells in a range.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to merge (e.g. Sheet1!A1:C3)'),
      type: z.string().optional().describe('Merge type: MERGE_ALL, MERGE_COLUMNS, MERGE_ROWS'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, type, account }) => {
    const args: GogArg[] = ['sheets', 'merge', pos(spreadsheetId), pos(range)];
    if (type) args.push(`--type=${type}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_unmerge', {
    description: 'Unmerge previously merged cells in a range.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to unmerge (e.g. Sheet1!A1:C3)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, account }) => {
    return runOrDiagnose(['sheets', 'unmerge', pos(spreadsheetId), pos(range)], { account });
  });

  server.registerTool('gog_sheets_format', {
    description: 'Apply cell formatting to a range. The named flags (bold, italic, backgroundColor, etc.) compose into a Sheets API CellFormat — use them for the 90% case. For full API control, pass formatJson + formatFields (Sheets CellFormat + field mask) directly.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to format (e.g. Sheet1!A1:C3)'),
      bold: z.boolean().optional().describe('Set bold'),
      italic: z.boolean().optional().describe('Set italic'),
      underline: z.boolean().optional().describe('Set underline'),
      strikethrough: z.boolean().optional().describe('Set strikethrough'),
      fontSize: z.number().optional().describe('Font size in points'),
      fontFamily: z.string().optional().describe('Font family (e.g. Arial)'),
      textColor: z.string().optional().describe('Text color as #RRGGBB or #RGB'),
      backgroundColor: z.string().optional().describe('Cell background color as #RRGGBB or #RGB'),
      horizontalAlignment: z.enum(['LEFT', 'CENTER', 'RIGHT']).optional().describe('Horizontal alignment'),
      verticalAlignment: z.enum(['TOP', 'MIDDLE', 'BOTTOM']).optional().describe('Vertical alignment'),
      wrapStrategy: z.enum(['OVERFLOW_CELL', 'LEGACY_WRAP', 'CLIP', 'WRAP']).optional().describe('Text wrap strategy'),
      formatJson: z.string().optional().describe('Escape hatch: raw CellFormat JSON. When provided, named flags above are ignored and formatJson is sent as-is.'),
      formatFields: z.string().optional().describe('Comma-separated field mask (e.g. textFormat.bold,backgroundColor). Required when using formatJson; auto-computed when using named flags.'),
      account: accountParam,
    }),
  }, async (rawArgs) => {
    const a = rawArgs as {
      spreadsheetId: string;
      range: string;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      strikethrough?: boolean;
      fontSize?: number;
      fontFamily?: string;
      textColor?: string;
      backgroundColor?: string;
      horizontalAlignment?: string;
      verticalAlignment?: string;
      wrapStrategy?: string;
      formatJson?: string;
      formatFields?: string;
      account?: string;
    };
    let formatJson = a.formatJson;
    let formatFields = a.formatFields;
    // If the caller didn't pass raw JSON, compose it from the named flags.
    if (!formatJson) {
      const cellFormat: Record<string, unknown> = {};
      const textFormat: Record<string, unknown> = {};
      const fields: string[] = [];
      if (a.bold !== undefined) { textFormat.bold = a.bold; fields.push('textFormat.bold'); }
      if (a.italic !== undefined) { textFormat.italic = a.italic; fields.push('textFormat.italic'); }
      if (a.underline !== undefined) { textFormat.underline = a.underline; fields.push('textFormat.underline'); }
      if (a.strikethrough !== undefined) { textFormat.strikethrough = a.strikethrough; fields.push('textFormat.strikethrough'); }
      if (a.fontSize !== undefined) { textFormat.fontSize = a.fontSize; fields.push('textFormat.fontSize'); }
      if (a.fontFamily !== undefined) { textFormat.fontFamily = a.fontFamily; fields.push('textFormat.fontFamily'); }
      if (a.textColor !== undefined) {
        const rgb = hexToRgb(a.textColor);
        if (!rgb) throw new Error(`Invalid textColor: ${a.textColor} (expected #RRGGBB or #RGB)`);
        textFormat.foregroundColor = rgb;
        fields.push('textFormat.foregroundColor');
      }
      if (Object.keys(textFormat).length > 0) cellFormat.textFormat = textFormat;
      if (a.backgroundColor !== undefined) {
        const rgb = hexToRgb(a.backgroundColor);
        if (!rgb) throw new Error(`Invalid backgroundColor: ${a.backgroundColor} (expected #RRGGBB or #RGB)`);
        cellFormat.backgroundColor = rgb;
        fields.push('backgroundColor');
      }
      if (a.horizontalAlignment !== undefined) {
        cellFormat.horizontalAlignment = a.horizontalAlignment;
        fields.push('horizontalAlignment');
      }
      if (a.verticalAlignment !== undefined) {
        cellFormat.verticalAlignment = a.verticalAlignment;
        fields.push('verticalAlignment');
      }
      if (a.wrapStrategy !== undefined) {
        cellFormat.wrapStrategy = a.wrapStrategy;
        fields.push('wrapStrategy');
      }
      if (Object.keys(cellFormat).length === 0) {
        throw new Error('gog_sheets_format requires at least one named flag or a formatJson value');
      }
      formatJson = JSON.stringify(cellFormat);
      if (!formatFields) formatFields = fields.join(',');
    }
    const args: GogArg[] = ['sheets', 'format', pos(a.spreadsheetId), pos(a.range), `--format-json=${formatJson}`];
    if (formatFields) args.push(`--format-fields=${formatFields}`);
    return runOrDiagnose(args, { account: a.account });
  });

  server.registerTool('gog_sheets_number_format', {
    description: 'Set number format on a range (currency, percentage, date, etc.). When type is DATE or DATE_TIME, the target range is peeked first; if every numeric cell is a small integer (< 10000), a warning is prepended to the response because Sheets will render those as 1899/1900 day-serials. Pass force:true to skip the check.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to format (e.g. Sheet1!A1:A10)'),
      type: z.string().optional().describe('Format type: NUMBER, CURRENCY, PERCENT, DATE, DATE_TIME, TIME, SCIENTIFIC, etc.'),
      pattern: z.string().optional().describe('Custom format pattern (e.g. "#,##0.00", "yyyy-mm-dd")'),
      force: z.boolean().optional().describe('Skip the DATE/DATE_TIME small-integer warning check'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, type, pattern, force, account }) => {
    const isDateType = type === 'DATE' || type === 'DATE_TIME';
    const warning = isDateType && !force
      ? await checkDateFormatTarget(spreadsheetId, range, account)
      : null;
    const args: GogArg[] = ['sheets', 'number-format', pos(spreadsheetId), pos(range)];
    if (type) args.push(`--type=${type}`);
    if (pattern) args.push(`--pattern=${pattern}`);
    const result = await runOrDiagnose(args, { account });
    if (warning) {
      return { ...result, content: [{ type: 'text' as const, text: `${warning}\n\n${resultText(result) ?? ''}` }] };
    }
    return result;
  });

  server.registerTool('gog_sheets_read_format', {
    description: 'Read cell formatting for a range.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to read formatting from'),
      effective: z.boolean().optional().describe('Return effective (computed) format including inherited styles'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, effective, account }) => {
    const args: GogArg[] = ['sheets', 'read-format', pos(spreadsheetId), pos(range)];
    if (effective) args.push('--effective');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_resize_columns', {
    description: 'Resize column widths. Use --auto for auto-fit or --width for a specific pixel width.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      columns: z.string().describe('Column range (e.g. A:C, or Sheet1!A:C)'),
      width: z.number().optional().describe('Width in pixels'),
      auto: z.boolean().optional().describe('Auto-fit column width to content'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, columns, width, auto, account }) => {
    const args: GogArg[] = ['sheets', 'resize-columns', pos(spreadsheetId), pos(columns)];
    if (width !== undefined) args.push(`--width=${width}`);
    if (auto) args.push('--auto');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_resize_rows', {
    description: 'Resize row heights. Use --auto for auto-fit or --height for a specific pixel height.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      rows: z.string().describe('Row range (e.g. 1:10, or Sheet1!1:10)'),
      height: z.number().optional().describe('Height in pixels'),
      auto: z.boolean().optional().describe('Auto-fit row height to content'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, rows, height, auto, account }) => {
    const args: GogArg[] = ['sheets', 'resize-rows', pos(spreadsheetId), pos(rows)];
    if (height !== undefined) args.push(`--height=${height}`);
    if (auto) args.push('--auto');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_notes', {
    description: 'Read cell notes in a range.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to read notes from (e.g. Sheet1!A1:B5)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, account }) => {
    return runOrDiagnose(['sheets', 'notes', pos(spreadsheetId), pos(range)], { account });
  });

  server.registerTool('gog_sheets_update_note', {
    description: 'Add, update, or clear a cell note. Pass an empty string to clear the note.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Cell or range to set the note on (e.g. Sheet1!A1)'),
      note: z.string().describe('Note text (empty string clears the note). Large notes are written to a temp file and passed to gog as --note-file automatically.'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, note, account }) => {
    // payloadArg keeps normal notes on `--note=` and spills a large one to a
    // temp file passed as `--note-file`, so it can't blow the argv size cap.
    // The wrapper exposes no noteFile param, so there is no both-flags case to
    // guard here (gog would accept both anyway, letting the file win).
    return runOrDiagnose(
      ['sheets', 'update-note', pos(spreadsheetId), pos(range), payloadArg('note', 'note-file', note)],
      { account },
    );
  });

  server.registerTool('gog_sheets_links', {
    description: 'List hyperlinks in a range.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to scan for hyperlinks (e.g. Sheet1!A1:Z100)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, account }) => {
    // `get` is gog's default (`withargs`) subcommand of `sheets links`, so this IS `sheets links get`; it is not wrapped twice.
    return runOrDiagnose(['sheets', 'links', pos(spreadsheetId), pos(range)], { account });
  });

  server.registerTool('gog_sheets_links_set', {
    description:
      'Set cell hyperlinks in a Google Sheet. Three modes: (1) single link — pass cell + url (+ optional text); ' +
      '(2) multi-link cell — pass cell + runsJson, a JSON array of rich-text runs (a run with an empty uri is plain text); ' +
      '(3) batch — pass cellsJson, a JSON array of {cell,url,text} or {cell,runs:[...]} objects written in one request.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      cell: z.string().optional().describe('Target cell in A1 notation (e.g. Sheet1!B2). Used by single-link and runsJson modes; omit for batch (cellsJson).'),
      url: z.string().optional().describe('Hyperlink URL for single-link mode'),
      text: z.string().optional().describe('Display text for single-link mode (defaults to the URL when omitted)'),
      runsJson: z.string().optional().describe('Multi-link cell: JSON array of runs, e.g. [{"text":"Act A","uri":"https://a"},{"text":" / "},{"text":"Act B","uri":"https://b"}]. A run with an empty uri is plain text.'),
      cellsJson: z.string().optional().describe('Batch: JSON array of {cell,url,text} or {cell,runs:[{text,uri}]} objects, written in one request. Inline JSON or @file (a path gog reads itself — cheaper than inlining a large batch). gog also accepts @- for stdin, but this server never writes to gog\'s stdin, so @- would hang until the call times out.'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, cell, url, text, runsJson, cellsJson, account }) => {
    if (cellsJson) confineAtFile(cellsJson, 'cellsJson');
    const args: GogArg[] = ['sheets', 'links', 'set', pos(spreadsheetId)];
    if (cell) args.push(pos(cell));
    if (url) args.push(pos(url));
    if (text) args.push(pos(text));
    if (runsJson) args.push(`--runs-json=${runsJson}`);
    if (cellsJson) args.push(`--cells-json=${cellsJson}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_validation_get', {
    description: 'Read the data-validation rules (dropdowns, checkboxes, number/date conditions, custom formulas) applied to a range.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to inspect (e.g. Sheet1!A1:A10)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, account }) => {
    return runOrDiagnose(['sheets', 'validation', 'get', pos(spreadsheetId), pos(range)], { account });
  });

  server.registerTool('gog_sheets_validation_set', {
    description: 'Set a data-validation rule on a range — dropdowns (ONE_OF_LIST / ONE_OF_RANGE), checkboxes (BOOLEAN), number/date conditions, or custom formulas. Overwrites any existing rule on the range. Repeat values for list entries or between-bounds.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to apply the rule to (e.g. Sheet1!A1:A10)'),
      type: z.string().describe('Condition type, e.g. ONE_OF_LIST, ONE_OF_RANGE, NUMBER_BETWEEN, NUMBER_GREATER, DATE_AFTER, BOOLEAN, CUSTOM_FORMULA'),
      values: z.array(z.string()).optional().describe('Condition values (repeatable): list entries for ONE_OF_LIST, two bounds for *_BETWEEN, a range for ONE_OF_RANGE, a formula for CUSTOM_FORMULA'),
      strict: z.boolean().optional().describe('Reject invalid input instead of showing a warning'),
      inputMessage: z.string().optional().describe('Message shown when the cell is selected'),
      showCustomUi: z.boolean().optional().describe('Show dropdown or checkbox UI where supported'),
      filteredRowsIncluded: z.boolean().optional().describe('Apply the rule to filtered rows too; required for table-managed dropdown columns'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, type, values, strict, inputMessage, showCustomUi, filteredRowsIncluded, account }) => {
    const args: GogArg[] = ['sheets', 'validation', 'set', pos(spreadsheetId), pos(range), `--type=${type}`];
    if (values) for (const v of values) args.push(`--value=${v}`);
    if (strict) args.push('--strict');
    if (inputMessage) args.push(`--input-message=${inputMessage}`);
    if (showCustomUi) args.push('--show-custom-ui');
    if (filteredRowsIncluded) args.push('--filtered-rows-included');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_validation_clear', {
    description: 'Remove all data-validation rules from a range.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to clear (e.g. Sheet1!A1:A10)'),
      filteredRowsIncluded: z.boolean().optional().describe('Clear rules from filtered rows too; required for table-managed dropdown columns'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, filteredRowsIncluded, account }) => {
    const args: GogArg[] = ['sheets', 'validation', 'clear', pos(spreadsheetId), pos(range)];
    if (filteredRowsIncluded) args.push('--filtered-rows-included');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_delete_dimension', {
    description: 'Delete a span of rows or columns, table-aware: intersecting table objects are preserved (shrunk) along with their remaining data, instead of being corrupted as with a raw DeleteDimension batch update. Target by A1 range (e.g. Sheet1!5:7 or Sheet1!C:D) or by sheet name plus start/end.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      rangeOrSheet: z.string().describe('A1 range covering the rows/columns to delete, or a sheet name (then start/end are required)'),
      dimension: z.enum(['ROWS', 'COLUMNS']).describe('Dimension to delete'),
      start: z.number().int().optional().describe('First row/column to delete (1-based, inclusive; required with a sheet-name target)'),
      end: z.number().int().optional().describe('Last row/column to delete (1-based, inclusive; required with a sheet-name target)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, rangeOrSheet, dimension, start, end, account }) => {
    const args: GogArg[] = ['sheets', 'delete-dimension', pos(spreadsheetId), pos(rangeOrSheet), `--dimension=${dimension}`];
    if (start !== undefined) args.push(`--start=${start}`);
    if (end !== undefined) args.push(`--end=${end}`);
    args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_named_ranges_list', {
    description: 'List all named ranges in a spreadsheet.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, account }) => {
    return runOrDiagnose(['sheets', 'named-ranges', 'list', pos(spreadsheetId)], { account });
  });

  server.registerTool('gog_sheets_named_ranges_get', {
    description: 'Get a named range by name or ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      nameOrId: z.string().describe('Named range name or ID'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, nameOrId, account }) => {
    return runOrDiagnose(['sheets', 'named-ranges', 'get', pos(spreadsheetId), pos(nameOrId)], { account });
  });

  server.registerTool('gog_sheets_named_ranges_add', {
    description: 'Create a new named range.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      name: z.string().describe('Name for the range'),
      range: z.string().describe('Cell range (e.g. Sheet1!A1:B10)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, name, range, account }) => {
    return runOrDiagnose(['sheets', 'named-ranges', 'add', pos(spreadsheetId), pos(name), pos(range)], { account });
  });

  server.registerTool('gog_sheets_named_ranges_update', {
    description: 'Update a named range (change its name, range, or both).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      nameOrId: z.string().describe('Current named range name or ID'),
      name: z.string().optional().describe('New name'),
      range: z.string().optional().describe('New cell range'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, nameOrId, name, range, account }) => {
    const args: GogArg[] = ['sheets', 'named-ranges', 'update', pos(spreadsheetId), pos(nameOrId)];
    if (name) args.push(`--name=${name}`);
    if (range) args.push(`--range=${range}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_named_ranges_delete', {
    description: 'Delete a named range.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      nameOrId: z.string().describe('Named range name or ID to delete'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, nameOrId, account }) => {
    return runOrDiagnose(['sheets', 'named-ranges', 'delete', pos(spreadsheetId), pos(nameOrId)], { account });
  });

  server.registerTool('gog_sheets_batch_update', {
    description: 'Update values in multiple ranges with one Sheets API request. dataJson is a JSON array of {range, values} objects — pass it inline as a literal JSON string. Atomic — either all ranges update or none do. (The CLI also accepts "@/path/to/file.json", but that file is read on the gog server\'s filesystem, not the caller\'s, so inline JSON is the right form for remote MCP callers.)',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataJson: z.string().describe('Value ranges as an inline JSON array, e.g. [{"range":"Sheet1!A1:B2","values":[["a","b"]]}]. (An "@/path" form is read on the gog server filesystem, not yours — inline the JSON instead.)'),
      input: z.enum(['RAW', 'USER_ENTERED']).optional().describe('Value input option (default: USER_ENTERED)'),
      includeValuesInResponse: z.boolean().optional().describe('Include updated values in the response'),
      responseRender: z.enum(['FORMATTED_VALUE', 'UNFORMATTED_VALUE', 'FORMULA']).optional().describe('Response value render option'),
      responseDateTimeRender: z.enum(['SERIAL_NUMBER', 'FORMATTED_STRING']).optional().describe('Response date/time render option'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, dataJson, input, includeValuesInResponse, responseRender, responseDateTimeRender, account }) => {
    confineAtFile(dataJson, 'dataJson');
    const args: GogArg[] = ['sheets', 'batch-update', pos(spreadsheetId), `--data-json=${dataJson}`];
    if (input) args.push(`--input=${input}`);
    if (includeValuesInResponse) args.push('--include-values-in-response');
    if (responseRender) args.push(`--response-render=${responseRender}`);
    if (responseDateTimeRender) args.push(`--response-date-time-render=${responseDateTimeRender}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_import', {
    description: 'Write CSV or TSV into a bounded range of an existing sheet. Every cell is stored as literal text: "=A1" stays '
      + 'text and "007" keeps its zeros. Input larger than the range is refused. With matchHeaders, the input\'s header row is '
      + 'matched to the sheet\'s and only those columns are written.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Bounded destination including the sheet name, e.g. "Sheet1!A1:D500". With matchHeaders its first row is the header row.'),
      content: z.string().optional().describe('The CSV/TSV text itself. Pass exactly one of content or file.'),
      file: z.string().optional().describe('Path to a CSV/TSV file on the gog server, inside its GOG_FILE_ROOTS directories. Use content on a hosted deployment.'),
      format: z.enum(['csv', 'tsv']).optional().describe('Input format (default: csv)'),
      matchHeaders: z.boolean().optional().describe('Match input columns to the sheet\'s header names and leave the other columns alone'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, content, file, format, matchHeaders, account }) => {
    if ((content === undefined) === (file === undefined)) throw new Error('Pass exactly one of content or file.');
    const args: GogArg[] = ['sheets', 'import', pos(spreadsheetId), pos(range)];
    if (file !== undefined) args.push(`--file=${confinePath(file, 'file')}`);
    else args.push({ kind: 'file', flag: 'file', contents: content as string, ext: format ?? 'csv' });
    if (format) args.push(`--format=${format}`);
    if (matchHeaders) args.push('--match-headers');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_upsert', {
    description: 'Update rows by key and add the ones that are missing. Each input row is matched on a unique text key column; '
      + 'only the listed columns are written. Previews by default (`plan` lists each cell it would write); set apply to write. '
      + 'Nothing is written if the table changes while gog is planning.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Bounded table range including the sheet name and header row, e.g. "Sheet1!A1:F500". New rows must fit inside it.'),
      key: z.string().describe('Header of the unique text column to match rows on'),
      columns: z.array(z.string()).min(1).describe('Headers of the columns to write. A header containing a comma cannot be used.'),
      rowsJson: z.string().describe('JSON array of objects keyed by header, e.g. [{"SKU":"A-1","Price":9.5}]. Each needs the key, as a string; null leaves a cell alone. (An "@/path" form is read on the gog server, not your machine.)'),
      apply: z.boolean().optional().describe('Write the changes (default: preview only)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, key, columns, rowsJson, apply, account }) => {
    confineAtFile(rowsJson, 'rowsJson');
    assertInlineJsonFits(rowsJson, 'rowsJson');
    // gog splits --columns on commas with no escape.
    if (columns.some((c) => c.includes(','))) throw new Error('A column header containing a comma cannot be used: gog splits the list on commas.');
    const args: GogArg[] = [
      'sheets', 'upsert', pos(spreadsheetId), pos(range), `--key=${key}`, `--columns=${columns.join(',')}`, `--rows-json=${rowsJson}`,
    ];
    if (apply) args.push('--apply');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_reconcile', {
    description: 'Compare cells with the values they should hold, and optionally fix them. Previews by default: `changes` lists each '
      + 'cell that differs, with its current value and any formula it would replace. Set apply to write the values and read them '
      + 'back to check. Refuses cells it cannot safely replace, such as chips, rich text and array-formula results.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataJson: z.string().describe('JSON array of {range, values}, e.g. [{"range":"Sheet1!A1:B2","values":[["a",1],[null,""]]}]. null skips a cell, "" clears it. (An "@/path" form is read on the gog server, not your machine.)'),
      apply: z.boolean().optional().describe('Write the differences (default: preview only)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, dataJson, apply, account }) => {
    confineAtFile(dataJson, 'dataJson');
    assertInlineJsonFits(dataJson, 'dataJson');
    const args: GogArg[] = ['sheets', 'reconcile', pos(spreadsheetId), `--data-json=${dataJson}`];
    if (apply) args.push('--apply');
    // A failed read-back exits non-zero AFTER the write; its mismatches are on stdout.
    return runOrDiagnose(args, { account, includeStdoutOnError: true });
  });

  server.registerTool('gog_sheets_batch_request', {
    description: 'Submit a Google Sheets API structural request array atomically (for example addDimension, repeatCell, mergeCells, or updateSheetProperties). requestsJson must be a JSON array of Sheets API Request objects. Requests are previewed and require confirmation before submission. Use batch=<id> to append these requests to a persisted Sheets batch instead of submitting immediately.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      requestsJson: z.string().describe('JSON array of Google Sheets API Request objects, e.g. [{"addSheet":{"properties":{"title":"Archive"}}}]'),
      batch: z.string().optional().describe('Persisted Sheets batch ID; append requests without submitting yet'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ spreadsheetId, requestsJson, batch, account, confirmToken }, ctx) => {
    confineAtFile(requestsJson, 'requestsJson');
    let requests: unknown;
    try { requests = JSON.parse(requestsJson); } catch { throw new Error('requestsJson must be valid JSON'); }
    if (!Array.isArray(requests) || requests.length === 0) throw new Error('requestsJson must be a non-empty JSON array');
    if (Buffer.byteLength(requestsJson, 'utf8') > 100_000) throw new Error('requestsJson exceeds the 100 KB inline limit; split the requests across persisted batches');
    const args: GogArg[] = ['sheets', 'batch-request', pos(spreadsheetId), `--requests-json=${requestsJson}`];
    if (batch) {
      args.push(`--batch=${batch}`);
      return runOrDiagnose(args, { account });
    }
    const got = await runOrDiagnose(['sheets', 'metadata', pos(spreadsheetId), '--select=properties.title'], { account });
    if (got.isError) return got;
    const title = spreadsheetTitle(resultText(got));
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'sheets.batch-request',
      message: 'Review and confirm these structural changes to the spreadsheet:',
      confirmationLabel: 'Confirm submitting this atomic Sheets request batch.',
      details: {
        spreadsheet: { id: spreadsheetId, ...(title !== undefined ? { title } : {}) },
        requestCount: requests.length,
        requests,
      },
      fallback: {
        args: { spreadsheetId, requestsJson, batch, account },
        tool: 'gog_sheets_batch_request', account, confirmToken,
        subject: () => ({ target: spreadsheetId, payload: { requests }, preview: { requestCount: requests.length, requests } }),
      },
    });
    if (confirmation) return confirmation;
    args.push('--force');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_reorder_tab', {
    description: 'Move a tab to a specific 0-based position. `tab` is the tab name or numeric sheetId; `to=0` is the leftmost slot.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      tab: z.string().describe('Target tab by name or numeric sheet ID'),
      to: z.number().int().min(0).describe('Destination final 0-based tab index'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tab, to, account }) => {
    return runOrDiagnose(
      ['sheets', 'reorder-tab', pos(spreadsheetId), `--tab=${tab}`, `--to=${to}`],
      { account },
    );
  });

  // ---- Charts (gog 0.19.0) ----

  server.registerTool('gog_sheets_chart_list', {
    description: 'List embedded charts in a spreadsheet (chartId, type, position).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, account }) => {
    return runOrDiagnose(['sheets', 'chart', 'list', pos(spreadsheetId)], { account });
  });

  server.registerTool('gog_sheets_chart_get', {
    description: 'Get the full definition (spec + position) of a single chart by its numeric chart ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      chartId: z.string().describe('Numeric chart ID (from gog_sheets_chart_list)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, chartId, account }) => {
    return runOrDiagnose(['sheets', 'chart', 'get', pos(spreadsheetId), pos(chartId)], { account });
  });

  server.registerTool('gog_sheets_chart_create', {
    description: 'Create an embedded chart from a JSON spec. specJson is a Sheets API ChartSpec (or full EmbeddedChart) — inline or @/path/to/file.json. Anchor the chart with sheet + anchor (A1 cell), and optionally size it with width/height pixels.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      specJson: z.string().describe('ChartSpec or EmbeddedChart JSON (inline or @file)'),
      sheet: z.string().optional().describe('Sheet name for the anchor (resolved to sheetId)'),
      anchor: z.string().optional().describe('Anchor cell in A1 notation (e.g. A1, E10)'),
      width: z.number().optional().describe('Chart width in pixels (default: 600)'),
      height: z.number().optional().describe('Chart height in pixels (default: 371)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, specJson, sheet, anchor, width, height, account }) => {
    const args: GogArg[] = ['sheets', 'chart', 'create', pos(spreadsheetId), `--spec-json=${specJson}`];
    if (sheet) args.push(`--sheet=${sheet}`);
    if (anchor) args.push(`--anchor=${anchor}`);
    if (width !== undefined) args.push(`--width=${width}`);
    if (height !== undefined) args.push(`--height=${height}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_chart_update', {
    description: 'Replace a chart spec by chart ID. specJson is a Sheets API ChartSpec (or full EmbeddedChart) — inline or @/path/to/file.json.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      chartId: z.string().describe('Numeric chart ID to update'),
      specJson: z.string().describe('ChartSpec or EmbeddedChart JSON (inline or @file)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, chartId, specJson, account }) => {
    return runOrDiagnose(
      ['sheets', 'chart', 'update', pos(spreadsheetId), pos(chartId), `--spec-json=${specJson}`],
      { account },
    );
  });

  server.registerTool('gog_sheets_chart_delete', {
    description: 'Delete a chart by its numeric chart ID.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      chartId: z.string().describe('Numeric chart ID to delete'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, chartId, account }) => {
    return runOrDiagnose(['sheets', 'chart', 'delete', pos(spreadsheetId), pos(chartId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  // ---- Tables (gog 0.19.0) ----

  server.registerTool('gog_sheets_table_list', {
    description: 'List Google Sheets tables in a spreadsheet (tableId, name, range).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, account }) => {
    return runOrDiagnose(['sheets', 'table', 'list', pos(spreadsheetId)], { account });
  });

  server.registerTool('gog_sheets_table_get', {
    description: 'Get a single Google Sheets table (definition + columns) by its table ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      tableId: z.string().describe('Table ID (from gog_sheets_table_list)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tableId, account }) => {
    return runOrDiagnose(['sheets', 'table', 'get', pos(spreadsheetId), pos(tableId)], { account });
  });

  server.registerTool('gog_sheets_table_create', {
    description: 'Create a Google Sheets table over a range. columnsJson is a JSON array of column definitions (each {columnName, columnType?}); valid columnType values: TEXT, DOUBLE, BOOLEAN, DATE, DROPDOWN. Inline JSON or @/path/to/file.json.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range the table covers (e.g. Sheet1!A1:D20)'),
      name: z.string().describe('Table name'),
      columnsJson: z.string().describe('Column definitions as JSON array or @file (columnName + optional columnType)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, name, columnsJson, account }) => {
    return runOrDiagnose(
      ['sheets', 'table', 'create', pos(spreadsheetId), pos(range), `--name=${name}`, `--columns-json=${columnsJson}`],
      { account },
    );
  });

  server.registerTool('gog_sheets_table_append', {
    description: 'Append data rows to a table. valuesJson is a JSON 2D array of row values.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      tableId: z.string().describe('Table ID to append to'),
      valuesJson: z.string().describe('Values as JSON 2D array (e.g. [["a",1],["b",2]])'),
      input: z.enum(['RAW', 'USER_ENTERED']).optional().describe('Value input option (default: USER_ENTERED)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tableId, valuesJson, input, account }) => {
    const args: GogArg[] = ['sheets', 'table', 'append', pos(spreadsheetId), pos(tableId), `--values-json=${valuesJson}`];
    if (input) args.push(`--input=${input}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_table_clear', {
    description: 'Clear all data rows from a table (keeps the table and its columns).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      tableId: z.string().describe('Table ID to clear'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tableId, account }) => {
    return runOrDiagnose(['sheets', 'table', 'clear', pos(spreadsheetId), pos(tableId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_sheets_table_delete', {
    description:
      'Delete a Google Sheets table. WARNING: the underlying `gog`/Sheets behaviour is that deleting a table also DESTROYS every cell value in the table range — not just the table styling/columns. ' +
      'By default this tool prevents that data loss by emulating the Sheets UI\'s "Convert to range": it reads the table\'s cells (values AND formulas) first, deletes the table, then restores the data into the now-plain range. ' +
      'Formatting and banding are still lost; data-validation dropdowns are also not restored automatically, but you can snapshot them first with gog_sheets_validation_get and re-apply with gog_sheets_validation_set. ' +
      'Set keep_data=false to delete the table AND wipe its cell data (the raw destructive behaviour). To preserve everything, snapshot the whole spreadsheet first with gog_sheets_snapshot.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      tableId: z.string().describe('Table ID to delete'),
      keep_data: z.boolean().optional().describe(
        'Default true: preserve the table\'s cell values and formulas (read → delete → restore), emulating "Convert to range". Set false to delete the table AND its data.',
      ),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, tableId, keep_data = true, account }) => {
    if (!keep_data) {
      // Raw destructive delete: removes the table and its cell data. gog ≥ 0.23
      // requires --discard-data to confirm the cell wipe (--force only skips the
      // interactive confirmation; it does not authorize the data loss).
      return runOrDiagnose(['sheets', 'table', 'delete', pos(spreadsheetId), pos(tableId), '--discard-data', '--force'], { account });
    }

    // keep_data: emulate "Convert to range". Read the full table range with
    // formulas intact, then delete, then write the data back. If we can't read
    // the data first, refuse to delete — losing the backup is the whole risk.
    let range: string;
    let values: unknown[][];
    try {
      // `gog sheets table get` wraps the table under a top-level "table" key.
      const parsed = JSON.parse(await run(['sheets', 'table', 'get', pos(spreadsheetId), pos(tableId)], { account }));
      range = parsed.table?.a1;
      if (!range) throw new Error(`could not determine the table's range (no "a1" in table get output) for table ${tableId}`);
      const read = JSON.parse(await run(['sheets', 'get', pos(spreadsheetId), pos(range), '--render=FORMULA'], { account }));
      values = read.values ?? [];
    } catch (err) {
      return diagnose(err);
    }

    try {
      // We have already backed up the cells above, so --discard-data (required
      // by gog ≥ 0.23) is the intended path here — we re-write the data right
      // after.
      await run(['sheets', 'table', 'delete', pos(spreadsheetId), pos(tableId), '--discard-data', '--force'], { account });
    } catch (err) {
      // Table not deleted; cell data is untouched.
      return diagnose(err);
    }

    if (values.length > 0) {
      try {
        await run(['sheets', 'update', pos(spreadsheetId), pos(range), `--values-json=${JSON.stringify(values)}`], { account });
      } catch (err) {
        // The table is already gone but the restore write failed. Hand the
        // read-back data straight back so it can be re-applied manually rather
        // than silently lost.
        return rawTextResult(
          `Table ${tableId} was deleted, but restoring its data FAILED — re-apply the values below manually.\n\n` +
          `Range: ${range}\nValues: ${JSON.stringify(values)}\n\n` +
          `${errorText(err)}`,
        );
      }
    }

    return rawTextResult(`Deleted table ${tableId} and preserved ${values.length} row(s) of data (values + formulas) in ${range}.`);
  });

  // ---- Banding / alternating colors (gog 0.19.0) ----

  server.registerTool('gog_sheets_banding_list', {
    description: 'List alternating-color banded ranges. Optionally scope to a single sheet.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      sheet: z.string().optional().describe('Only list banding from this sheet'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, sheet, account }) => {
    const args: GogArg[] = ['sheets', 'banding', 'list', pos(spreadsheetId)];
    if (sheet) args.push(`--sheet=${sheet}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_banding_set', {
    description: 'Apply alternating colors to a range. Provide rowPropertiesJson and/or columnPropertiesJson — each a Sheets API BandingProperties JSON object ({headerColor, firstBandColor, secondBandColor, footerColor}). At least one is required.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to band (e.g. Sheet1!A1:D20)'),
      rowPropertiesJson: z.string().optional().describe('BandingProperties JSON for row colors'),
      columnPropertiesJson: z.string().optional().describe('BandingProperties JSON for column colors'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, rowPropertiesJson, columnPropertiesJson, account }) => {
    const args: GogArg[] = ['sheets', 'banding', 'set', pos(spreadsheetId), pos(range)];
    if (rowPropertiesJson) args.push(`--row-properties-json=${rowPropertiesJson}`);
    if (columnPropertiesJson) args.push(`--column-properties-json=${columnPropertiesJson}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_banding_clear', {
    description: 'Remove alternating-color banding. Pass id to remove a single banded range, or all:true with sheet to remove every banding on that sheet.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      id: z.number().optional().describe('Banded range ID to remove'),
      all: z.boolean().optional().describe('Remove all banding from the sheet (requires sheet)'),
      sheet: z.string().optional().describe('Sheet name (used with all:true)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, id, all, sheet, account }) => {
    const args: GogArg[] = ['sheets', 'banding', 'clear', pos(spreadsheetId)];
    if (id !== undefined) args.push(`--id=${id}`);
    if (all) args.push('--all');
    if (sheet) args.push(`--sheet=${sheet}`);
    args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse
    return runOrDiagnose(args, { account });
  });

  // ---- Basic filters (gog 0.33.0) ----

  server.registerTool('gog_sheets_filter_set', {
    description: 'Set a basic filter on a range (the filter/sort header Sheets shows on a data range). A sheet can hold one basic filter; replacing an existing one requires replace=true — without it, gog refuses rather than silently overwriting.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range to filter (A1 notation with sheet name, e.g. Sheet1!A1:C100, or a named range name)'),
      replace: z.boolean().optional().describe('Replace the sheet\'s existing basic filter if one is set (appends --force)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, replace, account }) => {
    const args: GogArg[] = ['sheets', 'filter', 'set', pos(spreadsheetId), pos(range)];
    if (replace) args.push('--force');
    return runOrDiagnose(args, { account });
  });

  // ---- Conditional formatting (gog 0.19.0) ----

  server.registerTool('gog_sheets_conditional_format_list', {
    description: 'List conditional formatting rules. Optionally scope to a single sheet.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      sheet: z.string().optional().describe('Only list rules from this sheet'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, sheet, account }) => {
    const args: GogArg[] = ['sheets', 'conditional-format', 'list', pos(spreadsheetId)];
    if (sheet) args.push(`--sheet=${sheet}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_conditional_format_add', {
    description: 'Add a conditional formatting rule to a range. Boolean rules: type picks the condition, expr is its value/formula (omit for blank/not-blank), formatJson is the CellFormat to apply when the condition matches (inline or @file); use formatFields to force-send zero/false fields (e.g. backgroundColor,textFormat.bold). Gradient rules (color scales): pass gradientRuleJson instead — a GradientRule JSON with minpoint/maxpoint (and optional midpoint), each {"color":{...},"type":"MIN|MAX|NUMBER|PERCENT|PERCENTILE","value":"..."}. The two modes are mutually exclusive.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      range: z.string().describe('Range the rule applies to (e.g. Sheet1!A1:A100)'),
      type: z.enum([
        'text-eq', 'text-contains', 'text-starts-with', 'text-ends-with',
        'number-eq', 'number-gt', 'number-gte', 'number-lt', 'number-lte',
        'blank', 'not-blank', 'custom-formula',
      ]).optional().describe('Boolean rule type (required unless gradientRuleJson is used)'),
      formatJson: z.string().optional().describe('CellFormat JSON to apply when a boolean rule matches (inline or @file; required with type)'),
      expr: z.string().optional().describe('Expression value or custom formula (omit for blank/not-blank)'),
      formatFields: z.string().optional().describe('Format field mask for force-sending zero/false fields (e.g. backgroundColor,textFormat.bold)'),
      gradientRuleJson: z.string().optional().describe('GradientRule JSON for gradient conditional formats (inline or @file; must include minpoint and maxpoint)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, range, type, formatJson, expr, formatFields, gradientRuleJson, account }) => {
    const args: GogArg[] = ['sheets', 'conditional-format', 'add', pos(spreadsheetId), pos(range)];
    if (type) args.push(`--type=${type}`);
    if (formatJson !== undefined) args.push(`--format-json=${formatJson}`);
    if (expr !== undefined) args.push(`--expr=${expr}`);
    if (formatFields) args.push(`--format-fields=${formatFields}`);
    if (gradientRuleJson !== undefined) args.push(`--gradient-rule-json=${gradientRuleJson}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_conditional_format_clear', {
    description: 'Remove conditional formatting rules from a sheet. Pass index to remove a single rule by its 0-based index, or all:true to remove every rule on the sheet.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      sheet: z.string().describe('Sheet name to clear rules from'),
      index: z.number().optional().describe('0-based rule index to remove'),
      all: z.boolean().optional().describe('Remove all conditional formatting rules from the sheet'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, sheet, index, all, account }) => {
    const args: GogArg[] = ['sheets', 'conditional-format', 'clear', pos(spreadsheetId), `--sheet=${sheet}`];
    if (index !== undefined) args.push(`--index=${index}`);
    if (all) args.push('--all');
    args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_snapshot', {
    description:
      'Make a backup copy of an entire spreadsheet — a one-call safety snapshot to take BEFORE a risky or destructive edit (table delete, bulk clear, large rewrite). ' +
      'Returns the new copy\'s file ID and URL; if the edit goes wrong, restore by copying the backup back or sharing it. The copy is independent — later edits to the original do not affect it.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID to back up'),
      name: z.string().describe('Name for the backup copy, e.g. "Budget — backup before table delete"'),
      parent: z.string().optional().describe('Destination folder ID for the copy (default: same location as the original)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, name, parent, account }) => {
    const args: GogArg[] = ['drive', 'copy', pos(spreadsheetId), pos(name)];
    if (parent) args.push(`--parent=${parent}`);
    return runOrDiagnose(args, { account });
  });

  // Connected Sheets (gog >= 0.37.0 for the reads, openclaw/gogcli#938; >= 0.38.0
  // for the writes further down, #1025-#1028). The five tools in this first
  // group are read-only: none of them changes a data source or starts a query.
  //
  // The scope is the thing to know before calling any of them: Google requires
  // https://www.googleapis.com/auth/bigquery.readonly whenever a Sheets
  // response CONTAINS BigQuery Connected Sheets data, and ordinary `sheets`
  // authorization deliberately does not ask for it. So an account that reads
  // every other part of this spreadsheet still gets a permission error here,
  // and re-authorizing is the only fix. gog's error names the scope and the
  // exact command; the note below is so the model does not first conclude the
  // spreadsheet has no data sources.
  const bigQueryScopeNote =
    ' BIGQUERY-BACKED SOURCES NEED AN EXTRA SCOPE: ordinary sheets authorization does not request ' +
    'https://www.googleapis.com/auth/bigquery.readonly, and Google refuses the whole response without it. A permission ' +
    'error here means the token is missing that scope, NOT that the spreadsheet has no data sources — re-authorize with ' +
    'gog_auth_add_url/gog_auth_add_complete (or gog_auth_add), keeping the account\'s EXISTING services selection and ' +
    'passing extraScopes=https://www.googleapis.com/auth/bigquery.readonly with forceConsent. Looker sources reuse the ' +
    'account\'s existing Looker link and need nothing extra.';

  server.registerTool('gog_sheets_datasource_list', {
    description:
      'List the Connected Sheets data sources in a spreadsheet (BigQuery or Looker), each joined with its DATA_SOURCE sheet ' +
      'and current execution status. This is the discovery call — start here to get the dataSourceId the describe tool wants. ' +
      'Deliberately does not print custom SQL; use gog_sheets_datasource_describe for that.' + bigQueryScopeNote,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, account }) => {
    return runOrDiagnose(['sheets', 'datasource', 'list', pos(spreadsheetId)], { account });
  });

  server.registerTool('gog_sheets_datasource_describe', {
    description:
      'Describe one Connected Sheets data source in full: the complete API DataSource spec (including the BigQuery raw query, ' +
      'which gog_sheets_datasource_list withholds), its sheet properties, its DataExecutionStatus and any refresh schedules. ' +
      'Refreshes are asynchronous and this tool cannot start one — poll it until state is SUCCEEDED or FAILED, and read the ' +
      'status error text when it is FAILED.' + bigQueryScopeNote,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataSourceId: z.string().describe('Data source ID, as reported by gog_sheets_datasource_list'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, dataSourceId, account }) => {
    return runOrDiagnose(['sheets', 'datasource', 'describe', pos(spreadsheetId), pos(dataSourceId)], { account });
  });

  server.registerTool('gog_sheets_datasource_table_list', {
    description:
      'List the data-source tables — "extracts" in the Sheets editor — anchored in a spreadsheet. A data-source table has NO ' +
      'id of its own in the Sheets API: its definition lives on its top-left cell, so every extract is identified by a ' +
      'sheet-qualified A1 anchor (e.g. "Extracts!B3"). That anchor is what the describe and read tools take. Filter with ' +
      'dataSourceId to see only one source\'s extracts.' + bigQueryScopeNote,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataSourceId: z.string().optional().describe('Only list tables belonging to this data source ID'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, dataSourceId, account }) => {
    const args: GogArg[] = ['sheets', 'datasource', 'table', 'list', pos(spreadsheetId)];
    if (dataSourceId) args.push(`--data-source-id=${dataSourceId}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_datasource_table_describe', {
    description:
      'Describe the data-source table (extract) anchored at an A1 cell: its source, configured columns, sort/filter spec and ' +
      'row limit. Read this before gog_sheets_datasource_table_read when you need to know what the columns MEAN — the read ' +
      'returns values, not the extract\'s definition.' + bigQueryScopeNote,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      anchor: z.string().describe('Sheet-qualified A1 anchor of the extract\'s top-left cell, e.g. "Extracts!B3". Get it from gog_sheets_datasource_table_list — an extract has no other identifier.'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, anchor, account }) => {
    return runOrDiagnose(['sheets', 'datasource', 'table', 'describe', pos(spreadsheetId), pos(anchor)], { account });
  });

  server.registerTool('gog_sheets_datasource_table_read', {
    description:
      'Read the values out of the data-source table (extract) anchored at an A1 cell. Bounded on purpose: at most maxRows data ' +
      'rows (gog default 1000) plus the header row, which is returned separately. The JSON reports "truncated": true when the ' +
      'configured extract can hold more rows than were returned — treat that exactly like a truncated search, i.e. do not ' +
      'conclude a value is absent from it; raise maxRows or narrow the extract instead. Use render=UNFORMATTED_VALUE for ' +
      'arithmetic (FORMATTED_VALUE returns display strings) or render=FORMULA to see the cell formulas.' + bigQueryScopeNote,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      anchor: z.string().describe('Sheet-qualified A1 anchor of the extract\'s top-left cell, e.g. "Extracts!B3" (from gog_sheets_datasource_table_list)'),
      maxRows: z.number().int().positive().optional().describe('Maximum data rows to read (gog default: 1000). The header row is returned separately and does not count against this.'),
      render: z.enum(['FORMATTED_VALUE', 'UNFORMATTED_VALUE', 'FORMULA']).optional().describe('How cell values are rendered (gog default: FORMATTED_VALUE)'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, anchor, maxRows, render, account }) => {
    const args: GogArg[] = ['sheets', 'datasource', 'table', 'read', pos(spreadsheetId), pos(anchor)];
    if (maxRows !== undefined) args.push(`--max-rows=${maxRows}`);
    if (render) args.push(`--render=${render}`);
    return runOrDiagnose(args, { account });
  });


  // Connected Sheets WRITES (gog >= 0.38.0, openclaw/gogcli#1025-#1028). The
  // 0.37.0 half of this surface could only look; these four change a source or
  // start a query, and they carry two costs the read tools do not:
  //
  //   1. Money. Every one of them (delete excepted) starts a BigQuery execution
  //      billed to --billing-project, so a careless refresh of a wide query is a
  //      real charge on someone's account.
  //   2. Asynchrony. add/update/refresh return a DataExecutionStatus, not data;
  //      the query keeps running after the call returns. gog_sheets_datasource_describe
  //      is how you find out whether it SUCCEEDED or FAILED.
  //
  // The BigQuery scope note applies here exactly as it does to the reads: the
  // mutation is a Sheets write, but the response still carries Connected Sheets
  // data, so Google demands bigquery.readonly for it too.
  const bigQueryChargeNote =
    ' COSTS MONEY AND RUNS ASYNCHRONOUSLY: this starts a BigQuery execution billed to the billing project, and returns ' +
    'once the execution has been REQUESTED — not once it has finished. Poll gog_sheets_datasource_describe until its ' +
    'dataExecutionStatus state is SUCCEEDED or FAILED before treating the data as current. Because it bills, it first asks ' +
    'the MCP host to show the user a confirmation prompt naming the spreadsheet, the query or table and the billing ' +
    'project; nothing runs unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION;

  server.registerTool('gog_sheets_datasource_add', {
    description:
      'Add a BigQuery Connected Sheets data source to a spreadsheet, creating its linked DATA_SOURCE sheet. Point it at ' +
      'EITHER a custom SQL query (query) OR an existing native table (dataset + table) — never both. billingProject is the ' +
      'BigQuery project charged for the query; tableProject only names which project OWNS the table, and defaults to the ' +
      'billing project. Returns the new dataSourceId, which every other datasource tool takes.' +
      bigQueryChargeNote + bigQueryScopeNote,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      billingProject: z.string().describe('Billing-enabled BigQuery project charged for this source\'s queries'),
      query: z.string().optional().describe('BigQuery SQL to run. Mutually exclusive with dataset/table/tableProject.'),
      dataset: z.string().optional().describe('BigQuery dataset ID of an existing table. Requires table; mutually exclusive with query.'),
      table: z.string().optional().describe('BigQuery table ID. Requires dataset; mutually exclusive with query.'),
      tableProject: z.string().optional().describe('BigQuery project that owns the table (default: the billing project). Only valid with dataset/table.'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ spreadsheetId, billingProject, query, dataset, table, tableProject, account, confirmToken }, ctx) => {
    const tableFlags = tableProject !== undefined || dataset !== undefined || table !== undefined;
    if (query !== undefined && tableFlags) {
      throw new Error('query and the table fields (dataset, table, tableProject) are mutually exclusive — a data source is backed by one or the other.');
    }
    if (query === undefined && !(dataset && table)) {
      throw new Error('Pass query, or both --dataset and --table (tableProject alone is not a table).');
    }
    const args: GogArg[] = ['sheets', 'datasource', 'add', pos(spreadsheetId), `--billing-project=${billingProject}`];
    if (query !== undefined) args.push(`--query=${query}`);
    if (tableProject) args.push(`--table-project=${tableProject}`);
    if (dataset) args.push(`--dataset=${dataset}`);
    if (table) args.push(`--table=${table}`);
    const source = query !== undefined ? { query } : { table: [tableProject ?? billingProject, dataset, table].join('.') };
    const confirmation = await confirmBilledExecution(ctx, {
      args: { spreadsheetId, billingProject, query, dataset, table, tableProject, account },
      tool: 'gog_sheets_datasource_add', action: 'sheets.datasource-add', account, confirmToken, spreadsheetId,
      target: spreadsheetId, view: { billingProject, ...source },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_datasource_update', {
    description:
      'Repoint an existing BigQuery Connected Sheets data source: new SQL for a query-backed source, a new dataset/table for ' +
      'a table-backed one, or a new billing project for either. Only the fields you pass are changed. You cannot convert a ' +
      'source between the two kinds — gog refuses SQL on a table source and table fields on a query source — so read ' +
      'gog_sheets_datasource_describe first if you are unsure which kind it is. Replacing the SQL DISCARDS the source\'s ' +
      'current results.' + bigQueryChargeNote + bigQueryScopeNote,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataSourceId: z.string().describe('Data source ID, as reported by gog_sheets_datasource_list'),
      billingProject: z.string().optional().describe('New billing-enabled BigQuery project to charge executions to'),
      query: z.string().optional().describe('Replacement SQL. Only valid on a query-backed source; mutually exclusive with the table fields.'),
      dataset: z.string().optional().describe('Replacement dataset ID. Only valid on a table-backed source.'),
      table: z.string().optional().describe('Replacement table ID. Only valid on a table-backed source.'),
      tableProject: z.string().optional().describe('Replacement project owning the table. Only valid on a table-backed source.'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ spreadsheetId, dataSourceId, billingProject, query, dataset, table, tableProject, account, confirmToken }, ctx) => {
    const tableFlags = tableProject !== undefined || dataset !== undefined || table !== undefined;
    if (query !== undefined && tableFlags) {
      throw new Error('query and the table fields (dataset, table, tableProject) are mutually exclusive — a data source is backed by one or the other.');
    }
    if (billingProject === undefined && query === undefined && !tableFlags) {
      throw new Error('nothing to update: pass billingProject, query, dataset, table or tableProject.');
    }
    const args: GogArg[] = ['sheets', 'datasource', 'update', pos(spreadsheetId), pos(dataSourceId)];
    if (billingProject !== undefined) args.push(`--billing-project=${billingProject}`);
    if (query !== undefined) args.push(`--query=${query}`);
    if (tableProject !== undefined) args.push(`--table-project=${tableProject}`);
    if (dataset !== undefined) args.push(`--dataset=${dataset}`);
    if (table !== undefined) args.push(`--table=${table}`);
    const changes = Object.fromEntries(Object.entries({ billingProject, query, tableProject, dataset, table }).filter(([, v]) => v !== undefined));
    const confirmation = await confirmBilledExecution(ctx, {
      args: { spreadsheetId, dataSourceId, billingProject, query, dataset, table, tableProject, account },
      tool: 'gog_sheets_datasource_update', action: 'sheets.datasource-update', account, confirmToken, spreadsheetId,
      target: `${spreadsheetId}/${dataSourceId}`, view: { dataSourceId, changes },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  // Refresh is why MIN_GOG_VERSION is what it is, across two gog releases.
  // 0.38.1 (openclaw/gogcli#1037) fixed the worse half: on 0.38.0 a batchUpdate
  // that came back with no RefreshDataSource reply produced an empty status
  // list and exit 0 — this tool would report a clean success for a billable
  // execution that may or may not have started, and the caller has no way to
  // tell the two apart. 0.38.1 fails instead, telling the caller to inspect the
  // source before retrying.
  //
  // 0.38.3 (openclaw/gogcli#1041) fixed the other half: the status references
  // that name WHAT refreshed dropped zero-valued sheet, row and column indexes,
  // so a source anchored at the first tab or at A1 came back without an
  // identifiable anchor — indistinguishable, to a caller reading JSON, from a
  // reference gog never resolved. Together they are the behaviour the
  // description below promises: a refresh either names what it touched or says
  // it failed.
  server.registerTool('gog_sheets_datasource_refresh', {
    description:
      'Re-run a Connected Sheets data source so its sheet and extracts pick up current BigQuery data. Google refuses to ' +
      'refresh a source whose previous execution FAILED; forceRefresh overrides that, which is what you want after fixing ' +
      'the underlying query or permissions.' + bigQueryChargeNote + bigQueryScopeNote,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataSourceId: z.string().describe('Data source ID, as reported by gog_sheets_datasource_list'),
      forceRefresh: z.boolean().optional().describe('Refresh even when the previous execution failed'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ spreadsheetId, dataSourceId, forceRefresh, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['sheets', 'datasource', 'refresh', pos(spreadsheetId), pos(dataSourceId)];
    if (forceRefresh) args.push('--force-refresh');
    const described = await runOrDiagnose(['sheets', 'datasource', 'describe', pos(spreadsheetId), pos(dataSourceId)], { account });
    if (described.isError) return described;
    const confirmation = await confirmBilledExecution(ctx, {
      args: { spreadsheetId, dataSourceId, forceRefresh, account },
      tool: 'gog_sheets_datasource_refresh', action: 'sheets.datasource-refresh', account, confirmToken, spreadsheetId,
      target: `${spreadsheetId}/${dataSourceId}`,
      view: { dataSourceId, ...dataSourceSnapshot(resultText(described)), forceRefresh: Boolean(forceRefresh) },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sheets_datasource_delete', {
    description:
      'Delete a Connected Sheets data source. This is WIDER than it sounds: it also deletes the source\'s linked ' +
      'DATA_SOURCE sheet, and unlinks every extract, chart and pivot table built on it elsewhere in the spreadsheet — ' +
      'objects on other tabs that the caller never named. Take gog_sheets_snapshot first if any of that matters. The ' +
      'BigQuery data itself is untouched; only the spreadsheet\'s connection to it goes away.' + bigQueryScopeNote,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      spreadsheetId: z.string().describe('Spreadsheet ID'),
      dataSourceId: z.string().describe('Data source ID, as reported by gog_sheets_datasource_list'),
      account: accountParam,
    }),
  }, async ({ spreadsheetId, dataSourceId, account }) => {
    // gog gates this delete behind a confirmation; the runner injects
    // --no-input, so without --force it refuses at runtime. Verified live
    // against gog 0.38.0: without --force it answers "refusing to delete
    // Connected Sheets data source … without --force (non-interactive)".
    return runOrDiagnose(['sheets', 'datasource', 'delete', pos(spreadsheetId), pos(dataSourceId), '--force'], { account });
  });

}
