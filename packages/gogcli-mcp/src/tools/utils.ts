import { z } from 'zod';
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { errorResult, rawTextResult, minifiedResult, stripMediaUrls } from '@chrischall/mcp-utils';
import { run } from '../runner.js';
import { PartialOutputError } from '../partial-output-error.js';
import type { GogArg } from '../runner.js';
import { normalizeTimestamps } from '../timestamps.js';
import { stripConsumedPageToken } from '../pagination.js';
import { assertSafeForwardedArgs, assertSafeSubcommand } from '../arg-guard.js';
import { assertRunPathsConfined, positionalPathTool } from '../run-path-guard.js';

// Byte size at or below which a payload stays on the plain inline flag.
//
// Two reasons not to route everything through a file. First, gog's semantics
// differ between the two forms: reading a body from a file strips ALL trailing
// newlines (measured on gog 0.34.1 — a 5-byte payload padded to 6/7/8 bytes all
// came back as 5; tracked upstream at openclaw/gogcli#936), so a body ending in
// "\n" cannot round-trip byte-for-byte through the file path. Second, the file
// path costs a temp dir, a write, and a delete per call.
//
// The value is the historical per-arg cap (4096) that applied BEFORE large
// payloads could leave argv. That is deliberate: every body that used to
// round-trip inline byte-for-byte still does, so there is no trailing-newline
// regression for any body that already worked — only bodies that previously
// exceeded the cap and hard-failed now take the file path and its newline trim.
export const PAYLOAD_INLINE_MAX = 4096;

// The ONE place the inline-vs-file decision is made. Every tool that has a
// gog `--x` / `--x-file` flag pair routes its value through here so the
// threshold cannot drift between tools.
//
// Measures BYTES, not characters: the Linux kernel's MAX_ARG_STRLEN is
// byte-based, so a multibyte-heavy body (CJK, emoji) would slip past a
// `.length` check at up to 4x its real argv cost.
export function payloadArg(
  inlineFlag: string,
  fileFlag: string,
  value: string,
  ext?: string,
): GogArg {
  if (Buffer.byteLength(value, 'utf8') <= PAYLOAD_INLINE_MAX) {
    return `--${inlineFlag}=${value}`;
  }
  return { kind: 'file', flag: fileFlag, contents: value, ext };
}

export const accountParam = z.string().optional().describe(
  'Google account email to use, e.g. you@gmail.com — must be the full address, not a bare username. ' +
  'Overrides the GOG_ACCOUNT env var. Omit to use the single configured account.',
);

// Canonical ID descriptors. Use these instead of redefining the same
// `z.string().describe('Course ID')` etc. across multiple tool files —
// keeps descriptions in lockstep so they don't drift apart.
export const ids = {
  course: z.string().describe('Course ID'),
  coursework: z.string().describe('Coursework ID'),
  submission: z.string().describe('Submission ID'),
  announcement: z.string().describe('Announcement ID'),
  topic: z.string().describe('Topic ID'),
  invitation: z.string().describe('Invitation ID'),
  spreadsheet: z.string().describe('Spreadsheet ID (from the URL)'),
  doc: z.string().describe('Doc ID (from the URL)'),
  presentation: z.string().describe('Presentation ID'),
  slide: z.string().describe('Slide ID'),
  file: z.string().describe('File ID'),
  message: z.string().describe('Message ID'),
  thread: z.string().describe('Thread ID'),
  draft: z.string().describe('Draft ID'),
  label: z.string().describe('Label ID or name'),
  attachment: z.string().describe('Attachment ID'),
  comment: z.string().describe('Comment ID'),
  meetingCode: z.string().describe('Meeting code (e.g. abc-defg-hij)'),
  permission: z.string().describe('Permission ID'),
  user: z.string().describe('User ID'),
  // People API uses fully-qualified resource names ("people/c123") not bare IDs.
  person: z.string().describe('Person resource name (people/...) or email'),
};

// THE CURSOR IS NAMED AFTER THE FIELD THAT CARRIES IT. Every paginated response
// reports its cursor as `nextPageToken`, so the request parameter is
// `pageToken` — a caller reading a response can guess the input name and be
// right. It used to be `page` (after gog's own `--page` flag), and that
// mismatch was not cosmetic: MCP tool inputs are zod objects, which SILENTLY
// STRIP unknown keys, so a client that inferred `pageToken` had it dropped
// before the handler ran and got page 1 back forever — same items, same token,
// no error. Two "that email doesn't exist" incidents came from exactly that.
export const pageTokenParam = z.string().optional().describe(
  'Cursor for the NEXT page. Pass back the nextPageToken from a previous response verbatim, ' +
  'keeping the query and max identical: call once, then call again with pageToken=<that value>. ' +
  'A response with NO nextPageToken is the last page.',
);

// Kept so anything already sending `page` keeps working. Prefer pageTokenParam.
export const pageAliasParam = z.string().optional().describe(
  'Deprecated alias for pageToken, accepted so existing callers keep working. Use pageToken — ' +
  'it matches the nextPageToken field in the response.',
);

// The one place the alias collapses into a single value.
export function resolvePageToken(p: { pageToken?: string; page?: string }): string | undefined {
  return p.pageToken ?? p.page;
}

// Pagination params — appear in 30+ tools across base + extras.
export const paginationParams = {
  max: z.number().int().optional().describe('Max results'),
  pageToken: pageTokenParam,
  page: pageAliasParam,
  all: z.boolean().optional().describe('Fetch all pages'),
};

// Append pagination flags to an argv array. Mirrors the shape of
// paginationParams above. Use together to keep call sites concise.
export function pushPaginationFlags(
  args: GogArg[],
  p: { max?: number; pageToken?: string; page?: string; all?: boolean },
): void {
  if (p.max !== undefined) args.push(`--max=${p.max}`);
  const token = resolvePageToken(p);
  if (token) args.push(`--page=${token}`);
  if (p.all) args.push('--all');
}

// Register a `gog_<service>_run` escape-hatch tool. 11 services currently
// register an identical-shape tool; this factory keeps them in lockstep.
// Pass `omitAccount: true` only for auth, which doesn't take --account.
//
// THE ARGS ARE MODEL-SUPPLIED AND FORWARDED VERBATIM, so every call is vetted
// before gog sees it (audit SEC-1): a safety-control override
// (`--readonly=false`, `--disable-commands=`, `--account=…`, a bare `--`, …) is
// refused rather than forwarded, and the subcommand must be a plain word.
// `allowedSubcommands` narrows a service to a named subset (auth: never
// `tokens export`), `vet` lets a service refuse specific shapes, and
// `gmailNoSend` pins gog's own `--gmail-no-send` on.
export function registerRunTool(
  server: McpServer,
  options: {
    service: string;
    examples: string;
    omitAccount?: boolean;
    /** Extra sentence appended to the description (used by auth to point to gog_auth_add). */
    note?: string;
    /** When set, only these subcommands may run; everything else is refused. */
    allowedSubcommands?: readonly string[];
    /** Service-specific refusal: return a reason to refuse, or undefined to allow. */
    vet?: (subcommand: string, args: readonly string[]) => string | undefined;
    /** Inject gog's --gmail-no-send, so no send can be smuggled through this tool. */
    gmailNoSend?: boolean;
  },
): void {
  const { service, examples, omitAccount = false, note, allowedSubcommands, vet, gmailNoSend = false } = options;
  // The examples go straight into the schema the model reads, so every one must
  // be a subcommand this tool actually runs. A stale example (#391: drive
  // "upload" after #390 refused it) fails here, at registration, not in use.
  for (const [, example] of examples.matchAll(/"([^"]+)"/g)) {
    const refused = (allowedSubcommands && !allowedSubcommands.includes(example))
      || vet?.(example, [])
      || positionalPathTool(service, example);
    if (refused) {
      throw new Error(`gog_${service}_run example "${example}" is refused by the tool itself; list a subcommand it runs.`);
    }
  }
  const baseDescription = `Run any gog ${service} subcommand not covered by the other tools. Run \`gog ${service} --help\` for the full list of subcommands, or \`gog ${service} <subcommand> --help\` for flags on a specific subcommand.`;
  const restriction = allowedSubcommands
    ? ` Only these subcommands are available: ${allowedSubcommands.join(', ')}.`
    : '';
  const safety = ' Flags that override server safety controls (--readonly, --enable-commands, --disable-commands, --account, --access-token, --home, --client, --gmail-no-send, --no-input) and a bare "--" are refused.'
    + ' Local file paths (--out, --out-dir, --attach, --file, --*-file, @file JSON) must be inside GOG_FILE_ROOTS; subcommands that take a local path positionally (e.g. drive upload) are refused in favour of their dedicated tools.';
  const description = `${baseDescription}${restriction}${safety}${note ? ` ${note}` : ''}`;
  const inputSchema: Record<string, z.ZodTypeAny> = {
    subcommand: z.string().describe(`The gog ${service} subcommand to run, e.g. ${examples}`),
    args: z.array(z.string()).describe('Additional positional args and flags'),
  };
  if (!omitAccount) {
    inputSchema.account = accountParam;
  }
  server.registerTool(`gog_${service}_run`, {
    description,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object(inputSchema),
  }, async (rawArgs) => {
    const { subcommand, args, account } = rawArgs as { subcommand: string; args: string[]; account?: string };
    try {
      assertSafeSubcommand(subcommand);
      assertSafeForwardedArgs(args);
      if (allowedSubcommands && !allowedSubcommands.includes(subcommand)) {
        throw new Error(
          `gog ${service} ${subcommand} is not available through gog_${service}_run. Allowed: ${allowedSubcommands.join(', ')}.`,
        );
      }
      const refusal = vet?.(subcommand, args);
      if (refusal) throw new Error(refusal);
      assertRunPathsConfined(service, subcommand, args);
    } catch (err) {
      return errorResult(errorText(err));
    }
    return runOrDiagnose([service, subcommand, ...args], gmailNoSend ? { account, gmailNoSend } : { account });
  });
}

// The fleet-standard error text for a thrown value ("Error: <message>").
// Pair with mcp-utils errorResult (which redacts secrets and sets
// `isError: true`) when the text is the whole tool result.
export function errorText(err: unknown): string {
  return err instanceof Error ? `Error: ${err.message}` : String(err);
}

// Google saying "not authenticated" in its own words. Definitive: a retry
// cannot turn a 401 into a success, so this outranks the transient signal below.
// `unauthorized` and `invalid_grant` are unambiguous words, but 401 is also
// just an integer, and gog's output is full of integers that are row indices,
// ranges and counts. A bare `\b401\b` classified "row 401 is outside the sheet
// grid" — a pure Sheets range error — as a definite auth failure and sent the
// caller off to re-authorize a healthy account. So a 401 has to look like a
// STATUS: introduced by a status-ish word.
//
// THE SEPARATOR IS THE WHOLE DIFFICULTY (#246). The first attempt used
// `\s*[:=]?\s*`, which cannot cross an opening paren or a JSON quote — so it
// silently stopped matching the CANONICAL shape gog emits for a Google auth
// failure, `Google API error (401 authError)`, and JSON bodies like
// `{"code": 401}`. That regression is strictly worse than the false positive it
// was fixing: a false positive costs a pointless re-auth, but a real dead
// credential with no hint at all leaves the caller with nothing to act on.
//
// So the separator admits the punctuation those shapes actually use — quote,
// paren, colon, equals, comma, space — and is CAPPED at 4 characters so a status
// word cannot reach across prose to an unrelated integer ("error: could not
// write row 401" must stay silent). `A401:B401` never matched anyway: there is
// no word boundary after `A`.
const DEFINITE_AUTH_PATTERN =
  /\b(?:unauthorized|invalid_grant)\b|\b(?:error|status|code|http|responded|response)["']?[\s:=(,]{0,4}401\b/i;

// A message that TALKS about an expired token. Suggestive, not definitive — and
// it used to be `/token.*(expired|revoked)/`, whose greedy `.*` matched a token
// mentioned anywhere and an expiry mentioned anywhere later in the same line
// ("page token accepted; the export link has expired"). Now the two words must
// actually be about each other.
const STALE_TOKEN_PATTERN = /\b(?:access[ _-]?)?token\b[^.;\n]{0,40}\b(?:has\s+)?(?:been\s+)?(?:expired|revoked)\b|\b(?:expired|revoked)\s+(?:access[ _-]?)?token\b/i;

const AUTH_ERROR_PATTERN = new RegExp(`${DEFINITE_AUTH_PATTERN.source}|${STALE_TOKEN_PATTERN.source}`, 'i');

// A DEAD refresh token — the whole account is signed out, not just a stale
// access token that would refresh silently. This is the recurring account-wide
// failure, so it gets its own plain-English cause + durable fix, distinct from
// the generic 401/unauthorized case.
const INVALID_GRANT_PATTERN = /invalid_grant|token has been expired or revoked/i;

const TRANSIENT_ERROR_PATTERN =
  /\b429\b|\b5\d\d\b|\bquota\b|rateLimit|\bDEADLINE_EXCEEDED\b/i;

// gogcli rejects writes whose range falls outside the sheet's current grid
// (e.g. writing to column AP on a 41-column sheet) with a "exceeds grid limits"
// error and no remediation. Point the caller at the tool that grows the grid.
const GRID_LIMIT_ERROR_PATTERN = /exceeds grid limits/i;

const AUTH_HINT =
  '\n\nAuthentication may have expired. Use gog_auth_add to re-authorize the account. ' +
  'Ask the user if they would like to re-authenticate.';

// invalid_grant means the stored REFRESH token was rejected, so re-auth is
// mandatory (no silent recovery) and it will recur unless the root cause is
// fixed. Name the most common cause (the 7-day limit Google puts on OAuth apps
// still in "Testing"), offer both re-auth paths (browser + remote/headless),
// and point at the durable fix. Keeps the literal `gog_auth_add` token so the
// generic auth-recovery guidance still applies.
const INVALID_GRANT_HINT =
  '\n\nThe stored refresh token was rejected (invalid_grant): it has expired or been revoked, so the ' +
  'whole account is signed out and re-authorization is required. The most common cause is the 7-day ' +
  'refresh-token limit Google applies to OAuth apps whose consent screen is still in "Testing" mode. ' +
  'Re-authorize with gog_auth_add (opens a browser) or gog_auth_add_url + gog_auth_add_complete (remote/headless). ' +
  'To stop this recurring, publish the OAuth consent screen to "In production" in the Google Cloud project ' +
  'that owns the OAuth client. Ask the user if they would like to re-authenticate.';

const TRANSIENT_HINT =
  '\n\nThis error is often transient. Retry the same call before trying a different approach ' +
  '(do not fall back to smaller writes or row-by-row operations).';

const GRID_LIMIT_HINT =
  '\n\nThe target range is outside the sheet\'s current grid. Add the missing rows or columns ' +
  'first with gog_sheets_insert (dimension: rows or cols), then retry the write.';

// Reduce `gog auth list --json` output to just the configured email addresses.
// The raw JSON also carries OAuth scopes, the Google subject id, and creation
// timestamps — none of which belong in an error surfaced to the model, and
// which were previously echoed verbatim on every failure. Falls back to the
// trimmed raw text if the output isn't the expected JSON shape (e.g. a plain
// email string), so unexpected output still degrades gracefully.
export function formatAccountList(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { accounts?: unknown };
    if (Array.isArray(parsed?.accounts)) {
      return parsed.accounts
        .map((a) => (a as { email?: string })?.email)
        .filter(Boolean)
        .join('\n');
    }
  } catch {
    // not JSON — fall through to the raw text
  }
  return raw.trim();
}

// Turn a thrown error into a diagnosed error result (`isError: true`): the
// error text, an actionable hint when the failure class is recognised (auth /
// transient / off-grid write), and — on an auth failure only — the list of
// configured accounts. Callers that need to surface a failure without going
// through runOrDiagnose (e.g. a pre-write verification read that must abort)
// can reuse this so the error keeps the same diagnostic quality as everywhere
// else.
export async function diagnose(err: unknown): Promise<CallToolResult> {
  // Hints are chosen from gog's own error text only, never from the results it
  // printed before failing: those are the user's data (#514).
  const errText = errorText(err);
  const shown = err instanceof PartialOutputError ? `${errText}\n${err.partialOutput}` : errText;

  const isInvalidGrant = INVALID_GRANT_PATTERN.test(errText);

  // Precedence, and the reason for it. Reporting needs-auth is EXPENSIVE to be
  // wrong about: re-authorization is a manual, human step, and it does not fix
  // a 429. So a transient signal beats a merely SUGGESTIVE auth signal (a
  // message that mentions an expired token) — the reported bug was servers
  // flapping into needs-auth and working again seconds later, which is what
  // being told to re-auth over a rate-limit looks like.
  //
  // It does NOT beat a definitive one. A literal 401 or invalid_grant is Google
  // saying the credential will not work, and calling that "retry" would loop a
  // caller forever against a request that can never succeed.
  const isTransientError = !DEFINITE_AUTH_PATTERN.test(errText) && TRANSIENT_ERROR_PATTERN.test(errText);
  const isAuthError = !isTransientError && AUTH_ERROR_PATTERN.test(errText);
  const isGridLimitError = GRID_LIMIT_ERROR_PATTERN.test(errText);
  const hint = isInvalidGrant
    ? INVALID_GRANT_HINT
    : isAuthError
      ? AUTH_HINT
      : isTransientError
        ? TRANSIENT_HINT
        : isGridLimitError
          ? GRID_LIMIT_HINT
          : '';
  // The account list answers one question — WHICH account is signed in — so it
  // is appended only when the failure is about that (PRIV-1, fleet-audit
  // #1012). Every other error used to echo every identity on the host to the
  // model, and spawn a `gog auth list`, for nothing.
  if (!isAuthError && !isInvalidGrant) return errorResult(`${shown}${hint}`);
  try {
    const accounts = formatAccountList(await run(['auth', 'list']));
    return errorResult(`${shown}\n\nConfigured accounts:\n${accounts || '(none)'}${hint}`);
  } catch {
    return errorResult(`${shown}${hint}`);
  }
}

// gog pretty-prints its `--json` output, and that indentation is roughly a
// fifth of a large response while carrying no information a caller reads —
// 18.6% of a 19 KB `drive ls`, 38% of a small deeply-nested one. Dropping it is
// the largest token saving available to a passthrough wrapper, which is what
// this repo is: a tool's output IS gog's JSON, so there is no projection to
// make instead.
//
// Only FORMATTING whitespace goes. mcp-utils' `minifiedResult` is
// `JSON.stringify` with no indent, which touches neither whitespace INSIDE a
// value (the blank line between paragraphs of a mail body, the indentation of a
// quoted block) nor key ORDER — gog emits `nextPageToken` before its data array,
// and a truncated read still has to see it. A regex over the serialised text
// would corrupt exactly the payloads this exists to shrink.
//
// Anything that is not JSON passes through byte-for-byte: `gog auth list` is
// plain text, an empty body is legal, and a mangled non-answer is worse than a
// large one. The guard mirrors normalizeTimestamps' so the two agree on what
// counts as JSON.
function minifiedOrRawText(text: string, stripMedia = false): CallToolResult {
  const trimmed = text.trim();
  if (trimmed === '' || !/^[[{]/.test(trimmed)) return rawTextResult(text);
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return minifiedResult(stripMedia ? stripMediaUrls(parsed) : parsed);
  } catch {
    return rawTextResult(text);
  }
}

// THE SECOND COMPACT MECHANISM. `--fields` below is a projection GOOGLE
// performs; `stripMedia` is one performed here, for the tools whose gog
// subcommand accepts no mask at all — `gog schema --json` lists only nine that
// do. Both surface through the same `view` vocabulary, so a caller never has to
// know which lever a given tool pulls.
//
// It drops `thumbnailLink` and friends: URLs a model cannot see, cannot fetch,
// and would not benefit from if it could. Worth 30-33% on every Drive
// file-metadata read, measured live. It is deliberately OPT-IN per tool, per
// the rule that a tool whose PRODUCT is the image must never strip — the tool's
// own name is the test.
//
// A Google field mask (`--fields`) is the other `compact` rung's projection,
// and it is applied UPSTREAM — inside the Google API, not here. Two consequences shape
// this function.
//
// First, the mask MUST name the response envelope's paging field. A mask of
// `files(...)` alone drops `nextPageToken` from the payload, so a compact read
// returns page one with an empty cursor and reads as "there is nothing more" —
// silent truncation, and the exact false negative this repo's pagination guards
// exist to prevent. Verified live against gog 0.39.0 on both drive and
// calendar; the per-tool masks are asserted to start with the paging field.
//
// Second, a mask this wrapper gets wrong is a hard 400 from Google rather than
// a thin record, so `projectOrRaw`'s local try/fallback cannot apply. This is
// its analogue across the network: a rejected mask retries UNPROJECTED and says
// why on stderr, because a large correct answer beats a failed tool call. Only
// a rejected mask is retried — a missing file is not a bad mask, and retrying
// it would just spend a second call to fail the same way.
function isRejectedFieldMask(err: unknown): boolean {
  return /invalidParameter|invalid field selection/i.test(String(err));
}

async function runProjected(
  args: GogArg[],
  options: { account?: string; lossless?: boolean; fieldsMask?: string; gmailNoSend?: boolean; timeout?: number; includeStdoutOnError?: boolean },
): Promise<string> {
  const { fieldsMask } = options;
  if (!fieldsMask) return run(args, options);
  try {
    return await run([...args, `--fields=${fieldsMask}`], options);
  } catch (err) {
    if (!isRejectedFieldMask(err)) throw err;
    // stderr, never stdout: stdout is the JSON-RPC channel.
    process.stderr.write(
      `gogcli-mcp: Google rejected the compact field mask (${fieldsMask}); retrying unprojected\n`,
    );
    return run(args, options);
  }
}

export async function runOrDiagnose(
  args: GogArg[],
  options: { account?: string; lossless?: boolean; fieldsMask?: string; stripMedia?: boolean; gmailNoSend?: boolean; timeout?: number; includeStdoutOnError?: boolean },
): Promise<CallToolResult> {
  try {
    // The single seam every tool's output passes through. Normalizing here —
    // rather than at each call site — is what makes it impossible for a tool to
    // emit a naive, zone-less timestamp.
    //
    // `lossless` opts a tool out. The `*_raw` dumps promise a verbatim copy of
    // the upstream API response: normalizing them would rewrite the API's own
    // epoch-millis `internalDate` into an ISO string and flatten the caller's
    // `--pretty` formatting, so the one tool you reach for when you need ground
    // truth would stop telling it. Losslessness wins over presentation there —
    // the friendlier views of the same data are already normalized.
    const raw = await runProjected(args, options);
    // Same seam, same reason as normalizeTimestamps: doing this per call site
    // would let one paginated tool forget and go on reporting a spent cursor as
    // if it were a live one. `lossless` opts the raw dumps out of both.
    if (options.lossless) return rawTextResult(raw);
    return minifiedOrRawText(stripConsumedPageToken(normalizeTimestamps(raw)), options.stripMedia);
  } catch (err) {
    return diagnose(err);
  }
}

// Google puts a 7-day cap on refresh tokens issued by OAuth apps whose consent
// screen is still in "Testing" — the recurring account-wide sign-out this tool
// exists to warn about. Once the token is this old and still valid, expiry is
// imminent, so surface it before it becomes a hard failure mid-task.
const REFRESH_TOKEN_TESTING_TTL_DAYS = 7;
const HEALTH_WARN_AGE_DAYS = 6;
const MS_PER_DAY = 86_400_000;

interface AuthHealthAccount {
  email?: string;
  created_at?: string;
  valid?: boolean;
  error?: string;
}

// Days between an ISO timestamp and `now`, or null if unparseable/absent.
function ageInDays(createdAt: string | undefined, now: number): number | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return null;
  return (now - t) / MS_PER_DAY;
}

function formatOneAccountHealth(a: AuthHealthAccount, now: number): string {
  const email = a.email ?? '(unknown account)';
  const age = ageInDays(a.created_at, now);
  const ageStr = age === null ? '' : ` Authorized ${age.toFixed(1)} day(s) ago.`;

  if (a.valid === false) {
    // Map the dead-refresh-token error to a plain cause; fall back to the raw
    // (already token-redacted by run()) error for anything else.
    const cause = INVALID_GRANT_PATTERN.test(a.error ?? '')
      ? 'refresh token expired or revoked — commonly the 7-day limit on OAuth consent screens still in "Testing" mode'
      : (a.error?.trim() || 'unknown error');
    return `✗ ${email}: NEEDS RE-AUTH — ${cause}.${ageStr} ` +
      'Re-authorize with gog_auth_add (browser) or gog_auth_add_url + gog_auth_add_complete (remote/headless).';
  }

  if (a.valid === true) {
    let line = `✓ ${email}: token valid.${ageStr}`;
    // Past the cliff and STILL refreshing is proof the limit does not apply: a
    // Testing-mode consent screen kills the token 7 days after issuance whether
    // or not it is rotated. Warning anyway predicts an expiry already in the
    // past, on every check, for an app that was published long ago.
    if (age !== null && age > REFRESH_TOKEN_TESTING_TTL_DAYS) {
      line += ` It has outlived the 7-day "Testing" limit, so this OAuth app is not subject to the 7-day expiry.`;
    } else if (age !== null && age >= HEALTH_WARN_AGE_DAYS) {
      const est = new Date(Date.parse(a.created_at as string) + REFRESH_TOKEN_TESTING_TTL_DAYS * MS_PER_DAY)
        .toISOString()
        .slice(0, 10);
      line += ` ⚠ Approaching the 7-day refresh-token limit for OAuth apps in "Testing" mode ` +
        `(if that applies, expect expiry around ${est}). Re-authorize soon, or publish the OAuth ` +
        'consent screen to "In production" to stop the weekly expiry.';
    }
    return line;
  }

  // valid absent — the caller ran without --check (or gog omitted the field).
  return `? ${email}: token validity unknown.${ageStr} Run this check again to probe it live.`;
}

// Turn `gog auth list --check --json` into a per-account health summary:
// validity, a mapped cause for dead tokens, token age, and a pre-expiry warning
// near the 7-day testing-mode cliff. Only email/created_at/valid/error are read
// — scopes/subject never appear in the summary. Falls back to trimmed raw text
// when the output isn't the expected JSON shape.
export function formatAuthHealth(raw: string, now: number): string {
  let accounts: AuthHealthAccount[];
  try {
    const parsed = JSON.parse(raw) as { accounts?: unknown };
    if (!Array.isArray(parsed?.accounts)) return raw.trim();
    accounts = parsed.accounts as AuthHealthAccount[];
  } catch {
    return raw.trim();
  }
  if (accounts.length === 0) {
    return 'No Google accounts are configured. Use gog_auth_add to authorize one.';
  }
  return accounts.map((a) => formatOneAccountHealth(a, now)).join('\n\n');
}

// gog rejects an inline flag together with its --*-file twin — `gmail drafts
// create` errors with "use only one of --body-html or --body-html-file", and
// `gmail forward` does the same for --note (misreporting it as --body). Catch
// the conflict here so the caller gets a message naming the TOOL params it
// actually passed, instead of a gog error naming flags it never saw.
export function assertNotBoth(
  inlineParam: string,
  fileParam: string,
  inlineValue: string | undefined,
  fileValue: string | undefined,
): void {
  if (inlineValue !== undefined && fileValue !== undefined) {
    throw new Error(
      `${inlineParam} and ${fileParam} are mutually exclusive — gog accepts only one of them. ` +
      `Pass ${inlineParam} with the content itself (it is written to a temp file automatically when large), ` +
      `or ${fileParam} with a path that already exists on the gog server.`,
    );
  }
}
