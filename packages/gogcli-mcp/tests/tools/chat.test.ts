import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerChatTools } from '../../src/tools/chat.js';
import * as runner from '../../src/runner.js';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { pos } from '../../src/argv.js';

vi.mock('../../src/runner.js');

// The dispatch rail asks before guest-visible / outbound calls; this client accepts.
const setupHandlers = () => createTestHarness(registerChatTools, {
  elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
});

beforeEach(() => vi.clearAllMocks());

describe('gog_chat_spaces_list', () => {
  it('lists spaces', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"spaces":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_list', {});
    expect(runner.run).toHaveBeenCalledWith(['chat', 'spaces', 'list'], { account: undefined });
  });

  it('passes pagination flags', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"spaces":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_list', { max: 20, pageToken: 'tok', all: true });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'spaces', 'list', '--max=20', '--page=tok', '--all'],
      { account: undefined },
    );
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Spaces failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_chat_spaces_list', {});
    expect(result.content[0].text).toBe('Error: Spaces failed');
  });

  // The constraint is the ACCOUNT, not the token, so it has to be in the
  // description a model reads — a source comment would not reach it. Every chat
  // tool carries the note, because any of them can be the first one called.
  it('warns in EVERY description that Chat is Workspace-only', async () => {
    const { McpServer } = await import('@modelcontextprotocol/server');
    const server = new McpServer({ name: 'test', version: '0.0.0' });
    const configs = new Map<string, { description?: string }>();
    vi.spyOn(server, 'registerTool').mockImplementation((name, config) => {
      configs.set(name, config as { description?: string });
      return undefined as never;
    });
    registerChatTools(server);
    expect(configs.size).toBe(14);
    for (const [name, config] of configs) {
      expect(config.description, name).toMatch(/consumer accounts|Workspace/i);
    }
  });
});

describe('gog_chat_spaces_find', () => {
  it('searches by display name', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_find', { displayName: 'Team' });
    expect(runner.run).toHaveBeenCalledWith(['chat', 'spaces', 'find', pos('Team')], { account: undefined });
  });

  it('passes --exact and --max', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_find', { displayName: 'Team', exact: true, max: 5 });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'spaces', 'find', pos('Team'), '--exact', '--max=5'],
      { account: undefined },
    );
  });
});

describe('gog_chat_spaces_create', () => {
  it('creates a space with members', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_create', { displayName: 'Launch', members: ['a@b.com', 'c@d.com'] });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'spaces', 'create', pos('Launch'), '--member=a@b.com', '--member=c@d.com'],
      { account: undefined },
    );
  });

  it('creates an empty space', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_create', { displayName: 'Solo' });
    expect(runner.run).toHaveBeenCalledWith(['chat', 'spaces', 'create', pos('Solo')], { account: undefined });
  });
});

describe('gog_chat_threads_list', () => {
  it('lists threads in a space', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_threads_list', { space: 'spaces/AAA', max: 10 });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'threads', 'list', pos('spaces/AAA'), '--max=10'],
      { account: undefined },
    );
  });
});

describe('gog_chat_messages_list', () => {
  it('lists messages in a space', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_list', { space: 'spaces/AAA' });
    expect(runner.run).toHaveBeenCalledWith(['chat', 'messages', 'list', pos('spaces/AAA')], { account: undefined });
  });

  it('filters by thread, unread and order', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_list', {
      space: 'spaces/AAA', thread: 'spaces/AAA/threads/T', unread: true, order: 'createTime desc', max: 50,
    });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'list', pos('spaces/AAA'), '--thread=spaces/AAA/threads/T', '--unread',
        '--order=createTime desc', '--max=50'],
      { account: undefined },
    );
  });

  it('rejects a sort order Chat does not accept', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_chat_messages_list', { space: 'spaces/AAA', order: 'newest' });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('gog_chat_messages_search', () => {
  it('searches across every space the account can see', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"results":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_search', { query: 'project decision' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'search', pos('project decision')],
      { account: undefined },
    );
  });

  it('passes view, markup, order and pagination flags', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"results":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_search', {
      query: 'from:alice@example.com budget',
      view: 'full',
      markup: 'markdown',
      order: 'create_time desc',
      max: 100,
      pageToken: 'tok',
      all: true,
    });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'search', pos('from:alice@example.com budget'), '--order=create_time desc',
        '--view=full', '--markup=markdown', '--max=100', '--page=tok', '--all'],
      { account: undefined },
    );
  });

  // Chat's own ordering vocabulary is snake_case here and camelCase in
  // `messages list`; a model that copies the list tool's "createTime desc"
  // would get a gog error at runtime, so the enum has to reject it here.
  it('rejects an order value search does not accept', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_chat_messages_search', {
      query: 'x', order: 'createTime desc',
    });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });

  // Chat caps a search page at 100; `messages list` allows more. Letting the
  // larger number through would surface as a gog error on a call the tool
  // already had enough information to refuse.
  it('rejects a page size above Chat search\'s cap of 100', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_chat_messages_search', { query: 'x', max: 250 });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Search failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_chat_messages_search', { query: 'x' });
    expect(result.content[0].text).toBe('Error: Search failed');
  });
});

describe('gog_chat_messages_send', () => {
  it('sends text to a space', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_send', { space: 'spaces/AAA', text: 'hi' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'send', pos('spaces/AAA'), '--text=hi'],
      { account: undefined },
    );
  });

  it('replies in a thread and attaches a server-side path', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_send', {
      space: 'spaces/AAA', text: 'see this', thread: 'spaces/AAA/threads/T', attach: ['/tmp/a.png'],
    });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'send', pos('spaces/AAA'), '--text=see this', '--thread=spaces/AAA/threads/T', '--attach=/tmp/a.png'],
      { account: undefined },
    );
  });

  it('carries caller-side bytes as a file arg', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_send', {
      space: 'spaces/AAA',
      text: 'chart',
      attachInline: [{ filename: 'chart.png', contentBase64: Buffer.from('png').toString('base64') }],
    });
    const args = vi.mocked(runner.run).mock.calls[0][0];
    expect(args).toContainEqual(expect.objectContaining({
      kind: 'file', flag: 'attach', filename: 'chart.png', encoding: 'base64',
    }));
  });

  it('sends an attachment with no text at all', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_messages_send', { space: 'spaces/AAA', attach: ['/tmp/a.png'] });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'send', pos('spaces/AAA'), '--attach=/tmp/a.png'],
      { account: undefined },
    );
  });

  it('refuses a message with neither text nor an attachment', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_chat_messages_send', { space: 'spaces/AAA' });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('gog_chat_dm_send', () => {
  it('sends a direct message by email', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_dm_send', { email: 'a@b.com', text: 'hi' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'dm', 'send', pos('a@b.com'), '--text=hi'],
      { account: undefined },
    );
  });

  it('replies in an existing DM thread', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_dm_send', { email: 'a@b.com', text: 'hi', thread: 'spaces/D/threads/T' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'dm', 'send', pos('a@b.com'), '--text=hi', '--thread=spaces/D/threads/T'],
      { account: undefined },
    );
  });
});

describe('gog_chat_dm_space', () => {
  it('resolves the DM space for an address', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_dm_space', { email: 'a@b.com' });
    expect(runner.run).toHaveBeenCalledWith(['chat', 'dm', 'space', pos('a@b.com')], { account: undefined });
  });
});

describe('gog_chat_reactions_list', () => {
  it('lists reactions, qualifying a bare message ID with its space', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_reactions_list', { message: 'MSG', space: 'spaces/AAA', max: 10 });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'reactions', 'list', pos('MSG'), '--space=spaces/AAA', '--max=10'],
      { account: undefined },
    );
  });

  it('omits --space when the message is already fully qualified', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_reactions_list', { message: 'spaces/AAA/messages/M' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'reactions', 'list', pos('spaces/AAA/messages/M')],
      { account: undefined },
    );
  });
});

describe('gog_chat_reactions_create', () => {
  it('adds an emoji reaction', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_reactions_create', { message: 'spaces/AAA/messages/M', emoji: '👍' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'reactions', 'create', pos('spaces/AAA/messages/M'), pos('👍')],
      { account: undefined },
    );
  });

  it('passes --space for a bare message ID', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_reactions_create', { message: 'M', emoji: '👍', space: 'spaces/AAA' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'reactions', 'create', pos('M'), pos('👍'), '--space=spaces/AAA'],
      { account: undefined },
    );
  });
});

describe('gog_chat_reactions_delete', () => {
  it('deletes a reaction by resource name', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_reactions_delete', { reaction: 'spaces/AAA/messages/M/reactions/R' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'messages', 'reactions', 'delete', pos('spaces/AAA/messages/M/reactions/R')],
      { account: undefined },
    );
  });
});

describe('gog_chat_run', () => {
  it('passes the subcommand and args through', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_run', { subcommand: 'spaces', args: ['list'] });
    expect(runner.run).toHaveBeenCalledWith(['chat', 'spaces', 'list'], { account: undefined });
  });
});

// SEC-3/SEC-4: every model-supplied server path must resolve inside an
// operator-configured root (GOG_FILE_ROOTS). The suite runs with '/' so the
// arg-shape tests can use any path; these narrow it.
async function withFileRoots<T>(roots: string, fn: () => Promise<T>): Promise<T> {
  const prev = process.env.GOG_FILE_ROOTS;
  process.env.GOG_FILE_ROOTS = roots;
  try {
    return await fn();
  } finally {
    process.env.GOG_FILE_ROOTS = prev;
  }
}

describe('gog_chat_messages_send — server paths', () => {
  it('refuses an attach path outside GOG_FILE_ROOTS', async () => {
    const harness = await setupHandlers();
    const result = await withFileRoots('/srv/gog-files', () => harness.callTool('gog_chat_messages_send', {
      space: 'spaces/AAA', attach: ['/etc/passwd'],
    }));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('attach "/etc/passwd" is outside');
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('refuses a comma-joined attach whose second path is outside GOG_FILE_ROOTS (gog splits on commas)', async () => {
    const harness = await setupHandlers();
    const result = await withFileRoots('/srv/gog-files', () => harness.callTool('gog_chat_messages_send', {
      space: 'spaces/AAA', attach: ['/srv/gog-files/a.png,/etc/passwd'],
    }));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('attach "/etc/passwd" is outside');
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('gog_chat_spaces_list sort (gog >= 0.50)', () => {
  it('sort=recent fetches every page, which gog requires for the sort', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"spaces":[]}');
    const harness = await setupHandlers();
    await harness.callTool('gog_chat_spaces_list', { sort: 'recent' });
    expect(runner.run).toHaveBeenCalledWith(['chat', 'spaces', 'list', '--all', '--sort=recent'], { account: undefined });
  });
});

describe('gog_chat_attachments_download', () => {
  const saved = process.env.GOG_FILE_ROOTS;
  beforeEach(() => { process.env.GOG_FILE_ROOTS = '/tmp/gog-chat-root'; });
  afterEach(() => {
    if (saved === undefined) delete process.env.GOG_FILE_ROOTS;
    else process.env.GOG_FILE_ROOTS = saved;
  });
  const opts = { account: undefined, timeout: 300_000, includeStdoutOnError: true };

  it('defaults to a directory inside the first file root, never gog\'s working directory', async () => {
    vi.mocked(runner.run).mockResolvedValue('{"attachments":[]}');
    await (await setupHandlers()).callTool('gog_chat_attachments_download', { name: 'spaces/A/messages/B' });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'attachments', 'download', pos('spaces/A/messages/B'), '--out=/tmp/gog-chat-root/chat-attachments/'], opts);
  });

  it('passes out and overwrite', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    await (await setupHandlers()).callTool('gog_chat_attachments_download', {
      name: 'spaces/A/messages/B/attachments/C', out: '/tmp/gog-chat-root/c.pdf', overwrite: true,
    });
    expect(runner.run).toHaveBeenCalledWith(
      ['chat', 'attachments', 'download', pos('spaces/A/messages/B/attachments/C'), '--out=/tmp/gog-chat-root/c.pdf', '--overwrite'], opts);
  });

  it('refuses an out path outside the file roots', async () => {
    const result = await (await setupHandlers()).callTool('gog_chat_attachments_download', { name: 'spaces/A/messages/B', out: '/etc/x' });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });
});
