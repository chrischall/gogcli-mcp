#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth } from '../../gogcli-mcp/src/lib.js';
import { registerExtraBackupTools } from './tools/backup-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-backup',
  version: VERSION,
  tools: [authToolsFor('gmail,drive'), registerExtraBackupTools],
});
