#!/usr/bin/env node
import { runMcp } from '@chrischall/mcp-utils';
import { VERSION, authToolsFor, bootstrapGogAuth, registerAdsenseTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAdsenseTools } from './tools/adsense-extra.js';

// Seed gog's keyring from GOG_CLIENT_ID/SECRET/REFRESH_TOKEN/ACCOUNT when the host injects them.
await bootstrapGogAuth();

await runMcp({
  name: 'gogcli-adsense',
  version: VERSION,
  tools: [authToolsFor('adsense'), registerAdsenseTools, registerExtraAdsenseTools],
});
