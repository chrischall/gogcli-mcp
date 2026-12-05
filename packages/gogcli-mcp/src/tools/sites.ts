import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';

export function registerSitesTools(server: McpServer): void {
  registerRunTool(server, { service: 'sites', examples: '"list", "search", "get"' });
}
