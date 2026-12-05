import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerFormsTools } from '../../src/tools/forms.js';
import * as runner from '../../src/runner.js';
import { pos } from '../../src/argv.js';

vi.mock('../../src/runner.js');

const setupHandlers = () => createTestHarness(registerFormsTools);

beforeEach(() => vi.clearAllMocks());

describe('gog_forms_get', () => {
  it('runs forms get with the form id as a positional', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"formId":"f1"}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_get', { formId: 'f1' });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'get', pos('f1')], { account: undefined });
  });

  it('forwards the account', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_get', { formId: '-f1', account: 'a@x.com' });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'get', pos('-f1')], { account: 'a@x.com' });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Get failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_forms_get', { formId: 'bad' });
    expect(result.content[0]!.text).toBe('Error: Get failed');
  });
});

describe('gog_forms_responses_list', () => {
  it('runs forms responses list with no optional flags', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"responses":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_responses_list', { formId: 'f1' });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'responses', 'list', pos('f1')], { account: undefined });
  });

  it('passes filter, max and the page token', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"responses":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_responses_list', {
      formId: 'f1', filter: 'timestamp > 2026-01-01T00:00:00Z', max: 5, pageToken: 'tok', account: 'a@x.com',
    });
    expect(runner.run).toHaveBeenCalledWith(
      ['forms', 'responses', 'list', pos('f1'), '--filter=timestamp > 2026-01-01T00:00:00Z', '--max=5', '--page=tok'],
      { account: 'a@x.com' },
    );
  });

  it('accepts the deprecated page alias', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"responses":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_responses_list', { formId: 'f1', page: 'old' });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'responses', 'list', pos('f1'), '--page=old'], { account: undefined });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('List failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_forms_responses_list', { formId: 'bad' });
    expect(result.content[0]!.text).toBe('Error: List failed');
  });
});

describe('gog_forms_responses_get', () => {
  it('runs forms responses get with both ids as positionals', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"responseId":"r1"}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_responses_get', { formId: 'f1', responseId: 'r1', account: 'a@x.com' });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'responses', 'get', pos('f1'), pos('r1')], { account: 'a@x.com' });
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Get failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_forms_responses_get', { formId: 'f1', responseId: 'bad' });
    expect(result.content[0]!.text).toBe('Error: Get failed');
  });
});

describe('gog_forms_run', () => {
  it('passes subcommand and args to runner', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_run', { subcommand: 'questions', args: ['add', 'f1', '--title=Q'] });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'questions', 'add', 'f1', '--title=Q'], { account: undefined });
  });

  it('lets an unpublish through', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_forms_run', { subcommand: 'publish', args: ['f1', '--unpublish'] });
    expect(runner.run).toHaveBeenCalledWith(['forms', 'publish', 'f1', '--unpublish'], { account: undefined });
  });
});

describe('registered tools', () => {
  it('registers exactly the forms read subset and the run hatch', async () => {
    const harness = await setupHandlers();
    const names = (await harness.listTools()).map((t) => t.name).sort();
    expect(names).toEqual(['gog_forms_get', 'gog_forms_responses_get', 'gog_forms_responses_list', 'gog_forms_run']);
  });
});
