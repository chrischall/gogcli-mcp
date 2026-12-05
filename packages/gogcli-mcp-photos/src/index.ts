#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, registerPhotosTools, registerUploadTools, bootstrapGogAuth } from '../../gogcli-mcp/src/lib.js';
import { registerExtraPhotosTools } from './tools/photos-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-photos',
  version: VERSION,
  tools: [authToolsFor('photos,photospicker'), registerPhotosTools, registerExtraPhotosTools, registerUploadTools],
});
