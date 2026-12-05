import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';
import { flagValues, gatedElsewhere, hasCommandWord } from '../dispatch-confirmation.js';

// gog 0.48.2 spellings (`gog schema --json`).
const PLAYLIST_SUBCOMMANDS = new Set(['playlists', 'playlist']);
const DELETE_WORDS = new Set(['delete', 'del']);
const CREATE_WORDS = new Set(['create']);
const PUBLISHED_PRIVACY = new Set(['public', 'unlisted']);

/**
 * gog_youtube_run must not delete a playlist (permanent) or create one anyone
 * can see: gog_youtube_playlists_delete / _create ask the user first. A create
 * with no --privacy is private (gog's default) and passes. gog takes the last
 * of a repeated --privacy, so ANY public/unlisted occurrence refuses.
 */
export function vetYoutubeRun(subcommand: string, args: readonly string[]): string | undefined {
  const sub = subcommand.toLowerCase();
  if (!PLAYLIST_SUBCOMMANDS.has(sub)) return undefined;
  const via = 'gog_youtube_run';
  const del = hasCommandWord(args, DELETE_WORDS);
  if (del) {
    return gatedElsewhere(`gog youtube ${sub} ${del.toLowerCase()}`, via, 'deletes a playlist for good', 'gog_youtube_playlists_delete');
  }
  const privacy = flagValues(args, 'privacy').map((v) => v.toLowerCase()).find((v) => PUBLISHED_PRIVACY.has(v));
  if (hasCommandWord(args, CREATE_WORDS) && privacy !== undefined) {
    return gatedElsewhere(`gog youtube ${sub} create --privacy=${privacy}`, via, 'publishes a playlist on the channel', 'gog_youtube_playlists_create');
  }
  return undefined;
}

export function registerYoutubeTools(server: McpServer): void {
  registerRunTool(server, { service: 'youtube', examples: '"search", "videos", "channels"', vet: vetYoutubeRun });
}
