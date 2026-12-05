import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerTasksTools } from '../../src/tools/tasks.js';
import * as runner from '../../src/runner.js';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { pos } from '../../src/argv.js';

vi.mock('../../src/runner.js');

const setupHandlers = () => createTestHarness(registerTasksTools);

beforeEach(() => vi.clearAllMocks());

describe('gog_tasks_lists', () => {
  it('calls run with tasks lists list', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"items":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_lists', {});
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'lists', 'list'], { account: undefined });
  });

  it('passes pagination flags', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"items":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_lists', { max: 50, pageToken: 'tok', all: true });
    expect(runner.run).toHaveBeenCalledWith(
      ['tasks', 'lists', 'list', '--max=50', '--page=tok', '--all'],
      { account: undefined },
    );
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Lists failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_lists', {});
    expect(result.content[0].text).toBe('Error: Lists failed');
  });
});

describe('gog_tasks_list', () => {
  it('calls run with tasklistId', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"items":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_list', { tasklistId: 'list1' });
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'list', pos('list1')], { account: undefined });
  });

  it('passes pagination and every filter flag', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"items":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_list', {
      tasklistId: 'list1',
      max: 100,
      pageToken: 'tok',
      all: true,
      showCompleted: false,
      showDeleted: true,
      showHidden: true,
      showAssigned: false,
      dueMin: '2026-01-01T00:00:00Z',
      dueMax: '2026-02-01T00:00:00Z',
      completedMin: '2026-01-02T00:00:00Z',
      completedMax: '2026-01-03T00:00:00Z',
      updatedMin: '2026-01-04T00:00:00Z',
    });
    expect(runner.run).toHaveBeenCalledWith(
      [
        'tasks', 'list', pos('list1'),
        '--max=100', '--page=tok', '--all',
        '--show-completed=false', '--show-deleted', '--show-hidden', '--show-assigned=false',
        '--due-min=2026-01-01T00:00:00Z', '--due-max=2026-02-01T00:00:00Z',
        '--completed-min=2026-01-02T00:00:00Z', '--completed-max=2026-01-03T00:00:00Z',
        '--updated-min=2026-01-04T00:00:00Z',
      ],
      { account: undefined },
    );
  });

  it('sends nothing for the gog-default booleans (true completed/assigned, false deleted/hidden)', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"items":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_list', {
      tasklistId: 'list1', showCompleted: true, showAssigned: true, showDeleted: false, showHidden: false,
    });
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'list', pos('list1')], { account: undefined });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('List failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_list', { tasklistId: 'bad' });
    expect(result.content[0].text).toBe('Error: List failed');
  });
});

describe('gog_tasks_get', () => {
  it('calls run with tasklistId and taskId', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"id":"task1"}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_get', { tasklistId: 'list1', taskId: 'task1' });
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'get', pos('list1'), pos('task1')], { account: undefined });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Get failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_get', { tasklistId: 'l', taskId: 'bad' });
    expect(result.content[0].text).toBe('Error: Get failed');
  });
});

describe('gog_tasks_add', () => {
  it('calls run with required args', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"id":"task2"}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_add', { tasklistId: 'list1', title: 'Buy milk' });
    expect(runner.run).toHaveBeenCalledWith(
      ['tasks', 'add', pos('list1'), '--title=Buy milk'],
      { account: undefined },
    );
  });

  it('appends optional flags when provided', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_add', { tasklistId: 'list1', title: 'Buy milk', notes: 'Whole milk', due: '2026-04-20' });
    expect(runner.run).toHaveBeenCalledWith(
      ['tasks', 'add', pos('list1'), '--title=Buy milk', '--notes=Whole milk', '--due=2026-04-20'],
      { account: undefined },
    );
  });

  it('passes subtask placement and repeat flags', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_add', {
      tasklistId: 'list1',
      title: 'Standup',
      due: '2026-04-20',
      parent: 'p1',
      previous: 'prev1',
      repeat: 'weekly',
      repeatCount: 4,
      repeatUntil: '2026-06-01',
    });
    expect(runner.run).toHaveBeenCalledWith(
      [
        'tasks', 'add', pos('list1'), '--title=Standup', '--due=2026-04-20',
        '--parent=p1', '--previous=prev1', '--repeat=weekly', '--repeat-count=4', '--repeat-until=2026-06-01',
      ],
      { account: undefined },
    );
  });

  it('passes an RRULE cadence', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_add', {
      tasklistId: 'list1', title: 'Biweekly', due: '2026-04-20', recurRrule: 'FREQ=WEEKLY;INTERVAL=2', repeatCount: 3,
    });
    expect(runner.run).toHaveBeenCalledWith(
      [
        'tasks', 'add', pos('list1'), '--title=Biweekly', '--due=2026-04-20',
        '--repeat-count=3', '--recur-rrule=FREQ=WEEKLY;INTERVAL=2',
      ],
      { account: undefined },
    );
  });

  it('rejects a repeat cadence outside the enum', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_add', { tasklistId: 'l', title: 't', repeat: 'hourly' });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Add failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_add', { tasklistId: 'l', title: 't' });
    expect(result.content[0].text).toBe('Error: Add failed');
  });
});

describe('gog_tasks_done', () => {
  it('calls run with tasklistId and taskId', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_done', { tasklistId: 'list1', taskId: 'task1' });
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'done', pos('list1'), pos('task1')], { account: undefined });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Done failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_done', { tasklistId: 'l', taskId: 't' });
    expect(result.content[0].text).toBe('Error: Done failed');
  });
});

describe('gog_tasks_delete', () => {
  it('calls run with tasklistId and taskId', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_delete', { tasklistId: 'list1', taskId: 'task1' });
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'delete', pos('list1'), pos('task1'), '--force'], { account: undefined });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Delete failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_delete', { tasklistId: 'l', taskId: 't' });
    expect(result.content[0].text).toBe('Error: Delete failed');
  });
});

describe('gog_tasks_run', () => {
  it('passes subcommand and args to runner', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_tasks_run', { subcommand: 'update', args: ['list1', 'task1', '--title=New'] });
    expect(runner.run).toHaveBeenCalledWith(['tasks', 'update', 'list1', 'task1', '--title=New'], { account: undefined });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Run failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_tasks_run', { subcommand: 'clear', args: [] });
    expect(result.content[0].text).toBe('Error: Run failed');
  });
});
