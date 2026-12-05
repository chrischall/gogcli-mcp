import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';
import { gatedElsewhere } from '../dispatch-confirmation.js';

/** gog_keep_run must not delete a note for good: gog_keep_delete asks first (gog 0.48.2 has no alias). */
export function vetKeepRun(subcommand: string, _args?: readonly string[]): string | undefined {
  if (subcommand.toLowerCase() !== 'delete') return undefined;
  return gatedElsewhere('gog keep delete', 'gog_keep_run', 'deletes a note for good', 'gog_keep_delete');
}

// Keep works only through a Workspace service account with domain-wide
// delegation; its --service-account key path is confined by the run path guard.
export function registerKeepTools(server: McpServer): void {
  registerRunTool(server, { service: 'keep', examples: '"list", "get", "search"', vet: vetKeepRun });
}
