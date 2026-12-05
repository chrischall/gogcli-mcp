#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerSitesTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraSitesTools } from './tools/sites-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-sites',
  version: VERSION,
  tools: [authToolsFor('sites'), registerSitesTools, registerExtraSitesTools],
});
