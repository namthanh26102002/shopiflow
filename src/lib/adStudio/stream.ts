// Calls the ad-studio edge function and reads its server-sent events.
import { supabase } from '@/integrations/supabase/client';
import type { DirectionSuggestions } from './playbook';

/** What Claude is doing: `tool` is a call to the seller's MCP server. */
export type AdStudioStatus = 'thinking' | 'searching' | 'reading' | 'writing' | 'tool' | 'tool_error';

export interface StreamHandlers {
  onText: (text: string) => void;
  onStatus?: (status: AdStudioStatus, tool?: string) => void;
  onSources?: (sources: { title: string; url: string }[]) => void;
}

export class AdStudioError extends Error {}

const post = async (body: unknown, signal?: AbortSignal) => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AdStudioError('Your session has expired. Sign in again.');
  return fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ad-studio`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(body),
    signal,
  });
};


export const suggestDirection = async (
  messages: { role: 'user' | 'assistant'; content: string }[],
): Promise<DirectionSuggestions> => {
  const res = await post({ mode: 'suggest-direction', messages });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new AdStudioError(body?.error || `Ad Studio is unavailable (${res.status}).`);
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 5) : []);
  return {
    angles: list(body.angles),
    characters: list(body.characters),
    customers: list(body.customers),
    proofPoints: list(body.proofPoints),
    ctas: list(body.ctas),
    style: body.style === 'claymation' ? 'claymation' : 'pixar',
    variant: typeof body.variant === 'string' ? body.variant : '',
    why: typeof body.why === 'string' ? body.why : '',
  };
};

export const streamAdStudioReply = async (
  messages: { role: 'user' | 'assistant'; content: string }[],
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> => {
  const res = await post({ messages }, signal);

  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new AdStudioError(body?.error || `Ad Studio is unavailable (${res.status}).`);
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let finished = false;

  const handle = (raw: string) => {
    const line = raw.split('\n').find((l) => l.startsWith('data: '));
    if (!line) return;
    const event = JSON.parse(line.slice(6));
    if (event.type === 'text') handlers.onText(event.text);
    else if (event.type === 'status') handlers.onStatus?.(event.status, event.tool);
    else if (event.type === 'sources') handlers.onSources?.(event.sources);
    else if (event.type === 'error') throw new AdStudioError(event.error);
    else if (event.type === 'done') {
      finished = true;
      if (event.stopReason === 'max_tokens') {
        throw new AdStudioError('The reply hit the length limit and was cut off. Ask Claude to continue.');
      }
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let split: number;
    while ((split = buffer.indexOf('\n\n')) !== -1) {
      handle(buffer.slice(0, split));
      buffer = buffer.slice(split + 2);
    }
  }
  if (buffer.trim()) handle(buffer);
  if (!finished) throw new AdStudioError('The connection closed before the reply finished. Try again.');
};
