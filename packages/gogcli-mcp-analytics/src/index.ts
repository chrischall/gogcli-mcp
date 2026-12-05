#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerAnalyticsTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAnalyticsTools } from './tools/analytics-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-analytics',
  version: VERSION,
  tools: [authToolsFor('analytics'), registerAnalyticsTools, registerExtraAnalyticsTools],
});
