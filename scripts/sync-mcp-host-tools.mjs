#!/usr/bin/env node
// Check that no hosted gogcli-mcp registration serves a `*_run` escape hatch,
// and that none still narrows its tools with an allowlist.
//
// THE POLICY. A hosted connector serves every tool except the
// gog_<service>_run escape hatches, which forward arbitrary `gog` subcommands.
// On mcp-host (>= 2.44.0) that is the deny list `disabledTools: ["*_run"]`
// with no `enabledTools` allowlist, which is also what every package's
// mint.yaml proposes (`tools.disable`, guarded by check-mint-tools.mjs).
//
// WHY A CHECK STILL EXISTS. mint.yaml is a PROPOSAL: mcp-host never applies it
// to an existing registration. The registrations used to carry an allowlist of
// every tool but the hatches, which held each new tool back until someone
// re-saved it; a registration created by hand, or one someone edited in the
// portal, can drift back to that or to serving everything. This reports both,
// and `--apply` writes the policy.
//
// A registration is judged on its CONFIG, which decides what the gateway
// serves, so the child does not have to be up. GET /registrations/{id}/tools
// (the child's unnarrowed menu) is read only to name what a drifted config
// would expose or withhold; an unreachable child never blocks the verdict.
//
//   node scripts/sync-mcp-host-tools.mjs                   # report drift, exit 1 if any
//   node scripts/sync-mcp-host-tools.mjs --apply           # write the policy where it drifted
//   node scripts/sync-mcp-host-tools.mjs --if-configured   # the same check, but skip when
//                                                          # there is no token (rides `npm test`)
//
// Needs MCP_HOST_URL and MCP_HOST_ADMIN_TOKEN. `--if-configured` is what makes
// it safe on the `npm test` line: this is the only check in the repo that talks
// to a live deployment, so in CI — and on any checkout without the admin token —
// it must be a no-op rather than a red build. The strict form stays the one you
// type, and it is the one that is authoritative.

const BASE = process.env.MCP_HOST_URL?.replace(/\/$/, '');
const TOKEN = process.env.MCP_HOST_ADMIN_TOKEN;
const APPLY = process.argv.includes('--apply');
const IF_CONFIGURED = process.argv.includes('--if-configured');

/**
 * Reachability failures are fatal when a human typed the command and advisory
 * when `npm test` did. An idle machine, a cold child or a dropped connection is
 * not evidence about the allowlist either way, and a guard that reddened the
 * suite for it would be muted within a week — taking the run that mattered with
 * it. What is NEVER downgraded is a check that completed and found drift.
 */
function unavailable(message) {
  if (IF_CONFIGURED) {
    console.log(`sync-mcp-host-tools: skipped — ${message}`);
    process.exit(0);
  }
  console.error(message);
  process.exit(2);
}

if (!BASE || !TOKEN) unavailable('MCP_HOST_URL and MCP_HOST_ADMIN_TOKEN must both be set');

/**
 * The escape hatches: matched on the `_run` SUFFIX, so a future service's hatch
 * is covered the day it is registered. POLICY is the deny list that hides them.
 */
const HATCH = /_run$/;
const POLICY = ['*_run'];

/** mcp-host's deny-list globs: exact names, or `*` matching any run of characters. */
const globToRegExp = (glob) =>
  new RegExp(`^${glob.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

let registrations;
try {
  ({ registrations } = await api('GET', '/api/v1/registrations'));
} catch (error) {
  unavailable(`could not reach ${BASE} — ${error.message}`);
}
const ours = registrations.filter((r) => r.source?.type === 'npm' && r.source.pkg?.startsWith('gogcli-mcp'));

if (ours.length === 0) {
  unavailable('no gogcli-mcp registrations found — is MCP_HOST_URL the right deployment?');
}

let drifted = 0;

for (const reg of ours) {
  const enabled = reg.enabledTools ?? null;
  const disabled = reg.disabledTools ?? [];
  const problems = [];
  if (enabled !== null) problems.push(`narrows with an allowlist of ${enabled.length} tools`);
  if (!disabled.includes('*_run')) problems.push('disabledTools does not include "*_run"');

  if (problems.length === 0) {
    console.log(`${reg.slug}: ok (all tools except *_run)`);
    continue;
  }

  drifted++;
  console.log(`${reg.slug}: DRIFT — ${problems.join('; ')}`);
  try {
    const { tools } = await api('GET', `/api/v1/registrations/${reg.id}/tools`);
    const deny = disabled.map(globToRegExp);
    const served = (name) => (enabled === null || enabled.includes(name)) && !deny.some((re) => re.test(name));
    const names = tools.map((t) => t.name);
    const exposed = names.filter((n) => HATCH.test(n) && served(n));
    const withheld = names.filter((n) => !HATCH.test(n) && !served(n));
    if (exposed.length) console.log(`  serves escape hatches: ${exposed.join(', ')}`);
    if (withheld.length) console.log(`  withholds: ${withheld.join(', ')}`);
  } catch (error) {
    // Only the detail is lost: the config above already decided the verdict.
    console.log(`  (could not read the served tools: ${error.message})`);
  }

  if (APPLY) {
    await api('PUT', `/api/v1/registrations/${reg.id}`, { enabledTools: null, disabledTools: POLICY });
    console.log('  -> set to all tools except *_run');
  }
}

if (drifted && !APPLY) {
  console.log(`\n${drifted} registration(s) drifted. Re-run with --apply to fix.`);
  process.exit(1);
}
