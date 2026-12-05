import { authToolsFor, registerAnalyticsTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAnalyticsTools } from '../src/tools/analytics-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('analytics'), registerAnalyticsTools, registerExtraAnalyticsTools] as never, {
  tools: 11,
  destructive: 4,
  local: [...LOCAL_AUTH_TOOLS],
});
