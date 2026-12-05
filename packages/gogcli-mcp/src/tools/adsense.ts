import { McpServer } from '@modelcontextprotocol/server';
import { registerRunTool } from './utils.js';

export function registerAdsenseTools(server: McpServer): void {
  registerRunTool(server, { service: 'adsense', examples: '"accounts", "reports", "payments"' });
}
