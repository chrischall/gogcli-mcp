import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';

// No vet: nothing here reaches another person. `query --request` may name a
// local file, which the run path guard confines (inline JSON passes).
export function registerSearchconsoleTools(server: McpServer): void {
  registerRunTool(server, { service: 'searchconsole', examples: '"sites", "query", "sitemaps"' });
}
