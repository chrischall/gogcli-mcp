import type { McpServer } from '@modelcontextprotocol/server';
import { sep } from 'node:path';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  paginationParams,
  pushPaginationFlags,
  pageTokenParam,
  pageAliasParam,
  pos,
  confinePath,
  fileRoots,
  confineUploadPaths,
  assertOneFileSource,
  readBlobFiles,
  releaseBlobs,
  blobKeysParam,
  inlineFileArg,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

const READ = { readOnlyHint: true, openWorldHint: true } as const;

const APP_CREATED_NOTE =
  'The Photos Library API only sees media and albums THIS APP created (uploaded through gog); '
  + 'for the rest of the library use the Picker tools (gog_photos_picker_create).';

const WRITE_SCOPE_NOTE =
  'Needs the photoslibrary.appendonly scope: re-authorise with gog_auth_add_url, passing '
  + 'extraScopes ["https://www.googleapis.com/auth/photoslibrary.appendonly"].';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const downloadOutParam = z.string().optional().describe(
  'Where to write the file on the gog server: a file path, or a directory (end it with "/") to keep the media\'s own '
  + 'filename. Must be inside GOG_FILE_ROOTS (default ~/gogcli-mcp-files). Default: the first GOG_FILE_ROOTS directory. '
  + '"-" (stdout) is refused: it would mix the bytes into the JSON result.',
);

const overwriteParam = z.boolean().optional().describe('Overwrite an existing output file (gog refuses otherwise)');

/**
 * The `--out=` for a download. gog's own default is its config dir and `-` is
 * stdout, the channel the JSON result rides on, so neither is allowed: an
 * omitted `out` becomes the first configured file root, as a directory (the
 * trailing separator tells gog to keep the media's filename and create the
 * directory if needed). The first root rather than `defaultFileRoot()`, so an
 * operator who narrowed GOG_FILE_ROOTS is never written outside it.
 */
function downloadOut(out: string | undefined): string {
  if (out === undefined) return `--out=${fileRoots()[0]}${sep}`;
  if (out.trim() === '-') {
    throw new Error('out "-" writes the media bytes to stdout, which would corrupt the JSON result. Pass a path inside GOG_FILE_ROOTS, or omit out.');
  }
  return `--out=${confinePath(out, 'out')}`;
}

export function registerExtraPhotosTools(server: McpServer): void {
  server.registerTool('gog_photos_list', {
    description: `List media items in the Photos library, newest first. ${APP_CREATED_NOTE}`,
    annotations: READ,
    inputSchema: z.object({
      max: z.number().int().min(1).max(100).optional().describe('Max results (gog default 25, max 100)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ max, pageToken, page, account }) => {
    const args: GogArg[] = ['photos', 'list'];
    pushPaginationFlags(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_search', {
    description: `Search media items by album, date range, media type and archive state. ${APP_CREATED_NOTE}`,
    annotations: READ,
    inputSchema: z.object({
      album: z.string().optional().describe('App-created album ID to search in'),
      from: DATE.optional().describe('Start date, YYYY-MM-DD'),
      to: DATE.optional().describe('End date, YYYY-MM-DD'),
      includeArchived: z.boolean().optional().describe('Include archived media'),
      mediaType: z.enum(['ALL_MEDIA', 'PHOTO', 'VIDEO']).optional().describe('Media type (gog default ALL_MEDIA)'),
      order: z.enum(['asc', 'desc']).optional().describe('Creation-time order (gog default desc)'),
      max: z.number().int().min(1).max(100).optional().describe('Max results (gog default 25, max 100)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ album, from, to, includeArchived, mediaType, order, max, pageToken, page, account }) => {
    const args: GogArg[] = ['photos', 'search'];
    if (album) args.push(`--album=${album}`);
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (includeArchived) args.push('--include-archived');
    if (mediaType) args.push(`--media-type=${mediaType}`);
    if (order) args.push(`--order=${order}`);
    pushPaginationFlags(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_get', {
    description: 'Get one media item\'s metadata, including its baseUrl (a short-lived link to the bytes) and productUrl.',
    annotations: READ,
    inputSchema: z.object({
      mediaItemId: z.string().describe('Media item ID'),
      account: accountParam,
    }),
  }, async ({ mediaItemId, account }) => runOrDiagnose(['photos', 'get', pos(mediaItemId)], { account }));

  server.registerTool('gog_photos_download', {
    description: 'Download a media item\'s original bytes to a file on the gog server. Videos are detected from metadata (or force with video).',
    // Writes a file on the gog host and can overwrite one (same as gog_drive_download).
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      mediaItemId: z.string().describe('Media item ID'),
      out: downloadOutParam,
      overwrite: overwriteParam,
      video: z.boolean().optional().describe('Download video bytes (=dv); default is automatic when the metadata says video'),
      account: accountParam,
    }),
  }, async ({ mediaItemId, out, overwrite, video, account }) => {
    const args: GogArg[] = ['photos', 'download', pos(mediaItemId), downloadOut(out)];
    if (overwrite) args.push('--overwrite');
    if (video) args.push('--video');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_upload', {
    description:
      'Upload photos or videos to the user\'s own Photos library, optionally into an app-created album. Supply the files as '
      + 'EXACTLY ONE of: localPaths (paths on the gog server\'s own filesystem — local stdio deployments only); blobKeys '
      + '(files you uploaded with gog_upload_slots — the way to hand a hosted server photos, up to 25 MiB each); or content + '
      + `name (one small file's bytes, base64-encoded, carried with the request). ${WRITE_SCOPE_NOTE}`,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      localPaths: z.array(z.string()).optional().describe(
        'Paths to upload, resolved ON THE GOG SERVER\'s filesystem — NOT this client\'s. Only usable when gog runs on the same '
        + 'machine you do (local stdio); on a hosted deployment a path that is not on the server is refused — use blobKeys '
        + '(gog_upload_slots) or content there. Each must be inside GOG_FILE_ROOTS (default ~/gogcli-mcp-files).',
      ),
      blobKeys: blobKeysParam,
      content: z.string().optional().describe(
        'One file\'s bytes, base64-encoded (standard alphabet, with padding). Requires name. Max 8 MiB; for anything larger '
        + 'use blobKeys (hosted) or localPaths (local).',
      ),
      name: z.string().optional().describe('Filename for content (its extension tells Photos the media type); required with content'),
      album: z.string().optional().describe('App-created album ID to add the new media items to'),
      description: z.string().max(1000).optional().describe('Description applied to every uploaded item (max 1000 chars)'),
      account: accountParam,
    }),
  }, async ({ localPaths, blobKeys, content, name, album, description, account }) => {
    // Explicit either/or, never a precedence rule (see gog_drive_upload).
    assertOneFileSource({ localPaths, blobKeys, content });
    // gog takes each file as its own positional, so a comma is part of a path, not a separator.
    confineUploadPaths(localPaths, 'localPaths', {
      commaSeparated: false,
      alternative: 'or, for a small file, its bytes base64-encoded in `content`',
    });
    if (content !== undefined && !name) {
      throw new Error('content requires name: there is no path to take the filename (and so the media type) from.');
    }
    const blobs = await readBlobFiles(blobKeys, 'file', { positional: true });
    const args: GogArg[] = ['photos', 'upload'];
    if (localPaths) args.push(...localPaths.map(pos));
    else if (blobs.length > 0) args.push(...blobs.map((b) => b.arg));
    else args.push(inlineFileArg('file', { filename: name as string, contentBase64: content as string }, { positional: true, where: 'content' }).arg);
    if (album) args.push(`--album=${album}`);
    if (description) args.push(`--description=${description}`);
    return releaseBlobs(await runOrDiagnose(args, { account }), blobs);
  });

  server.registerTool('gog_photos_albums_list', {
    description: `List albums. ${APP_CREATED_NOTE}`,
    annotations: READ,
    inputSchema: z.object({
      max: z.number().int().min(1).max(50).optional().describe('Max results (gog default 25, max 50)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ max, pageToken, page, account }) => {
    const args: GogArg[] = ['photos', 'albums', 'list'];
    pushPaginationFlags(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_albums_create', {
    description: `Create an album in the user's own library (it starts empty; add media with gog_photos_upload's album). ${WRITE_SCOPE_NOTE}`,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      title: z.string().describe('Album title'),
      account: accountParam,
    }),
  }, async ({ title, account }) => runOrDiagnose(['photos', 'albums', 'create', pos(title)], { account }));

  server.registerTool('gog_photos_picker_create', {
    description:
      'Start a Google Photos Picker session so the user can choose items from their WHOLE library (the Library API only '
      + 'sees app-created media). Give the user the returned pickerUri to open in their own browser, then call '
      + 'gog_photos_picker_wait with the session id until they finish, then gog_photos_picker_list / '
      + 'gog_photos_picker_download. Needs the photospicker service.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      maxItems: z.number().int().min(1).max(2000).optional().describe('Maximum items the user may select (max 2000; default: the API\'s)'),
      account: accountParam,
    }),
  }, async ({ maxItems, account }) => {
    // Never --open: it would launch a browser on the gog host, not on the user's screen.
    const args: GogArg[] = ['photos', 'picker', 'create'];
    if (maxItems !== undefined) args.push(`--max-items=${maxItems}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_picker_get', {
    description: 'Get a Picker session: its pickerUri, expiry, polling config and whether the user has finished selecting (mediaItemsSet).',
    annotations: READ,
    inputSchema: z.object({
      sessionId: z.string().describe('Picker session ID'),
      account: accountParam,
    }),
  }, async ({ sessionId, account }) => runOrDiagnose(['photos', 'picker', 'get', pos(sessionId)], { account }));

  server.registerTool('gog_photos_picker_wait', {
    description:
      'Wait (up to timeoutSeconds) for the user to finish selecting in a Picker session. If the result shows the '
      + 'selection is not done yet, call again; once it is, list the picked items with gog_photos_picker_list.',
    annotations: READ,
    inputSchema: z.object({
      sessionId: z.string().describe('Picker session ID'),
      timeoutSeconds: z.number().int().min(1).max(25).optional().describe('Seconds to wait (1–25, default 25; kept under the server\'s 30 s call timeout)'),
      account: accountParam,
    }),
  }, async ({ sessionId, timeoutSeconds, account }) =>
    runOrDiagnose(['photos', 'picker', 'wait', pos(sessionId), `--timeout=${timeoutSeconds ?? 25}s`], { account }));

  server.registerTool('gog_photos_picker_list', {
    description: 'List the media items the user picked in a Picker session (after gog_photos_picker_wait reports it done).',
    annotations: READ,
    inputSchema: z.object({
      sessionId: z.string().describe('Picker session ID'),
      ...paginationParams,
      max: z.number().int().min(1).max(100).optional().describe('Max results per page (gog default 50, max 100)'),
      account: accountParam,
    }),
  }, async ({ sessionId, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['photos', 'picker', 'list', pos(sessionId)];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_picker_download', {
    description: 'Download one picked media item\'s bytes to a file on the gog server.',
    // Writes a file on the gog host and can overwrite one.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      sessionId: z.string().describe('Picker session ID'),
      mediaItemId: z.string().describe('Picked media item ID (from gog_photos_picker_list)'),
      out: downloadOutParam,
      overwrite: overwriteParam,
      account: accountParam,
    }),
  }, async ({ sessionId, mediaItemId, out, overwrite, account }) => {
    const args: GogArg[] = ['photos', 'picker', 'download', pos(sessionId), pos(mediaItemId), downloadOut(out)];
    if (overwrite) args.push('--overwrite');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_photos_picker_delete', {
    description: 'End a Picker session (the user\'s photos are untouched; only the session and its picked list go).',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      sessionId: z.string().describe('Picker session ID'),
      account: accountParam,
    }),
  }, async ({ sessionId, account }) => runOrDiagnose(['photos', 'picker', 'delete', pos(sessionId)], { account }));
}
