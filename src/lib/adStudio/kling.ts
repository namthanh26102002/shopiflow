// Calls the `kling` edge function: the seller's connections and generation.
import { supabase } from '@/integrations/supabase/client';

export type KlingRegion = 'global' | 'china';

export interface ConnectionStatus {
  kling: { connected: false } | {
    connected: true;
    accessKeyHint: string;
    region: KlingRegion;
    videoModel: string;
    imageModel: string;
  };
  mcp: { connected: false } | { connected: true; url: string; hasToken: boolean; enabled: boolean };
}

export interface KlingTask {
  taskId: string;
  status: 'submitted' | 'processing' | 'succeed' | 'failed';
  url?: string;
  error?: string;
}

export class KlingCallError extends Error {}

const call = async <T,>(body: Record<string, unknown>): Promise<T> => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new KlingCallError('Your session has expired. Sign in again.');
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/kling`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new KlingCallError(json?.error || `Kling is unavailable (${res.status}).`);
  return json as T;
};

export const getConnections = () => call<ConnectionStatus>({ action: 'status' });

export const saveKling = (input: {
  accessKey?: string; secretKey?: string; region: KlingRegion; videoModel: string; imageModel: string;
}) => call<{ ok: true }>({ action: 'save-kling', ...input });

export const saveMcp = (input: { url: string; token?: string; enabled: boolean }) =>
  call<{ ok: true }>({ action: 'save-mcp', ...input });

export const disconnect = (kind: 'kling' | 'mcp') => call<{ ok: true }>({ action: 'disconnect', kind });

export const generateImage = (input: { prompt: string; aspectRatio: string; reference?: string }) =>
  call<KlingTask>({ action: 'generate-image', ...input });

export const generateVideo = (input: {
  prompt: string; image: string; imageTail?: string; duration: '5' | '10'; mode: 'std' | 'pro'; aspectRatio: string;
}) => call<KlingTask>({ action: 'generate-video', ...input });

export const getTask = (kind: 'image' | 'video', taskId: string) => call<KlingTask>({ action: 'task', kind, taskId });

// Kling models offered in the pickers. Kling adds models often, so any other
// name can be typed in as well.
export const VIDEO_MODELS = ['kling-v2-5-turbo', 'kling-v2-6', 'kling-v2-1', 'kling-v2-master', 'kling-v1-6'];
export const IMAGE_MODELS = ['kling-v2', 'kling-v2-1', 'kling-v1-5', 'kling-v3'];

// Hosted MCP servers that offer Kling tools. They are third-party services
// with their own accounts; the seller can also enter any other server.
export const MCP_PRESETS = [
  { id: 'acedata', label: 'AceDataCloud Kling MCP', url: 'https://kling.mcp.acedata.cloud/mcp' },
  { id: 'useapi', label: 'useapi.net Kling MCP', url: 'https://api.useapi.net/v1/kling/mcp' },
];
