import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraFormsTools } from '../../src/tools/forms-extra.js';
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
  harness = await createTestHarness(registerExtraFormsTools);
});

const NONE = { account: undefined };

describe('registerExtraFormsTools', () => {
  it('registers the eleven dedicated Forms tools', async () => {
    const names = (await harness.listTools()).map((t) => t.name).sort();
    expect(names).toEqual([
      'gog_forms_create',
      'gog_forms_publish',
      'gog_forms_questions_add',
      'gog_forms_questions_delete',
      'gog_forms_questions_move',
      'gog_forms_raw',
      'gog_forms_update',
      'gog_forms_watch_create',
      'gog_forms_watch_delete',
      'gog_forms_watch_list',
      'gog_forms_watch_renew',
    ]);
  });
});

describe('gog_forms_raw', () => {
  it('dumps the Forms API response verbatim (lossless)', async () => {
    await harness.callTool('gog_forms_raw', { formId: 'f1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'raw', pos('f1')], { account: 'a@b.com', lossless: true });
  });
});

describe('gog_forms_create', () => {
  it('passes the title', async () => {
    await harness.callTool('gog_forms_create', { title: 'Survey' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'create', '--title=Survey'], NONE);
  });

  it('passes an optional description', async () => {
    await harness.callTool('gog_forms_create', { title: 'Survey', description: 'About lunch', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['forms', 'create', '--title=Survey', '--description=About lunch'], { account: 'a@b.com' });
  });
});

describe('gog_forms_update', () => {
  it('passes only the formId when nothing else is given', async () => {
    await harness.callTool('gog_forms_update', { formId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'update', pos('f1')], NONE);
  });

  it('passes title, description and quiz=true', async () => {
    await harness.callTool('gog_forms_update', { formId: 'f1', title: 'T', description: 'D', quiz: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['forms', 'update', pos('f1'), '--title=T', '--description=D', '--quiz=true'], NONE);
  });

  it('sends quiz=false explicitly (turns quiz mode off)', async () => {
    await harness.callTool('gog_forms_update', { formId: 'f1', quiz: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'update', pos('f1'), '--quiz=false'], NONE);
  });
});

describe('gog_forms_questions_add', () => {
  it('adds a default (text) question with just a title', async () => {
    await harness.callTool('gog_forms_questions_add', { formId: 'f1', title: 'Name?' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'questions', 'add', pos('f1'), '--title=Name?'], NONE);
  });

  it('passes every choice/quiz flag, repeating --option and --correct', async () => {
    await harness.callTool('gog_forms_questions_add', {
      formId: 'f1', title: 'Pick', type: 'checkbox', description: 'Any', required: true,
      options: ['A', 'B,C'], index: 0, points: 2, correct: ['A', 'B,C'],
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith([
      'forms', 'questions', 'add', pos('f1'), '--title=Pick', '--type=checkbox', '--description=Any', '--required',
      '--option=A', '--option=B,C', '--index=0', '--points=2', '--correct=A', '--correct=B,C',
    ], NONE);
  });

  it('passes commas through verbatim: gog >= 0.50 keeps each value whole, and an escape would show up in the form', async () => {
    await harness.callTool('gog_forms_questions_add', {
      formId: 'f1', title: 'Agree?', type: 'radio', options: ['Yes, I agree', 'No'], points: 1, correct: ['Yes, I agree, fully'],
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith([
      'forms', 'questions', 'add', pos('f1'), '--title=Agree?', '--type=radio',
      '--option=Yes, I agree', '--option=No', '--points=1', '--correct=Yes, I agree, fully',
    ], NONE);
  });

  it('passes the scale flags', async () => {
    await harness.callTool('gog_forms_questions_add', {
      formId: 'f1', title: 'Rate', type: 'scale', scaleLow: 0, scaleHigh: 10, scaleLowLabel: 'bad', scaleHighLabel: 'good',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith([
      'forms', 'questions', 'add', pos('f1'), '--title=Rate', '--type=scale',
      '--scale-low=0', '--scale-high=10', '--scale-low-label=bad', '--scale-high-label=good',
    ], NONE);
  });

  it('passes the date/time flags', async () => {
    await harness.callTool('gog_forms_questions_add', {
      formId: 'f1', title: 'When', type: 'date', includeTime: true, includeYear: true, duration: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith([
      'forms', 'questions', 'add', pos('f1'), '--title=When', '--type=date', '--include-time', '--include-year', '--duration',
    ], NONE);
  });

  it('omits false booleans and an empty option list', async () => {
    await harness.callTool('gog_forms_questions_add', {
      formId: 'f1', title: 'Q', required: false, includeTime: false, includeYear: false, duration: false, options: [], correct: [],
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'questions', 'add', pos('f1'), '--title=Q'], NONE);
  });

  it('rejects an unknown question type', async () => {
    const r = await harness.callTool('gog_forms_questions_add', { formId: 'f1', title: 'Q', type: 'grid' });
    expect(r.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_forms_questions_delete', () => {
  it('deletes by index with --force last (gog gates it; the runner injects --no-input)', async () => {
    await harness.callTool('gog_forms_questions_delete', { formId: 'f1', index: 3 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'questions', 'delete', pos('f1'), pos('3'), '--force'], NONE);
  });

  it('rejects a negative index', async () => {
    const r = await harness.callTool('gog_forms_questions_delete', { formId: 'f1', index: -1 });
    expect(r.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_forms_questions_move', () => {
  it('moves from oldIndex to newIndex', async () => {
    await harness.callTool('gog_forms_questions_move', { formId: 'f1', oldIndex: 4, newIndex: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'questions', 'move', pos('f1'), pos('4'), pos('0')], NONE);
  });
});

describe('gog_forms_watch_list', () => {
  it('lists watches', async () => {
    await harness.callTool('gog_forms_watch_list', { formId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'watch', 'list', pos('f1')], NONE);
  });
});

describe('gog_forms_watch_renew', () => {
  it('renews a watch', async () => {
    await harness.callTool('gog_forms_watch_renew', { formId: 'f1', watchId: 'w1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'watch', 'renew', pos('f1'), pos('w1')], NONE);
  });
});

describe('gog_forms_watch_delete', () => {
  it('deletes a watch without --force (gog does not gate it)', async () => {
    await harness.callTool('gog_forms_watch_delete', { formId: 'f1', watchId: 'w1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['forms', 'watch', 'delete', pos('f1'), pos('w1')], NONE);
  });
});
