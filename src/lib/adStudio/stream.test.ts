import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } },
}));

import { streamAdStudioReply } from './stream';

const sse = (events: unknown[], chunkSize = 7) => {
  const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  // Split mid-event, as the network does.
  const chunks = text.match(new RegExp(`[\\s\\S]{1,${chunkSize}}`, 'g'))!;
  return new Response(new ReadableStream({
    start(c) {
      for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk));
      c.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
};

afterEach(() => vi.unstubAllGlobals());

describe('streamAdStudioReply', () => {
  it('reassembles text, statuses and sources across chunk boundaries', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse([
      { type: 'status', status: 'searching' },
      { type: 'sources', sources: [{ title: 'Reviews', url: 'https://example.com' }] },
      { type: 'text', text: 'Hello ' },
      { type: 'text', text: 'world — “quoted”' },
      { type: 'done', stopReason: 'end_turn' },
    ])));
    let text = '';
    const statuses: string[] = [];
    const sources: unknown[] = [];
    await streamAdStudioReply([{ role: 'user', content: 'Hi' }], {
      onText: (t) => { text += t; },
      onStatus: (s) => statuses.push(s),
      onSources: (s) => sources.push(...s),
    });
    expect(text).toBe('Hello world — “quoted”');
    expect(statuses).toEqual(['searching']);
    expect(sources).toEqual([{ title: 'Reviews', url: 'https://example.com' }]);
  });

  it('raises the server error message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse([{ type: 'text', text: 'Part' }, { type: 'error', error: 'Claude is overloaded right now. Try again shortly.' }])));
    await expect(streamAdStudioReply([{ role: 'user', content: 'Hi' }], { onText: () => {} }))
      .rejects.toThrow('Claude is overloaded right now. Try again shortly.');
  });

  it('raises when the stream ends without finishing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse([{ type: 'text', text: 'Part' }])));
    await expect(streamAdStudioReply([{ role: 'user', content: 'Hi' }], { onText: () => {} }))
      .rejects.toThrow('closed before the reply finished');
  });

  it('reports a JSON error response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 })));
    await expect(streamAdStudioReply([{ role: 'user', content: 'Hi' }], { onText: () => {} })).rejects.toThrow('Unauthorized');
  });
});
