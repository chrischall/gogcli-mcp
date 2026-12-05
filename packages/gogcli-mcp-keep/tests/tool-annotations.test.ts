import { authToolsFor, registerKeepTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraKeepTools } from '../src/tools/keep-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('people'), registerKeepTools, registerExtraKeepTools] as never, {
  tools: 15,
  destructive: 6,
  local: [...LOCAL_AUTH_TOOLS],
});
