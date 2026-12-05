import { authToolsFor, registerAdsenseTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAdsenseTools } from '../src/tools/adsense-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('adsense'), registerAdsenseTools, registerExtraAdsenseTools] as never, {
  tools: 34,
  destructive: 4,
  local: [...LOCAL_AUTH_TOOLS],
});
