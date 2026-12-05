import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join, sep } from 'node:path';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import type { GogArg, GogFileArg } from '../../../gogcli-mcp/src/lib.js';
import { pos } from '../../../gogcli-mcp/src/argv.js';
import { registerExtraPhotosTools } from '../../src/tools/photos-extra.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

const ORIGINAL_ROOTS = process.env.GOG_FILE_ROOTS;
let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraPhotosTools);
});

afterEach(async () => {
  process.env.GOG_FILE_ROOTS = ORIGINAL_ROOTS;
  await harness.close();
});

const lastArgs = () => vi.mocked(lib.runOrDiagnose).mock.calls.at(-1)![0] as GogArg[];
const text = (r: { content: Array<{ text?: string }> }) => r.content[0]!.text as string;

describe('registerExtraPhotosTools', () => {
  it('registers the 13 photos tools', async () => {
    const names = (await harness.listTools()).map((t) => t.name).sort();
    expect(names).toEqual([
      'gog_photos_albums_create',
      'gog_photos_albums_list',
      'gog_photos_download',
      'gog_photos_get',
      'gog_photos_list',
      'gog_photos_picker_create',
      'gog_photos_picker_delete',
      'gog_photos_picker_download',
      'gog_photos_picker_get',
      'gog_photos_picker_list',
      'gog_photos_picker_wait',
      'gog_photos_search',
      'gog_photos_upload',
    ]);
  });
});

describe('gog_photos_list', () => {
  it('runs photos list with no flags by default', async () => {
    await harness.callTool('gog_photos_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['photos', 'list'], { account: undefined });
  });

  it('passes max, the page token and account', async () => {
    await harness.callTool('gog_photos_list', { max: 10, pageToken: 'T1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['photos', 'list', '--max=10', '--page=T1'], { account: 'a@b.com' });
  });

  it('accepts the deprecated page alias', async () => {
    await harness.callTool('gog_photos_list', { page: 'T2' });
    expect(lastArgs()).toEqual(['photos', 'list', '--page=T2']);
  });

  it('rejects a max above gog\'s 100 cap', async () => {
    const result = await harness.callTool('gog_photos_list', { max: 101 });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_photos_search', () => {
  it('runs photos search with no flags by default', async () => {
    await harness.callTool('gog_photos_search', {});
    expect(lastArgs()).toEqual(['photos', 'search']);
  });

  it('passes every filter', async () => {
    await harness.callTool('gog_photos_search', {
      album: 'AL1', from: '2026-01-01', to: '2026-02-01', includeArchived: true,
      mediaType: 'VIDEO', order: 'asc', max: 5, pageToken: 'P',
    });
    expect(lastArgs()).toEqual([
      'photos', 'search', '--album=AL1', '--from=2026-01-01', '--to=2026-02-01', '--include-archived',
      '--media-type=VIDEO', '--order=asc', '--max=5', '--page=P',
    ]);
  });

  it('omits --include-archived when false', async () => {
    await harness.callTool('gog_photos_search', { includeArchived: false });
    expect(lastArgs()).toEqual(['photos', 'search']);
  });

  it('rejects a mediaType outside gog\'s enum and a malformed date', async () => {
    expect((await harness.callTool('gog_photos_search', { mediaType: 'GIF' })).isError).toBe(true);
    expect((await harness.callTool('gog_photos_search', { from: '1/2/2026' })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_photos_get', () => {
  it('gets one media item, baseUrl and all (no media stripping)', async () => {
    await harness.callTool('gog_photos_get', { mediaItemId: 'M1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['photos', 'get', pos('M1')], { account: undefined });
  });
});

describe('gog_photos_download', () => {
  it('defaults --out to the first file root as a directory, never gog\'s cwd', async () => {
    process.env.GOG_FILE_ROOTS = ['/srv/photos-a', '/srv/photos-b'].join(':');
    await harness.callTool('gog_photos_download', { mediaItemId: 'M1' });
    expect(lastArgs()).toEqual(['photos', 'download', pos('M1'), `--out=/srv/photos-a${sep}`]);
  });

  it('passes out, overwrite and video', async () => {
    await harness.callTool('gog_photos_download', { mediaItemId: 'M1', out: '/tmp/x.jpg', overwrite: true, video: true, account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['photos', 'download', pos('M1'), '--out=/tmp/x.jpg', '--overwrite', '--video'],
      { account: 'a@b.com' },
    );
  });

  it('refuses out "-" (stdout carries the JSON result)', async () => {
    const result = await harness.callTool('gog_photos_download', { mediaItemId: 'M1', out: '-' });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/stdout/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('confines out to GOG_FILE_ROOTS', async () => {
    process.env.GOG_FILE_ROOTS = '/srv/photos';
    const result = await harness.callTool('gog_photos_download', { mediaItemId: 'M1', out: '/etc/x.jpg' });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/outside the directories/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_photos_upload', () => {
  it('uploads several server-side paths as positionals, with album and description', async () => {
    await harness.callTool('gog_photos_upload', {
      localPaths: ['/tmp/a.jpg', '/tmp/b,c.jpg'], album: 'AL1', description: 'Trip', account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['photos', 'upload', pos('/tmp/a.jpg'), pos('/tmp/b,c.jpg'), '--album=AL1', '--description=Trip'],
      { account: 'a@b.com' },
    );
  });

  it('confines every local path', async () => {
    process.env.GOG_FILE_ROOTS = '/srv/photos';
    const result = await harness.callTool('gog_photos_upload', { localPaths: ['/srv/photos/a.jpg', '/etc/passwd'] });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/outside the directories/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('uploads inline content as a positional temp file under the given name', async () => {
    const content = Buffer.from('JPEGBYTES').toString('base64');
    await harness.callTool('gog_photos_upload', { content, name: 'cat.jpg' });
    const args = lastArgs();
    expect(args.slice(0, 2)).toEqual(['photos', 'upload']);
    expect(args[2]).toEqual<GogFileArg>({
      kind: 'file', flag: 'file', contents: content, encoding: 'base64', filename: 'cat.jpg', positional: true,
    });
    expect(args).toHaveLength(3);
  });

  it('requires name with content', async () => {
    const result = await harness.callTool('gog_photos_upload', { content: 'eA==' });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/content requires name/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses invalid base64 content', async () => {
    const result = await harness.callTool('gog_photos_upload', { content: 'not base64!', name: 'x.jpg' });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/not valid base64/);
  });

  it('wants exactly one source: none', async () => {
    const result = await harness.callTool('gog_photos_upload', {});
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/exactly one of localPaths, blobKeys or content/);
  });

  it('wants exactly one source: two', async () => {
    const result = await harness.callTool('gog_photos_upload', { localPaths: ['/tmp/a.jpg'], content: 'eA==', name: 'x.jpg' });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/exactly one of localPaths, blobKeys or content \(got localPaths and content\)/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('treats an empty localPaths as absent', async () => {
    const result = await harness.callTool('gog_photos_upload', { localPaths: [] });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/exactly one of/);
  });

  it('caps description at gog\'s 1000 characters', async () => {
    const result = await harness.callTool('gog_photos_upload', { localPaths: ['/tmp/a.jpg'], description: 'x'.repeat(1001) });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_photos_albums_list', () => {
  it('lists albums', async () => {
    await harness.callTool('gog_photos_albums_list', {});
    expect(lastArgs()).toEqual(['photos', 'albums', 'list']);
  });

  it('passes max and page', async () => {
    await harness.callTool('gog_photos_albums_list', { max: 50, pageToken: 'T' });
    expect(lastArgs()).toEqual(['photos', 'albums', 'list', '--max=50', '--page=T']);
  });

  it('rejects a max above gog\'s 50 cap', async () => {
    expect((await harness.callTool('gog_photos_albums_list', { max: 51 })).isError).toBe(true);
  });
});

describe('gog_photos_albums_create', () => {
  it('creates an album with the title as a positional', async () => {
    await harness.callTool('gog_photos_albums_create', { title: '-Summer', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['photos', 'albums', 'create', pos('-Summer')], { account: 'a@b.com' });
  });
});

describe('gog_photos_picker_create', () => {
  it('creates a picker session without --open', async () => {
    await harness.callTool('gog_photos_picker_create', {});
    expect(lastArgs()).toEqual(['photos', 'picker', 'create']);
  });

  it('passes maxItems', async () => {
    await harness.callTool('gog_photos_picker_create', { maxItems: 20 });
    expect(lastArgs()).toEqual(['photos', 'picker', 'create', '--max-items=20']);
  });

  it('rejects maxItems over 2000', async () => {
    expect((await harness.callTool('gog_photos_picker_create', { maxItems: 2001 })).isError).toBe(true);
  });

  it('tells the model to hand over the pickerUri and then wait', async () => {
    const tool = (await harness.listTools()).find((t) => t.name === 'gog_photos_picker_create')!;
    expect(tool.description).toMatch(/pickerUri/);
    expect(tool.description).toMatch(/gog_photos_picker_wait/);
  });
});

describe('gog_photos_picker_get', () => {
  it('gets a session', async () => {
    await harness.callTool('gog_photos_picker_get', { sessionId: 'S1' });
    expect(lastArgs()).toEqual(['photos', 'picker', 'get', pos('S1')]);
  });
});

describe('gog_photos_picker_wait', () => {
  it('waits 25 s by default, under the runner\'s 30 s timeout', async () => {
    await harness.callTool('gog_photos_picker_wait', { sessionId: 'S1' });
    expect(lastArgs()).toEqual(['photos', 'picker', 'wait', pos('S1'), '--timeout=25s']);
  });

  it('passes a shorter timeout', async () => {
    await harness.callTool('gog_photos_picker_wait', { sessionId: 'S1', timeoutSeconds: 5 });
    expect(lastArgs()).toEqual(['photos', 'picker', 'wait', pos('S1'), '--timeout=5s']);
  });

  it('rejects a timeout the runner would cut off, or zero (gog\'s "use the API timeout")', async () => {
    expect((await harness.callTool('gog_photos_picker_wait', { sessionId: 'S1', timeoutSeconds: 26 })).isError).toBe(true);
    expect((await harness.callTool('gog_photos_picker_wait', { sessionId: 'S1', timeoutSeconds: 0 })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('says to call again when the user is not done', async () => {
    const tool = (await harness.listTools()).find((t) => t.name === 'gog_photos_picker_wait')!;
    expect(tool.description).toMatch(/call (it )?again/i);
  });
});

describe('gog_photos_picker_list', () => {
  it('lists picked items', async () => {
    await harness.callTool('gog_photos_picker_list', { sessionId: 'S1' });
    expect(lastArgs()).toEqual(['photos', 'picker', 'list', pos('S1')]);
  });

  it('passes pagination flags including --all', async () => {
    await harness.callTool('gog_photos_picker_list', { sessionId: 'S1', max: 100, pageToken: 'T', all: true });
    expect(lastArgs()).toEqual(['photos', 'picker', 'list', pos('S1'), '--max=100', '--page=T', '--all']);
  });
});

describe('gog_photos_picker_download', () => {
  it('defaults --out to the first file root as a directory', async () => {
    process.env.GOG_FILE_ROOTS = '/srv/picked';
    await harness.callTool('gog_photos_picker_download', { sessionId: 'S1', mediaItemId: 'M1' });
    expect(lastArgs()).toEqual(['photos', 'picker', 'download', pos('S1'), pos('M1'), `--out=${join('/srv/picked')}${sep}`]);
  });

  it('passes out and overwrite', async () => {
    await harness.callTool('gog_photos_picker_download', { sessionId: 'S1', mediaItemId: 'M1', out: '/tmp/p/', overwrite: true });
    expect(lastArgs()).toEqual(['photos', 'picker', 'download', pos('S1'), pos('M1'), '--out=/tmp/p/', '--overwrite']);
  });

  it('refuses out "-"', async () => {
    const result = await harness.callTool('gog_photos_picker_download', { sessionId: 'S1', mediaItemId: 'M1', out: '-' });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_photos_picker_delete', () => {
  it('deletes the session', async () => {
    await harness.callTool('gog_photos_picker_delete', { sessionId: 'S1' });
    expect(lastArgs()).toEqual(['photos', 'picker', 'delete', pos('S1')]);
  });
});
