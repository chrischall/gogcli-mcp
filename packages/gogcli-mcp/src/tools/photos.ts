import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';
import { flagValues, hasTrueFlag, refusedInRun } from '../dispatch-confirmation.js';

/**
 * gog_photos_run refuses what cannot work through an MCP server: `picker
 * --open` launches a browser on the gog host (not the caller's screen), and
 * `--out=-` writes the media bytes to stdout, the channel gog's JSON rides on.
 * `upload`/`up` (a positional local path) is refused by the run path guard.
 */
export function vetPhotosRun(subcommand: string, args: readonly string[]): string | undefined {
  const sub = subcommand.toLowerCase();
  const via = 'gog_photos_run';
  if (sub === 'picker' && hasTrueFlag(args, 'open')) {
    return refusedInRun('gog photos picker --open', via, 'opens a browser on the gog host rather than on your screen',
      'Leave --open off and open the pickerUri from the result yourself.');
  }
  if (flagValues(args, 'out').includes('-')) {
    return refusedInRun(`gog photos ${sub} --out=-`, via, 'writes the media bytes to stdout, which would corrupt the JSON result',
      'Pass --out=<path> inside GOG_FILE_ROOTS instead.');
  }
  return undefined;
}

export function registerPhotosTools(server: McpServer): void {
  registerRunTool(server, { service: 'photos', examples: '"list", "search", "albums"', vet: vetPhotosRun });
}
