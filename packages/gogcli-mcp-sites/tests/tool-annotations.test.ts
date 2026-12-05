import { authToolsFor } from '../../gogcli-mcp/src/lib.js';
import { registerExtraSitesTools } from '../src/tools/sites-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('sites'), registerExtraSitesTools] as never, {
  tools: 8,
  destructive: 3,
  local: [...LOCAL_AUTH_TOOLS],
});
