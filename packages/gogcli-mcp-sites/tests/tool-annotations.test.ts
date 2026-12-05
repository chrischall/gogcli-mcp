import { authToolsFor, registerSitesTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraSitesTools } from '../src/tools/sites-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('sites'), registerSitesTools, registerExtraSitesTools] as never, {
  tools: 13,
  destructive: 4,
  local: [...LOCAL_AUTH_TOOLS],
});
