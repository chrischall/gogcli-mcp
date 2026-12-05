import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult, errorResult } from '@chrischall/mcp-utils';
import { blobStoreFromEnv, mintUploadSlot } from '@chrischall/mcp-utils/export';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import type { GogArg, GogFileArg } from '../../../gogcli-mcp/src/lib.js';
import { registerExtraPhotosTools } from '../../src/tools/photos-extra.js';
import { installFakeBlobStore, type FakeBlobStore } from '../../../gogcli-mcp/tests/support/fake-blob-store.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

// A hosted deployment: the blob env installFakeBlobStore sets is what
// isHostedDeployment() reads, exactly as on mcp-host.
const ORIGINAL_ENV = { ...process.env };
let fake: FakeBlobStore;
let harness: TestHarness;
let root: string;

beforeEach(async () => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_DATA_DIR;
  root = mkdtempSync(join(tmpdir(), 'photos-blobkeys-'));
  process.env.GOG_FILE_ROOTS = root;
  fake = installFakeBlobStore();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraPhotosTools);
});

afterEach(async () => {
  await harness.close();
  process.env = ORIGINAL_ENV;
  vi.unstubAllGlobals();
});

function upload(filename: string, bytes: string): string {
  const key = mintUploadSlot(blobStoreFromEnv()!, { filename }).blobKey;
  fake.put(key, bytes);
  return key;
}

const lastArgs = () => vi.mocked(lib.runOrDiagnose).mock.calls.at(-1)![0] as GogArg[];
const fileArgs = (args: GogArg[]) => args.filter((a): a is GogFileArg => typeof a === 'object' && a.kind === 'file');

describe('gog_photos_upload + blobKeys', () => {
  it('uploads every blob as a positional file named by its slot, then deletes them', async () => {
    const a = upload('a.jpg', 'AAA');
    const b = upload('b.heic', 'BBB');
    const result = await harness.callTool('gog_photos_upload', { blobKeys: [a, b], album: 'AL1' });
    expect(result.isError).toBeFalsy();
    const args = lastArgs();
    expect(args.slice(0, 2)).toEqual(['photos', 'upload']);
    expect(fileArgs(args)).toEqual([
      expect.objectContaining({ positional: true, filename: 'a.jpg', encoding: 'base64', contents: Buffer.from('AAA').toString('base64') }),
      expect.objectContaining({ positional: true, filename: 'b.heic', encoding: 'base64', contents: Buffer.from('BBB').toString('base64') }),
    ]);
    expect(args.at(-1)).toBe('--album=AL1');
    expect(fake.deleted).toEqual([a, b]);
  });

  it('keeps every blob when gog fails, so the keys can be retried', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(errorResult('Error: insufficient scope'));
    const key = upload('a.jpg', 'AAA');
    const result = await harness.callTool('gog_photos_upload', { blobKeys: [key] });
    expect(result.isError).toBe(true);
    expect(fake.deleted).toEqual([]);
    expect(result.content.at(-1)!.text).toMatch(/retry with the same blobKeys/);
  });

  it('refuses blobKeys alongside another source before reading anything', async () => {
    const key = upload('a.jpg', 'AAA');
    const result = await harness.callTool('gog_photos_upload', { blobKeys: [key], localPaths: [join(root, 'x.jpg')] });
    expect(result.content[0]!.text).toMatch(/exactly one of localPaths, blobKeys or content/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    expect(fake.requests).toEqual([]);
  });

  it('on a hosted deployment, a localPath that is not on the server points at the slot tool', async () => {
    const result = await harness.callTool('gog_photos_upload', { localPaths: ['/Users/someone/photo.jpg'] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/server is remote.*gog_upload_slots.*`content`/s);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('on a hosted deployment (MCP_DATA_DIR alone), a missing file inside the roots is refused too', async () => {
    delete process.env.MCP_BLOB_BASE_URL;
    delete process.env.MCP_BLOB_SIGNING_KEY;
    process.env.MCP_DATA_DIR = root;
    const result = await harness.callTool('gog_photos_upload', { localPaths: [join(root, 'missing.jpg')] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/server is remote/);
  });

  it('on a hosted deployment, a localPath that IS on the server still uploads', async () => {
    const path = join(root, 'export.jpg');
    writeFileSync(path, 'x');
    await harness.callTool('gog_photos_upload', { localPaths: [path] });
    expect(lastArgs()).toEqual(['photos', 'upload', lib.pos(path)]);
  });
});
