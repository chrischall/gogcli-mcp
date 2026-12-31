import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { run } from '../runner.js';
import { errorResult, rawTextResult } from '@chrischall/mcp-utils';
import { errorText, formatAuthHealth, registerRunTool } from './utils.js';
import { pos } from '../argv.js';
import type { GogArg } from '../runner.js';

/**
 * The `gog auth` subcommands gog_auth_run may run — account management only.
 * `remove` is deliberately absent (audit SEC-7): it deletes the stored refresh
 * token, so one hallucinated call signs a hosted connector out until it
 * restarts. Signing an account out is for the user to do with `gog auth remove`.
 */
export const AUTH_RUN_SUBCOMMANDS: readonly string[] = ['list', 'status', 'services', 'alias', 'check-operation'];

const GMAIL_SCOPE_MODES = ['full', 'modify', 'read-send', 'readonly', 'send'] as const;

/** The scope-narrowing flags all three authorization tools share. */
function pushScopeFlags(args: GogArg[], p: { gmailScope?: string; onlyRequestedScopes?: boolean }): void {
  if (p.gmailScope) args.push(`--gmail-scope=${p.gmailScope}`);
  if (p.onlyRequestedScopes) args.push('--no-include-granted-scopes');
}

// Register the auth tools with a specific least-privilege default `services`.
// Kept internal so the exported `registerAuthTools` stays a bare
// `(server) => void` ToolRegistrar; `authToolsFor` binds a narrower default.
function registerAuthToolsWith(server: McpServer, defaultServices: string): void {
  const servicesDescribe =
    `Services to authorize: "all" or comma-separated list (e.g. "sheets,gmail,calendar"). ` +
    `Default: "${defaultServices}". Prefer the narrowest set you need — requesting a service whose ` +
    `Google API is not enabled on the OAuth client's project makes Google reject the WHOLE request ` +
    `with invalid_scope.`;
  // Additional raw OAuth scope URIs, appended after the service scopes gog
  // derives from `services`. This exists for scopes no service selection can
  // ask for: notably bigquery.readonly, which Google demands whenever a Sheets
  // response CONTAINS BigQuery Connected Sheets data (gog_sheets_datasource_*)
  // and which ordinary `sheets` authorization deliberately does not request.
  // Same invalid_scope caveat as `services`: Google rejects the WHOLE request
  // if the scope's API is not enabled on the OAuth client's project, and that
  // happens in the user's browser, so this wrapper cannot catch it.
  const extraScopesDescribe =
    'Additional raw OAuth scope URIs to request, comma-separated, on top of the ones `services` implies. ' +
    'Use for scopes no service covers — e.g. https://www.googleapis.com/auth/bigquery.readonly, required ' +
    'before gog_sheets_datasource_* can read BigQuery-backed Connected Sheets. Leave unset otherwise: an ' +
    'extra scope whose API is not enabled on the OAuth client project makes Google reject the WHOLE ' +
    'authorization with invalid_scope.';
  const gmailScopeParam = z.enum(GMAIL_SCOPE_MODES).optional().describe(
    'How much Gmail access to request (gog default: full). modify: read, compose, send, label and trash mail, but no ' +
    'settings access — filters, forwarding, delegates, vacation and send-as tools will not work. read-send: read and ' +
    'send only. readonly / send: just that. Anything but full also requests only the listed scopes. Only matters when ' +
    '`services` includes gmail.',
  );
  const onlyRequestedScopesParam = z.boolean().optional().describe(
    'Request only these scopes instead of merging the account\'s earlier grants. Try it when Google\'s consent page ' +
    'hangs or errors. The new token then covers ONLY what this call requests, so list every service still needed.',
  );
  const sameAsStep1 = ' Pass the SAME value to gog_auth_add_url and gog_auth_add_complete.';
  server.registerTool('gog_auth_list', {
    description:
      'List the Google accounts stored in gogcli, with their scopes. This reads local ' +
      'configuration only — it does not contact Google and does NOT tell you whether an account ' +
      'still works: a signed-out account whose refresh token expired or was revoked is listed here ' +
      'exactly like a healthy one, scopes and all. Use gog_auth_health to check whether an account ' +
      'can actually authenticate.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: z.object({}),
  }, async () => {
    try {
      return rawTextResult(await run(['auth', 'list']));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  server.registerTool('gog_auth_status', {
    description:
      'Show gogcli auth CONFIGURATION: keyring backend, credential files, and auth setup. Despite the ' +
      'name this is not a health check — it reads local setup and does not contact Google, so it says ' +
      'nothing about whether an account can still authenticate. Use gog_auth_health for that.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: z.object({}),
  }, async () => {
    try {
      return rawTextResult(await run(['auth', 'status']));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  server.registerTool('gog_auth_health', {
    description:
      'Check the LIVE health of each stored Google account. Unlike gog_auth_status (which only ' +
      'reports keyring/config setup), this performs a real token refresh against Google, so it detects ' +
      'expired or revoked (invalid_grant) refresh tokens — the account-wide sign-out that blocks every ' +
      'service. Reports per account: whether the token is currently valid, the mapped cause when it is ' +
      'not, how long ago it was authorized, and a warning as it approaches the 7-day refresh-token limit ' +
      'that applies to OAuth apps whose consent screen is still in "Testing" mode. Run it proactively to ' +
      're-authorize on your own schedule instead of mid-task. On a hosted deployment this is the ONLY ' +
      'check that measures Google: a connector showing "connected" or "refreshed" has verified the ' +
      'client\'s connection to the MCP host, and nothing else — the Google credential lives in gog\'s ' +
      'keyring on that host and can be dead while the connection looks perfectly healthy.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({}),
  }, async () => {
    try {
      // `run` injects --json; --check makes gog probe each token live.
      return rawTextResult(formatAuthHealth(await run(['auth', 'list', '--check']), Date.now()));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  server.registerTool('gog_auth_services', {
    description: 'List all Google services supported by gogcli and the OAuth scopes each requires.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: z.object({}),
  }, async () => {
    try {
      return rawTextResult(await run(['auth', 'services']));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  server.registerTool('gog_auth_add', {
    description:
      'Authorize a Google account via browser-based OAuth. ' +
      'Opens a browser window where the user must sign in and grant access. ' +
      'Blocks for up to 5 minutes waiting for the user to complete authorization. ' +
      'If the browser does not open automatically, a fallback URL is included in the response. ' +
      'Use gog_auth_list to check which accounts are already configured.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      email: z.string().describe('Google account email to authorize'),
      services: z.string().optional().default(defaultServices).describe(servicesDescribe),
      extraScopes: z.string().optional().describe(extraScopesDescribe),
      gmailScope: gmailScopeParam,
      onlyRequestedScopes: onlyRequestedScopesParam,
    }),
  }, async ({ email, services = defaultServices, extraScopes, gmailScope, onlyRequestedScopes }) => {
    try {
      const args: GogArg[] = ['auth', 'add', pos(email), '--services', services];
      // --force-consent rides along with any change to the scopes and only then. Google
      // re-prompts for a NEW scope only when consent is forced; without it the
      // account can come back still missing the scope, with a success message —
      // the exact shape of failure the caller cannot see. The other two tools
      // force consent unconditionally; this one does not, so it must be added
      // here rather than assumed.
      if (extraScopes) args.push(`--extra-scopes=${extraScopes}`);
      pushScopeFlags(args, { gmailScope, onlyRequestedScopes });
      if (extraScopes || gmailScope || onlyRequestedScopes) args.push('--force-consent');
      return rawTextResult(await run(args, {
        interactive: true,
        timeout: 300_000,
      }));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  server.registerTool('gog_auth_add_url', {
    description:
      'Begin REMOTE/headless Google authorization (step 1 of 2). Returns a sign-in URL to open in any ' +
      'browser — no local server or terminal on the gogcli host is needed, so this works on a hosted ' +
      'deployment where the interactive gog_auth_add cannot. Hand the URL to the user; after they sign in, ' +
      'the browser is redirected to a localhost URL that fails to load — that is expected. They copy that ' +
      'full redirected URL (from the address bar) and you pass it to gog_auth_add_complete. The link is ' +
      'valid for 10 minutes. If you pass a custom `services` here, pass the SAME value to ' +
      'gog_auth_add_complete or the second step will not match this one.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: z.object({
      email: z.string().describe('Google account email to authorize'),
      services: z.string().optional().default(defaultServices).describe(servicesDescribe),
      extraScopes: z.string().optional().describe(`${extraScopesDescribe} Pass the SAME value to gog_auth_add_complete.`),
      gmailScope: gmailScopeParam.describe(gmailScopeParam.description + sameAsStep1),
      onlyRequestedScopes: onlyRequestedScopesParam.describe(onlyRequestedScopesParam.description + sameAsStep1),
    }),
  }, async ({ email, services = defaultServices, extraScopes, gmailScope, onlyRequestedScopes }) => {
    try {
      // --force-consent guarantees a refresh token even if a prior grant exists
      // (the whole point when recovering from a dead one). redactMode 'tokens'
      // keeps the consent URL's scope names intact (the shared redactor mangles
      // them) while still stripping any real token — a step-1 URL carries none.
      const args: GogArg[] = ['auth', 'add', pos(email), '--remote', '--step', '1', '--services', services, '--force-consent'];
      if (extraScopes) args.push(`--extra-scopes=${extraScopes}`);
      pushScopeFlags(args, { gmailScope, onlyRequestedScopes });
      return rawTextResult(await run(args, { redactMode: 'tokens' }));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  server.registerTool('gog_auth_add_complete', {
    description:
      'Complete REMOTE/headless Google authorization (step 2 of 2). Takes the full redirected localhost ' +
      'URL the user copied after finishing gog_auth_add_url, exchanges it for a refresh token, and stores ' +
      'it. Use the SAME `services` value you passed to gog_auth_add_url. Must run within 10 minutes of ' +
      'step 1 and against the same gogcli host.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      email: z.string().describe('Google account email being authorized (same as step 1)'),
      redirectUrl: z.string().describe(
        'The full localhost redirect URL the user copied from the browser address bar after signing in ' +
        '(contains code and state; the page itself fails to load, which is expected).',
      ),
      services: z.string().optional().default(defaultServices).describe(
        `Services authorized — MUST match the value passed to gog_auth_add_url. Default: "${defaultServices}".`,
      ),
      extraScopes: z.string().optional().describe(
        'Extra OAuth scope URIs — MUST match the value passed to gog_auth_add_url, for the same reason `services` must: ' +
        'the two steps have to describe the same grant.',
      ),
      gmailScope: gmailScopeParam.describe('Gmail access mode — MUST match the value passed to gog_auth_add_url.'),
      onlyRequestedScopes: onlyRequestedScopesParam.describe('MUST match the value passed to gog_auth_add_url.'),
    }),
  }, async ({ email, redirectUrl, services = defaultServices, extraScopes, gmailScope, onlyRequestedScopes }) => {
    try {
      const args: GogArg[] = ['auth', 'add', pos(email), '--remote', '--step', '2', '--auth-url', redirectUrl,
        '--services', services, '--force-consent'];
      if (extraScopes) args.push(`--extra-scopes=${extraScopes}`);
      pushScopeFlags(args, { gmailScope, onlyRequestedScopes });
      return rawTextResult(await run(args));
    } catch (err) {
      return errorResult(errorText(err));
    }
  });

  // Account management only (audit SEC-3). `auth tokens export` writes a
  // long-lived refresh token to a file, and `credentials` / `keyring` /
  // `tokens import` handle the OAuth client secret and the token store — none of
  // that belongs behind a model-callable escape hatch. `add` has its own tools.
  registerRunTool(server, {
    service: 'auth',
    examples: '"alias", "list", "status"',
    omitAccount: true,
    allowedSubcommands: AUTH_RUN_SUBCOMMANDS,
    note: 'For browser-based authorization, use gog_auth_add instead.',
  });
}

// The base all-services registrar: bare `(server) => void` so it drops straight
// into BASE_TOOL_REGISTRARS / ToolRegistrar[]. Requests every service ('all').
export function registerAuthTools(server: McpServer): void {
  registerAuthToolsWith(server, 'all');
}

// A `registerAuthTools` bound to a least-privilege default `services`. A
// single-service package/agent registers `authToolsFor('gmail')` instead of the
// bare `registerAuthTools` so its re-auth requests only that service's scopes.
// The base all-services package keeps the bare registrar (default 'all').
export function authToolsFor(defaultServices: string): (server: McpServer) => void {
  return (server) => registerAuthToolsWith(server, defaultServices);
}
