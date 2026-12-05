import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';

export function registerGroupsTools(server: McpServer): void {
  registerRunTool(server, { service: 'groups', examples: '"list", "members"' });
}
