import { authToolsFor, registerSearchconsoleTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraSearchconsoleTools } from '../src/tools/searchconsole-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('searchconsole'), registerSearchconsoleTools, registerExtraSearchconsoleTools] as never, {
  tools: 17,
  destructive: 5,
  local: [...LOCAL_AUTH_TOOLS],
});
