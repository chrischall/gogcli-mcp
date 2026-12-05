import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  paginationParams,
  pushPaginationFlags,
  pageTokenParam,
  pageAliasParam,
  resolvePageToken,
  pos,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
  resultText,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

const READ = { readOnlyHint: true, openWorldHint: true } as const;

// Comments and every write need the youtube.force-ssl scope; the default
// `youtube` service grants youtube.readonly only. gog's own error names the
// fix, but a caller reading the tool list should not have to fail first.
const FORCE_SSL_NOTE = ' Needs the youtube.force-ssl scope (the youtube service alone grants youtube.readonly): '
  + 're-authorize with gog_auth_add_url / gog_auth_add_complete passing extraScopes '
  + '"https://www.googleapis.com/auth/youtube.force-ssl", or run '
  + '`gog auth add <email> --services youtube --extra-scopes https://www.googleapis.com/auth/youtube.force-ssl`.';

const READ_AUTH_NOTE = ' Uses the selected account (OAuth youtube.readonly) when one is set; otherwise gog falls back to its configured youtube_api_key.';

const pageParams = {
  max: z.number().int().optional().describe('Max results (gog default 25)'),
  pageToken: pageTokenParam,
  page: pageAliasParam,
};

function pushPage(args: GogArg[], p: { max?: number; pageToken?: string; page?: string }): void {
  if (p.max !== undefined) args.push(`--max=${p.max}`);
  const token = resolvePageToken(p);
  if (token) args.push(`--page=${token}`);
}

function usageError(text: string) {
  return { content: [{ type: 'text' as const, text }], isError: true };
}

interface PlaylistSnapshot { id: string; title?: string; privacy?: string; itemCount?: number; etag?: string }

/**
 * The first item of a `playlists.list` response (bare, or result-wrapped), as
 * the fields the delete prompt shows. undefined when the list holds no
 * playlist: the id is wrong, or the account cannot see it.
 */
export function playlistSnapshot(raw: string, playlistId: string): PlaylistSnapshot | undefined {
  type Item = { etag?: unknown; snippet?: { title?: unknown }; status?: { privacyStatus?: unknown }; contentDetails?: { itemCount?: unknown } };
  type List = { items?: unknown };
  let list: List | undefined;
  try {
    const parsed = JSON.parse(raw) as ({ result?: List } & List) | null;
    list = parsed?.result ?? parsed ?? undefined;
  } catch {
    list = undefined;
  }
  const item = Array.isArray(list?.items) ? (list.items[0] as Item | undefined) : undefined;
  if (!item) return undefined;
  return {
    id: playlistId,
    ...(typeof item.snippet?.title === 'string' ? { title: item.snippet.title } : {}),
    ...(typeof item.status?.privacyStatus === 'string' ? { privacy: item.status.privacyStatus } : {}),
    ...(typeof item.contentDetails?.itemCount === 'number' ? { itemCount: item.contentDetails.itemCount } : {}),
    ...(typeof item.etag === 'string' ? { etag: item.etag } : {}),
  };
}

export function registerExtraYoutubeTools(server: McpServer): void {
  server.registerTool('gog_youtube_search', {
    description: 'Search YouTube for videos, channels or playlists.' + READ_AUTH_NOTE,
    annotations: READ,
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      channelId: z.string().optional().describe('Restrict results to one channel'),
      type: z.array(z.enum(['video', 'channel', 'playlist'])).optional().describe('Resource types to return (gog default: video)'),
      order: z.enum(['date', 'rating', 'relevance', 'title', 'videoCount', 'viewCount']).optional().describe('Sort order (default: relevance)'),
      ...pageParams,
      account: accountParam,
    }),
  }, async ({ query, channelId, type, order, max, pageToken, page, account }) => {
    const args: GogArg[] = ['youtube', 'search', 'list', pos(query)];
    if (channelId) args.push(`--channel-id=${channelId}`);
    if (type && type.length > 0) args.push(`--type=${type.join(',')}`);
    if (order) args.push(`--order=${order}`);
    pushPage(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_videos_list', {
    description: 'Get YouTube videos by ID, the most-popular chart for a region, or the videos you liked/disliked (myRating needs an account).' + READ_AUTH_NOTE,
    annotations: READ,
    inputSchema: z.object({
      id: z.string().optional().describe('Comma-separated video IDs'),
      chart: z.enum(['mostPopular']).optional().describe('Chart to list (requires region)'),
      region: z.string().optional().describe('Region code for chart (e.g. US)'),
      myRating: z.enum(['like', 'dislike']).optional().describe('Your rated videos (requires an account)'),
      parts: z.string().optional().describe("Comma-separated videos.list parts, or 'all' (default: snippet,contentDetails,statistics)"),
      ...pageParams,
      account: accountParam,
    }),
  }, async ({ id, chart, region, myRating, parts, max, pageToken, page, account }) => {
    const args: GogArg[] = ['youtube', 'videos', 'list'];
    if (id) args.push(`--id=${id}`);
    if (chart) args.push(`--chart=${chart}`);
    if (region) args.push(`--region=${region}`);
    if (myRating) args.push(`--my-rating=${myRating}`);
    if (parts) args.push(`--parts=${parts}`);
    pushPage(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_channels_list', {
    description: 'Get YouTube channels by ID, or your own channel (mine, needs an account).' + READ_AUTH_NOTE,
    annotations: READ,
    inputSchema: z.object({
      id: z.string().optional().describe('Comma-separated channel IDs'),
      mine: z.boolean().optional().describe("The authenticated account's channel"),
      ...pageParams,
      account: accountParam,
    }),
  }, async ({ id, mine, max, pageToken, page, account }) => {
    const args: GogArg[] = ['youtube', 'channels', 'list'];
    if (id) args.push(`--id=${id}`);
    if (mine) args.push('--mine');
    pushPage(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_activities_list', {
    description: "List a channel's recent activity (uploads, likes, playlist additions), or your own (mine, needs an account)." + READ_AUTH_NOTE,
    annotations: READ,
    inputSchema: z.object({
      channelId: z.string().optional().describe('Channel ID'),
      mine: z.boolean().optional().describe("The authenticated account's channel"),
      ...pageParams,
      account: accountParam,
    }),
  }, async ({ channelId, mine, max, pageToken, page, account }) => {
    const args: GogArg[] = ['youtube', 'activities', 'list'];
    if (channelId) args.push(`--channel-id=${channelId}`);
    if (mine) args.push('--mine');
    pushPage(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_comments_list', {
    description: 'List top-level comment threads on a video, or comments that mention a channel.' + FORCE_SSL_NOTE,
    annotations: READ,
    inputSchema: z.object({
      videoId: z.string().optional().describe('Video ID (top-level comments on this video)'),
      channelId: z.string().optional().describe('Channel ID (comments that mention the channel)'),
      ...pageParams,
      account: accountParam,
    }),
  }, async ({ videoId, channelId, max, pageToken, page, account }) => {
    const args: GogArg[] = ['youtube', 'comments', 'list'];
    if (videoId) args.push(`--video-id=${videoId}`);
    if (channelId) args.push(`--channel-id=${channelId}`);
    pushPage(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_playlists_list', {
    description: "List a channel's playlists, or your own (mine, needs an account; includes private and unlisted ones)." + READ_AUTH_NOTE,
    annotations: READ,
    inputSchema: z.object({
      channelId: z.string().optional().describe('Channel ID'),
      mine: z.boolean().optional().describe("The authenticated account's playlists"),
      ...pageParams,
      account: accountParam,
    }),
  }, async ({ channelId, mine, max, pageToken, page, account }) => {
    const args: GogArg[] = ['youtube', 'playlists', 'list'];
    if (channelId) args.push(`--channel-id=${channelId}`);
    if (mine) args.push('--mine');
    pushPage(args, { max, pageToken, page });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_playlists_items_list', {
    description: 'List the videos in a playlist. Use playlistId "LL" for your liked videos (LL and private playlists need an account).' + READ_AUTH_NOTE,
    annotations: READ,
    inputSchema: z.object({
      playlistId: z.string().describe('Playlist ID (LL = your liked videos)'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ playlistId, account, ...p }) => {
    const args: GogArg[] = ['youtube', 'playlists', 'items', 'list', `--playlist-id=${playlistId}`];
    pushPaginationFlags(args, p);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_playlists_create', {
    description: 'Create a playlist on your channel. Private by default; a public or unlisted playlist is published on '
      + 'the channel, so with privacy public/unlisted this asks the MCP host to show the user a confirmation prompt with '
      + 'the title, description and privacy first; nothing is created unless they accept. A private one is created '
      + 'without asking.' + FORCE_SSL_NOTE + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      title: z.string().describe('Playlist title'),
      description: z.string().optional().describe('Playlist description'),
      privacy: z.enum(['private', 'public', 'unlisted']).optional().describe('Privacy (default: private). public/unlisted publish it and ask the user first.'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ title, description, privacy, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['youtube', 'playlists', 'create', `--title=${title}`];
    if (description) args.push(`--description=${description}`);
    if (privacy) args.push(`--privacy=${privacy}`);
    if (privacy === 'public' || privacy === 'unlisted') {
      const view = {
        title,
        description: description ?? '',
        privacy,
        visibleTo: privacy === 'public' ? 'anyone; it is listed on the channel and in search' : 'anyone with the link',
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'youtube.playlists.create',
        message: `Review and confirm publishing this ${privacy} playlist on the YouTube channel:`,
        confirmationLabel: 'Confirm that this playlist should be created and published now.',
        details: view,
        unsupportedNote: 'Create it with privacy private instead; the user can publish it from YouTube Studio.',
        fallback: {
          args: { title, description, privacy, account },
          tool: 'gog_youtube_playlists_create',
          account,
          confirmToken,
          subject: () => ({ target: title, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_playlists_add', {
    description: 'Add a video to one of your playlists (appended unless position is given).' + FORCE_SSL_NOTE,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      playlistId: z.string().describe('Playlist ID'),
      videoId: z.string().describe('Video ID to add'),
      position: z.number().int().min(0).optional().describe('0-based position in the playlist (default: append)'),
      account: accountParam,
    }),
  }, async ({ playlistId, videoId, position, account }) => {
    const args: GogArg[] = ['youtube', 'playlists', 'add', `--playlist-id=${playlistId}`, `--video-id=${videoId}`];
    if (position !== undefined) args.push(`--position=${position}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_playlists_remove', {
    description: 'Remove a video from one of your playlists: pass itemId (the playlist item ID from '
      + 'gog_youtube_playlists_items_list), or playlistId + videoId. The video itself is not deleted and can be re-added.'
      + FORCE_SSL_NOTE,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      itemId: z.string().optional().describe('Playlist item ID (alternative to playlistId + videoId)'),
      playlistId: z.string().optional().describe('Playlist ID (with videoId)'),
      videoId: z.string().optional().describe('Video ID to remove (with playlistId)'),
      account: accountParam,
    }),
  }, async ({ itemId, playlistId, videoId, account }) => {
    const byItem = itemId !== undefined;
    const byVideo = playlistId !== undefined || videoId !== undefined;
    if (byItem === byVideo || (byVideo && (playlistId === undefined || videoId === undefined))) {
      return usageError('Pass exactly one of: itemId, or playlistId together with videoId.');
    }
    const args: GogArg[] = ['youtube', 'playlists', 'remove'];
    if (byItem) args.push(`--item-id=${itemId}`);
    else args.push(`--playlist-id=${playlistId}`, `--video-id=${videoId}`);
    args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_playlists_delete', {
    description: 'Permanently delete one of your playlists (the videos in it are not deleted). Reads the playlist and '
      + 'asks the MCP host to show the user a confirmation prompt with its title, privacy and item count first; nothing '
      + 'is deleted unless they accept.' + FORCE_SSL_NOTE + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      playlistId: z.string().describe('Playlist ID to delete'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ playlistId, account, confirmToken }, ctx) => {
    // gog has no "get playlist by id"; the raw API read is the fresh preview.
    const read = async () => {
      const got = await runOrDiagnose(['api', 'call', 'youtube', 'v3', 'playlists.list',
        `--params=${JSON.stringify({ part: 'snippet,status,contentDetails', id: playlistId })}`], { account });
      if (got.isError) return { error: got };
      const snapshot = playlistSnapshot(resultText(got), playlistId);
      if (!snapshot) return { error: usageError(`Playlist ${playlistId} not found (or not visible to this account); nothing was deleted.`) };
      const { etag, ...playlist } = snapshot;
      return { etag, view: { playlist, deletes: 'the playlist, for good (the videos themselves are not deleted)' } };
    };
    const first = await read();
    if (first.error) return first.error;
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'youtube.playlists.delete',
      message: 'Review and confirm PERMANENTLY deleting this YouTube playlist:',
      confirmationLabel: 'Confirm that this playlist should be deleted now.',
      details: first.view,
      unsupportedNote: 'Ask the user to delete it in YouTube Studio, or set it private instead.',
      fallback: {
        args: { playlistId, account },
        tool: 'gog_youtube_playlists_delete',
        account,
        confirmToken,
        subject: () => ({ target: playlistId, revision: first.etag, payload: first.view, preview: first.view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['youtube', 'playlists', 'delete', pos(playlistId), '--force'], { account }); // gog gates this op
  });

  server.registerTool('gog_youtube_subscriptions_list', {
    description: "List the channels you're subscribed to (needs an account).",
    annotations: READ,
    inputSchema: z.object({
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ account, ...p }) => {
    const args: GogArg[] = ['youtube', 'subscriptions', 'list'];
    pushPaginationFlags(args, p);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_youtube_subscriptions_subscribe', {
    description: 'Subscribe your account to a YouTube channel.' + FORCE_SSL_NOTE,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      channelId: z.string().describe('Channel ID to subscribe to'),
      account: accountParam,
    }),
  }, async ({ channelId, account }) => {
    return runOrDiagnose(['youtube', 'subscriptions', 'subscribe', `--channel-id=${channelId}`], { account });
  });

  server.registerTool('gog_youtube_subscriptions_unsubscribe', {
    description: 'Unsubscribe from a YouTube channel: pass channelId, or id (the subscription ID from '
      + 'gog_youtube_subscriptions_list), not both.' + FORCE_SSL_NOTE,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      channelId: z.string().optional().describe('Channel ID (its subscription is looked up)'),
      id: z.string().optional().describe('Subscription ID'),
      account: accountParam,
    }),
  }, async ({ channelId, id, account }) => {
    if ((channelId === undefined) === (id === undefined)) {
      return usageError('Pass exactly one of channelId or id.');
    }
    const args: GogArg[] = ['youtube', 'subscriptions', 'unsubscribe'];
    if (channelId !== undefined) args.push(`--channel-id=${channelId}`);
    else args.push(`--id=${id}`);
    args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse
    return runOrDiagnose(args, { account });
  });
}
