#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerYoutubeTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraYoutubeTools } from './tools/youtube-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-youtube',
  version: VERSION,
  tools: [authToolsFor('youtube'), registerYoutubeTools, registerExtraYoutubeTools],
});
