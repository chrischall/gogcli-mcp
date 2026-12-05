import { authToolsFor } from '../../gogcli-mcp/src/lib.js';
import { placesTools } from '../src/tools/places.js';
import { routesTools } from '../src/tools/routes.js';
import { tripTools } from '../src/tools/trip.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('drive'), placesTools(), routesTools(), tripTools()] as never, {
  tools: 15,
  destructive: 4,
  local: [...LOCAL_AUTH_TOOLS],
});
