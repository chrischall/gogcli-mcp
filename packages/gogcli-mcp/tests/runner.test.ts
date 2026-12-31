import { PartialOutputError } from '../src/partial-output-error.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { spawn as mockedSpawn } from 'node:child_process';
import { withCallSignal } from '@chrischall/mcp-utils';
import { run, runBinary } from '../src/runner.js';
import type { Spawner } from '../src/runner.js';
import { pos } from '../src/argv.js';

// The real spawn is dynamically imported inside runner's default executor.
// Mock it so the no-spawner/no-executor fallback can be exercised without
// touching a real `gog` binary.
vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

function makeProc(exitCode: number, stdout = '', stderr = ''): ReturnType<Spawner> {
  const proc = new EventEmitter() as ReturnType<Spawner>;
  (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
  (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
  setTimeout(() => {
    (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', Buffer.from(stdout));
    (proc as unknown as { stderr: EventEmitter }).stderr.emit('data', Buffer.from(stderr));
    proc.emit('close', exitCode);
  }, 0);
  return proc;
}

function makeSpawner(exitCode: number, stdout = '', stderr = ''): Spawner {
  return vi.fn(() => makeProc(exitCode, stdout, stderr)) as unknown as Spawner;
}

describe('run', () => {
  it('passes --json --color=never --no-input before service args', async () => {
    const spawner = makeSpawner(0, '{"ok":true}');
    await run(['sheets', 'get', 'id1', 'A1'], { spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', 'sheets', 'get', 'id1', 'A1'],
      expect.objectContaining({ env: expect.any(Object) }),
    );
  });

  it('injects --account from options.account', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['sheets', 'metadata', 'id1'], { account: 'me@gmail.com', spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', '--account', 'me@gmail.com', 'sheets', 'metadata', 'id1'],
      expect.any(Object),
    );
  });

  it('injects --account from GOG_ACCOUNT env var when no options.account', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_ACCOUNT;
    process.env.GOG_ACCOUNT = 'env@gmail.com';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      expect(spawner).toHaveBeenCalledWith(
        'gog',
        ['--json', '--color=never', '--no-input', '--account', 'env@gmail.com', 'sheets', 'metadata', 'id1'],
        expect.any(Object),
      );
    } finally {
      if (originalEnv === undefined) {
        delete process.env.GOG_ACCOUNT;
      } else {
        process.env.GOG_ACCOUNT = originalEnv;
      }
    }
  });

  it('options.account takes precedence over GOG_ACCOUNT env var', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_ACCOUNT;
    process.env.GOG_ACCOUNT = 'env@gmail.com';
    try {
      await run(['sheets', 'metadata', 'id1'], { account: 'override@gmail.com', spawner });
      expect(spawner).toHaveBeenCalledWith(
        'gog',
        ['--json', '--color=never', '--no-input', '--account', 'override@gmail.com', 'sheets', 'metadata', 'id1'],
        expect.any(Object),
      );
    } finally {
      if (originalEnv === undefined) {
        delete process.env.GOG_ACCOUNT;
      } else {
        process.env.GOG_ACCOUNT = originalEnv;
      }
    }
  });

  it('omits --account when neither options.account nor GOG_ACCOUNT is set', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_ACCOUNT;
    delete process.env.GOG_ACCOUNT;
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      const callArgs = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
      expect(callArgs).not.toContain('--account');
    } finally {
      if (originalEnv !== undefined) {
        process.env.GOG_ACCOUNT = originalEnv;
      }
    }
  });

  it('uses GOG_PATH env var as the executable when set', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_PATH;
    process.env.GOG_PATH = '/usr/local/bin/gog';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      expect(spawner).toHaveBeenCalledWith(
        '/usr/local/bin/gog',
        expect.any(Array),
        expect.any(Object),
      );
    } finally {
      if (originalEnv === undefined) {
        delete process.env.GOG_PATH;
      } else {
        process.env.GOG_PATH = originalEnv;
      }
    }
  });

  it('falls back to "gog" on PATH when GOG_PATH is unset', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_PATH;
    delete process.env.GOG_PATH;
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      expect(spawner).toHaveBeenCalledWith('gog', expect.any(Array), expect.any(Object));
    } finally {
      if (originalEnv !== undefined) {
        process.env.GOG_PATH = originalEnv;
      }
    }
  });

  it('falls back to "gog" on PATH when GOG_PATH is set to empty string', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_PATH;
    process.env.GOG_PATH = '';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      expect(spawner).toHaveBeenCalledWith('gog', expect.any(Array), expect.any(Object));
    } finally {
      if (originalEnv === undefined) {
        delete process.env.GOG_PATH;
      } else {
        process.env.GOG_PATH = originalEnv;
      }
    }
  });

  it('falls back to "gog" on PATH when GOG_PATH is an unresolved .mcpb placeholder', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_PATH;
    process.env.GOG_PATH = '${user_config.gog_path}';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      expect(spawner).toHaveBeenCalledWith('gog', expect.any(Array), expect.any(Object));
    } finally {
      if (originalEnv === undefined) {
        delete process.env.GOG_PATH;
      } else {
        process.env.GOG_PATH = originalEnv;
      }
    }
  });

  it('omits --account when GOG_ACCOUNT is an unresolved .mcpb placeholder', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalEnv = process.env.GOG_ACCOUNT;
    process.env.GOG_ACCOUNT = '${user_config.gog_account}';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      const callArgs = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
      expect(callArgs).not.toContain('--account');
    } finally {
      if (originalEnv === undefined) {
        delete process.env.GOG_ACCOUNT;
      } else {
        process.env.GOG_ACCOUNT = originalEnv;
      }
    }
  });

  // gog >= 0.52 exits 1 when some calendar could not be read, with everything it
  // DID read on stdout. Dropping that loses the whole answer to one bad calendar.
  it('keeps an incomplete calendar result that gog exits 1 with', async () => {
    const partial = '{"calendarErrors":[{"calendar":"x@y.com","reasons":["notFound"]}],"calendars":{"primary":{}},"incomplete":true}';
    const spawner = makeSpawner(1, partial, 'calendar results incomplete (1 unread)');
    expect(await run(['calendar', 'freebusy'], { spawner })).toBe(partial);
  });

  it.each([
    ['another exit code', 2, '{"incomplete":true,"calendarErrors":[]}'],
    ['JSON without the incomplete flag', 1, '{"calendarErrors":[]}'],
    ['JSON without calendarErrors', 1, '{"incomplete":true}'],
    ['a JSON null', 1, 'null'],
    ['truncated JSON', 1, '{"incomplete":true,"calendarErrors":['],
    ['no output', 1, ''],
  ])('still rejects a failure with %s', async (_what, code, stdout) => {
    await expect(run(['calendar', 'freebusy'], { spawner: makeSpawner(code, stdout, 'boom') })).rejects.toThrow('boom');
  });

  it('carries stdout beside the error text, only when includeStdoutOnError is set', async () => {
    const out = '{"failed":1,"results":[{"documentId":"a"}]}\n';
    const fail = (stdout: string, includeStdoutOnError?: boolean) =>
      run(['docs', 'fetch'], { spawner: makeSpawner(1, stdout, '1 failed'), includeStdoutOnError }).catch((e: unknown) => e);
    const kept = await fail(out, true);
    expect(kept).toBeInstanceOf(PartialOutputError);
    expect(kept).toMatchObject({ message: '1 failed', partialOutput: out.trim() });
    for (const plain of [await fail(out), await fail('\n', true)]) {
      expect(plain).not.toBeInstanceOf(PartialOutputError);
      expect(plain).toMatchObject({ message: '1 failed' });
    }
  });

  it('redacts the stdout and the message of such an error', async () => {
    const token = `ya29.${'a'.repeat(40)}`;
    const err = await run(['docs', 'fetch'], { spawner: makeSpawner(1, `{"x":"${token}"}`, `boom ${token}`), includeStdoutOnError: true })
      .catch((e: unknown) => e) as PartialOutputError;
    expect(err.message).toMatch(/^boom /);
    expect(err.message).not.toContain(token);
    expect(err.partialOutput).toMatch(/^\{"x":/);
    expect(err.partialOutput).not.toContain(token);
  });

  it('returns stdout on exit code 0', async () => {
    const spawner = makeSpawner(0, '{"values":[["hello"]]}');
    const result = await run(['sheets', 'get', 'id1', 'A1'], { spawner });
    expect(result).toBe('{"values":[["hello"]]}');
  });

  it('throws with stderr message on non-zero exit', async () => {
    const spawner = makeSpawner(1, '', 'Spreadsheet not found');
    await expect(run(['sheets', 'get', 'bad', 'A1'], { spawner }))
      .rejects.toThrow('Spreadsheet not found');
  });

  it('throws with fallback message when stderr is empty on non-zero exit', async () => {
    const spawner = makeSpawner(2, '', '');
    await expect(run(['sheets', 'get', 'bad', 'A1'], { spawner }))
      .rejects.toThrow('gog exited with code 2');
  });

  it('surfaces a non-Error throw instead of masking it with a TypeError', async () => {
    // A custom executor that throws a string used to reach `(err as Error).message`
    // -> undefined -> redact(undefined) -> TypeError, hiding the real cause.
    const spawner = vi.fn(() => { throw 'gog binary vanished'; }) as unknown as Spawner;
    await expect(run(['sheets', 'get', 'x', 'A1'], { spawner }))
      .rejects.toThrow('gog binary vanished');
  });

  it('rejects on spawn error', async () => {
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      setTimeout(() => proc.emit('error', new Error('gog not found')), 0);
      return proc;
    }) as unknown as Spawner;
    await expect(run(['sheets', 'get', 'id', 'A1'], { spawner }))
      .rejects.toThrow('gog not found');
  });

  it('wraps ENOENT spawn errors with an install-or-set-GOG_PATH hint', async () => {
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      setTimeout(() => {
        const err = new Error('spawn gog ENOENT') as NodeJS.ErrnoException;
        err.code = 'ENOENT';
        proc.emit('error', err);
      }, 0);
      return proc;
    }) as unknown as Spawner;
    await expect(run(['sheets', 'get', 'id', 'A1'], { spawner }))
      .rejects.toThrow(/gog executable not found.*Install gogcli.*GOG_PATH/s);
  });

  it('augments child PATH with common gogcli install dirs', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalHome = process.env.HOME;
    const originalPath = process.env.PATH;
    process.env.HOME = '/Users/test';
    process.env.PATH = '/usr/bin:/bin';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      const passedEnv = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      const passedPath = passedEnv.PATH!;
      expect(passedPath).toContain('/usr/bin');
      expect(passedPath).toContain('/opt/homebrew/bin');
      expect(passedPath).toContain('/usr/local/bin');
      expect(passedPath).toContain('/Users/test/.local/bin');
      expect(passedPath).toContain('/Users/test/go/bin');
    } finally {
      if (originalHome === undefined) delete process.env.HOME;
      else process.env.HOME = originalHome;
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });

  it('does not duplicate dirs that are already on PATH', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalPath = process.env.PATH;
    process.env.PATH = '/opt/homebrew/bin:/usr/bin';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      const passedEnv = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      const passedPath = passedEnv.PATH!;
      const homebrewCount = passedPath.split(':').filter(d => d === '/opt/homebrew/bin').length;
      expect(homebrewCount).toBe(1);
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });

  it('augments PATH even when HOME is unset', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalHome = process.env.HOME;
    const originalPath = process.env.PATH;
    delete process.env.HOME;
    process.env.PATH = '/usr/bin';
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      const passedEnv = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      const passedPath = passedEnv.PATH!;
      expect(passedPath).toContain('/opt/homebrew/bin');
      expect(passedPath).not.toContain('.local/bin');
    } finally {
      if (originalHome !== undefined) process.env.HOME = originalHome;
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });

  it('handles empty PATH gracefully', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalPath = process.env.PATH;
    delete process.env.PATH;
    try {
      await run(['sheets', 'metadata', 'id1'], { spawner });
      const passedEnv = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      expect(passedEnv.PATH).toContain('/opt/homebrew/bin');
    } finally {
      if (originalPath !== undefined) process.env.PATH = originalPath;
    }
  });

  it('ignores close event if error event already settled the promise', async () => {
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      setTimeout(() => {
        proc.emit('error', new Error('spawn error'));
        proc.emit('close', 0);
      }, 0);
      return proc;
    }) as unknown as Spawner;
    await expect(run(['sheets', 'get', 'id', 'A1'], { spawner }))
      .rejects.toThrow('spawn error');
  });

  it('ignores error event if close event already settled the promise', async () => {
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      setTimeout(() => {
        (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', Buffer.from('{"ok":true}'));
        proc.emit('close', 0);
        proc.emit('error', new Error('should be ignored'));
      }, 0);
      return proc;
    }) as unknown as Spawner;
    const result = await run(['sheets', 'get', 'id', 'A1'], { spawner });
    expect(result).toBe('{"ok":true}');
  });

  it('rejects with timeout error when gog does not respond', async () => {
    vi.useFakeTimers();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = vi.fn();
      return proc;
    }) as unknown as Spawner;

    const promise = run(['sheets', 'get', 'id', 'A1'], { spawner });
    vi.advanceTimersByTime(30_000);
    await expect(promise).rejects.toThrow('gog timed out after 30000ms');
    vi.useRealTimers();
  });

  it('clears timeout when close event fires before timeout', async () => {
    vi.useFakeTimers();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = vi.fn();
      setTimeout(() => {
        (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', Buffer.from('{"ok":true}'));
        proc.emit('close', 0);
      }, 5000);
      return proc;
    }) as unknown as Spawner;

    const promise = run(['sheets', 'get', 'id', 'A1'], { spawner });
    vi.advanceTimersByTime(5000);
    const result = await promise;
    expect(result).toBe('{"ok":true}');
    vi.useRealTimers();
  });

  it('omits --no-input when interactive is true', async () => {
    const spawner = makeSpawner(0, '{"ok":true}');
    await run(['auth', 'add', 'user@gmail.com'], { spawner, interactive: true });
    const callArgs = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    expect(callArgs).toContain('--json');
    expect(callArgs).toContain('--color=never');
    expect(callArgs).not.toContain('--no-input');
    expect(callArgs).toContain('auth');
  });

  it('includes --no-input when interactive is not set', async () => {
    const spawner = makeSpawner(0, '{"ok":true}');
    await run(['sheets', 'get', 'id1', 'A1'], { spawner });
    const callArgs = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    expect(callArgs).toContain('--no-input');
  });

  it('appends stderr to stdout on success when interactive is true', async () => {
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      setTimeout(() => {
        (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', Buffer.from('{"success":true}'));
        (proc as unknown as { stderr: EventEmitter }).stderr.emit('data', Buffer.from('Opening browser...\nIf the browser doesn\'t open, visit this URL:\nhttps://accounts.google.com/auth?...'));
        proc.emit('close', 0);
      }, 0);
      return proc;
    }) as unknown as Spawner;

    const result = await run(['auth', 'add', 'user@gmail.com'], { spawner, interactive: true });
    expect(result).toContain('{"success":true}');
    expect(result).toContain('Opening browser...');
    expect(result).toContain('https://accounts.google.com/auth?...');
  });

  it('does not append stderr to stdout on success when interactive is false', async () => {
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      setTimeout(() => {
        (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', Buffer.from('{"ok":true}'));
        (proc as unknown as { stderr: EventEmitter }).stderr.emit('data', Buffer.from('some warning'));
        proc.emit('close', 0);
      }, 0);
      return proc;
    }) as unknown as Spawner;

    const result = await run(['sheets', 'get', 'id', 'A1'], { spawner });
    expect(result).toBe('{"ok":true}');
    expect(result).not.toContain('some warning');
  });

  it('uses custom timeout when provided', async () => {
    vi.useFakeTimers();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = vi.fn();
      return proc;
    }) as unknown as Spawner;

    const promise = run(['auth', 'add', 'user@gmail.com'], { spawner, timeout: 300_000 });
    // Should NOT have timed out at 30s
    vi.advanceTimersByTime(30_000);
    // Advance to custom timeout
    vi.advanceTimersByTime(270_000);
    await expect(promise).rejects.toThrow('gog timed out after 300000ms (5 minutes)');
    vi.useRealTimers();
  });

  it('includes human-readable duration in timeout error for default timeout', async () => {
    vi.useFakeTimers();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = vi.fn();
      return proc;
    }) as unknown as Spawner;

    const promise = run(['sheets', 'get', 'id', 'A1'], { spawner });
    vi.advanceTimersByTime(30_000);
    await expect(promise).rejects.toThrow('gog timed out after 30000ms');
    vi.useRealTimers();
  });

  it('formats 1-minute timeout as singular "minute" (not plural)', async () => {
    vi.useFakeTimers();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = vi.fn();
      return proc;
    }) as unknown as Spawner;

    const promise = run(['docs', 'cat', 'id'], { spawner, timeout: 60_000 });
    vi.advanceTimersByTime(60_000);
    await expect(promise).rejects.toThrow('gog timed out after 60000ms (1 minute)');
    vi.useRealTimers();
  });

  it('strips GOG_ACCESS_TOKEN from child environment to force refresh-token auth', async () => {
    const spawner = makeSpawner(0, '{}');
    const originalToken = process.env.GOG_ACCESS_TOKEN;
    process.env.GOG_ACCESS_TOKEN = 'stale-token-from-mcp-config';
    try {
      await run(['docs', 'comments', 'list', 'docId'], { spawner });
      const envPassed = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      expect(envPassed.GOG_ACCESS_TOKEN).toBeUndefined();
    } finally {
      if (originalToken === undefined) {
        delete process.env.GOG_ACCESS_TOKEN;
      } else {
        process.env.GOG_ACCESS_TOKEN = originalToken;
      }
    }
  });

  it('strips GOOGLE_APPLICATION_CREDENTIALS and *_TOKEN/*_SECRET/*_KEY/*_CREDENTIALS vars', async () => {
    const spawner = makeSpawner(0, '{}');
    const snapshot = {
      GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS,
      ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
      DB_PASSWORD_TOKEN: process.env.DB_PASSWORD_TOKEN,
      AWS_SECRET: process.env.AWS_SECRET,
      MY_PRIVATE_KEY: process.env.MY_PRIVATE_KEY,
      BENIGN_VAR: process.env.BENIGN_VAR,
    };
    process.env.GOOGLE_APPLICATION_CREDENTIALS = '/path/to/sa.json';
    process.env.ANTHROPIC_API_KEY = 'sk-ant-secret';
    process.env.DB_PASSWORD_TOKEN = 'secret';
    process.env.AWS_SECRET = 'secret';
    process.env.MY_PRIVATE_KEY = 'secret';
    process.env.BENIGN_VAR = 'hello';
    try {
      await run(['docs', 'cat', 'id'], { spawner });
      const envPassed = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      expect(envPassed.GOOGLE_APPLICATION_CREDENTIALS).toBeUndefined();
      expect(envPassed.ANTHROPIC_API_KEY).toBeUndefined();
      expect(envPassed.DB_PASSWORD_TOKEN).toBeUndefined();
      expect(envPassed.AWS_SECRET).toBeUndefined();
      expect(envPassed.MY_PRIVATE_KEY).toBeUndefined();
      expect(envPassed.BENIGN_VAR).toBe('hello');
    } finally {
      for (const [k, v] of Object.entries(snapshot)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  // The suffix list was `_TOKEN|_SECRET|_API_KEY|_PRIVATE_KEY` — four spellings
  // of "a key", none of which is a bare `_KEY`. `MCP_BLOB_SIGNING_KEY` (mints the
  // signed blob URLs a `deliver="url"` download is uploaded to) sat in exactly
  // that gap, and it is nothing `gog` reads.
  it('strips a bare *_KEY var — the host blob signing key', async () => {
    const spawner = makeSpawner(0, '{}');
    const snapshot = {
      MCP_BLOB_SIGNING_KEY: process.env.MCP_BLOB_SIGNING_KEY,
      STRIPE_KEY: process.env.STRIPE_KEY,
      AWS_CREDENTIALS: process.env.AWS_CREDENTIALS,
    };
    process.env.MCP_BLOB_SIGNING_KEY = 'blob-signing-secret';
    process.env.STRIPE_KEY = 'sk-live-secret';
    process.env.AWS_CREDENTIALS = '/path/to/creds';
    try {
      await run(['docs', 'cat', 'id'], { spawner });
      const envPassed = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      expect(envPassed.MCP_BLOB_SIGNING_KEY).toBeUndefined();
      expect(envPassed.STRIPE_KEY).toBeUndefined();
      // `_CREDENTIALS`, generalising the one named GOOGLE_APPLICATION_CREDENTIALS.
      expect(envPassed.AWS_CREDENTIALS).toBeUndefined();
    } finally {
      for (const [k, v] of Object.entries(snapshot)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  // The CONTROL on widening, and the reason the list is not simply "anything
  // that smells like a credential": `GOG_KEYRING_PASSWORD` is how gog decrypts
  // its own file keyring (`GOG_KEYRING_BACKEND=file`), so a `_PASSWORD` rule
  // would strip the one credential the child legitimately needs and turn every
  // call into an auth failure. `GOG_KEYRING_BACKEND` is the same story without
  // the secret. `GOG_PLACES_API_KEY` is the Places/Geocoding key `gog maps`
  // reads; a hosted connector has no other way to hand it to gog.
  it('keeps the credentials gog itself reads from the environment', async () => {
    const spawner = makeSpawner(0, '{}');
    const snapshot = {
      GOG_KEYRING_PASSWORD: process.env.GOG_KEYRING_PASSWORD,
      GOG_KEYRING_BACKEND: process.env.GOG_KEYRING_BACKEND,
      GOG_PLACES_API_KEY: process.env.GOG_PLACES_API_KEY,
      GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY,
    };
    process.env.GOG_KEYRING_PASSWORD = 'keyring-pass';
    process.env.GOG_KEYRING_BACKEND = 'file';
    process.env.GOG_PLACES_API_KEY = 'places-key';
    process.env.GOOGLE_PLACES_API_KEY = 'ambient-places-key';
    try {
      await run(['docs', 'cat', 'id'], { spawner });
      const envPassed = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv;
      expect(envPassed.GOG_KEYRING_PASSWORD).toBe('keyring-pass');
      expect(envPassed.GOG_KEYRING_BACKEND).toBe('file');
      // gog's own name for the Places key passes; the generic Google spelling
      // gog also reads stays stripped, so an ambient key is never picked up.
      expect(envPassed.GOG_PLACES_API_KEY).toBe('places-key');
      expect(envPassed.GOOGLE_PLACES_API_KEY).toBeUndefined();
    } finally {
      for (const [k, v] of Object.entries(snapshot)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  // gog formats naive dates in GOG_TIMEZONE, else the process's local zone; the
  // wrapper re-attaches offsets assuming GOG_TIMEZONE, else DISPLAY_TZ. Unless
  // gog is TOLD the zone the wrapper assumes, a UTC host shifts every date.
  describe('pins gog to the zone the wrapper reads its naive dates in', () => {
    const keys = ['GOG_TIMEZONE', 'DISPLAY_TZ'] as const;
    let snapshot: Record<string, string | undefined>;
    beforeEach(() => { snapshot = Object.fromEntries(keys.map((k) => [k, process.env[k]])); });
    afterEach(() => {
      for (const [k, v] of Object.entries(snapshot)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
    const zoneGogGets = async (): Promise<string | undefined> => {
      const spawner = makeSpawner(0, '{}');
      await run(['gmail', 'search', 'x'], { spawner });
      return ((spawner as ReturnType<typeof vi.fn>).mock.calls[0][2].env as NodeJS.ProcessEnv).GOG_TIMEZONE;
    };

    it('defaults gog to America/New_York when neither zone is set', async () => {
      delete process.env.GOG_TIMEZONE;
      delete process.env.DISPLAY_TZ;
      expect(await zoneGogGets()).toBe('America/New_York');
    });

    it('hands gog DISPLAY_TZ when GOG_TIMEZONE is unset', async () => {
      delete process.env.GOG_TIMEZONE;
      process.env.DISPLAY_TZ = 'America/Los_Angeles';
      expect(await zoneGogGets()).toBe('America/Los_Angeles');
    });

    it('passes a valid GOG_TIMEZONE through unchanged', async () => {
      process.env.GOG_TIMEZONE = 'Europe/London';
      process.env.DISPLAY_TZ = 'America/Los_Angeles';
      expect(await zoneGogGets()).toBe('Europe/London');
    });

    it('replaces an invalid GOG_TIMEZONE with the zone the wrapper falls back to', async () => {
      process.env.GOG_TIMEZONE = 'Not/AZone';
      delete process.env.DISPLAY_TZ;
      expect(await zoneGogGets()).toBe('America/New_York');
    });
  });

  it('redacts Bearer with quoted/encoded characters', async () => {
    const stderrLeak = 'http 401: header was Bearer eyJ.test+slash/equal=padding more text';
    const spawner = makeSpawner(1, '', stderrLeak);
    try {
      await run(['gmail', 'get', 'm1'], { spawner });
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).not.toContain('eyJ.test+slash/equal=padding');
      expect(msg).toContain('[REDACTED]');
    }
  });

  it('redacts bearer/refresh tokens and Google API keys from stderr surfaced to the client', async () => {
    // An obviously synthetic key of the real AIza + 35-char shape, assembled at
    // runtime so secret scanners never see a real-format literal (audit QUAL-1).
    const fakeApiKey = 'AIza' + 'FAKE'.repeat(8) + 'KEY';
    expect(fakeApiKey).toMatch(/^AIza[0-9A-Za-z_-]{35}$/);
    const stderrLeak = `request failed: Authorization: Bearer ya29.a0Ad52N3-LEAKED-TOKEN-VALUE refresh 1//0eLEAKED-REFRESH key ${fakeApiKey} extra`;
    const spawner = makeSpawner(1, '', stderrLeak);
    try {
      await run(['gmail', 'get', 'm1'], { spawner });
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).not.toContain('ya29.a0Ad52N3-LEAKED-TOKEN-VALUE');
      expect(msg).not.toContain('1//0eLEAKED-REFRESH');
      expect(msg).not.toContain(fakeApiKey);
      expect(msg).toContain('[REDACTED]');
    }
  });

  it('redacts Google tokens from SUCCESS stdout surfaced to the client', async () => {
    // A successful `gog auth ... ` that echoes credentials (e.g. a token dump)
    // must not leak them into model context on the resolve path.
    const stdoutLeak =
      '{"access_token":"ya29.a0Ad52N3-LEAKED-SUCCESS-TOKEN","refresh_token":"1//0eLEAKED-SUCCESS-REFRESH"}';
    const spawner = makeSpawner(0, stdoutLeak, '');
    const out = await run(['auth', 'list'], { spawner });
    expect(out).not.toContain('ya29.a0Ad52N3-LEAKED-SUCCESS-TOKEN');
    expect(out).not.toContain('1//0eLEAKED-SUCCESS-REFRESH');
    expect(out).toContain('[REDACTED]');
  });

  it('redacts Google tokens from interactive SUCCESS stdout+stderr', async () => {
    const spawner = makeSpawner(0, 'token ya29.a0Ad52N3-INTERACTIVE-LEAK done', 'note line');
    const out = await run(['auth', 'add', 'x@y.com'], { spawner, interactive: true });
    expect(out).not.toContain('ya29.a0Ad52N3-INTERACTIVE-LEAK');
    expect(out).toContain('[REDACTED]');
  });

  it("redactMode 'tokens' preserves OAuth scope names the shared redactor mangles", async () => {
    // The shared redactor treats a `classroom.coursework.students` scope as a
    // secret and replaces it — corrupting a step-1 auth URL. 'tokens' mode must
    // leave scope names intact.
    const authUrl =
      'https://accounts.google.com/o/oauth2/auth?scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fclassroom.coursework.students+openid&state=abc123';
    const spawner = makeSpawner(0, JSON.stringify({ auth_url: authUrl }), '');
    const full = await run(['auth', 'add'], { spawner });
    expect(full).toContain('[REDACTED]'); // full mode mangles the scope
    const spawner2 = makeSpawner(0, JSON.stringify({ auth_url: authUrl }), '');
    const tokensOnly = await run(['auth', 'add'], { spawner: spawner2, redactMode: 'tokens' });
    expect(tokensOnly).toContain('classroom.coursework.students');
    expect(tokensOnly).not.toContain('[REDACTED]');
  });

  // ==========================================================================
  // BASE64 PAYLOAD SURVIVAL — the "Invalid Base64 string" defect.
  //
  // `1//` is spelled entirely in the base64 alphabet, so the refresh-token
  // pattern used to match inside attachment bytes and eat forward to the next
  // `+` or `/`. A 72 KiB PNG is ~97k base64 chars, giving ~0.37 expected `1//`
  // runs — so roughly a THIRD of all attachments came back corrupt, and the
  // client rejected them with an MCP -32602 "Invalid Base64 string".
  //
  // It looked filename-dependent because it is content-dependent and therefore
  // uncorrelated with anything visible. These tests pin the real variable.
  // ==========================================================================
  const isValidBase64 = (s: string): boolean => Buffer.from(s, 'base64').toString('base64') === s;

  it('leaves a base64 payload containing the refresh-token spelling intact', async () => {
    // `1//` sitting mid-blob, preceded by base64 characters — the exact shape
    // that used to be deleted.
    const payload = `AAAA1//abcdefghijklmnop${'QRSTuvwx'.repeat(4)}`;
    expect(payload).toContain('1//');
    const spawner = makeSpawner(0, JSON.stringify({ contentBase64: payload }), '');
    const out = await run(['gmail', 'attachment', 'm1', '0'], { spawner });
    expect(JSON.parse(out).contentBase64).toBe(payload);
    expect(out).not.toContain('[REDACTED]');
  });

  it('keeps every generated attachment payload valid base64 (the ~30% failure)', async () => {
    // 200 payloads at the reported sizes. Before the fix ~30% of these came back
    // undecodable; the assertion is that ALL of them survive, not most.
    for (let i = 0; i < 200; i += 1) {
      const bytes = Buffer.alloc(4096);
      // Deterministic filler that still produces `1//` runs at the natural rate:
      // a counter-driven byte pattern, seeded differently per iteration.
      for (let b = 0; b < bytes.length; b += 1) bytes[b] = (b * 31 + i * 7) % 256;
      const payload = bytes.toString('base64');
      const spawner = makeSpawner(0, JSON.stringify({ contentBase64: payload }), '');
      const out = await run(['gmail', 'attachment', 'm1', '0'], { spawner });
      const got = JSON.parse(out).contentBase64 as string;
      expect(isValidBase64(got)).toBe(true);
      expect(got).toBe(payload);
    }
  });

  // The left-boundary anchor must not narrow detection. Every character NOT in
  // the standard base64 alphabet is a delimiter a real token turns up after, and
  // `=` is the one that matters most: the form-encoded spelling is not covered by
  // the shared redactor's query-param rule, which requires a preceding `?`/`&`.
  it.each([
    ['refresh_token=1//0eFORM-ENCODED-LEAK', '1//0eFORM-ENCODED-LEAK'],
    ['access_token=ya29.a0FORM-ENCODED-LEAK', 'ya29.a0FORM-ENCODED-LEAK'],
    ['grant:1//0eCOLON-LEAK', '1//0eCOLON-LEAK'],
    ['[1//0eBRACKET-LEAK]', '1//0eBRACKET-LEAK'],
    ['token is ya29.a0SPACE-LEAK', 'ya29.a0SPACE-LEAK'],
  ])('redacts a token delimited by %j', async (stdout, secret) => {
    const spawner = makeSpawner(0, stdout, '');
    const out = await run(['auth', 'list'], { spawner });
    expect(out).not.toContain(secret);
    expect(out).toContain('[REDACTED]');
  });

  // Full mode is now mcp-utils' redactSecrets alone, which carries the Google
  // OAuth2 shapes with the same left boundary (fleet-audit#1160). It also asks
  // for 8+ token characters, so version-like prose stays readable.
  it('full mode leaves version-like prose (ya29.1, 1//2) visible', async () => {
    const spawner = makeSpawner(0, 'gog built against ya29.1 with ratio 1//2', '');
    const out = await run(['version'], { spawner });
    expect(out).toBe('gog built against ya29.1 with ratio 1//2');
  });

  it("redactMode 'tokens' also catches the form-encoded spelling", async () => {
    // This path runs ONLY redactGoogleTokens, so the anchor is the whole defence.
    const spawner = makeSpawner(0, 'refresh_token=1//0eTOKENS-MODE-LEAK', '');
    const out = await run(['auth', 'add'], { spawner, redactMode: 'tokens' });
    expect(out).not.toContain('1//0eTOKENS-MODE-LEAK');
    expect(out).toContain('[REDACTED]');
  });

  it('still redacts a real refresh token, which is never welded to base64', async () => {
    // The anchor must not have bought base64 survival at the cost of detection:
    // a genuine token is always delimited (quote, space, `=`, `:`), so it still
    // matches.
    const spawner = makeSpawner(0, '{"refresh_token":"1//0eREAL-REFRESH-TOKEN"}', '');
    const out = await run(['auth', 'list'], { spawner });
    expect(out).not.toContain('1//0eREAL-REFRESH-TOKEN');
    expect(out).toContain('[REDACTED]');
  });

  it('opaqueFields exempts a named blob from redaction it would otherwise fail', async () => {
    // A payload that spells a Google API key by chance — still possible after
    // the boundary anchor, because AIza… needs no delimiter. The field
    // exemption is what covers this class rather than one pattern.
    // `/` supplies the word boundary AIza… needs, and every character here is
    // in the base64 alphabet — so this is a payload a real file can produce.
    const payload = `AAAA/AIza${'B'.repeat(35)}/CCC`;
    expect(Buffer.from(payload, 'base64').toString('base64')).toBe(payload); // genuinely valid base64
    const spawner = makeSpawner(0, JSON.stringify({ contentBase64: payload }), '');
    const bare = await run(['gmail', 'attachment', 'm1', '0'], { spawner });
    expect(bare).toContain('[REDACTED]'); // unprotected, the shared redactor hits it

    const spawner2 = makeSpawner(0, JSON.stringify({ contentBase64: payload }), '');
    const guarded = await run(['gmail', 'attachment', 'm1', '0'], {
      spawner: spawner2,
      opaqueFields: ['contentBase64'],
    });
    expect(JSON.parse(guarded).contentBase64).toBe(payload);
  });

  it('opaqueFields still redacts prose OUTSIDE the exempt field', async () => {
    // The exemption is per-field, not per-response: a token in a sibling field
    // must still be stripped.
    const stdout = JSON.stringify({
      contentBase64: 'QUJDREVGR0hJSktMTU5PUFFSU1Q=',
      note: 'refreshed with 1//0eLEAK-IN-PROSE',
    });
    const spawner = makeSpawner(0, stdout, '');
    const out = await run(['gmail', 'attachment', 'm1', '0'], { spawner, opaqueFields: ['contentBase64'] });
    expect(out).not.toContain('1//0eLEAK-IN-PROSE');
    expect(JSON.parse(out).contentBase64).toBe('QUJDREVGR0hJSktMTU5PUFFSU1Q=');
  });

  it('opaqueFields does not exempt a field carrying prose rather than a blob', async () => {
    // Only an all-base64 value qualifies, so naming a field cannot be used to
    // smuggle a credential through in a sentence.
    const stdout = JSON.stringify({ contentBase64: 'token is 1//0eSMUGGLED-TOKEN here' });
    const spawner = makeSpawner(0, stdout, '');
    const out = await run(['gmail', 'attachment', 'm1', '0'], { spawner, opaqueFields: ['contentBase64'] });
    expect(out).not.toContain('1//0eSMUGGLED-TOKEN');
  });

  it('opaqueFields never exempts anything on the ERROR path', async () => {
    const spawner = makeSpawner(1, '', 'failed for 1//0eERROR-PATH-LEAK');
    await expect(
      run(['gmail', 'attachment', 'm1', '0'], { spawner, opaqueFields: ['contentBase64'] }),
    ).rejects.toThrow(/\[REDACTED\]/);
  });

  it("redactMode 'tokens' still strips real Google tokens", async () => {
    const leak = 'url with token ya29.a0Ad52N3-STEP-LEAK and refresh 1//0eSTEP-REFRESH-LEAK';
    const spawner = makeSpawner(0, leak, '');
    const out = await run(['auth', 'add'], { spawner, redactMode: 'tokens' });
    expect(out).not.toContain('ya29.a0Ad52N3-STEP-LEAK');
    expect(out).not.toContain('1//0eSTEP-REFRESH-LEAK');
    expect(out).toContain('[REDACTED]');
  });

  it("redactMode 'tokens' strips tokens from thrown error text too", async () => {
    const spawner = makeSpawner(1, '', 'boom ya29.a0Ad52N3-ERR-LEAK end');
    await expect(run(['auth', 'add'], { spawner, redactMode: 'tokens' })).rejects.toThrow('[REDACTED]');
  });

  it('runBinary returns stdout base64-encoded, not the raw string', async () => {
    const spawner = makeSpawner(0, '%PDF-1.4 body');
    const out = await runBinary(['api', 'call', 'drive', 'v3', 'files.get'], { spawner });
    expect(out).toBe(Buffer.from('%PDF-1.4 body').toString('base64'));
    expect(out).not.toBe('%PDF-1.4 body'); // base64, so bytes survive intact
    const callArgs = (spawner as ReturnType<typeof vi.fn>).mock.calls[0][1] as string[];
    expect(callArgs).toContain('--json');
    expect(callArgs).toContain('files.get');
  });

  it('ignores timeout if close event already settled the promise', async () => {
    vi.useFakeTimers();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = vi.fn();
      // Schedule close at ~same time as timeout but ensure it wins
      const closeTimer = setTimeout(() => {
        (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', Buffer.from('{"ok":true}'));
        proc.emit('close', 0);
      }, 29_999);
      // Store timer so we can control it in test
      (proc as any).closeTimer = closeTimer;
      return proc;
    }) as unknown as Spawner;

    const promise = run(['sheets', 'get', 'id', 'A1'], { spawner });
    // Advance to just before timeout, triggering close
    vi.advanceTimersByTime(29_999);
    const result = await promise;
    expect(result).toBe('{"ok":true}');
    // Continue advancing to verify timeout handler doesn't cause issues
    vi.advanceTimersByTime(2);
    vi.useRealTimers();
  });
});

describe('run --readonly (gog 0.31)', () => {
  function withReadonlyEnv<T>(value: string | undefined, fn: () => T): T {
    const original = process.env.GOG_READONLY;
    if (value === undefined) delete process.env.GOG_READONLY;
    else process.env.GOG_READONLY = value;
    try {
      return fn();
    } finally {
      if (original === undefined) delete process.env.GOG_READONLY;
      else process.env.GOG_READONLY = original;
    }
  }

  it('injects --readonly when options.readonly is true', async () => {
    const spawner = makeSpawner(0, '{}');
    await withReadonlyEnv(undefined, () => run(['drive', 'list'], { readonly: true, spawner }));
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', '--readonly', 'drive', 'list'],
      expect.any(Object),
    );
  });

  it('injects --readonly when GOG_READONLY is set to a truthy value', async () => {
    const spawner = makeSpawner(0, '{}');
    await withReadonlyEnv('1', () => run(['drive', 'list'], { spawner }));
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', '--readonly', 'drive', 'list'],
      expect.any(Object),
    );
  });

  it('does not inject --readonly when GOG_READONLY is an explicit off value', async () => {
    const spawner = makeSpawner(0, '{}');
    await withReadonlyEnv('false', () => run(['drive', 'list'], { spawner }));
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', 'drive', 'list'],
      expect.any(Object),
    );
  });

  it('does not inject --readonly by default', async () => {
    const spawner = makeSpawner(0, '{}');
    await withReadonlyEnv(undefined, () => run(['drive', 'list'], { spawner }));
    const call = (spawner as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]!;
    expect(call[1]).not.toContain('--readonly');
  });

  // GOG_READONLY is fail-safe: an unrecognised (but set) value blocks writes
  // rather than silently allowing them.
  it('injects --readonly when GOG_READONLY is set to an unrecognised value', async () => {
    const spawner = makeSpawner(0, '{}');
    await withReadonlyEnv('enable-please', () => run(['drive', 'list'], { spawner }));
    const call = (spawner as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]!;
    expect(call[1]).toContain('--readonly');
  });

  it('does not inject --readonly when GOG_READONLY is an unresolved .mcpb placeholder', async () => {
    const spawner = makeSpawner(0, '{}');
    await withReadonlyEnv('${user_config.gog_readonly}', () => run(['drive', 'list'], { spawner }));
    const call = (spawner as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]!;
    expect(call[1]).not.toContain('--readonly');
  });
});

describe('run safety flags', () => {
  it('injects --gmail-no-send when options.gmailNoSend is true', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['gmail', 'archive', 'm1'], { gmailNoSend: true, spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', '--gmail-no-send', 'gmail', 'archive', 'm1'],
      expect.any(Object),
    );
  });

  // Defence in depth behind the tool-level guard (audit SEC-1): whatever tool
  // built the argv, a safety-control override in flag position never reaches
  // gog, where the LAST value of a repeated flag would win.
  it.each([
    ['--readonly=false'],
    ['--disable-commands='],
    ['--enable-commands=gmail.send'],
    ['--gmail-no-send=false'],
    ['--access-token=ya29.x'],
    ['--home=/tmp/x'],
    ['--client=other'],
    ['-a'],
  ])('refuses a caller-supplied %j in flag position without spawning', async (bad) => {
    const spawner = makeSpawner(0, '{}');
    await expect(run(['drive', 'mkdir', 'x', bad], { readonly: true, spawner })).rejects.toThrow(/not allowed/);
    await expect(runBinary(['drive', 'mkdir', 'x', bad], { spawner })).rejects.toThrow(/not allowed/);
    expect(spawner).not.toHaveBeenCalled();
  });

  // The backstop runs on every tool's argv, so it must match exact control
  // names only: gog_zoom_auth_setup builds --account-id/--client-id/
  // --client-secret, which a prefix match refused before spawning.
  it('lets zoom auth setup credentials flags through to gog', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['zoom', 'auth', 'setup', '--alias=work', '--account-id=abc', '--client-id=x', '--client-secret=y'], { spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', 'zoom', 'auth', 'setup', '--alias=work', '--account-id=abc', '--client-id=x', '--client-secret=y'],
      expect.any(Object),
    );
  });

  it('lets the same text through as a positional after --', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['gmail', 'search', '--', '--readonly=false'], { spawner });
    expect(spawner).toHaveBeenCalledTimes(1);
  });
});

// BUG-1: a positional value that starts with '-' (a Gmail negation query such
// as "-in:spam", an ID or a name the model chose) must never be parsed as a
// gog flag. Values marked with pos() go after a single `--`, after every flag,
// in their original order — the pattern upstream gogcli's own MCP tools use.
describe('run positionals', () => {
  it('moves pos() values after -- at the end, keeping their order', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['sheets', 'get', pos('id1'), pos('-A1'), '--render=FORMULA'], { spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', 'sheets', 'get', '--render=FORMULA', '--', 'id1', '-A1'],
      expect.any(Object),
    );
  });

  it('passes a flag-shaped positional through as data, not a flag', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['gmail', 'search', pos('--readonly=false')], { readonly: true, spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', '--readonly', 'gmail', 'search', '--', '--readonly=false'],
      expect.any(Object),
    );
  });

  it('adds no -- when nothing is marked positional', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(['gmail', 'labels', 'list'], { spawner });
    expect((spawner as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![1]).not.toContain('--');
  });

  it('treats a positional file arg as a positional', async () => {
    const spawner = makeSpawner(0, '{}');
    await run(
      ['drive', 'upload', { kind: 'file', flag: 'upload', contents: 'aGk=', encoding: 'base64', filename: 'a.txt', positional: true }, '--parent=p'],
      { spawner },
    );
    const argv = (spawner as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![1] as string[];
    expect(argv.slice(0, 7)).toEqual(['--json', '--color=never', '--no-input', 'drive', 'upload', '--parent=p', '--']);
    expect(argv[7]).toMatch(/a\.txt$/);
  });

  it('keeps everything after an explicit -- positional', async () => {
    const spawner = makeSpawner(0, '{}');
    await runBinary(['api', 'call', '--', 'drive', pos('v3')], { spawner });
    expect(spawner).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', 'api', 'call', '--', 'drive', 'v3'],
      expect.any(Object),
    );
  });
});

// BUG-2: binary mode buffered a whole Drive file (plus a base64 copy) with no
// ceiling, so one multi-GB read could exhaust the server process.
describe('runBinary maxOutputBytes', () => {
  function streamingSpawner(chunks: Buffer[]): { spawner: Spawner; kill: ReturnType<typeof vi.fn> } {
    const kill = vi.fn();
    const spawner = vi.fn(() => {
      const proc = new EventEmitter() as ReturnType<Spawner>;
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stdout = new EventEmitter();
      (proc as unknown as { stdout: EventEmitter; stderr: EventEmitter }).stderr = new EventEmitter();
      proc.kill = kill;
      setTimeout(() => {
        for (const c of chunks) (proc as unknown as { stdout: EventEmitter }).stdout.emit('data', c);
        proc.emit('close', 0);
      }, 0);
      return proc;
    }) as unknown as Spawner;
    return { spawner, kill };
  }

  it('kills gog and rejects once the output passes the cap', async () => {
    const { spawner, kill } = streamingSpawner([Buffer.alloc(6), Buffer.alloc(6), Buffer.alloc(6)]);
    await expect(runBinary(['api', 'call'], { spawner, maxOutputBytes: 10 }))
      .rejects.toThrow(/more than 10 bytes/);
    expect(kill).toHaveBeenCalled();
  });

  it('returns output at or under the cap', async () => {
    const { spawner } = streamingSpawner([Buffer.from('hello')]);
    expect(await runBinary(['api', 'call'], { spawner, maxOutputBytes: 5 })).toBe(Buffer.from('hello').toString('base64'));
  });
});

describe('run executor', () => {
  it('uses the lazily-imported real spawn when no spawner is injected', async () => {
    vi.mocked(mockedSpawn).mockImplementation((() => makeProc(0, '{"real":true}')) as never);
    const result = await run(['sheets', 'get', 'id1', 'A1']);
    expect(result).toBe('{"real":true}');
    expect(mockedSpawn).toHaveBeenCalledWith(
      'gog',
      ['--json', '--color=never', '--no-input', 'sheets', 'get', 'id1', 'A1'],
      expect.objectContaining({ env: expect.any(Object) }),
    );
  });
});

/**
 * The caller giving up kills the `gog` child (mcp-utils `cancel`).
 *
 * Until this, a cancelled tool call left a whole process running to the
 * runner's own timeout — still talking to Google, still charged to the CPU a
 * hosted child is metered on, for somebody who has gone. Measured on the
 * mcp-host fleet: claude.ai sent 101 cancellations in the week to
 * 2026-09-20, and every one of them was ignored here.
 */
describe('cancellation', () => {
  /** A child that never finishes on its own — only a kill ends it. */
  function hangingProc(): ReturnType<Spawner> & { killed: unknown[] } {
    const proc = new EventEmitter() as ReturnType<Spawner> & { killed: unknown[] };
    const io = proc as unknown as { stdout: EventEmitter; stderr: EventEmitter };
    io.stdout = new EventEmitter();
    io.stderr = new EventEmitter();
    proc.killed = [];
    proc.kill = vi.fn((sig?: unknown) => {
      proc.killed.push(sig);
      // A killed child closes with no code and no stderr, which is exactly
      // the shape the error path has to tell apart from a gog failure.
      setTimeout(() => proc.emit('close', null), 0);
      return true;
    }) as unknown as ReturnType<Spawner>['kill'];
    return proc;
  }

  it('kills the child and rejects with the caller’s own reason', async () => {
    const proc = hangingProc();
    const controller = new AbortController();
    const reason = new Error('caller went away');

    const call = withCallSignal(controller.signal, () =>
      run(['sheets', 'get', 'id1', 'A1'], { spawner: (() => proc) as unknown as Spawner }),
    );
    controller.abort(reason);

    // Not `gog exited with code null`, which is what the ordinary close path
    // would have said — a sentence about gogcli for something gogcli did not
    // do.
    await expect(call).rejects.toThrow(reason);
    expect(proc.killed, 'the gog child was left running').toEqual(['SIGTERM']);
  });

  it('names the cancellation when the reason is not an Error', async () => {
    // `AbortController.abort()` takes ANY value — a string, a DOMException,
    // undefined — so the reason is not guaranteed to be throwable. Rejecting
    // with a raw string would surface as an error with no message at the
    // tool boundary, which is the shape this whole change exists to avoid.
    const proc = hangingProc();
    const controller = new AbortController();

    const call = withCallSignal(controller.signal, () =>
      run(['sheets', 'get', 'id1', 'A1'], { spawner: (() => proc) as unknown as Spawner }),
    );
    controller.abort('the caller went away');

    await expect(call).rejects.toThrow(/cancelled/i);
    expect(proc.killed).toEqual(['SIGTERM']);
  });

  it('leaves an ordinary call alone, and stops listening when it finishes', async () => {
    const controller = new AbortController();
    const spawner = makeSpawner(0, '{"ok":true}');
    await withCallSignal(controller.signal, () => run(['sheets', 'get', 'id1', 'A1'], { spawner }));
    // Aborting AFTER the call settled must reach nothing: a listener that
    // outlives its call is a leak per invocation.
    expect(() => controller.abort(new Error('too late'))).not.toThrow();
  });
});
