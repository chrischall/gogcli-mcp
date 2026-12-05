import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraDocsTools } from '../../src/tools/docs-extra.js';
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
  harness = await createTestHarness(registerExtraDocsTools);
});

describe('gog_docs_insert_file_chip', () => {
  it('passes required --file-id', async () => {
    await harness.callTool('gog_docs_insert_file_chip', { docId: 'd1', fileId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['docs', 'insert-file-chip', pos('d1'), '--file-id=f1'],
      { account: undefined },
    );
  });

  it('passes --index, --at-end, --tab and --batch', async () => {
    await harness.callTool('gog_docs_insert_file_chip', { docId: 'd1', fileId: 'f1', index: 0, atEnd: true, tab: 'T', batch: 'b1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['docs', 'insert-file-chip', pos('d1'), '--file-id=f1', '--index=0', '--at-end', '--tab=T', '--batch=b1'],
      { account: 'a@b.com' },
    );
  });

  it('omits --at-end when false', async () => {
    await harness.callTool('gog_docs_insert_file_chip', { docId: 'd1', fileId: 'f1', atEnd: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['docs', 'insert-file-chip', pos('d1'), '--file-id=f1'],
      { account: undefined },
    );
  });

  it('requires fileId', async () => {
    const result = await harness.callTool('gog_docs_insert_file_chip', { docId: 'd1' });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('is annotated like gog_docs_insert_person', async () => {
    const { tools } = await harness.client.listTools();
    const of = (n: string) => tools.find((t) => t.name === n)?.annotations;
    expect(of('gog_docs_insert_file_chip')).toEqual({ destructiveHint: true, openWorldHint: true });
    expect(of('gog_docs_insert_file_chip')).toEqual(of('gog_docs_insert_person'));
  });
});
