import type { ToolRegistrar } from '@chrischall/mcp-utils';
import { registerAdminTools } from './tools/admin.js';
import { registerAdsenseTools } from './tools/adsense.js';
import { registerAnalyticsTools } from './tools/analytics.js';
import { registerApiTools } from './tools/api.js';
import { registerAppScriptTools } from './tools/appscript.js';
import { registerAuthTools, authToolsFor } from './tools/auth.js';
import { registerCalendarTools } from './tools/calendar.js';
import { registerChatTools } from './tools/chat.js';
import { registerClassroomTools } from './tools/classroom.js';
import { registerContactsTools } from './tools/contacts.js';
import { registerDocsTools } from './tools/docs.js';
import { registerDriveTools } from './tools/drive.js';
import { registerFormsTools } from './tools/forms.js';
import { registerGmailTools } from './tools/gmail.js';
import { registerGroupsTools } from './tools/groups.js';
import { registerKeepTools } from './tools/keep.js';
import { registerPhotosTools } from './tools/photos.js';
import { registerSearchconsoleTools } from './tools/searchconsole.js';
import { registerSheetsTools } from './tools/sheets.js';
import { registerSitesTools } from './tools/sites.js';
import { registerSlidesTools } from './tools/slides.js';
import { registerTasksTools } from './tools/tasks.js';
import { registerUploadTools } from './tools/uploads.js';
import { registerYoutubeTools } from './tools/youtube.js';

// Injected at build time by esbuild --define:GOGCLI_VERSION=... At test runtime
// the define is not applied, so the fallback branch runs. The injected branch
// is exercised in the built bundle, not in vitest.
declare const GOGCLI_VERSION: string;
/* v8 ignore next */
export const VERSION = typeof GOGCLI_VERSION !== 'undefined' ? GOGCLI_VERSION : '0.0.0';

// Registrar list for the base (all-services) server, in runMcp's `tools`
// shape. Sub-packages assemble their own list from the individual registrars
// re-exported below.
export const BASE_TOOL_REGISTRARS: ToolRegistrar[] = [
  registerAdminTools,
  registerAdsenseTools,
  registerAnalyticsTools,
  registerApiTools,
  registerAppScriptTools,
  registerAuthTools,
  registerCalendarTools,
  registerChatTools,
  registerClassroomTools,
  registerContactsTools,
  registerDocsTools,
  registerDriveTools,
  registerFormsTools,
  registerGmailTools,
  registerGroupsTools,
  registerKeepTools,
  registerPhotosTools,
  registerSearchconsoleTools,
  registerSheetsTools,
  registerSitesTools,
  registerSlidesTools,
  registerTasksTools,
  registerUploadTools,
  registerYoutubeTools,
];

export {
  registerAdminTools,
  registerAdsenseTools,
  registerAnalyticsTools,
  registerApiTools,
  registerAppScriptTools,
  registerAuthTools,
  authToolsFor,
  registerCalendarTools,
  registerChatTools,
  registerClassroomTools,
  registerContactsTools,
  registerDocsTools,
  registerDriveTools,
  registerFormsTools,
  registerGmailTools,
  registerGroupsTools,
  registerKeepTools,
  registerPhotosTools,
  registerSearchconsoleTools,
  registerSheetsTools,
  registerSitesTools,
  registerSlidesTools,
  registerTasksTools,
  registerUploadTools,
  registerYoutubeTools,
};
