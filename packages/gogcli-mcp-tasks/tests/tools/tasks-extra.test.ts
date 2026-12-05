import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraTasksTools } from '../../src/tools/tasks-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return {
    ...actual,
    runOrDiagnose: vi.fn(),
  };
});

let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraTasksTools);
});

describe('registerExtraTasksTools', () => {
  it('registers the five dedicated tools', async () => {
    const names = (await harness.listTools()).map((t) => t.name).sort();
    expect(names).toEqual([
      'gog_tasks_clear',
      'gog_tasks_lists_create',
      'gog_tasks_raw',
      'gog_tasks_undo',
      'gog_tasks_update',
    ]);
  });
});

describe('gog_tasks_update', () => {
  it('sends only the fields given', async () => {
    await harness.callTool('gog_tasks_update', { tasklistId: 'L1', taskId: 'T1', title: 'New title' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'update', pos('L1'), pos('T1'), '--title=New title'],
      { account: undefined },
    );
  });

  it('passes every field and the account', async () => {
    await harness.callTool('gog_tasks_update', {
      tasklistId: 'L1', taskId: 'T1', title: 'T', notes: 'N', due: '2026-04-20', status: 'completed', account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'update', pos('L1'), pos('T1'), '--title=T', '--notes=N', '--due=2026-04-20', '--status=completed'],
      { account: 'a@b.com' },
    );
  });

  it('sends an empty due/notes as an explicit clear', async () => {
    await harness.callTool('gog_tasks_update', { tasklistId: 'L1', taskId: 'T1', due: '', notes: '' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'update', pos('L1'), pos('T1'), '--notes=', '--due='],
      { account: undefined },
    );
  });

  it('sends needsAction status', async () => {
    await harness.callTool('gog_tasks_update', { tasklistId: 'L1', taskId: 'T1', status: 'needsAction' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'update', pos('L1'), pos('T1'), '--status=needsAction'],
      { account: undefined },
    );
  });

  it('rejects a status outside the enum', async () => {
    const result = await harness.callTool('gog_tasks_update', { tasklistId: 'L1', taskId: 'T1', status: 'done' });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_tasks_undo', () => {
  it('marks the task as needing action', async () => {
    await harness.callTool('gog_tasks_undo', { tasklistId: 'L1', taskId: 'T1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'undo', pos('L1'), pos('T1')],
      { account: undefined },
    );
  });
});

describe('gog_tasks_clear', () => {
  it('appends --force last, since gog gates the clear and the runner injects --no-input', async () => {
    await harness.callTool('gog_tasks_clear', { tasklistId: 'L1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'clear', pos('L1'), '--force'],
      { account: 'a@b.com' },
    );
  });
});

describe('gog_tasks_lists_create', () => {
  it('creates a list with the title as one positional', async () => {
    await harness.callTool('gog_tasks_lists_create', { title: 'Groceries and errands' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'lists', 'create', pos('Groceries and errands')],
      { account: undefined },
    );
  });

  it('keeps a dash-leading title as data', async () => {
    await harness.callTool('gog_tasks_lists_create', { title: '--readonly=false' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'lists', 'create', pos('--readonly=false')],
      { account: undefined },
    );
  });
});

describe('gog_tasks_raw', () => {
  it('dumps the task verbatim (lossless)', async () => {
    await harness.callTool('gog_tasks_raw', { tasklistId: 'L1', taskId: 'T1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['tasks', 'raw', pos('L1'), pos('T1')],
      { account: undefined, lossless: true },
    );
  });
});

describe('annotations', () => {
  it('classifies each extra from gog safety profiles', async () => {
    const { tools: listed } = await harness.client.listTools();
    const tools = Object.fromEntries(listed.map((t) => [t.name, t.annotations]));
    expect(tools.gog_tasks_update).toEqual({ destructiveHint: false, openWorldHint: true });
    expect(tools.gog_tasks_undo).toEqual({ destructiveHint: false, openWorldHint: true });
    expect(tools.gog_tasks_lists_create).toEqual({ destructiveHint: false, openWorldHint: true });
    expect(tools.gog_tasks_clear).toEqual({ destructiveHint: true, openWorldHint: true });
    expect(tools.gog_tasks_raw).toEqual({ readOnlyHint: true, openWorldHint: true });
  });
});
