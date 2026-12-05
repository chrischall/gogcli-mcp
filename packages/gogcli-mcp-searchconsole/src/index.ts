#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerSearchconsoleTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraSearchconsoleTools } from './tools/searchconsole-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-searchconsole',
  version: VERSION,
  tools: [authToolsFor('searchconsole'), registerSearchconsoleTools, registerExtraSearchconsoleTools],
});
