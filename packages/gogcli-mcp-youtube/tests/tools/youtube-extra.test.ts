import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraYoutubeTools } from '../../src/tools/youtube-extra.js';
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
  // The gated paths (published create, delete) are exercised prompt-by-prompt in
  // youtube-extra-gates.test.ts; here the user accepts any prompt.
  harness = await createTestHarness(registerExtraYoutubeTools, {
    elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
  });
});

const lastArgs = () => vi.mocked(lib.runOrDiagnose).mock.calls.at(-1)!;

describe('registerExtraYoutubeTools', () => {
  it('registers all 14 youtube commands', async () => {
    const names = (await harness.listTools()).map((t) => t.name).sort();
    expect(names).toEqual([
      'gog_youtube_activities_list',
      'gog_youtube_channels_list',
      'gog_youtube_comments_list',
      'gog_youtube_playlists_add',
      'gog_youtube_playlists_create',
      'gog_youtube_playlists_delete',
      'gog_youtube_playlists_items_list',
      'gog_youtube_playlists_list',
      'gog_youtube_playlists_remove',
      'gog_youtube_search',
      'gog_youtube_subscriptions_list',
      'gog_youtube_subscriptions_subscribe',
      'gog_youtube_subscriptions_unsubscribe',
      'gog_youtube_videos_list',
    ]);
  });

  it('names the youtube.force-ssl scope fix in every write and in comments_list', async () => {
    const tools = await harness.listTools();
    const needsForceSsl = [
      'gog_youtube_comments_list',
      'gog_youtube_playlists_add',
      'gog_youtube_playlists_create',
      'gog_youtube_playlists_delete',
      'gog_youtube_playlists_remove',
      'gog_youtube_subscriptions_subscribe',
      'gog_youtube_subscriptions_unsubscribe',
    ];
    for (const name of needsForceSsl) {
      const d = tools.find((t) => t.name === name)!.description!;
      expect(d, name).toContain('youtube.force-ssl');
      expect(d, name).toContain('gog_auth_add_url');
    }
  });
});

describe('gog_youtube_search', () => {
  it('passes the query as a positional and nothing else by default', async () => {
    await harness.callTool('gog_youtube_search', { query: '-cats' });
    expect(lastArgs()).toEqual([['youtube', 'search', 'list', pos('-cats')], { account: undefined }]);
  });

  it('passes every filter, joins types and resolves the page alias', async () => {
    await harness.callTool('gog_youtube_search', {
      query: 'cats', channelId: 'UC1', type: ['video', 'playlist'], order: 'viewCount', max: 5, page: 'P2', account: 'me@x.com',
    });
    expect(lastArgs()).toEqual([[
      'youtube', 'search', 'list', pos('cats'),
      '--channel-id=UC1', '--type=video,playlist', '--order=viewCount', '--max=5', '--page=P2',
    ], { account: 'me@x.com' }]);
  });

  it('rejects an unknown type or order', async () => {
    expect((await harness.callTool('gog_youtube_search', { query: 'q', type: ['short'] })).isError).toBe(true);
    expect((await harness.callTool('gog_youtube_search', { query: 'q', order: 'hot' })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_youtube_videos_list', () => {
  it('runs bare', async () => {
    await harness.callTool('gog_youtube_videos_list', {});
    expect(lastArgs()).toEqual([['youtube', 'videos', 'list'], { account: undefined }]);
  });

  it('passes every flag', async () => {
    await harness.callTool('gog_youtube_videos_list', {
      id: 'v1,v2', chart: 'mostPopular', region: 'US', myRating: 'like', parts: 'snippet', max: 3, pageToken: 'T',
    });
    expect(lastArgs()[0]).toEqual([
      'youtube', 'videos', 'list',
      '--id=v1,v2', '--chart=mostPopular', '--region=US', '--my-rating=like', '--parts=snippet', '--max=3', '--page=T',
    ]);
  });
});

describe('gog_youtube_channels_list', () => {
  it('passes id, mine and paging', async () => {
    await harness.callTool('gog_youtube_channels_list', { id: 'UC1', mine: true, max: 2, pageToken: 'T' });
    expect(lastArgs()[0]).toEqual(['youtube', 'channels', 'list', '--id=UC1', '--mine', '--max=2', '--page=T']);
  });

  it('omits --mine when false', async () => {
    await harness.callTool('gog_youtube_channels_list', { mine: false });
    expect(lastArgs()[0]).toEqual(['youtube', 'channels', 'list']);
  });
});

describe('gog_youtube_activities_list', () => {
  it('passes channelId, mine and paging', async () => {
    await harness.callTool('gog_youtube_activities_list', { channelId: 'UC1', mine: true, max: 2, page: 'T' });
    expect(lastArgs()[0]).toEqual(['youtube', 'activities', 'list', '--channel-id=UC1', '--mine', '--max=2', '--page=T']);
  });

  it('runs bare', async () => {
    await harness.callTool('gog_youtube_activities_list', {});
    expect(lastArgs()[0]).toEqual(['youtube', 'activities', 'list']);
  });
});

describe('gog_youtube_comments_list', () => {
  it('passes videoId, channelId and paging', async () => {
    await harness.callTool('gog_youtube_comments_list', { videoId: 'v1', channelId: 'UC1', max: 4, pageToken: 'T' });
    expect(lastArgs()[0]).toEqual(['youtube', 'comments', 'list', '--video-id=v1', '--channel-id=UC1', '--max=4', '--page=T']);
  });

  it('runs bare', async () => {
    await harness.callTool('gog_youtube_comments_list', {});
    expect(lastArgs()[0]).toEqual(['youtube', 'comments', 'list']);
  });
});

describe('gog_youtube_playlists_list', () => {
  it('passes channelId, mine and paging', async () => {
    await harness.callTool('gog_youtube_playlists_list', { channelId: 'UC1', mine: true, max: 9, pageToken: 'T' });
    expect(lastArgs()[0]).toEqual(['youtube', 'playlists', 'list', '--channel-id=UC1', '--mine', '--max=9', '--page=T']);
  });

  it('runs bare', async () => {
    await harness.callTool('gog_youtube_playlists_list', {});
    expect(lastArgs()[0]).toEqual(['youtube', 'playlists', 'list']);
  });
});

describe('gog_youtube_playlists_items_list', () => {
  it('passes the playlist and pagination (including --all)', async () => {
    await harness.callTool('gog_youtube_playlists_items_list', { playlistId: 'LL', max: 10, pageToken: 'T', all: true, account: 'me@x.com' });
    expect(lastArgs()).toEqual([
      ['youtube', 'playlists', 'items', 'list', '--playlist-id=LL', '--max=10', '--page=T', '--all'],
      { account: 'me@x.com' },
    ]);
  });
});

describe('gog_youtube_playlists_create', () => {
  it('creates a private playlist (gog default) without asking', async () => {
    await harness.callTool('gog_youtube_playlists_create', { title: 'Mix' });
    expect(lastArgs()).toEqual([['youtube', 'playlists', 'create', '--title=Mix'], { account: undefined }]);
  });

  it('passes description and privacy', async () => {
    await harness.callTool('gog_youtube_playlists_create', { title: 'Mix', description: 'tunes', privacy: 'unlisted' });
    expect(lastArgs()[0]).toEqual(['youtube', 'playlists', 'create', '--title=Mix', '--description=tunes', '--privacy=unlisted']);
  });
});

describe('gog_youtube_playlists_add', () => {
  it('passes playlist and video', async () => {
    await harness.callTool('gog_youtube_playlists_add', { playlistId: 'PL1', videoId: 'v1' });
    expect(lastArgs()).toEqual([['youtube', 'playlists', 'add', '--playlist-id=PL1', '--video-id=v1'], { account: undefined }]);
  });

  it('passes position, including 0', async () => {
    await harness.callTool('gog_youtube_playlists_add', { playlistId: 'PL1', videoId: 'v1', position: 0 });
    expect(lastArgs()[0]).toEqual(['youtube', 'playlists', 'add', '--playlist-id=PL1', '--video-id=v1', '--position=0']);
  });
});

describe('gog_youtube_playlists_remove', () => {
  it('removes by item id with --force last', async () => {
    await harness.callTool('gog_youtube_playlists_remove', { itemId: 'it1', account: 'me@x.com' });
    expect(lastArgs()).toEqual([['youtube', 'playlists', 'remove', '--item-id=it1', '--force'], { account: 'me@x.com' }]);
  });

  it('removes by playlist + video with --force last', async () => {
    await harness.callTool('gog_youtube_playlists_remove', { playlistId: 'PL1', videoId: 'v1' });
    expect(lastArgs()[0]).toEqual(['youtube', 'playlists', 'remove', '--playlist-id=PL1', '--video-id=v1', '--force']);
  });

  it.each([
    [{}],
    [{ itemId: 'it1', videoId: 'v1', playlistId: 'PL1' }],
    [{ itemId: 'it1', playlistId: 'PL1' }],
    [{ videoId: 'v1' }],
    [{ playlistId: 'PL1' }],
  ])('refuses %j (needs exactly itemId, or playlistId + videoId)', async (args) => {
    const r = await harness.callTool('gog_youtube_playlists_remove', args);
    expect(r.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_youtube_subscriptions_list', () => {
  it('passes pagination', async () => {
    await harness.callTool('gog_youtube_subscriptions_list', { max: 50, page: 'T', all: true });
    expect(lastArgs()[0]).toEqual(['youtube', 'subscriptions', 'list', '--max=50', '--page=T', '--all']);
  });
});

describe('gog_youtube_subscriptions_subscribe', () => {
  it('passes the channel', async () => {
    await harness.callTool('gog_youtube_subscriptions_subscribe', { channelId: 'UC1' });
    expect(lastArgs()).toEqual([['youtube', 'subscriptions', 'subscribe', '--channel-id=UC1'], { account: undefined }]);
  });
});

describe('gog_youtube_subscriptions_unsubscribe', () => {
  it('unsubscribes by channel with --force last', async () => {
    await harness.callTool('gog_youtube_subscriptions_unsubscribe', { channelId: 'UC1' });
    expect(lastArgs()[0]).toEqual(['youtube', 'subscriptions', 'unsubscribe', '--channel-id=UC1', '--force']);
  });

  it('unsubscribes by subscription id with --force last', async () => {
    await harness.callTool('gog_youtube_subscriptions_unsubscribe', { id: 'sub1', account: 'me@x.com' });
    expect(lastArgs()).toEqual([['youtube', 'subscriptions', 'unsubscribe', '--id=sub1', '--force'], { account: 'me@x.com' }]);
  });

  it.each([[{}], [{ channelId: 'UC1', id: 'sub1' }]])('refuses %j (needs exactly one)', async (args) => {
    expect((await harness.callTool('gog_youtube_subscriptions_unsubscribe', args)).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
