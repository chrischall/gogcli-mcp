import { authToolsFor, registerAdminTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAdminTools } from '../src/tools/admin-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('people'), registerAdminTools, registerExtraAdminTools] as never, {
  tools: 23,
  destructive: 11,
  local: [...LOCAL_AUTH_TOOLS],
});
