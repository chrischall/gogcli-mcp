#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerGroupsTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraGroupsTools } from './tools/groups-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-groups',
  version: VERSION,
  tools: [authToolsFor('people'), registerGroupsTools, registerExtraGroupsTools],
});
