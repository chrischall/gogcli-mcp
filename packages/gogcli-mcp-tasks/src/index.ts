#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, registerTasksTools, bootstrapGogAuth } from '../../gogcli-mcp/src/lib.js';
import { registerExtraTasksTools } from './tools/tasks-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-tasks',
  version: VERSION,
  tools: [authToolsFor('tasks'), registerTasksTools, registerExtraTasksTools],
});
