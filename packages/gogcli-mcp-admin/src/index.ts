#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, registerAdminTools, bootstrapGogAuth } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAdminTools } from './tools/admin-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-admin',
  version: VERSION,
  tools: [authToolsFor('people'), registerAdminTools, registerExtraAdminTools],
});
