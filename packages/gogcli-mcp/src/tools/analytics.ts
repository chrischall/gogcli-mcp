import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';

export function registerAnalyticsTools(server: McpServer): void {
  registerRunTool(server, { service: 'analytics', examples: '"accounts", "report"' });
}
