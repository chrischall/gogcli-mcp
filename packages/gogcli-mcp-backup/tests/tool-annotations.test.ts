import { authToolsFor } from '../../gogcli-mcp/src/lib.js';
import { registerExtraBackupTools } from '../src/tools/backup-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('gmail,drive'), registerExtraBackupTools] as never, {
  tools: 15,
  destructive: 7,
  local: [...LOCAL_AUTH_TOOLS],
});
