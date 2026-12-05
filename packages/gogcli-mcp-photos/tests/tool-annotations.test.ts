import { authToolsFor, registerPhotosTools, registerUploadTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraPhotosTools } from '../src/tools/photos-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('photos,photospicker'), registerPhotosTools, registerExtraPhotosTools, registerUploadTools] as never, {
  // 8 auth + gog_photos_run + 13 photos tools + gog_upload_slots.
  tools: 23,
  // 3 auth + gog_photos_run + the two downloads (they can overwrite a local file).
  destructive: 6,
  local: [...LOCAL_AUTH_TOOLS, 'gog_upload_slots'],
});
