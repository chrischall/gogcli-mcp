import type { CallToolResult, InputRequiredResult, McpServer, ServerContext } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  runOrDiagnose,
  pos,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
  resultText,
} from '../../../gogcli-mcp/src/lib.js';
import type { TokenSubject } from '../../../gogcli-mcp/src/lib.js';

// gog config reads and writes gog's local config file (internal/config/keys.go)
// and never calls Google, so every tool here is openWorldHint: false and takes
// no `account` (the keys are global; no-send guards name their account as data).

/** The keys `gog config keys` lists, in its order. */
const CONFIG_KEYS = ['timezone', 'keyring_backend', 'gmail_no_send', 'youtube_api_key', 'places_api_key'] as const;
type ConfigKey = typeof CONFIG_KEYS[number];
const configKey = z.enum(CONFIG_KEYS);

/**
 * The keys gog marks Sensitive. `config get`/`config list` print them in the
 * clear; mcp-utils' redactSecrets only catches the AIza key shape, and gog
 * stores whatever string it was given, so the tools mask them themselves.
 */
const SECRET_KEYS: ReadonlySet<string> = new Set(['youtube_api_key', 'places_api_key']);

/** What a masked secret reads as. An unset one stays "" so the caller can tell the two apart. */
export const REDACTED = '<redacted>';

/** gog's parseConfigBool true spellings (internal/config/keys.go). */
const TRUE_VALUES: ReadonlySet<string> = new Set(['1', 'true', 'yes', 'y', 'on']);

const LOCAL_READ = { readOnlyHint: true, openWorldHint: false } as const;

/**
 * Replace every non-empty secret field of a `config get`/`config list` result
 * with {@link REDACTED}. Output it cannot read as a JSON object is withheld
 * rather than passed through: it may be a key in the clear.
 */
export function maskConfigSecrets(result: CallToolResult): CallToolResult {
  if (result.isError) return result;
  let parsed: unknown;
  try {
    parsed = JSON.parse(resultText(result));
  } catch {
    parsed = undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      content: [{ type: 'text', text: 'gog returned config output this tool could not read; it was withheld because it may hold an API key. Run `gog config list` in a shell to see it.' }],
      isError: true,
    };
  }
  const record = parsed as Record<string, unknown>;
  // `config list` names each key as a field; `config get` answers {key, value}.
  for (const field of SECRET_KEYS) {
    if (typeof record[field] === 'string' && record[field] !== '') record[field] = REDACTED;
  }
  if (typeof record.key === 'string' && SECRET_KEYS.has(record.key) && typeof record.value === 'string' && record.value !== '') {
    record.value = REDACTED;
  }
  return { content: [{ type: 'text', text: JSON.stringify(record) }] };
}

/**
 * What a set (value given) or unset (value undefined) does to a safety rail,
 * or undefined when it weakens none. Turning the global Gmail no-send guard
 * off — any value gog would not read as true, since an invalid one is not a
 * guard either — and every keyring backend change are gated.
 */
function railEffect(key: ConfigKey, value: string | undefined): string | undefined {
  if (key === 'keyring_backend') {
    return 'changes where gog keeps every account\'s OAuth refresh tokens: a backend that does not hold them signs '
      + 'every account out, and `file` keeps them in a file on disk';
  }
  if (key === 'gmail_no_send' && (value === undefined || !TRUE_VALUES.has(value.trim().toLowerCase()))) {
    return 'turns off gog\'s global Gmail no-send guard, so gog may send mail from every account '
      + '(per-account guards from gog_config_no_send_set still apply)';
  }
  return undefined;
}

/** The current value of a non-secret key, fresh from gog; "" when gog's answer is unreadable. */
async function readConfigValue(key: ConfigKey): Promise<string | CallToolResult> {
  const got = await runOrDiagnose(['config', 'get', pos(key)], {});
  if (got.isError) return got;
  try {
    const value = (JSON.parse(resultText(got)) as { value?: unknown }).value;
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

/** Whether `email` is in gog's per-account no-send list, fresh; gog compares lower-cased and trimmed. */
async function readNoSendGuarded(email: string): Promise<boolean | CallToolResult> {
  const got = await runOrDiagnose(['config', 'no-send', 'list'], {});
  if (got.isError) return got;
  let accounts: unknown;
  try {
    accounts = (JSON.parse(resultText(got)) as { accounts?: unknown }).accounts;
  } catch {
    accounts = undefined;
  }
  return Array.isArray(accounts) && accounts.includes(email.trim().toLowerCase());
}

/**
 * Ask before a config change that weakens a rail. The preview shows the
 * current value; the token fallback re-reads it, so a value changed between
 * the phases is DRAFT_CHANGED.
 */
async function confirmConfigChange(
  ctx: ServerContext,
  tool: 'gog_config_set' | 'gog_config_unset',
  key: ConfigKey,
  value: string | undefined,
  effect: string,
  confirmToken: string | undefined,
): Promise<CallToolResult | InputRequiredResult | undefined> {
  const current = await readConfigValue(key);
  if (typeof current !== 'string') return current;
  const view = (now: string) => ({ key, current: now, new: value ?? '(unset)', effect });
  const command = value === undefined ? `gog config unset ${key}` : `gog config set ${key} <value>`;
  return requireDispatchConfirmation(ctx, {
    action: value === undefined ? 'config.unset' : 'config.set',
    message: 'Review and confirm this change to gog\'s configuration, which weakens a safety rail:',
    confirmationLabel: 'Confirm that this gog config change should be made now.',
    details: view(current),
    unsupportedNote: `Ask the user to run \`${command}\` in a shell themselves.`,
    fallback: {
      tool,
      args: value === undefined ? { key } : { key, value },
      confirmToken,
      subject: async (): Promise<TokenSubject | CallToolResult> => {
        const fresh = await readConfigValue(key);
        if (typeof fresh !== 'string') return fresh;
        return { target: key, revision: fresh, payload: view(fresh), preview: view(fresh) };
      },
    },
  });
}

export function registerExtraConfigTools(server: McpServer): void {
  server.registerTool('gog_config_keys', {
    description: 'List the keys gog\'s config file supports (timezone, keyring_backend, gmail_no_send, youtube_api_key, places_api_key). Local; never calls Google.',
    annotations: LOCAL_READ,
    inputSchema: z.object({}),
  }, async () => runOrDiagnose(['config', 'keys'], {}));

  server.registerTool('gog_config_get', {
    description: 'Read one gog config value. API keys (youtube_api_key, places_api_key) are never shown: a set one reads '
      + `"${REDACTED}", an unset one "". Local; never calls Google.`,
    annotations: LOCAL_READ,
    inputSchema: z.object({
      key: configKey.describe('Config key'),
    }),
  }, async ({ key }) => {
    const result = await runOrDiagnose(['config', 'get', pos(key)], {});
    return SECRET_KEYS.has(key) ? maskConfigSecrets(result) : result;
  });

  server.registerTool('gog_config_list', {
    description: 'Read every gog config value and the config file path. API keys are never shown: a set one reads '
      + `"${REDACTED}", an unset one "". Local; never calls Google.`,
    annotations: LOCAL_READ,
    inputSchema: z.object({}),
  }, async () => maskConfigSecrets(await runOrDiagnose(['config', 'list'], {})));

  server.registerTool('gog_config_path', {
    description: 'Show the path of gog\'s config file. Local; never calls Google.',
    annotations: LOCAL_READ,
    inputSchema: z.object({}),
  }, async () => runOrDiagnose(['config', 'path'], {}));

  server.registerTool('gog_config_set', {
    description: 'Set a gog config value. timezone takes an IANA name; gmail_no_send takes true/false and, when true, '
      + 'blocks every Gmail send from every account. Turning gmail_no_send off (any value gog would not read as true) '
      + 'or changing keyring_backend weakens a safety rail: the tool shows the current and new value and asks the MCP '
      + 'host to have the user confirm first; nothing changes unless they accept. Other keys are set directly. '
      + 'Local; never calls Google.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: false },
    inputSchema: z.object({
      key: configKey.describe('Config key'),
      value: z.string().describe('Value to set'),
      confirmToken: confirmTokenParam,
    }),
  }, async ({ key, value, confirmToken }, ctx) => {
    const effect = railEffect(key, value);
    if (effect) {
      const confirmation = await confirmConfigChange(ctx, 'gog_config_set', key, value, effect, confirmToken);
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(['config', 'set', pos(key), pos(value)], {});
  });

  server.registerTool('gog_config_unset', {
    description: 'Unset a gog config value, returning it to gog\'s default. Unsetting gmail_no_send (turns the global '
      + 'Gmail no-send guard off) or keyring_backend (back to auto-detect) weakens a safety rail: the tool shows the '
      + 'current value and asks the MCP host to have the user confirm first; nothing changes unless they accept. '
      + 'Local; never calls Google.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: false },
    inputSchema: z.object({
      key: configKey.describe('Config key'),
      confirmToken: confirmTokenParam,
    }),
  }, async ({ key, confirmToken }, ctx) => {
    const effect = railEffect(key, undefined);
    if (effect) {
      const confirmation = await confirmConfigChange(ctx, 'gog_config_unset', key, undefined, effect, confirmToken);
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(['config', 'unset', pos(key)], {});
  });

  server.registerTool('gog_config_no_send_list', {
    description: 'List the accounts with a per-account Gmail no-send guard (gog refuses to send mail from them). Local; never calls Google.',
    annotations: LOCAL_READ,
    inputSchema: z.object({}),
  }, async () => runOrDiagnose(['config', 'no-send', 'list'], {}));

  server.registerTool('gog_config_no_send_set', {
    description: 'Add a per-account Gmail no-send guard: gog will refuse every Gmail send from this account until it is '
      + 'removed. Local; never calls Google.',
    annotations: { destructiveHint: true, openWorldHint: false },
    inputSchema: z.object({
      email: z.string().describe('Account email to guard'),
    }),
  }, async ({ email }) => runOrDiagnose(['config', 'no-send', 'set', pos(email)], {}));

  server.registerTool('gog_config_no_send_remove', {
    description: 'Remove a per-account Gmail no-send guard, so gog may send mail from this account again (unless the '
      + 'global gmail_no_send is on). Weakens a safety rail: shows whether the account is currently guarded and asks '
      + 'the MCP host to have the user confirm first; nothing changes unless they accept. Local; never calls Google.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: false },
    inputSchema: z.object({
      email: z.string().describe('Account email to unguard'),
      confirmToken: confirmTokenParam,
    }),
  }, async ({ email, confirmToken }, ctx) => {
    const guarded = await readNoSendGuarded(email);
    if (typeof guarded !== 'boolean') return guarded;
    const effect = 'gog may send mail from this account again (unless the global gmail_no_send guard is on)';
    const view = (now: boolean) => ({ email, guarded: now, effect });
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'config.no-send.remove',
      message: 'Review and confirm removing this account\'s Gmail no-send guard:',
      confirmationLabel: 'Confirm that this account\'s no-send guard should be removed now.',
      details: view(guarded),
      unsupportedNote: 'Ask the user to run `gog config no-send remove <email>` in a shell themselves.',
      fallback: {
        tool: 'gog_config_no_send_remove',
        args: { email },
        confirmToken,
        subject: async (): Promise<TokenSubject | CallToolResult> => {
          const fresh = await readNoSendGuarded(email);
          if (typeof fresh !== 'boolean') return fresh;
          return { target: email, revision: String(fresh), payload: view(fresh), preview: view(fresh) };
        },
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['config', 'no-send', 'remove', pos(email)], {});
  });
}
