import { BASE_TOOL_REGISTRARS } from '../src/server.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from './support/tool-annotations.js';

describeToolAnnotations(BASE_TOOL_REGISTRARS as never, { tools: 129, destructive: 59, local: [...LOCAL_AUTH_TOOLS, 'gog_upload_slots'] });
