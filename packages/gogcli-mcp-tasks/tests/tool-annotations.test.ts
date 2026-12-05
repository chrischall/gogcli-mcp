import { authToolsFor, registerTasksTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraTasksTools } from '../src/tools/tasks-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('tasks'), registerTasksTools, registerExtraTasksTools] as never, {
  tools: 20,
  destructive: 6,
  local: [...LOCAL_AUTH_TOOLS],
});
