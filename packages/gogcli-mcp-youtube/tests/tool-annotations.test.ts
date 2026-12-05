import { authToolsFor, registerYoutubeTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraYoutubeTools } from '../src/tools/youtube-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('youtube'), registerYoutubeTools, registerExtraYoutubeTools] as never, {
  tools: 23,
  destructive: 7,
  local: [...LOCAL_AUTH_TOOLS],
});
