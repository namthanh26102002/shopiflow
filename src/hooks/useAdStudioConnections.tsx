// The seller's Kling / MCP connection status, shared by every Ad Studio screen
// (the header dialog and the frame and clip boards read the same copy).
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { getConnections, type ConnectionStatus } from '@/lib/adStudio/kling';

let status: ConnectionStatus | null = null;
let loading: Promise<void> | null = null;
let failed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const refresh = () => {
  loading = getConnections()
    .then((s) => { status = s; failed = false; })
    .catch((err) => { console.error('Could not load Ad Studio connections', err); failed = true; })
    .finally(() => { loading = null; emit(); });
  return loading;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAdStudioConnections = () => {
  const current = useSyncExternalStore(subscribe, () => status);
  const loadFailed = useSyncExternalStore(subscribe, () => failed);
  useEffect(() => {
    if (!status && !loading) void refresh();
  }, []);
  const reload = useCallback(() => refresh(), []);
  return {
    status: current,
    loadFailed,
    klingConnected: !!current?.kling.connected,
    mcpEnabled: !!(current?.mcp.connected && current.mcp.enabled),
    reload,
  };
};
