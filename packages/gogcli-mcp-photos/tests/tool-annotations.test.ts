import { authToolsFor } from '../../gogcli-mcp/src/lib.js';
import { registerExtraPhotosTools } from '../src/tools/photos-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('photos,photospicker'), registerExtraPhotosTools] as never, {
  tools: 8,
  destructive: 3,
  local: [...LOCAL_AUTH_TOOLS],
});
