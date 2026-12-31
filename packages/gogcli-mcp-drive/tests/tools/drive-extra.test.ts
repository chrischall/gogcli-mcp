import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraDriveTools } from '../../src/tools/drive-extra.js';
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
  // The comment tools ask first (drive-extra-gates.test.ts covers the prompts); here the user accepts.
  harness = await createTestHarness(registerExtraDriveTools, {
    elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
  });
});

describe('gog_drive_download', () => {
  it('calls runOrDiagnose with fileId only', async () => {
    await harness.callTool('gog_drive_download', { fileId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'download', pos('f1')], { account: undefined });
  });

  it('passes --out and --format when provided', async () => {
    await harness.callTool('gog_drive_download', { fileId: 'f1', out: '/tmp/file.pdf', format: 'pdf', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'download', pos('f1'), '--out=/tmp/file.pdf', '--format=pdf'],
      { account: 'a@b.com' },
    );
  });

  it('passes --overwrite when requested', async () => {
    await harness.callTool('gog_drive_download', { fileId: 'f1', out: '/tmp/file.pdf', overwrite: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'download', pos('f1'), '--out=/tmp/file.pdf', '--overwrite'],
      { account: undefined },
    );
  });
});

describe('gog_drive_upload', () => {
  it('calls runOrDiagnose with localPath only', async () => {
    await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'upload', pos('/tmp/x.txt')], { account: undefined });
  });

  it('passes all upload flags', async () => {
    await harness.callTool('gog_drive_upload', {
      localPath: '/tmp/x.txt',
      name: 'renamed.txt',
      parent: 'folder1',
      replace: 'file2',
      mimeType: 'text/plain',
      keepRevisionForever: true,
      convert: true,
      convertTo: 'doc',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'drive', 'upload', pos('/tmp/x.txt'),
        '--name=renamed.txt',
        '--parent=folder1',
        '--replace=file2',
        '--mime-type=text/plain',
        '--keep-revision-forever',
        '--convert',
        '--convert-to=doc',
      ],
      { account: undefined },
    );
  });

  it('omits boolean flags when false', async () => {
    await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt', keepRevisionForever: false, convert: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'upload', pos('/tmp/x.txt')], { account: undefined });
  });

  // gog 0.35.0 (openclaw/gogcli 1b26124) adds --if-version: an atomic
  // If-Match precondition on --replace that turns a blind overwrite into a
  // compare-and-swap.
  it('passes --if-version alongside --replace for conditional replacement', async () => {
    await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt', replace: 'file2', ifVersion: 7 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'upload', pos('/tmp/x.txt'), '--replace=file2', '--if-version=7'],
      { account: undefined },
    );
  });

  it('asks for the committed revision of a conditional replace, and only then', async () => {
    await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt', replace: 'file2', ifVersion: 7, includeCommittedRevision: true });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]![0]).toContain('--include-committed-revision');
    vi.mocked(lib.runOrDiagnose).mockClear();
    const refused = await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt', replace: 'file2', includeCommittedRevision: true });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/requires ifVersion/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('rejects ifVersion without replace instead of spending a gog call', async () => {
    const result = await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt', ifVersion: 7 });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/ifVersion requires replace/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('rejects a non-positive ifVersion before it reaches gog', async () => {
    const result = await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt', replace: 'file2', ifVersion: 0 });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  // ==========================================================================
  // INLINE CONTENT — uploading a file the caller holds but the gog server does
  // not, which is every remote deployment. `content` replaces the positional
  // localPath with a temp file the executor materializes beside gog.
  // ==========================================================================
  describe('content (inline bytes)', () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');

    it('materializes content as the POSITIONAL path argument', async () => {
      await harness.callTool('gog_drive_upload', { content: PNG, name: 'pendant-layouts.png' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        [
          'drive', 'upload',
          { kind: 'file', flag: 'localPath', contents: PNG, encoding: 'base64', filename: 'pendant-layouts.png', positional: true },
          '--name=pendant-layouts.png',
        ],
        { account: undefined },
      );
    });

    it('carries the caller mimeType through, which gog CAN honour here', async () => {
      await harness.callTool('gog_drive_upload', { content: PNG, name: 'a.png', mimeType: 'image/png' });
      const args = vi.mocked(lib.runOrDiagnose).mock.calls[0][0];
      expect(args).toContain('--mime-type=image/png');
    });

    it('rejects supplying BOTH localPath and content — never a precedence rule', async () => {
      const result = await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.png', content: PNG, name: 'x.png' });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/Pass exactly one of localPath, content or blobKeys/);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });

    it('rejects supplying NEITHER localPath nor content', async () => {
      const result = await harness.callTool('gog_drive_upload', { name: 'x.png' });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/Pass exactly one of localPath, content or blobKeys/);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });

    it('requires name with content, since there is no path to derive it from', async () => {
      const result = await harness.callTool('gog_drive_upload', { content: PNG });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/content requires name/);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });

    it('rejects invalid base64 rather than uploading a corrupt file', async () => {
      const result = await harness.callTool('gog_drive_upload', { content: 'not!base64!', name: 'a.png' });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/not valid base64/);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });

    it('rejects content over the 8 MiB ceiling with a message naming the limit', async () => {
      const result = await harness.callTool('gog_drive_upload', {
        content: Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64'),
        name: 'huge.bin',
      });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/per-file limit/);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });

    it('keeps a spaced, non-ASCII name intact as the Drive filename', async () => {
      await harness.callTool('gog_drive_upload', { content: PNG, name: 'Reçu — étude 2026.png' });
      const args = vi.mocked(lib.runOrDiagnose).mock.calls[0][0];
      expect(args[2]).toMatchObject({ filename: 'Reçu — étude 2026.png' });
      expect(args).toContain('--name=Reçu — étude 2026.png');
    });

    // The existing path-based contract must be untouched: a plain string
    // positional, no file arg, for every local stdio caller that has one.
    it('leaves the localPath path unchanged', async () => {
      await harness.callTool('gog_drive_upload', { localPath: '/tmp/x.txt' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'upload', pos('/tmp/x.txt')], { account: undefined });
    });
  });

  // No gog read command surfaces the Drive `version` int: driveFileGetFields
  // and info_via_drive.go both omit it, and `drive upload` itself is the only
  // caller that requests it. `drive raw` (fields=*) is the sole way to read it,
  // now wrapped as gog_drive_raw — so the description has to say so or the
  // flag is unusable.
  it('description explains how to obtain the current version', async () => {
    const { McpServer } = await import('@modelcontextprotocol/server');
    const server = new McpServer({ name: 'test', version: '0.0.0' });
    const configs = new Map<string, { description?: string }>();
    vi.spyOn(server, 'registerTool').mockImplementation((name, config) => {
      configs.set(name, config as { description?: string });
      return undefined as never;
    });
    registerExtraDriveTools(server);
    const desc = configs.get('gog_drive_upload')?.description ?? '';
    expect(desc).toMatch(/gog_drive_raw/);
    expect(desc).toMatch(/fields: "version"/);
  });
});

describe('gog_drive_sync_push', () => {
  it('calls runOrDiagnose with localPath and required parent', async () => {
    await harness.callTool('gog_drive_sync_push', { localPath: '/tmp/dir', parent: 'folder1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'sync', 'push', pos('/tmp/dir'), '--parent=folder1'],
      { account: undefined },
    );
  });

  it('passes --dry-run and --no-all-drives', async () => {
    await harness.callTool('gog_drive_sync_push', {
      localPath: '/tmp/dir', parent: 'folder1', dryRun: true, allDrives: false,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'sync', 'push', pos('/tmp/dir'), '--parent=folder1', '--dry-run', '--no-all-drives'],
      { account: undefined },
    );
  });

  it('omits --no-all-drives when allDrives is true and dryRun false', async () => {
    await harness.callTool('gog_drive_sync_push', {
      localPath: '/tmp/dir', parent: 'folder1', dryRun: false, allDrives: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'sync', 'push', pos('/tmp/dir'), '--parent=folder1'],
      { account: undefined },
    );
  });
});

describe('gog_drive_copy', () => {
  it('calls runOrDiagnose with fileId and name', async () => {
    await harness.callTool('gog_drive_copy', { fileId: 'f1', name: 'Copy' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'copy', pos('f1'), pos('Copy')], { account: undefined });
  });

  it('passes --parent when provided', async () => {
    await harness.callTool('gog_drive_copy', { fileId: 'f1', name: 'Copy', parent: 'folder1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'copy', pos('f1'), pos('Copy'), '--parent=folder1'],
      { account: undefined },
    );
  });
});

describe('gog_drive_url', () => {
  it('calls runOrDiagnose with single fileId', async () => {
    await harness.callTool('gog_drive_url', { fileIds: ['f1'] });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'url', pos('f1')], { account: undefined });
  });

  it('calls runOrDiagnose with multiple fileIds', async () => {
    await harness.callTool('gog_drive_url', { fileIds: ['f1', 'f2', 'f3'] });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'url', pos('f1'), pos('f2'), pos('f3')], { account: undefined });
  });
});

describe('gog_drive_permissions', () => {
  it('calls runOrDiagnose with fileId', async () => {
    await harness.callTool('gog_drive_permissions', { fileId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'permissions', pos('f1')], { account: undefined });
  });

  it('passes --max and --page when provided', async () => {
    await harness.callTool('gog_drive_permissions', { fileId: 'f1', max: 50, page: 'tok' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'permissions', pos('f1'), '--max=50', '--page=tok'],
      { account: undefined },
    );
  });
});

describe('gog_drive_unshare', () => {
  it('calls runOrDiagnose with fileId and permissionId', async () => {
    await harness.callTool('gog_drive_unshare', { fileId: 'f1', permissionId: 'p1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'unshare', pos('f1'), pos('p1'), '--force'],
      { account: undefined },
    );
  });
});

describe('gog_drive_drives_list', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_drives_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'drives'], { account: undefined });
  });

  it('passes all listing flags', async () => {
    await harness.callTool('gog_drive_drives_list', { max: 50, page: 'tok', all: true, query: 'engineering' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'drives', '--max=50', '--page=tok', '--all', '--query=engineering'],
      { account: undefined },
    );
  });

  it('omits --all when false', async () => {
    await harness.callTool('gog_drive_drives_list', { all: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'drives'], { account: undefined });
  });
});

describe('gog_drive_comments_list', () => {
  it('calls runOrDiagnose with fileId', async () => {
    await harness.callTool('gog_drive_comments_list', { fileId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'list', pos('f1')],
      { account: undefined },
    );
  });

  // gog 0.22.0 adds --since; --include-quoted and pagination were already supported by gog.
  it('includes --since, --include-quoted and pagination flags when set', async () => {
    await harness.callTool('gog_drive_comments_list', {
      fileId: 'f1', since: '2026-06-01T00:00:00Z', includeQuoted: true, max: 5, page: 'tok', all: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'list', pos('f1'), '--since=2026-06-01T00:00:00Z', '--include-quoted', '--max=5', '--page=tok', '--all'],
      { account: undefined },
    );
  });
});

describe('gog_drive_comments_get', () => {
  it('calls runOrDiagnose with fileId and commentId', async () => {
    await harness.callTool('gog_drive_comments_get', { fileId: 'f1', commentId: 'c1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'get', pos('f1'), pos('c1')],
      { account: undefined },
    );
  });
});

describe('gog_drive_comments_add', () => {
  it('calls runOrDiagnose with fileId and content', async () => {
    await harness.callTool('gog_drive_comments_add', { fileId: 'f1', content: 'LGTM' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'create', pos('f1'), pos('LGTM')],
      { account: undefined },
    );
  });
});

describe('gog_drive_comments_update', () => {
  it('calls runOrDiagnose with fileId, commentId, and content', async () => {
    await harness.callTool('gog_drive_comments_update', { fileId: 'f1', commentId: 'c1', content: 'edited' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'update', pos('f1'), pos('c1'), pos('edited')],
      { account: undefined },
    );
  });
});

describe('gog_drive_comments_delete', () => {
  it('calls runOrDiagnose with fileId and commentId', async () => {
    await harness.callTool('gog_drive_comments_delete', { fileId: 'f1', commentId: 'c1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'delete', pos('f1'), pos('c1'), '--force'],
      { account: undefined },
    );
  });
});

describe('gog_drive_comments_reply', () => {
  it('calls runOrDiagnose with fileId, commentId, and content', async () => {
    await harness.callTool('gog_drive_comments_reply', { fileId: 'f1', commentId: 'c1', content: 'thanks' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'reply', pos('f1'), pos('c1'), pos('thanks')],
      { account: undefined },
    );
  });

  // gog 0.18.0: --action atomically flips resolved state on the parent comment.
  it('passes --action=resolve when action provided', async () => {
    await harness.callTool('gog_drive_comments_reply', {
      fileId: 'f1', commentId: 'c1', content: 'lgtm, resolving', action: 'resolve',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'reply', pos('f1'), pos('c1'), pos('lgtm, resolving'), '--action=resolve'],
      { account: undefined },
    );
  });

  it('passes --action=reopen when action provided', async () => {
    await harness.callTool('gog_drive_comments_reply', {
      fileId: 'f1', commentId: 'c1', content: 'actually wait', action: 'reopen',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'reply', pos('f1'), pos('c1'), pos('actually wait'), '--action=reopen'],
      { account: undefined },
    );
  });
});

// --- gog 0.18.0 ---

describe('gog_drive_comments_resolve', () => {
  it('calls runOrDiagnose with fileId and commentId', async () => {
    await harness.callTool('gog_drive_comments_resolve', { fileId: 'f1', commentId: 'c1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'resolve', pos('f1'), pos('c1')],
      { account: undefined },
    );
  });

  it('forwards account', async () => {
    await harness.callTool('gog_drive_comments_resolve', { fileId: 'f1', commentId: 'c1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'resolve', pos('f1'), pos('c1')],
      { account: 'a@b.com' },
    );
  });
});

describe('gog_drive_comments_reopen', () => {
  it('calls runOrDiagnose with fileId and commentId', async () => {
    await harness.callTool('gog_drive_comments_reopen', { fileId: 'f1', commentId: 'c1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'comments', 'reopen', pos('f1'), pos('c1')],
      { account: undefined },
    );
  });
});

// --- gog 0.19.0 ---

describe('gog_drive_du', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_du', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'du'], { account: undefined });
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_du', {
      parent: 'folder1', depth: 3, max: 20, sort: 'files', order: 'asc', noAllDrives: true, account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'du', '--parent=folder1', '--depth=3', '--max=20', '--sort=files', '--order=asc', '--no-all-drives'],
      { account: 'a@b.com' },
    );
  });

  it('handles depth/max=0 and omits noAllDrives when false', async () => {
    await harness.callTool('gog_drive_du', { depth: 0, max: 0, noAllDrives: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'du', '--depth=0', '--max=0'],
      { account: undefined },
    );
  });
});

describe('gog_drive_tree', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_tree', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'tree'], { account: undefined });
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_tree', { parent: 'folder1', depth: 4, max: 100, noAllDrives: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'tree', '--parent=folder1', '--depth=4', '--max=100', '--no-all-drives'],
      { account: undefined },
    );
  });

  it('handles depth=0 and omits noAllDrives when false', async () => {
    await harness.callTool('gog_drive_tree', { depth: 0, noAllDrives: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'tree', '--depth=0'], { account: undefined });
  });
});

describe('gog_drive_changes_start_token', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_changes_start_token', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'changes', 'start-token'], { account: undefined });
  });

  it('passes --drive when provided', async () => {
    await harness.callTool('gog_drive_changes_start_token', { drive: 'd1', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'changes', 'start-token', '--drive=d1'],
      { account: 'a@b.com' },
    );
  });
});

describe('gog_drive_changes_list', () => {
  it('calls runOrDiagnose with token only', async () => {
    await harness.callTool('gog_drive_changes_list', { token: 'tok1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'changes', 'list', '--token=tok1'],
      { account: undefined },
    );
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_changes_list', {
      token: 'tok1', max: 50, page: 'p2', all: true, includeRemoved: true, drive: 'd1',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'changes', 'list', '--token=tok1', '--max=50', '--page=p2', '--all', '--include-removed', '--drive=d1'],
      { account: undefined },
    );
  });

  it('omits boolean flags when false', async () => {
    await harness.callTool('gog_drive_changes_list', { token: 'tok1', all: false, includeRemoved: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'changes', 'list', '--token=tok1'],
      { account: undefined },
    );
  });
});

describe('gog_drive_labels_list', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_labels_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'labels', 'list'], { account: undefined });
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_labels_list', {
      language: 'en', view: 'LABEL_VIEW_FULL', minimumRole: 'APPLIER', publishedOnly: true, adminAccess: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'list', '--language=en', '--view=LABEL_VIEW_FULL', '--minimum-role=APPLIER', '--published-only', '--admin-access'],
      { account: undefined },
    );
  });

  it('omits boolean flags when false', async () => {
    await harness.callTool('gog_drive_labels_list', { publishedOnly: false, adminAccess: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'labels', 'list'], { account: undefined });
  });

  // gog drive labels list is paginated upstream; the tool exposed neither max
  // nor a cursor, so later pages were unreachable.
  it('passes --max and --page through', async () => {
    await harness.callTool('gog_drive_labels_list', { max: 50, pageToken: 'CURSOR' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'list', '--max=50', '--page=CURSOR'], { account: undefined },
    );
  });

  it('accepts the deprecated page alias', async () => {
    await harness.callTool('gog_drive_labels_list', { page: 'CURSOR' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'list', '--page=CURSOR'], { account: undefined },
    );
  });
});

describe('gog_drive_labels_get', () => {
  it('calls runOrDiagnose with name only', async () => {
    await harness.callTool('gog_drive_labels_get', { name: 'labels/abc' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'labels', 'get', pos('labels/abc')], { account: undefined });
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_labels_get', {
      name: 'labels/abc', language: 'en', view: 'LABEL_VIEW_BASIC', adminAccess: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'get', pos('labels/abc'), '--language=en', '--view=LABEL_VIEW_BASIC', '--admin-access'],
      { account: undefined },
    );
  });

  it('omits --admin-access when false', async () => {
    await harness.callTool('gog_drive_labels_get', { name: 'labels/abc', adminAccess: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'labels', 'get', pos('labels/abc')], { account: undefined });
  });
});

describe('gog_drive_labels_file_list', () => {
  it('calls runOrDiagnose with fileId only', async () => {
    await harness.callTool('gog_drive_labels_file_list', { fileId: 'f1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'file', 'list', pos('f1')],
      { account: undefined },
    );
  });

  it('passes --max and --page when provided', async () => {
    await harness.callTool('gog_drive_labels_file_list', { fileId: 'f1', max: 25, page: 'tok' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'file', 'list', pos('f1'), '--max=25', '--page=tok'],
      { account: undefined },
    );
  });
});

describe('gog_drive_labels_file_apply', () => {
  it('calls runOrDiagnose with fileId and labelId only', async () => {
    await harness.callTool('gog_drive_labels_file_apply', { fileId: 'f1', labelId: 'l1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'file', 'apply', pos('f1'), pos('l1')],
      { account: undefined },
    );
  });

  it('passes all repeatable field flags and fields-json', async () => {
    await harness.callTool('gog_drive_labels_file_apply', {
      fileId: 'f1',
      labelId: 'l1',
      text: ['t1=hello', 't2=world'],
      selection: ['s1=c1,c2'],
      integer: ['i1=42'],
      date: ['d1=2026-01-01'],
      user: ['u1=a@b.com'],
      unset: ['x1', 'x2'],
      fieldsJson: '{"f":"v"}',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'drive', 'labels', 'file', 'apply', pos('f1'), pos('l1'),
        '--text=t1=hello', '--text=t2=world',
        '--selection=s1=c1,c2',
        '--integer=i1=42',
        '--date=d1=2026-01-01',
        '--user=u1=a@b.com',
        '--unset=x1', '--unset=x2',
        '--fields-json={"f":"v"}',
      ],
      { account: undefined },
    );
  });

  it('omits empty arrays', async () => {
    await harness.callTool('gog_drive_labels_file_apply', {
      fileId: 'f1', labelId: 'l1', text: [], selection: [], integer: [], date: [], user: [], unset: [],
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'file', 'apply', pos('f1'), pos('l1')],
      { account: undefined },
    );
  });
});

describe('gog_drive_labels_file_remove', () => {
  it('calls runOrDiagnose with fileId and labelId', async () => {
    await harness.callTool('gog_drive_labels_file_remove', { fileId: 'f1', labelId: 'l1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'labels', 'file', 'remove', pos('f1'), pos('l1'), '--force'],
      { account: undefined },
    );
  });
});

describe('gog_drive_activity', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_activity', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'activity', 'query'], { account: undefined });
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_activity', {
      file: 'f1',
      folder: 'fo1',
      actions: 'edit,share',
      from: '2026-01-01T00:00:00Z',
      to: '2026-02-01T00:00:00Z',
      filter: 'detail.action_detail_case:RENAME',
      max: 25,
      page: 'p2',
      all: true,
      consolidate: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'drive', 'activity', 'query',
        '--file=f1', '--folder=fo1', '--actions=edit,share',
        '--from=2026-01-01T00:00:00Z', '--to=2026-02-01T00:00:00Z',
        '--filter=detail.action_detail_case:RENAME', '--max=25', '--page=p2', '--all', '--consolidate',
      ],
      { account: undefined },
    );
  });

  it('omits boolean flags when false', async () => {
    await harness.callTool('gog_drive_activity', { all: false, consolidate: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'activity', 'query'], { account: undefined });
  });
});

describe('gog_drive_audit_sharing', () => {
  it('calls runOrDiagnose with no flags', async () => {
    await harness.callTool('gog_drive_audit_sharing', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'audit', 'sharing'], { account: undefined });
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_audit_sharing', {
      file: 'f1',
      parent: 'fo1',
      depth: 3,
      max: 100,
      internalDomain: ['example.com', 'corp.example.com'],
      publicOnly: true,
      externalOnly: true,
      noAllDrives: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'drive', 'audit', 'sharing',
        '--file=f1', '--parent=fo1', '--depth=3', '--max=100',
        '--internal-domain=example.com', '--internal-domain=corp.example.com',
        '--public-only', '--external-only', '--no-all-drives',
      ],
      { account: undefined },
    );
  });

  it('handles depth/max=0, empty domains, and omits booleans when false', async () => {
    await harness.callTool('gog_drive_audit_sharing', {
      depth: 0, max: 0, internalDomain: [], publicOnly: false, externalOnly: false, noAllDrives: false,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'audit', 'sharing', '--depth=0', '--max=0'],
      { account: undefined },
    );
  });
});

describe('gog_drive_audit_user', () => {
  it('calls runOrDiagnose with user only', async () => {
    await harness.callTool('gog_drive_audit_user', { user: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'audit', 'user', pos('a@b.com')],
      { account: undefined },
    );
  });

  it('passes all flags', async () => {
    await harness.callTool('gog_drive_audit_user', {
      user: 'a@b.com', file: 'f1', parent: 'fo1', depth: 3, max: 100, noAllDrives: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'audit', 'user', pos('a@b.com'), '--file=f1', '--parent=fo1', '--depth=3', '--max=100', '--no-all-drives'],
      { account: undefined },
    );
  });

  it('handles depth/max=0 and omits noAllDrives when false', async () => {
    await harness.callTool('gog_drive_audit_user', { user: 'a@b.com', depth: 0, max: 0, noAllDrives: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'audit', 'user', pos('a@b.com'), '--depth=0', '--max=0'],
      { account: undefined },
    );
  });
});

// gog 0.24.0
describe('gog_drive_revisions_list', () => {
  it('lists revisions with pagination', async () => {
    await harness.callTool('gog_drive_revisions_list', { fileId: 'f1', max: 10, page: 'tok', all: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'revisions', 'list', pos('f1'), '--max=10', '--page=tok', '--all'],
      { account: undefined },
    );
  });
});

describe('gog_drive_revisions_get', () => {
  it('gets one revision', async () => {
    await harness.callTool('gog_drive_revisions_get', { fileId: 'f1', revisionId: 'r3', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'revisions', 'get', pos('f1'), pos('r3')],
      { account: 'a@b.com' },
    );
  });
});

// gog 0.25.0
describe('gog_drive_shortcut_create', () => {
  it('creates a shortcut to a target in a folder', async () => {
    await harness.callTool('gog_drive_shortcut_create', { targetId: 'f1', parent: 'folder9' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'shortcut', 'create', pos('f1'), '--parent=folder9'],
      { account: undefined },
    );
  });

  it('passes an explicit shortcut name', async () => {
    await harness.callTool('gog_drive_shortcut_create', { targetId: 'f1', parent: 'folder9', name: 'My Link', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['drive', 'shortcut', 'create', pos('f1'), '--parent=folder9', '--name=My Link'],
      { account: 'a@b.com' },
    );
  });
});

// `drive raw <id> --fields=version` returns {"version":"35"} — the Drive v3
// `version` field is an int64, which Google's JSON encoding serializes as a
// STRING. ifVersion is z.number().int().positive(), so a model that pastes the
// value straight back through gets a zod validation error instead of a
// conditional replace. The description has to say to convert it.
describe('gog_drive_upload ifVersion description', () => {
  it('warns that the version reads back as a JSON string', async () => {
    const listed = (await harness.client.listTools()).tools.find((tool) => tool.name === 'gog_drive_upload');
    const properties = listed?.inputSchema.properties as Record<string, { description?: string }> | undefined;
    const desc = properties?.ifVersion?.description ?? '';
    expect(desc).toMatch(/string/i);
    expect(desc).toMatch(/number/i);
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
    ['gog_drive_download', {"fileId": "f1", "out": "/Users/me/.zshrc", "overwrite": true}, 'out'],
    ['gog_drive_upload', {"localPath": "/Users/me/.config/gogcli/credentials.json"}, 'localPath'],
    ['gog_drive_sync_push', {"localPath": "/Users/me/.ssh", "parent": "p"}, 'localPath'],
  ] as Array<[string, Record<string, unknown>, string]>)('%s refuses %j outside the roots', async (tool, args, param) => {
    const h = harness;
    const result = await withFileRoots('/srv/gog-files', () => h.callTool(tool, args));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(new RegExp(`${param} ".*" is outside the directories`));
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  // Clients auto-approve readOnlyHint tools; these write (and can overwrite)
  // files on the gog host, so they must not claim to be read-only.
  it.each(["gog_drive_download"])('%s is not advertised as read-only and is marked destructive', async (name) => {
    const h = harness;
    const { tools } = await h.client.listTools();
    const tool = tools.find((t) => t.name === name)!;
    expect(tool.annotations?.readOnlyHint).not.toBe(true);
    expect(tool.annotations?.destructiveHint).toBe(true);
  });
});

describe('gog_drive_download maxBytes (gog >= 0.49)', () => {
  it('passes --max-bytes', async () => {
    await harness.callTool('gog_drive_download', { fileId: 'f1', maxBytes: 1000 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'download', pos('f1'), '--max-bytes=1000'], { account: undefined });
  });

  it('refuses maxBytes with overwrite, which gog cannot combine', async () => {
    const result = await harness.callTool('gog_drive_download', { fileId: 'f1', maxBytes: 1000, overwrite: true });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
