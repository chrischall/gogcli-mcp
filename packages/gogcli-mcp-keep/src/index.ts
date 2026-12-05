#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerKeepTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraKeepTools } from './tools/keep-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-keep',
  version: VERSION,
  tools: [authToolsFor('people'), registerKeepTools, registerExtraKeepTools],
});
