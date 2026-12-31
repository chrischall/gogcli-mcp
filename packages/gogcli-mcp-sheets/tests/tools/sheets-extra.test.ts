import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraSheetsTools } from '../../src/tools/sheets-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return {
    ...actual,
    runOrDiagnose: vi.fn(),
    run: vi.fn(),
    diagnose: vi.fn(),
  };
});

// The billed datasource tools ask first (sheets-extra-gates.test.ts covers the prompts); here the user accepts.
const setupHandlers = () => createTestHarness(registerExtraSheetsTools, {
  elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
});

beforeEach(() => vi.clearAllMocks());

// 1. add-tab
describe('gog_sheets_add_tab', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_add_tab', { spreadsheetId: 'sid', tabName: 'NewTab' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'add-tab', pos('sid'), pos('NewTab')], { account: undefined });
  });

  it('forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_add_tab', { spreadsheetId: 'sid', tabName: 'T', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'add-tab', pos('sid'), pos('T')], { account: 'a@b.com' });
  });
});

// 2. delete-tab
describe('gog_sheets_delete_tab', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_delete_tab', { spreadsheetId: 'sid', tabName: 'OldTab' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'delete-tab', pos('sid'), pos('OldTab'), '--force'], { account: undefined });
  });
});

// 3. rename-tab
describe('gog_sheets_rename_tab', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_rename_tab', { spreadsheetId: 'sid', oldName: 'Old', newName: 'New' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'rename-tab', pos('sid'), pos('Old'), pos('New')], { account: undefined });
  });
});

// 4. copy
describe('gog_sheets_copy', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_copy', { spreadsheetId: 'sid', title: 'Copy' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'copy', pos('sid'), pos('Copy')], { account: undefined });
  });

  it('includes --parent when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_copy', { spreadsheetId: 'sid', title: 'Copy', parent: 'folderId' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'copy', pos('sid'), pos('Copy'), '--parent=folderId'], { account: undefined });
  });
});

// 5. export
describe('gog_sheets_export', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_export', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'export', pos('sid')], { account: undefined });
  });

  it('includes --format and --out when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_export', { spreadsheetId: 'sid', format: 'pdf', out: '/tmp/out.pdf' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'export', pos('sid'), '--format=pdf', '--out=/tmp/out.pdf'], { account: undefined });
  });

  it('includes --overwrite when requested', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_export', { spreadsheetId: 'sid', out: '/tmp/out.csv', overwrite: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'export', pos('sid'), '--out=/tmp/out.csv', '--overwrite'], { account: undefined });
  });
});

// 6. freeze
describe('gog_sheets_freeze', () => {
  it('calls runOrDiagnose with no optional flags', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_freeze', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'freeze', pos('sid')], { account: undefined });
  });

  it('includes --rows, --cols, --sheet when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_freeze', { spreadsheetId: 'sid', rows: 1, cols: 2, sheet: 'Data' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'freeze', pos('sid'), '--rows=1', '--cols=2', '--sheet=Data'], { account: undefined });
  });

  it('includes --rows=0 when rows is 0', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_freeze', { spreadsheetId: 'sid', rows: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'freeze', pos('sid'), '--rows=0'], { account: undefined });
  });
});

// 7. insert
describe('gog_sheets_insert', () => {
  it('shifts our 0-based start by +1 so the new dimension lands AT start (after:false)', async () => {
    // gog's positional <start> is 1-based and, without --after, it inserts *before* it,
    // so API start_index = positional - 1. To land at our 0-based start we send start+1.
    // start=5 → positional 6 → API start_index 5.
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'Sheet1', dimension: 'ROWS', start: 5 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('Sheet1'), pos('ROWS'), pos('6')], { account: undefined });
  });

  it('bug: start=1, after:false inserts before 0-based index 1 (new row 2), not at the top', async () => {
    // Regression for the reported "range.startIndex must be set" / wrong-placement bug.
    // start=1 → positional 2 → gog API start_index 1 (insert before the 2nd row).
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'ROWS', start: 1, count: 1 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('ROWS'), pos('2'), '--count=1'], { account: undefined });
  });

  it('shifts start by +1 when after:true so the new dimension lands AFTER start', async () => {
    // Issue #42: with after:true, start=0 means "insert after index 0" — i.e. land at index 1.
    // The MCP must compensate for the CLI's 1-based interpretation by passing start+1.
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'COLUMNS', start: 0, count: 3, after: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('COLUMNS'), pos('1'), '--count=3', '--after'], { account: undefined });
  });

  it('issue #42 acceptance: start=28, after:true leaves column 28 untouched (insertion lands at 29)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'COLUMNS', start: 28, after: true, count: 1 });
    // CLI is 1-based; with --after CLI uses startIndex = c.Start, so passing 29 → API startIndex=29.
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('COLUMNS'), pos('29'), '--count=1', '--after'], { account: undefined });
  });

  it('includes --count=0 when count is 0', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'ROWS', start: 0, count: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('ROWS'), pos('1'), '--count=0'], { account: undefined });
  });

  it('omits --after and sends start+1 so start=0 inserts at the very top (after:false)', async () => {
    // start=0 → positional 1 → gog API start_index 0. Sending positional 0 would make gog
    // reject the call outright ("start must be >= 1"), so the +1 shift is what makes a
    // top-of-sheet insert reachable at all.
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'ROWS', start: 0, after: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('ROWS'), pos('1')], { account: undefined });
  });

  it('passes --inherit-from-before=true when set', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'ROWS', start: 5, after: true, inheritFromBefore: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('ROWS'), pos('6'), '--after', '--inherit-from-before=true'], { account: undefined });
  });

  it('passes --inherit-from-before=false to inherit from the following neighbor', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_insert', { spreadsheetId: 'sid', sheet: 'S1', dimension: 'ROWS', start: 5, after: true, inheritFromBefore: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'insert', pos('sid'), pos('S1'), pos('ROWS'), pos('6'), '--after', '--inherit-from-before=false'], { account: undefined });
  });
});

describe('gog_sheets_copy_paste', () => {
  it('calls runOrDiagnose with required source/dest', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_copy_paste', { spreadsheetId: 'sid', source: 'Sheet1!A2:H71', dest: 'Sheet1!A2:H120' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'copy-paste', pos('sid'), pos('Sheet1!A2:H71'), pos('Sheet1!A2:H120')], { account: undefined });
  });

  it('appends --type and --transpose when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_copy_paste', { spreadsheetId: 'sid', source: 'A1:B2', dest: 'D1:E2', type: 'FORMULA', transpose: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'copy-paste', pos('sid'), pos('A1:B2'), pos('D1:E2'), '--type=FORMULA', '--transpose'], { account: undefined });
  });

  it('forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_copy_paste', { spreadsheetId: 'sid', source: 'A1', dest: 'B1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'copy-paste', pos('sid'), pos('A1'), pos('B1')], { account: 'a@b.com' });
  });
});

// 8. merge
describe('gog_sheets_merge', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_merge', { spreadsheetId: 'sid', range: 'A1:C3' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'merge', pos('sid'), pos('A1:C3')], { account: undefined });
  });

  it('includes --type when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_merge', { spreadsheetId: 'sid', range: 'A1:C3', type: 'MERGE_COLUMNS' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'merge', pos('sid'), pos('A1:C3'), '--type=MERGE_COLUMNS'], { account: undefined });
  });
});

// 9. unmerge
describe('gog_sheets_unmerge', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_unmerge', { spreadsheetId: 'sid', range: 'A1:C3' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'unmerge', pos('sid'), pos('A1:C3')], { account: undefined });
  });
});

// 10. format
describe('gog_sheets_format', () => {
  it('passes raw formatJson + formatFields through unchanged (escape hatch)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const fj = '{"textFormat":{"bold":true}}';
    await harness.callTool('gog_sheets_format', { spreadsheetId: 'sid', range: 'A1:B2', formatJson: fj, formatFields: 'textFormat.bold' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'format', pos('sid'), pos('A1:B2'), `--format-json=${fj}`, '--format-fields=textFormat.bold'],
      { account: undefined },
    );
  });

  it('passes raw formatJson without formatFields', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_format', { spreadsheetId: 'sid', range: 'A1', formatJson: '{}' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'format', pos('sid'), pos('A1'), '--format-json={}'],
      { account: undefined },
    );
  });

  it('composes named flags into CellFormat JSON + auto-computed fields', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_format', {
      spreadsheetId: 'sid', range: 'A1:C3',
      bold: true,
      backgroundColor: '#FFF5D9',
      wrapStrategy: 'WRAP',
      verticalAlignment: 'TOP',
    });
    const call = vi.mocked(lib.runOrDiagnose).mock.calls[0]!;
    const argv = call[0];
    expect(argv[0]).toBe('sheets');
    expect(argv[1]).toBe('format');
    expect(argv[2]).toEqual(pos('sid'));
    expect(argv[3]).toEqual(pos('A1:C3'));
    const fmtArg = (argv[4] as string).replace(/^--format-json=/, '');
    const parsed = JSON.parse(fmtArg);
    expect(parsed.textFormat.bold).toBe(true);
    expect(parsed.backgroundColor.red).toBeCloseTo(1.0);
    expect(parsed.backgroundColor.green).toBeCloseTo(245 / 255);
    expect(parsed.backgroundColor.blue).toBeCloseTo(217 / 255);
    expect(parsed.wrapStrategy).toBe('WRAP');
    expect(parsed.verticalAlignment).toBe('TOP');
    const fieldsArg = argv[5] as string;
    expect(fieldsArg).toMatch(/^--format-fields=/);
    expect(fieldsArg).toContain('textFormat.bold');
    expect(fieldsArg).toContain('backgroundColor');
    expect(fieldsArg).toContain('wrapStrategy');
    expect(fieldsArg).toContain('verticalAlignment');
  });

  it('composes all named flags including textColor + alignment', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_format', {
      spreadsheetId: 'sid', range: 'A1',
      italic: true,
      underline: true,
      strikethrough: true,
      fontSize: 14,
      fontFamily: 'Inter',
      textColor: '#FFF',
      horizontalAlignment: 'CENTER',
    });
    const call = vi.mocked(lib.runOrDiagnose).mock.calls[0]!;
    const fmtArg = (call[0][4] as string).replace(/^--format-json=/, '');
    const parsed = JSON.parse(fmtArg);
    expect(parsed.textFormat.italic).toBe(true);
    expect(parsed.textFormat.underline).toBe(true);
    expect(parsed.textFormat.strikethrough).toBe(true);
    expect(parsed.textFormat.fontSize).toBe(14);
    expect(parsed.textFormat.fontFamily).toBe('Inter');
    expect(parsed.textFormat.foregroundColor.red).toBeCloseTo(1);
    expect(parsed.textFormat.foregroundColor.green).toBeCloseTo(1);
    expect(parsed.textFormat.foregroundColor.blue).toBeCloseTo(1);
    expect(parsed.horizontalAlignment).toBe('CENTER');
  });

  it('rejects bad hex in textColor', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    // Thrown handler errors surface through the MCP RPC path as error results.
    const result = await harness.callTool('gog_sheets_format', { spreadsheetId: 'sid', range: 'A1', textColor: 'not-a-hex' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Invalid textColor/);
  });

  it('rejects bad hex in backgroundColor', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_format', { spreadsheetId: 'sid', range: 'A1', backgroundColor: 'orange' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Invalid backgroundColor/);
  });

  it('rejects no-op calls with neither flags nor formatJson', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_format', { spreadsheetId: 'sid', range: 'A1' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/requires at least one named flag/);
  });

  it('honors caller-provided formatFields when also using named flags', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_format', {
      spreadsheetId: 'sid', range: 'A1',
      bold: true,
      formatFields: 'textFormat.bold,textFormat.italic',
    });
    const call = vi.mocked(lib.runOrDiagnose).mock.calls[0]!;
    expect(call[0][5]).toBe('--format-fields=textFormat.bold,textFormat.italic');
  });
});

describe('gog_sheets_list_tabs', () => {
  it('uses metadata with a --select projection', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_list_tabs', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'metadata', pos('sid'), '--select=sheets.properties.sheetId,sheets.properties.title,sheets.properties.index,sheets.properties.gridProperties'],
      { account: undefined },
    );
  });
});

// 11. number-format
describe('gog_sheets_number_format', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A10' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'number-format', pos('sid'), pos('A1:A10')], { account: undefined });
  });

  it('includes --type and --pattern when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1', type: 'CURRENCY', pattern: '#,##0.00' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'number-format', pos('sid'), pos('A1'), '--type=CURRENCY', '--pattern=#,##0.00'], { account: undefined });
  });

  // Issue #43: warn when DATE/DATE_TIME format applied to small integers (silent 1899/1900 render).
  describe('DATE/DATE_TIME small-integer warning', () => {
    it('emits a warning when DATE applied to a range of small integers', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'Sheet1!A1:A3', values: [[1], [2], [3]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'Sheet1!A1:A3', type: 'DATE' });
      // Peek call goes out first.
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'get', pos('sid'), pos('Sheet1!A1:A3'), '--render=UNFORMATTED_VALUE'],
        { account: undefined },
      );
      // The format call still happens (warning is non-blocking).
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'number-format', pos('sid'), pos('Sheet1!A1:A3'), '--type=DATE'],
        { account: undefined },
      );
      const text = result.content[0].text;
      expect(text).toMatch(/warning/i);
      expect(text).toMatch(/1899|1900|day-serial|small integer/i);
      expect(text).toMatch(/force/);
    });

    it('also warns for DATE_TIME', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'Sheet1!A1:A2', values: [[5], [7]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'Sheet1!A1:A2', type: 'DATE_TIME' });
      expect(result.content[0].text).toMatch(/warning/i);
    });

    it('does not peek or warn when force:true', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"ok":true}'));
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'Sheet1!A1:A3', type: 'DATE', force: true });
      // Only the format call should fire — no peek.
      expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'number-format', pos('sid'), pos('Sheet1!A1:A3'), '--type=DATE'],
        { account: undefined },
      );
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('peeks and warns when force:false is passed explicitly (round-trips the no-force path)', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A3', values: [[1], [2], [3]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE', force: false });
      expect(lib.runOrDiagnose).toHaveBeenCalledTimes(2);
      expect(result.content[0].text).toMatch(/warning/i);
    });

    it('does not peek when type is not DATE/DATE_TIME', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"ok":true}'));
      await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'CURRENCY' });
      expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'number-format', pos('sid'), pos('A1:A3'), '--type=CURRENCY'],
        { account: undefined },
      );
    });

    it('does not warn when values include a large integer (>=10000)', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          // 45000 is a real day-serial (year ~2023) — legitimate date value.
          return rawTextResult(JSON.stringify({ range: 'A1:A2', values: [[1], [45000]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A2', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('does not warn when values include a negative integer (deltas/error codes, not day-serials)', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A3', values: [[1], [-5], [3]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('does not warn when values include non-integer numbers', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A2', values: [[1], [2.5]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A2', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('does not warn when range has no values (missing values key)', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A3' }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('does not warn when range has empty values array', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A3', values: [] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('does not warn when values are strings', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A2', values: [['hello'], ['world']] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A2', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('ignores null and empty cells when deciding to warn', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          // Real-world: nulls/empty strings interspersed with the ordinal ints.
          return rawTextResult(JSON.stringify({ range: 'A1:A4', values: [[1], [null], [''], [3]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A4', type: 'DATE' });
      expect(result.content[0].text).toMatch(/warning/i);
    });

    it('does not warn when every cell is null or empty (no small integers seen)', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1:A3', values: [[null], [''], [null]] }));
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('proceeds with format when peek fails (does not block)', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult('Error: something went wrong');
        }
        return rawTextResult('{"ok":true}');
      });
      const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
      // Format call should still happen.
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'number-format', pos('sid'), pos('A1:A3'), '--type=DATE'],
        { account: undefined },
      );
      // No warning emitted when peek didn't yield clear evidence.
      expect(result.content[0].text).not.toMatch(/warning/i);
    });

    it('forwards account on both peek and format calls', async () => {
      const harness = await setupHandlers();
      vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
        if (args[1] === 'get') {
          return rawTextResult(JSON.stringify({ range: 'A1', values: [[1]] }));
        }
        return rawTextResult('{}');
      });
      await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1', type: 'DATE', account: 'a@b.com' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'get', pos('sid'), pos('A1'), '--render=UNFORMATTED_VALUE'],
        { account: 'a@b.com' },
      );
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['sheets', 'number-format', pos('sid'), pos('A1'), '--type=DATE'],
        { account: 'a@b.com' },
      );
    });
  });
});

// 12. read-format
describe('gog_sheets_read_format', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_read_format', { spreadsheetId: 'sid', range: 'A1:B2' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'read-format', pos('sid'), pos('A1:B2')], { account: undefined });
  });

  it('includes --effective when true', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_read_format', { spreadsheetId: 'sid', range: 'A1', effective: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'read-format', pos('sid'), pos('A1'), '--effective'], { account: undefined });
  });

  it('omits --effective when false', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_read_format', { spreadsheetId: 'sid', range: 'A1', effective: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'read-format', pos('sid'), pos('A1')], { account: undefined });
  });
});

// 13. resize-columns
describe('gog_sheets_resize_columns', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_resize_columns', { spreadsheetId: 'sid', columns: 'A:C' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'resize-columns', pos('sid'), pos('A:C')], { account: undefined });
  });

  it('includes --width and --auto when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_resize_columns', { spreadsheetId: 'sid', columns: 'A:C', width: 200, auto: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'resize-columns', pos('sid'), pos('A:C'), '--width=200', '--auto'], { account: undefined });
  });

  it('includes --width=0 when width is 0', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_resize_columns', { spreadsheetId: 'sid', columns: 'A:A', width: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'resize-columns', pos('sid'), pos('A:A'), '--width=0'], { account: undefined });
  });
});

// 14. resize-rows
describe('gog_sheets_resize_rows', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_resize_rows', { spreadsheetId: 'sid', rows: '1:10' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'resize-rows', pos('sid'), pos('1:10')], { account: undefined });
  });

  it('includes --height and --auto when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_resize_rows', { spreadsheetId: 'sid', rows: '1:5', height: 40, auto: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'resize-rows', pos('sid'), pos('1:5'), '--height=40', '--auto'], { account: undefined });
  });

  it('includes --height=0 when height is 0', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_resize_rows', { spreadsheetId: 'sid', rows: '1:1', height: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'resize-rows', pos('sid'), pos('1:1'), '--height=0'], { account: undefined });
  });
});

// 15. notes
describe('gog_sheets_notes', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_notes', { spreadsheetId: 'sid', range: 'A1:B5' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'notes', pos('sid'), pos('A1:B5')], { account: undefined });
  });
});

// 16. update-note
describe('gog_sheets_update_note', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_update_note', { spreadsheetId: 'sid', range: 'A1', note: 'Hello' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'update-note', pos('sid'), pos('A1'), '--note=Hello'], { account: undefined });
  });

  it('passes empty string to clear note', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_update_note', { spreadsheetId: 'sid', range: 'A1', note: '' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'update-note', pos('sid'), pos('A1'), '--note='], { account: undefined });
  });

  it('spills a large note to a --note-file payload arg', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const big = 'n'.repeat(lib.PAYLOAD_INLINE_MAX + 1);
    await harness.callTool('gog_sheets_update_note', { spreadsheetId: 'sid', range: 'A1', note: big });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'update-note', pos('sid'), pos('A1'),
        { kind: 'file', flag: 'note-file', contents: big, ext: undefined }],
      { account: undefined },
    );
  });
});

// 17. links
describe('gog_sheets_links', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_links', { spreadsheetId: 'sid', range: 'A1:Z100' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'links', pos('sid'), pos('A1:Z100')], { account: undefined });
  });
});

// gog 0.23.0
describe('gog_sheets_links_set', () => {
  it('sets a single-cell hyperlink with cell/url/text positionals', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_links_set', { spreadsheetId: 'sid', cell: 'A1', url: 'https://x.com', text: 'Link' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'links', 'set', pos('sid'), pos('A1'), pos('https://x.com'), pos('Link')],
      { account: undefined },
    );
  });

  it('sets a multi-link cell with --runs-json', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_links_set', { spreadsheetId: 'sid', cell: 'B2', runsJson: '[{"text":"A","uri":"https://a"}]' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'links', 'set', pos('sid'), pos('B2'), '--runs-json=[{"text":"A","uri":"https://a"}]'],
      { account: undefined },
    );
  });

  it('sets batch hyperlinks with --cells-json', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_links_set', { spreadsheetId: 'sid', cellsJson: '[{"cell":"A1","url":"https://a"}]' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'links', 'set', pos('sid'), '--cells-json=[{"cell":"A1","url":"https://a"}]'],
      { account: undefined },
    );
  });

  // gog 0.35.0 (openclaw/gogcli#941) routes --cells-json through
  // resolveInlineOrFileBytes, so it now also accepts @file and @- (stdin).
  // The value is already passed through verbatim, so @file needs no code
  // change — only the param description, which currently tells the model it
  // must inline the whole array.
  it('forwards an @file --cells-json reference verbatim', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_links_set', { spreadsheetId: 'sid', cellsJson: '@/tmp/cells.json' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'links', 'set', pos('sid'), '--cells-json=@/tmp/cells.json'],
      { account: undefined },
    );
  });

  // runner.ts spawns gog without ever writing to or closing the child's stdin,
  // so `@-` blocks until the 30 s timeout rather than reading anything. The
  // description must steer callers away from it.
  it('cellsJson description documents @file and rules out @- stdin', async () => {
    const harness = await setupHandlers();
    const listed = (await harness.client.listTools()).tools.find((tool) => tool.name === 'gog_sheets_links_set');
    const properties = listed?.inputSchema.properties as Record<string, { description?: string }> | undefined;
    const desc = properties?.cellsJson?.description ?? '';
    expect(desc).toMatch(/@file/);
    expect(desc).toMatch(/@-/);
  });
});

// 18. named-ranges list
describe('gog_sheets_named_ranges_list', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_named_ranges_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'named-ranges', 'list', pos('sid')], { account: undefined });
  });
});

// 19. named-ranges get
describe('gog_sheets_named_ranges_get', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_named_ranges_get', { spreadsheetId: 'sid', nameOrId: 'MyRange' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'named-ranges', 'get', pos('sid'), pos('MyRange')], { account: undefined });
  });
});

// 20. named-ranges add
describe('gog_sheets_named_ranges_add', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_named_ranges_add', { spreadsheetId: 'sid', name: 'Totals', range: 'Sheet1!A1:B10' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'named-ranges', 'add', pos('sid'), pos('Totals'), pos('Sheet1!A1:B10')], { account: undefined });
  });
});

// 21. named-ranges update
describe('gog_sheets_named_ranges_update', () => {
  it('calls runOrDiagnose with no optional flags', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_named_ranges_update', { spreadsheetId: 'sid', nameOrId: 'MyRange' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'named-ranges', 'update', pos('sid'), pos('MyRange')], { account: undefined });
  });

  it('includes --name and --range when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_named_ranges_update', { spreadsheetId: 'sid', nameOrId: 'MyRange', name: 'NewName', range: 'Sheet1!C1:D5' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'named-ranges', 'update', pos('sid'), pos('MyRange'), '--name=NewName', '--range=Sheet1!C1:D5'], { account: undefined });
  });
});

// 22. named-ranges delete
describe('gog_sheets_named_ranges_delete', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_named_ranges_delete', { spreadsheetId: 'sid', nameOrId: 'OldRange' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'named-ranges', 'delete', pos('sid'), pos('OldRange')], { account: undefined });
  });
});

// 23. batch-update (gog 0.18.0)
describe('gog_sheets_batch_update', () => {
  it('passes --data-json and required spreadsheetId', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const data = '[{"range":"Sheet1!A1:B1","values":[["a","b"]]}]';
    await harness.callTool('gog_sheets_batch_update', { spreadsheetId: 'sid', dataJson: data });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'batch-update', pos('sid'), `--data-json=${data}`],
      { account: undefined },
    );
  });

  it('passes optional --input, --include-values-in-response, --response-render, --response-date-time-render', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_batch_update', {
      spreadsheetId: 'sid',
      dataJson: '[]',
      input: 'RAW',
      includeValuesInResponse: true,
      responseRender: 'FORMULA',
      responseDateTimeRender: 'FORMATTED_STRING',
      account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'sheets', 'batch-update', pos('sid'),
        '--data-json=[]',
        '--input=RAW',
        '--include-values-in-response',
        '--response-render=FORMULA',
        '--response-date-time-render=FORMATTED_STRING',
      ],
      { account: 'a@b.com' },
    );
  });

  it('omits --include-values-in-response when false', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_batch_update', {
      spreadsheetId: 'sid', dataJson: '[]', includeValuesInResponse: false,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'batch-update', pos('sid'), '--data-json=[]'],
      { account: undefined },
    );
  });
});

describe('gog_sheets_batch_request', () => {
  it('opens a revision-locked Sheets batch', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_batch_begin', { spreadsheetId: 'sid', name: 'quarterly' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['batch', 'begin', '--service=sheets', '--spreadsheet=sid', '--name=quarterly'], { account: undefined });
    await harness.callTool('gog_sheets_batch_begin', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['batch', 'begin', '--service=sheets', '--spreadsheet=sid'], { account: undefined });
  });

  it('shows and confirms the queued requests before ending a batch', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"requests":[{"addSheet":{}}]}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_batch_end', { batchId: 'batch-1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['batch', 'show', pos('batch-1')], { account: undefined });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['batch', 'end', pos('batch-1'), '--force'], { account: undefined });
  });

  it('does not end a batch when the preview fails or is too large', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue({ isError: true, content: [{ type: 'text', text: 'failed' }] });
    const harness = await setupHandlers();
    expect((await harness.callTool('gog_sheets_batch_end', { batchId: 'batch-1' })).isError).toBe(true);
    expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('x'.repeat(100_001)));
    expect((await harness.callTool('gog_sheets_batch_end', { batchId: 'batch-1' })).isError).toBe(true);
    expect(lib.runOrDiagnose).toHaveBeenCalledTimes(2);
  });

  it('refuses to submit when gog returns no batch preview', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue({ content: [] });
    const harness = await setupHandlers();
    expect((await harness.callTool('gog_sheets_batch_end', { batchId: 'batch-1' })).isError).toBe(true);
    expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
  });

  it('confirms an unprompted client using a one-time token bound to the queued requests', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"requests":[{"addSheet":{}}]}'));
    const harness = await createTestHarness(registerExtraSheetsTools);
    const preview = await harness.callTool('gog_sheets_batch_end', { batchId: 'batch-1' });
    const payload = JSON.parse(preview.content[0]!.text!);
    await harness.callTool('gog_sheets_batch_end', { batchId: 'batch-1', confirmToken: payload.confirmToken });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['batch', 'end', pos('batch-1'), '--force'], { account: undefined });
    delete process.env.MCP_CONFIRM_MODE;
  });

  it('confirms and submits a structural request array atomically', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"properties":{"title":"Plan"}}'));
    const harness = await setupHandlers();
    const requestsJson = '[{"addSheet":{"properties":{"title":"Archive"}}}]';
    await harness.callTool('gog_sheets_batch_request', { spreadsheetId: 'sid', requestsJson });
    expect(lib.runOrDiagnose).toHaveBeenNthCalledWith(1,
      ['sheets', 'metadata', pos('sid'), '--select=properties.title'], { account: undefined });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'batch-request', pos('sid'), `--requests-json=${requestsJson}`, '--force'], { account: undefined });
  });

  it('appends requests to a persisted batch without submitting or prompting', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const requestsJson = '[{"addSheet":{"properties":{"title":"Archive"}}}]';
    await harness.callTool('gog_sheets_batch_request', { spreadsheetId: 'sid', requestsJson, batch: 'batch-1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'batch-request', pos('sid'), `--requests-json=${requestsJson}`, '--batch=batch-1'], { account: undefined });
  });

  it('rejects malformed or empty request arrays before calling gog', async () => {
    const harness = await setupHandlers();
    const malformed = await harness.callTool('gog_sheets_batch_request', { spreadsheetId: 'sid', requestsJson: '{' });
    expect(malformed.isError).toBe(true);
    const empty = await harness.callTool('gog_sheets_batch_request', { spreadsheetId: 'sid', requestsJson: '[]' });
    expect(empty.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('rejects request payloads that exceed the safe argv size', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_batch_request', {
      spreadsheetId: 'sid', requestsJson: JSON.stringify([{ updateCells: { userEnteredValue: { stringValue: 'x'.repeat(100_001) } } }]),
    });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('does not submit if the title lookup fails', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue({ isError: true, content: [{ type: 'text', text: 'failed' }] });
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_batch_request', { spreadsheetId: 'sid', requestsJson: '[{"addSheet":{}}]' });
    expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
  });

  it('confirms by spreadsheet ID when metadata has no title', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_batch_request', { spreadsheetId: 'sid', requestsJson: '[{"addSheet":{}}]' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'batch-request', pos('sid'), '--requests-json=[{"addSheet":{}}]', '--force'], { account: undefined });
  });

  it('uses a one-time token when the client cannot prompt', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"properties":{"title":"Plan"}}'));
    const harness = await createTestHarness(registerExtraSheetsTools);
    const args = { spreadsheetId: 'sid', requestsJson: '[{"addSheet":{"properties":{"title":"Archive"}}}]' };
    const preview = await harness.callTool('gog_sheets_batch_request', args);
    const payload = JSON.parse(preview.content[0]!.text!);
    await harness.callTool('gog_sheets_batch_request', { ...args, confirmToken: payload.confirmToken });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'batch-request', pos('sid'), `--requests-json=${args.requestsJson}`, '--force'], { account: undefined });
    delete process.env.MCP_CONFIRM_MODE;
  });
});

// 24. reorder-tab (gog 0.18.0)
describe('gog_sheets_reorder_tab', () => {
  it('passes --tab and --to', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_reorder_tab', { spreadsheetId: 'sid', tab: 'Data', to: 2 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'reorder-tab', pos('sid'), '--tab=Data', '--to=2'],
      { account: undefined },
    );
  });

  it('sends --to=0 explicitly to reach the leftmost position', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_reorder_tab', { spreadsheetId: 'sid', tab: '123', to: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'reorder-tab', pos('sid'), '--tab=123', '--to=0'],
      { account: undefined },
    );
  });

  it('forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_reorder_tab', { spreadsheetId: 'sid', tab: 'Data', to: 1, account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'reorder-tab', pos('sid'), '--tab=Data', '--to=1'],
      { account: 'a@b.com' },
    );
  });
});

// 25. chart list (gog 0.19.0)
describe('gog_sheets_chart_list', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'chart', 'list', pos('sid')], { account: undefined });
  });

  it('forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_list', { spreadsheetId: 'sid', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'chart', 'list', pos('sid')], { account: 'a@b.com' });
  });
});

// 26. chart get
describe('gog_sheets_chart_get', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_get', { spreadsheetId: 'sid', chartId: '12345' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'chart', 'get', pos('sid'), pos('12345')], { account: undefined });
  });
});

// 27. chart create
describe('gog_sheets_chart_create', () => {
  it('calls runOrDiagnose with only --spec-json', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const spec = '{"basicChart":{"chartType":"COLUMN"}}';
    await harness.callTool('gog_sheets_chart_create', { spreadsheetId: 'sid', specJson: spec });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'chart', 'create', pos('sid'), `--spec-json=${spec}`],
      { account: undefined },
    );
  });

  it('includes --sheet, --anchor, --width, --height when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_create', {
      spreadsheetId: 'sid', specJson: '{}', sheet: 'Data', anchor: 'E10', width: 800, height: 400,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'chart', 'create', pos('sid'), '--spec-json={}', '--sheet=Data', '--anchor=E10', '--width=800', '--height=400'],
      { account: undefined },
    );
  });

  it('includes --width=0 and --height=0 when zero', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_create', { spreadsheetId: 'sid', specJson: '{}', width: 0, height: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'chart', 'create', pos('sid'), '--spec-json={}', '--width=0', '--height=0'],
      { account: undefined },
    );
  });
});

// 28. chart update
describe('gog_sheets_chart_update', () => {
  it('calls runOrDiagnose with chartId and --spec-json', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_update', { spreadsheetId: 'sid', chartId: '99', specJson: '{}' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'chart', 'update', pos('sid'), pos('99'), '--spec-json={}'],
      { account: undefined },
    );
  });
});

// 29. chart delete
describe('gog_sheets_chart_delete', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_chart_delete', { spreadsheetId: 'sid', chartId: '7' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'chart', 'delete', pos('sid'), pos('7'), '--force'], { account: undefined });
  });
});

// 30. table list
describe('gog_sheets_table_list', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_table_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'table', 'list', pos('sid')], { account: undefined });
  });
});

// 31. table get
describe('gog_sheets_table_get', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_table_get', { spreadsheetId: 'sid', tableId: 't1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'table', 'get', pos('sid'), pos('t1')], { account: undefined });
  });
});

// 32. table create
describe('gog_sheets_table_create', () => {
  it('calls runOrDiagnose with range, --name, --columns-json', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    const cols = '[{"columnName":"Name","columnType":"TEXT"}]';
    await harness.callTool('gog_sheets_table_create', { spreadsheetId: 'sid', range: 'Sheet1!A1:B10', name: 'People', columnsJson: cols });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'table', 'create', pos('sid'), pos('Sheet1!A1:B10'), '--name=People', `--columns-json=${cols}`],
      { account: undefined },
    );
  });
});

// 33. table append
describe('gog_sheets_table_append', () => {
  it('calls runOrDiagnose with --values-json (no --input)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_table_append', { spreadsheetId: 'sid', tableId: 't1', valuesJson: '[["a",1]]' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'table', 'append', pos('sid'), pos('t1'), '--values-json=[["a",1]]'],
      { account: undefined },
    );
  });

  it('includes --input when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_table_append', { spreadsheetId: 'sid', tableId: 't1', valuesJson: '[]', input: 'RAW' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'table', 'append', pos('sid'), pos('t1'), '--values-json=[]', '--input=RAW'],
      { account: undefined },
    );
  });
});

// 34. table clear
describe('gog_sheets_table_clear', () => {
  it('calls runOrDiagnose with correct args', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_table_clear', { spreadsheetId: 'sid', tableId: 't1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'table', 'clear', pos('sid'), pos('t1'), '--force'], { account: undefined });
  });
});

// 35. table delete
describe('gog_sheets_table_delete', () => {
  it('keep_data=false deletes table (and data) directly with --discard-data --force', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1', keep_data: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'table', 'delete', pos('sid'), pos('t1'), '--discard-data', '--force'], { account: undefined });
    expect(lib.run).not.toHaveBeenCalled();
  });

  it('keep_data (default) reads formulas, deletes, then restores the data', async () => {
    vi.mocked(lib.run)
      .mockResolvedValueOnce('{"table":{"a1":"Sheet1!A1:C2"}}')                     // table get
      .mockResolvedValueOnce('{"values":[["Name","City","N"],["A","NYC","=1+1"]]}') // get --render=FORMULA
      .mockResolvedValueOnce('{"deleted":{"tableId":"t1"}}')               // table delete
      .mockResolvedValueOnce('{"updatedRows":2}');                         // update restore
    const harness = await setupHandlers();
    const res = await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1', account: 'a@b.com' });
    expect(lib.run).toHaveBeenNthCalledWith(1, ['sheets', 'table', 'get', pos('sid'), pos('t1')], { account: 'a@b.com' });
    expect(lib.run).toHaveBeenNthCalledWith(2, ['sheets', 'get', pos('sid'), pos('Sheet1!A1:C2'), '--render=FORMULA'], { account: 'a@b.com' });
    expect(lib.run).toHaveBeenNthCalledWith(3, ['sheets', 'table', 'delete', pos('sid'), pos('t1'), '--discard-data', '--force'], { account: 'a@b.com' });
    expect(lib.run).toHaveBeenNthCalledWith(4, ['sheets', 'update', pos('sid'), pos('Sheet1!A1:C2'), '--values-json=[["Name","City","N"],["A","NYC","=1+1"]]'], { account: 'a@b.com' });
    expect(res.content[0].text).toContain('2 row');
    expect(res.content[0].text).toContain('Sheet1!A1:C2');
  });

  it('keep_data with an empty table skips the restore write', async () => {
    vi.mocked(lib.run)
      .mockResolvedValueOnce('{"table":{"a1":"Sheet1!A1:C1"}}')   // table get
      .mockResolvedValueOnce('{}')                        // get --render=FORMULA, no values key
      .mockResolvedValueOnce('{"deleted":{}}');           // table delete
    const harness = await setupHandlers();
    const res = await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1' });
    expect(lib.run).toHaveBeenCalledTimes(3); // no update call
    expect(res.content[0].text).toContain('0 row');
  });

  it('aborts without deleting when the table has no a1 range', async () => {
    vi.mocked(lib.run).mockResolvedValueOnce('{"name":"Repro"}'); // table get, no a1
    vi.mocked(lib.diagnose).mockResolvedValue(rawTextResult('diagnosed'));
    const harness = await setupHandlers();
    const res = await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1' });
    expect(lib.run).toHaveBeenCalledTimes(1); // only the read, no delete
    expect(res.content[0].text).toBe('diagnosed');
  });

  it('aborts without deleting when the pre-delete read fails', async () => {
    vi.mocked(lib.run).mockRejectedValueOnce(new Error('read boom')); // table get throws
    vi.mocked(lib.diagnose).mockResolvedValue(rawTextResult('diagnosed read'));
    const harness = await setupHandlers();
    const res = await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1' });
    expect(lib.run).toHaveBeenCalledTimes(1);
    expect(res.content[0].text).toBe('diagnosed read');
  });

  it('diagnoses a delete failure leaving the data intact', async () => {
    vi.mocked(lib.run)
      .mockResolvedValueOnce('{"table":{"a1":"Sheet1!A1:C2"}}')
      .mockResolvedValueOnce('{"values":[["A"]]}')
      .mockRejectedValueOnce(new Error('delete boom')); // table delete throws
    vi.mocked(lib.diagnose).mockResolvedValue(rawTextResult('diagnosed delete'));
    const harness = await setupHandlers();
    const res = await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1' });
    expect(res.content[0].text).toBe('diagnosed delete');
  });

  it('surfaces the read-back values when restore fails after deletion', async () => {
    vi.mocked(lib.run)
      .mockResolvedValueOnce('{"table":{"a1":"Sheet1!A1:C2"}}')
      .mockResolvedValueOnce('{"values":[["keepme"]]}')
      .mockResolvedValueOnce('{"deleted":{}}')
      .mockRejectedValueOnce(new Error('restore boom')); // update throws
    const harness = await setupHandlers();
    const res = await harness.callTool('gog_sheets_table_delete', { spreadsheetId: 'sid', tableId: 't1' });
    const text = res.content[0].text;
    expect(text).toContain('restoring its data FAILED');
    expect(text).toContain('keepme'); // the data is handed back for manual recovery
    expect(text).toContain('restore boom');
  });
});

// 36. banding list
describe('gog_sheets_banding_list', () => {
  it('calls runOrDiagnose with no --sheet', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'list', pos('sid')], { account: undefined });
  });

  it('includes --sheet when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_list', { spreadsheetId: 'sid', sheet: 'Data' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'list', pos('sid'), '--sheet=Data'], { account: undefined });
  });
});

// 37. banding set
describe('gog_sheets_banding_set', () => {
  it('calls runOrDiagnose with range only', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_set', { spreadsheetId: 'sid', range: 'Sheet1!A1:D20' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'set', pos('sid'), pos('Sheet1!A1:D20')], { account: undefined });
  });

  it('includes --row-properties-json and --column-properties-json when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_set', {
      spreadsheetId: 'sid', range: 'A1:D20',
      rowPropertiesJson: '{"firstBandColor":{}}',
      columnPropertiesJson: '{"secondBandColor":{}}',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'banding', 'set', pos('sid'), pos('A1:D20'), '--row-properties-json={"firstBandColor":{}}', '--column-properties-json={"secondBandColor":{}}'],
      { account: undefined },
    );
  });
});

// 38. banding clear
describe('gog_sheets_banding_clear', () => {
  it('calls runOrDiagnose with no optional flags', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_clear', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'clear', pos('sid'), '--force'], { account: undefined });
  });

  it('includes --id when provided (including 0)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_clear', { spreadsheetId: 'sid', id: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'clear', pos('sid'), '--id=0', '--force'], { account: undefined });
  });

  it('includes --all and --sheet when clearing a whole sheet', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_clear', { spreadsheetId: 'sid', all: true, sheet: 'Data' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'clear', pos('sid'), '--all', '--sheet=Data', '--force'], { account: undefined });
  });

  it('omits --all when false', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_banding_clear', { spreadsheetId: 'sid', all: false, id: 5 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'banding', 'clear', pos('sid'), '--id=5', '--force'], { account: undefined });
  });
});

// 39. conditional-format list
describe('gog_sheets_conditional_format_list', () => {
  it('calls runOrDiagnose with no --sheet', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'conditional-format', 'list', pos('sid')], { account: undefined });
  });

  it('includes --sheet when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_list', { spreadsheetId: 'sid', sheet: 'Data' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'conditional-format', 'list', pos('sid'), '--sheet=Data'], { account: undefined });
  });
});

// 40. conditional-format add
describe('gog_sheets_conditional_format_add', () => {
  it('calls runOrDiagnose with type and --format-json (no expr/fields)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_add', {
      spreadsheetId: 'sid', range: 'A1:A100', type: 'not-blank', formatJson: '{"backgroundColor":{}}',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'conditional-format', 'add', pos('sid'), pos('A1:A100'), '--type=not-blank', '--format-json={"backgroundColor":{}}'],
      { account: undefined },
    );
  });

  it('includes --expr and --format-fields when provided', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_add', {
      spreadsheetId: 'sid', range: 'B1:B50', type: 'number-gt', expr: '100', formatJson: '{}', formatFields: 'backgroundColor,textFormat.bold',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'conditional-format', 'add', pos('sid'), pos('B1:B50'), '--type=number-gt', '--format-json={}', '--expr=100', '--format-fields=backgroundColor,textFormat.bold'],
      { account: undefined },
    );
  });

  it('includes --expr when it is an empty string', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_add', {
      spreadsheetId: 'sid', range: 'A1', type: 'text-eq', expr: '', formatJson: '{}',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'conditional-format', 'add', pos('sid'), pos('A1'), '--type=text-eq', '--format-json={}', '--expr='],
      { account: undefined },
    );
  });

  it('passes --gradient-rule-json for gradient rules (no type/format-json)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_add', {
      spreadsheetId: 'sid', range: 'Sheet1!A1:A100', gradientRuleJson: '{"minpoint":{},"maxpoint":{}}',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'conditional-format', 'add', pos('sid'), pos('Sheet1!A1:A100'), '--gradient-rule-json={"minpoint":{},"maxpoint":{}}'],
      { account: undefined },
    );
  });
});

// 40b. filter set
describe('gog_sheets_filter_set', () => {
  it('calls runOrDiagnose without --force by default', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_filter_set', { spreadsheetId: 'sid', range: 'Sheet1!A1:C10' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'filter', 'set', pos('sid'), pos('Sheet1!A1:C10')],
      { account: undefined },
    );
  });

  it('appends --force when replace is true', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_filter_set', { spreadsheetId: 'sid', range: 'Sheet1!A1:C10', replace: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'filter', 'set', pos('sid'), pos('Sheet1!A1:C10'), '--force'],
      { account: undefined },
    );
  });

  it('forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_filter_set', { spreadsheetId: 'sid', range: 'Named', account: 'x@y.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'filter', 'set', pos('sid'), pos('Named')],
      { account: 'x@y.com' },
    );
  });
});

// 41. conditional-format clear
describe('gog_sheets_conditional_format_clear', () => {
  it('calls runOrDiagnose with --sheet only', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_clear', { spreadsheetId: 'sid', sheet: 'Data' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'conditional-format', 'clear', pos('sid'), '--sheet=Data', '--force'], { account: undefined });
  });

  it('includes --index when provided (including 0)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_clear', { spreadsheetId: 'sid', sheet: 'Data', index: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'conditional-format', 'clear', pos('sid'), '--sheet=Data', '--index=0', '--force'], { account: undefined });
  });

  it('includes --all when true', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_clear', { spreadsheetId: 'sid', sheet: 'Data', all: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'conditional-format', 'clear', pos('sid'), '--sheet=Data', '--all', '--force'], { account: undefined });
  });

  it('omits --all when false', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_conditional_format_clear', { spreadsheetId: 'sid', sheet: 'Data', all: false, index: 2 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'conditional-format', 'clear', pos('sid'), '--sheet=Data', '--index=2', '--force'], { account: undefined });
  });
});

// 49. snapshot (backup before destructive edits)
describe('gog_sheets_snapshot', () => {
  it('copies the spreadsheet to a named backup', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_snapshot', { spreadsheetId: 'sid', name: 'Backup A' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'copy', pos('sid'), pos('Backup A')], { account: undefined });
  });

  it('includes --parent and forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_snapshot', { spreadsheetId: 'sid', name: 'Backup A', parent: 'folder1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'copy', pos('sid'), pos('Backup A'), '--parent=folder1'], { account: 'a@b.com' });
  });
});

// gog 0.24.0
describe('gog_sheets_validation_get', () => {
  it('reads validation rules for a range', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_validation_get', { spreadsheetId: 'sid', range: 'Sheet1!A1:A10' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'validation', 'get', pos('sid'), pos('Sheet1!A1:A10')],
      { account: undefined },
    );
  });
});

describe('gog_sheets_validation_set', () => {
  it('sets a dropdown rule with repeated values', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_validation_set', {
      spreadsheetId: 'sid', range: 'A1:A10', type: 'ONE_OF_LIST', values: ['Red', 'Green'],
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'validation', 'set', pos('sid'), pos('A1:A10'), '--type=ONE_OF_LIST', '--value=Red', '--value=Green'],
      { account: undefined },
    );
  });

  it('passes strict, input message, custom UI and filtered-rows flags', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_validation_set', {
      spreadsheetId: 'sid', range: 'A1', type: 'NUMBER_BETWEEN', values: ['1', '10'],
      strict: true, inputMessage: 'Pick 1-10', showCustomUi: true, filteredRowsIncluded: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'validation', 'set', pos('sid'), pos('A1'), '--type=NUMBER_BETWEEN', '--value=1', '--value=10',
        '--strict', '--input-message=Pick 1-10', '--show-custom-ui', '--filtered-rows-included'],
      { account: undefined },
    );
  });
});

describe('gog_sheets_validation_clear', () => {
  it('clears rules from a range', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_validation_clear', { spreadsheetId: 'sid', range: 'A1:A10', filteredRowsIncluded: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'validation', 'clear', pos('sid'), pos('A1:A10'), '--filtered-rows-included'],
      { account: undefined },
    );
  });
});

describe('gog_sheets_delete_dimension', () => {
  it('deletes a row span from a sheet target', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_delete_dimension', {
      spreadsheetId: 'sid', rangeOrSheet: 'Sheet1', dimension: 'ROWS', start: 5, end: 7,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'delete-dimension', pos('sid'), pos('Sheet1'), '--dimension=ROWS', '--start=5', '--end=7', '--force'],
      { account: undefined },
    );
  });

  it('deletes columns by A1 range without start/end', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_delete_dimension', {
      spreadsheetId: 'sid', rangeOrSheet: 'Sheet1!C:D', dimension: 'COLUMNS', account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'delete-dimension', pos('sid'), pos('Sheet1!C:D'), '--dimension=COLUMNS', '--force'],
      { account: 'a@b.com' },
    );
  });
});

// Falsy-branch coverage for the validation tools (no optional flags)
describe('validation tools bare calls', () => {
  it('gog_sheets_validation_set without values (e.g. BOOLEAN checkbox)', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_validation_set', { spreadsheetId: 'sid', range: 'A1', type: 'BOOLEAN' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'validation', 'set', pos('sid'), pos('A1'), '--type=BOOLEAN'],
      { account: undefined },
    );
  });

  it('gog_sheets_validation_clear without filteredRowsIncluded', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_validation_clear', { spreadsheetId: 'sid', range: 'A1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'validation', 'clear', pos('sid'), pos('A1')],
      { account: undefined },
    );
  });
});

// resultText degradations: a non-text tool result (never produced by
// runOrDiagnose today, but allowed by the MCP result shape) degrades
// gracefully instead of crashing the post-processing.
describe('non-text result passthrough', () => {
  it('gog_sheets_number_format skips the warning when the peek result is non-text', async () => {
    const harness = await setupHandlers();
    vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
      if (args[1] === 'get') return { content: [] };
      return rawTextResult('{"ok":true}');
    });
    const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
    expect(result.content[0].text).toBe('{"ok":true}');
  });

  it('gog_sheets_number_format merges the warning onto a non-text format result', async () => {
    const harness = await setupHandlers();
    vi.mocked(lib.runOrDiagnose).mockImplementation(async (args: string[]) => {
      if (args[1] === 'get') {
        return rawTextResult(JSON.stringify({ range: 'A1:A3', values: [[1], [2], [3]] }));
      }
      return { content: [] };
    });
    const result = await harness.callTool('gog_sheets_number_format', { spreadsheetId: 'sid', range: 'A1:A3', type: 'DATE' });
    expect(result.content[0].type).toBe('text');
    expect(result.content[0].text).toMatch(/warning/i);
  });
});

// Connected Sheets (gog >= 0.37.0, openclaw/gogcli#938). Read-only discovery
// and bounded extract reads. An extract has no id of its own in the Sheets API,
// so the anchor is a POSITIONAL argument, not a flag — getting that wrong makes
// gog reject the call, which is why the arg order is pinned here.
describe('gog_sheets_datasource_list', () => {
  it('calls runOrDiagnose with the spreadsheet id', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'datasource', 'list', pos('sid')], { account: undefined });
  });

  it('forwards account', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_list', { spreadsheetId: 'sid', account: 'me@x.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'datasource', 'list', pos('sid')], { account: 'me@x.com' });
  });
});

describe('gog_sheets_datasource_describe', () => {
  it('passes the data source id positionally after the spreadsheet id', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_describe', { spreadsheetId: 'sid', dataSourceId: 'ds1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'describe', pos('sid'), pos('ds1')],
      { account: undefined },
    );
  });
});

describe('gog_sheets_datasource_table_list', () => {
  it('omits --data-source-id when no filter is given', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_table_list', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'table', 'list', pos('sid')],
      { account: undefined },
    );
  });

  it('filters by data source id when given', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_table_list', { spreadsheetId: 'sid', dataSourceId: 'ds1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'table', 'list', pos('sid'), '--data-source-id=ds1'],
      { account: undefined },
    );
  });
});

describe('gog_sheets_datasource_table_describe', () => {
  it('passes the A1 anchor positionally', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_table_describe', { spreadsheetId: 'sid', anchor: 'Extracts!B3' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'table', 'describe', pos('sid'), pos('Extracts!B3')],
      { account: undefined },
    );
  });
});

describe('gog_sheets_datasource_table_read', () => {
  it('reads with gog defaults when no bounds are given', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_table_read', { spreadsheetId: 'sid', anchor: 'Extracts!B3' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'table', 'read', pos('sid'), pos('Extracts!B3')],
      { account: undefined },
    );
  });

  it('passes --max-rows and --render', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_table_read', {
      spreadsheetId: 'sid', anchor: 'Extracts!B3', maxRows: 250, render: 'UNFORMATTED_VALUE',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'table', 'read', pos('sid'), pos('Extracts!B3'), '--max-rows=250', '--render=UNFORMATTED_VALUE'],
      { account: undefined },
    );
  });

  it('rejects a render mode gog does not accept', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_datasource_table_read', {
      spreadsheetId: 'sid', anchor: 'Extracts!B3', render: 'RAW',
    });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_sheets_datasource_add', () => {
  it('adds a query-backed source', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_add', {
      spreadsheetId: 'sid', billingProject: 'my-proj', query: 'SELECT 1',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'add', pos('sid'), '--billing-project=my-proj', '--query=SELECT 1'],
      { account: undefined },
    );
  });

  it('adds a table-backed source, including the optional table project', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_add', {
      spreadsheetId: 'sid', billingProject: 'billing', dataset: 'ds', table: 'tbl', tableProject: 'owner',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'add', pos('sid'), '--billing-project=billing', '--table-project=owner', '--dataset=ds', '--table=tbl'],
      { account: undefined },
    );
  });

  it('refuses a call that mixes a query with table flags before spawning gog', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_datasource_add', {
      spreadsheetId: 'sid', billingProject: 'p', query: 'SELECT 1', dataset: 'ds', table: 'tbl',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('mutually exclusive');
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses a call that names neither a query nor a complete table', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_datasource_add', {
      spreadsheetId: 'sid', billingProject: 'p', dataset: 'ds',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('--dataset and --table');
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_sheets_datasource_update', () => {
  it('sends only the fields the caller supplied', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_update', {
      spreadsheetId: 'sid', dataSourceId: 'ds1', query: 'SELECT 2',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'update', pos('sid'), pos('ds1'), '--query=SELECT 2'],
      { account: undefined },
    );
  });

  it('updates the billing project and table fields together', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_update', {
      spreadsheetId: 'sid', dataSourceId: 'ds1', billingProject: 'new-proj', dataset: 'ds2', table: 't2',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'update', pos('sid'), pos('ds1'), '--billing-project=new-proj', '--dataset=ds2', '--table=t2'],
      { account: undefined },
    );
  });

  it('moves a table-backed source to another owning project', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_update', {
      spreadsheetId: 'sid', dataSourceId: 'ds1', tableProject: 'other-owner',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'update', pos('sid'), pos('ds1'), '--table-project=other-owner'],
      { account: undefined },
    );
  });

  it('refuses a call that mixes a query with table flags', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_datasource_update', {
      spreadsheetId: 'sid', dataSourceId: 'ds1', query: 'SELECT 2', table: 't2',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('mutually exclusive');
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses a call with nothing to update', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_sheets_datasource_update', { spreadsheetId: 'sid', dataSourceId: 'ds1' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('nothing to update');
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_sheets_datasource_refresh', () => {
  it('requests a refresh', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_refresh', { spreadsheetId: 'sid', dataSourceId: 'ds1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'refresh', pos('sid'), pos('ds1')],
      { account: undefined },
    );
  });

  it('passes --force-refresh after a failed execution', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_refresh', {
      spreadsheetId: 'sid', dataSourceId: 'ds1', forceRefresh: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'refresh', pos('sid'), pos('ds1'), '--force-refresh'],
      { account: undefined },
    );
  });
});

describe('gog_sheets_datasource_delete', () => {
  // Every tool a description NAMES has to exist in this package, and a name
  // that does not is worse than no advice: the model calls it, gets "unknown
  // tool", and may skip the step the description was insisting on — here, the
  // backup before an unlink-everything delete. gog_sheets_backup was such a
  // name; the snapshot tool is gog_sheets_snapshot. Checked across the WHOLE
  // package (index.ts composes auth + base sheets + these extras), because a
  // description may legitimately point at a tool another registrar supplies.
  it('names only tools this package actually registers', async () => {
    const { McpServer } = await import('@modelcontextprotocol/server');
    const server = new McpServer({ name: 'test', version: '0.0.0' });
    const configs = new Map<string, { description?: string }>();
    vi.spyOn(server, 'registerTool').mockImplementation((name, config) => {
      configs.set(name, config as { description?: string });
      return undefined as never;
    });
    lib.authToolsFor('sheets')(server);
    lib.registerSheetsTools(server);
    registerExtraSheetsTools(server);
    const names = [...configs.keys()];
    for (const [tool, config] of configs) {
      for (const [referenced] of (config.description ?? '').matchAll(/gog_[a-z_0-9]+/g)) {
        expect(names, `${tool} references ${referenced}`).toContain(referenced);
      }
    }
  });

  // gog gates this behind a confirmation and the runner always injects
  // --no-input, so a missing --force fails at runtime against a real gog while
  // every mocked test still passes. Confirmed live on gog 0.38.0.
  it('appends --force so the confirmation gate does not refuse it', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_delete', { spreadsheetId: 'sid', dataSourceId: 'ds1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'delete', pos('sid'), pos('ds1'), '--force'],
      { account: undefined },
    );
  });

  it('passes the account through', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    const harness = await setupHandlers();
    await harness.callTool('gog_sheets_datasource_delete', {
      spreadsheetId: 'sid', dataSourceId: 'ds1', account: 'me@x.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'datasource', 'delete', pos('sid'), pos('ds1'), '--force'],
      { account: 'me@x.com' },
    );
  });
});

// SEC-3/SEC-4: every model-supplied server path must resolve inside an
// operator-configured root (GOG_FILE_ROOTS). The suite runs with '/' so the
// arg-shape tests can use any path; these narrow it.
async function withFileRoots<T>(roots: string, fn: () => Promise<T>): Promise<T> {
  const prev = process.env.GOG_FILE_ROOTS;
  process.env.GOG_FILE_ROOTS = roots;
  try {
    return await fn();
  } finally {
    process.env.GOG_FILE_ROOTS = prev;
  }
}

describe('server paths are confined to GOG_FILE_ROOTS', () => {
  it.each([
    ['gog_sheets_export', {"spreadsheetId": "s1", "out": "/Users/me/.zshrc"}, 'out'],
    ['gog_sheets_links_set', {"spreadsheetId": "s1", "cellsJson": "@/etc/passwd"}, 'cellsJson'],
    ['gog_sheets_batch_update', {"spreadsheetId": "s1", "dataJson": "@/etc/passwd"}, 'dataJson'],
  ] as Array<[string, Record<string, unknown>, string]>)('%s refuses %j outside the roots', async (tool, args, param) => {
    const h = await setupHandlers();
    const result = await withFileRoots('/srv/gog-files', () => h.callTool(tool, args));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(new RegExp(`${param} ".*" is outside the directories`));
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  // Clients auto-approve readOnlyHint tools; these write (and can overwrite)
  // files on the gog host, so they must not claim to be read-only.
  it.each(["gog_sheets_export"])('%s is not advertised as read-only and is marked destructive', async (name) => {
    const h = await setupHandlers();
    const { tools } = await h.client.listTools();
    const tool = tools.find((t) => t.name === name)!;
    expect(tool.annotations?.readOnlyHint).not.toBe(true);
    expect(tool.annotations?.destructiveHint).toBe(true);
  });
});

describe('gog 0.51 value tools', () => {
  const savedRoots = process.env.GOG_FILE_ROOTS;
  beforeEach(() => { process.env.GOG_FILE_ROOTS = '/tmp/gog-test-root'; });
  afterEach(() => { process.env.GOG_FILE_ROOTS = savedRoots; });
  const ROOT = lib.ATTACHMENT_DOWNLOAD_ROOT;
  const call = async (name: string, args: Record<string, unknown>) => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    return (await setupHandlers()).callTool(name, args);
  };
  const target = { spreadsheetId: 'sid', range: 'S!A1:B9' };

  it('import carries inline content as a temp file', async () => {
    await call('gog_sheets_import', { ...target, content: 'a,b\n1,2' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'import', pos('sid'), pos('S!A1:B9'), { kind: 'file', flag: 'file', contents: 'a,b\n1,2', ext: 'csv' }], { account: undefined });
  });

  it('import takes a server file, format and matchHeaders', async () => {
    await call('gog_sheets_import', { ...target, file: `${ROOT}/x.tsv`, format: 'tsv', matchHeaders: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'import', pos('sid'), pos('S!A1:B9'), `--file=${ROOT}/x.tsv`, '--format=tsv', '--match-headers'], { account: undefined });
  });

  it.each([
    ['gog_sheets_import', { ...target }, /exactly one/],
    ['gog_sheets_import', { ...target, content: 'a', file: 'b' }, /exactly one/],
    ['gog_sheets_import', { ...target, file: '/etc/passwd' }, /outside the directories/],
    ['gog_sheets_upsert', { ...target, key: 'K', columns: ['A'], rowsJson: '@/etc/passwd' }, /outside the directories/],
    ['gog_sheets_upsert', { ...target, key: 'K', columns: ['A,B'], rowsJson: '[]' }, /comma/],
    ['gog_sheets_upsert', { ...target, key: 'K', columns: ['A'], rowsJson: 'x'.repeat(100_001) }, /100 KB/],
    ['gog_sheets_reconcile', { spreadsheetId: 'sid', dataJson: '@/etc/passwd' }, /outside the directories/],
    ['gog_sheets_reconcile', { spreadsheetId: 'sid', dataJson: 'x'.repeat(100_001) }, /100 KB/],
  ])('%s refuses bad input (%#)', async (name, args, message) => {
    const result = await call(name, args);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(message);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('upsert previews by default and writes with apply', async () => {
    const argv = ['sheets', 'upsert', pos('sid'), pos('S!A1:B9'), '--key=K', '--columns=A,B', '--rows-json=[{"K":"1"}]'];
    const args = { ...target, key: 'K', columns: ['A', 'B'], rowsJson: '[{"K":"1"}]' };
    await call('gog_sheets_upsert', args);
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith(argv, { account: undefined });
    await call('gog_sheets_upsert', { ...args, apply: true });
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith([...argv, '--apply'], { account: undefined });
  });

  it('reconcile previews by default, writes with apply, and keeps mismatches on failure', async () => {
    const opts = { account: undefined, includeStdoutOnError: true };
    await call('gog_sheets_reconcile', { spreadsheetId: 'sid', dataJson: '[]' });
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith(['sheets', 'reconcile', pos('sid'), '--data-json=[]'], opts);
    await call('gog_sheets_reconcile', { spreadsheetId: 'sid', dataJson: '[]', apply: true });
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith(['sheets', 'reconcile', pos('sid'), '--data-json=[]', '--apply'], opts);
  });
});
