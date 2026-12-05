import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraSlidesTools } from '../../src/tools/slides-extra.js';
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
  harness = await createTestHarness(registerExtraSlidesTools);
});

describe('gog_slides_paragraph_style', () => {
  it('sends just the positionals when no style is given', async () => {
    await harness.callTool('gog_slides_paragraph_style', { presentationId: 'p1', objectId: 'shape1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['slides', 'paragraph-style', pos('p1'), pos('shape1')],
      { account: undefined },
    );
  });

  it('passes every style flag, including zero values', async () => {
    await harness.callTool('gog_slides_paragraph_style', {
      presentationId: 'p1',
      objectId: 'table1',
      align: 'JUSTIFIED',
      direction: 'RIGHT_TO_LEFT',
      indentStart: 0,
      indentEnd: 12.5,
      indentFirstLine: 18,
      lineSpacing: 115,
      spaceAbove: 0,
      spaceBelow: 6,
      range: '0:10',
      row: 0,
      col: 2,
      account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['slides', 'paragraph-style', pos('p1'), pos('table1'),
        '--align=JUSTIFIED', '--direction=RIGHT_TO_LEFT',
        '--indent-start=0', '--indent-end=12.5', '--indent-first-line=18',
        '--line-spacing=115', '--space-above=0', '--space-below=6',
        '--range=0:10', '--row=0', '--col=2'],
      { account: 'a@b.com' },
    );
  });

  it.each([
    [{ align: 'LEFT' }],
    [{ direction: 'TOP_TO_BOTTOM' }],
    [{ row: 1.5 }],
  ])('rejects invalid input %j before calling gog', async (bad) => {
    const result = await harness.callTool('gog_slides_paragraph_style', { presentationId: 'p1', objectId: 's', ...bad });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('is a destructive write (gog agent-safe profile: paragraph-style false)', async () => {
    const { tools } = await harness.client.listTools();
    expect(tools.find((t) => t.name === 'gog_slides_paragraph_style')?.annotations).toEqual({ destructiveHint: true, openWorldHint: true });
  });
});
