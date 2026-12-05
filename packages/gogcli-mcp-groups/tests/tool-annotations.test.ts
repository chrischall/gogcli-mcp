import { authToolsFor, registerGroupsTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraGroupsTools } from '../src/tools/groups-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('people'), registerGroupsTools, registerExtraGroupsTools] as never, {
  tools: 11,
  destructive: 4,
  local: [...LOCAL_AUTH_TOOLS],
});
