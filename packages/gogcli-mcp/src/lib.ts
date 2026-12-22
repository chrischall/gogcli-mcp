export {
  BASE_TOOL_REGISTRARS,
  VERSION,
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
} from './server.js';
// The reply/reply-all schema and flag builder live in the base package so the
// gmail sub-package's draft-side twins reuse ONE definition — registering the
// same tool name from both registrar lists would be a duplicate-name error.
export { readDecodedMessage, replySchema, appendReplyFlags, parseMetadataHeaders, signatureSchema, appendSignatureFlags, confineSignatureFile, signaturePreview } from './tools/gmail.js';
export type { ReplyFlags, SignatureFlags } from './tools/gmail.js';
// The gmail confirmation gate — gog_gmail_reply/send/forward/autoreply are
// the only tools that dispatch mail irreversibly on the first call. The
// gmail sub-package's send-side forward/autoreply tools reuse these directly
// rather than re-declaring the gate; the draft-side twins never import them.
export {
  attachmentDetails,
  attachmentNames,
  attachmentPreview,
  bodyPreview,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  extractEmails,
  logGmailDispatch,
  requireGmailDispatchConfirmation,
  resultText,
  senderPreview,
  confirmationSkippedFor,
  withConfirmSkippedNote,
  CONFIRM_SKIP_TO_ENV,
} from './gmail-dispatch-guard.js';
// Decoding a stored Gmail message, and building the parts of one (shared by
// gog_gmail_get and the gmail package's drafts tools).
export {
  parseHeaders,
  headerValue,
  decodeTextBytes,
  partMimeType,
  decodePartText,
  decodeBase64UrlText,
  bestBodyText,
  firstInlineBody,
  htmlToText,
  escapeHtml,
  markdownToHtml,
  stripInlineMarkdown,
  composeBodyParts,
  applyTextPatch,
  readerHeaders,
  attachmentSummaries,
  storedBodyText,
  bodySha256,
  decodedMessageView,
  MAX_QUOTE_DEPTH,
} from './gmail-mime.js';
export type {
  GmailHeader,
  HeaderMap,
  GmailPayloadPart,
  GmailDraftMessage,
  GmailStoredMessage,
  ContentFormat,
  TextReplacement,
  TextPatch,
  TextPatchOutcome,
} from './gmail-mime.js';
// The service-neutral rail for every other tool that reaches another person.
export { requireDispatchConfirmation } from './dispatch-confirmation.js';
export { readCourse, readCoursework, readClassroomWork, studentLabel, classroomCreatePublishes, classroomUpdatePublishes, classroomAssigneesWiden } from './tools/classroom.js';
export type { ClassroomWork, ClassroomWorkKind } from './tools/classroom.js';
// Pure parsers a sub-package's confirmation prompt reuses on its own reads.
export { eventSnapshot } from './tools/calendar.js';
// Escape-hatch vets for the services added for "wrap every gog command": a
// sub-package's dedicated gated tool and these refusals must agree.
export { vetFormsRun } from './tools/forms.js';
export { vetKeepRun } from './tools/keep.js';
export { vetPhotosRun } from './tools/photos.js';
export { vetYoutubeRun } from './tools/youtube.js';
export { vetAdminRun } from './tools/admin.js';
export { commentMentions, commentSnapshot, shareTargetMeta } from './tools/drive.js';
export type { AttachmentDetail, DispatchTokenFallback, TokenSubject } from './gmail-dispatch-guard.js';
export { run, runBinary, isGogFileArg, MIN_GOG_VERSION, readonlyEnvEnabled } from './runner.js';
// Sub-package tools that read gog JSON through bare `run()` (rather than the
// `runOrDiagnose` seam) must still apply this, or their timestamps skip the
// offset repair and the `<field>Display` sibling every other tool returns.
export { normalizeTimestamps } from './timestamps.js';
export { annotateTruncatedList, stripConsumedPageToken } from './pagination.js';
// Search-result finalization (newest-first ordering + loud truncation metadata).
// Sub-package search tools must route their output through this or they lose both
// guarantees the base gog_gmail_search makes.
export { oneOrMany } from './tools/contacts.js';
export { finalizeGmailSearch, fetchGmailPages } from './gmail-results.js';
export type { FinalizeOptions, GmailListMethod } from './gmail-results.js';
export { bootstrapGogAuth, AUTH_BOOTSTRAP_MARKER } from './bootstrap-auth.js';
export type { AuthBootstrapStatus, AuthBootstrapOptions } from './bootstrap-auth.js';
export type { RunOptions, Spawner, GogArg, GogFileArg } from './runner.js';
export { pos } from './argv.js';
export { confinePath, confinePaths, confineAtFile, fileRoots, defaultFileRoot, FILE_ROOTS_ENV } from './file-roots.js';
export { prepareDownloadRoot, removeDownload, ATTACHMENT_TTL_MS } from './attachment-root.js';
export type { GogPositional } from './argv.js';
// Caller-supplied attachment bytes — the only outbound attachment path that
// works when the caller and gog share no filesystem (a hosted deployment such
// as mcp-host). See src/attachments.ts.
export {
  attachInlineParam,
  inlineAttachmentSchema,
  inlineAttachmentArgs,
  inlineFileArg,
  INLINE_ATTACHMENT_LIMITS_TEXT,
  MAX_INLINE_ATTACHMENT_BYTES,
  MAX_INLINE_ATTACHMENT_TOTAL_BYTES,
  MAX_REQUEST_PAYLOAD_WIRE_BYTES,
} from './attachments.js';
export type { InlineAttachmentInput } from './attachments.js';
// Upload slots — a hosted caller PUTs a file to a signed URL and passes the
// blobKey; see src/upload-slots.ts.
export {
  ATTACH_INLINE_ALTERNATIVE,
  assertOneFileSource,
  blobKeysParam,
  confineUploadPath,
  confineUploadPaths,
  isHostedDeployment,
  MAX_BLOB_FILE_BYTES,
  readBlobFiles,
  releaseBlobs,
  singleBlobKeyParam,
  UPLOAD_SLOTS_TOOL,
} from './upload-slots.js';
export type { BlobFile } from './upload-slots.js';
export {
  PAYLOAD_INLINE_MAX,
  payloadArg,
  accountParam,
  runOrDiagnose,
  diagnose,
  errorText,
  ids,
  paginationParams,
  pushPaginationFlags,
  pageTokenParam,
  pageAliasParam,
  resolvePageToken,
  registerRunTool,
  assertNotBoth,
} from './tools/utils.js';
// Signed URLs for mcp-host's per-registration blob store — the only way a
// hosted child can hand an agent BYTES it can fetch with `curl`. Exported from
// the base package so the gmail sub-package (and any later one) shares ONE
// implementation of the signing; see src/blob-urls.ts for why that matters.
// Deliberately NOT re-exporting the payload builders: a caller outside this
// module has no business assembling a payload and signing it by hand, which is
// the mistake the shared minter exists to prevent.
export {
  blobStoreFromEnv,
  createBlobUrlMinter,
  BLOB_URL_MAX_TTL_MS,
  BLOB_URL_DEFAULT_TTL_MS,
} from './blob-urls.js';
export type { BlobStoreConfig, BlobUrlMinter, MintOptions } from './blob-urls.js';
// The other half of that hop: stream a downloaded attachment off this machine's
// disk to the URL this process minted. See src/blob-upload.ts.
export {
  uploadToBlobStore,
  ATTACHMENT_DOWNLOAD_ROOT,
  BLOB_UPLOAD_TIMEOUT_MS,
  MAX_BLOB_UPLOAD_BYTES,
} from './blob-upload.js';
export type { BlobUploadRequest, BlobUploadOutcome, BlobUploadOptions } from './blob-upload.js';
