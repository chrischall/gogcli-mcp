import { authToolsFor, registerFormsTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraFormsTools } from '../src/tools/forms-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('forms'), registerFormsTools, registerExtraFormsTools] as never, {
  tools: 23,
  destructive: 10,
  local: [...LOCAL_AUTH_TOOLS],
});
