import { authToolsFor } from '../../gogcli-mcp/src/lib.js';
import { registerExtraTasksTools } from '../src/tools/tasks-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('tasks'), registerExtraTasksTools] as never, {
  tools: 8,
  destructive: 3,
  local: [...LOCAL_AUTH_TOOLS],
});
