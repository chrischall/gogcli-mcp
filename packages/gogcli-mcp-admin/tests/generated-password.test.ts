import { describe, it, expect } from 'vitest';
import { randomInt } from 'node:crypto';
import { redactSecrets } from '../../gogcli-mcp/src/runner.js';

// gog_admin_users_create returns gog's `generatedPassword` to the caller, and
// that JSON passes through run()'s redactor like every other gog output. This
// pins what a caller actually receives: the password, verbatim.
//
// gog's generator (internal/cmd/admin_common.go, v0.48.2): 16 characters, at
// least one each of lower, upper, digit and special, from the alphabet below,
// then shuffled. Its special set has no '/', so the refresh-token shape `1//`
// cannot occur. The one shared-redactor shape it can spell is an access token,
// `ya29.` followed by a run of token characters: far below one in a billion
// per password, and the tool warns if it ever happens.
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SPECIAL = '!@#$%^&*()_+-=[]{}|;:,.<>?';
const ALL = LOWER + UPPER + DIGITS + SPECIAL;

function gogPassword(): string {
  const b = [LOWER, UPPER, DIGITS, SPECIAL].map((set) => set[randomInt(set.length)]!);
  while (b.length < 16) b.push(ALL[randomInt(ALL.length)]!);
  for (let i = b.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b.join('');
}

// gog's --json output for `admin users create` (pretty-printed, as gog writes it).
const gogOutput = (generatedPassword: string) => JSON.stringify(
  { archived: false, email: 'new@example.com', generatedPassword, id: '1', suspended: false }, null, 2);

describe('generatedPassword through the redactor', () => {
  it('reaches the caller verbatim across 20,000 gog-shaped passwords', () => {
    for (let i = 0; i < 20_000; i++) {
      const out = gogOutput(gogPassword());
      expect(redactSecrets(out)).toBe(out);
    }
  });

  it('survives every special character gog can put in it', () => {
    const out = gogOutput(`aA1${SPECIAL}`);
    expect(redactSecrets(out)).toBe(out);
  });

  it('is cut only by the access-token shape, which the tool detects and warns about', () => {
    expect(redactSecrets(gogOutput('ya29.abcdefghijk'))).toMatch(/"generatedPassword": "\[REDACTED\]/);
  });
});
