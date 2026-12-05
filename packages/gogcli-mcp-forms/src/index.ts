#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerFormsTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraFormsTools } from './tools/forms-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-forms',
  version: VERSION,
  tools: [authToolsFor('forms'), registerFormsTools, registerExtraFormsTools],
});
