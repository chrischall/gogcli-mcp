import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraSheetsTools } from '../../src/tools/sheets-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraSheetsTools);
});

async function annotationsOf(name: string) {
  const { tools } = await harness.client.listTools();
  return tools.find((t) => t.name === name)?.annotations;
}

describe('gog_sheets_duplicate_tab', () => {
  it('passes the three positionals', async () => {
    await harness.callTool('gog_sheets_duplicate_tab', { spreadsheetId: 'sid', sourceTab: 'Sheet1', newName: 'Copy' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'duplicate-tab', pos('sid'), pos('Sheet1'), pos('Copy')],
      { account: undefined },
    );
  });

  it('passes --index (including 0) and account', async () => {
    await harness.callTool('gog_sheets_duplicate_tab', { spreadsheetId: 'sid', sourceTab: '0', newName: 'Copy', index: 0, account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'duplicate-tab', pos('sid'), pos('0'), pos('Copy'), '--index=0'],
      { account: 'a@b.com' },
    );
  });

  it('rejects a non-integer index', async () => {
    const result = await harness.callTool('gog_sheets_duplicate_tab', { spreadsheetId: 'sid', sourceTab: 'A', newName: 'B', index: 1.5 });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('is a destructive write (gog agent-safe profile: duplicate-tab false)', async () => {
    expect(await annotationsOf('gog_sheets_duplicate_tab')).toEqual({ destructiveHint: true, openWorldHint: true });
  });
});

describe('gog_sheets_raw', () => {
  it('dumps the spreadsheet verbatim (lossless)', async () => {
    await harness.callTool('gog_sheets_raw', { spreadsheetId: 'sid' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'raw', pos('sid')], { account: undefined, lossless: true });
  });

  it('passes --sheet and --include-grid-data', async () => {
    await harness.callTool('gog_sheets_raw', { spreadsheetId: 'sid', sheet: 'Tab 1', includeGridData: true, account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sheets', 'raw', pos('sid'), '--sheet=Tab 1', '--include-grid-data'],
      { account: 'a@b.com', lossless: true },
    );
  });

  it('omits --include-grid-data when false', async () => {
    await harness.callTool('gog_sheets_raw', { spreadsheetId: 'sid', includeGridData: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sheets', 'raw', pos('sid')], { account: undefined, lossless: true });
  });

  it('is a read', async () => {
    expect(await annotationsOf('gog_sheets_raw')).toEqual({ readOnlyHint: true, openWorldHint: true });
  });
});
