// Calls the ad-studio edge function and reads its server-sent events.
import { supabase } from '@/integrations/supabase/client';

export type AdStudioStatus = 'thinking' | 'searching' | 'writing';

export interface StreamHandlers {
  onText: (text: string) => void;
  onStatus?: (status: AdStudioStatus) => void;
  onSources?: (sources: { title: string; url: string }[]) => void;
}

export class AdStudioError extends Error {}

export const streamAdStudioReply = async (
  messages: { role: 'user' | 'assistant'; content: string }[],
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AdStudioError('Your session has expired. Sign in again.');

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ad-studio`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ messages }),
    signal,
  });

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
    else if (event.type === 'status') handlers.onStatus?.(event.status);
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
