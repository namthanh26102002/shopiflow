// Reads a seller's Ad Studio connections (Kling keys, MCP server) with the
// service role. The table has no browser access; see the migration.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export interface ConnectionRow {
  user_id: string;
  kling_access_key: string | null;
  kling_secret_key: string | null;
  kling_base_url: string;
  kling_video_model: string;
  kling_image_model: string;
  mcp_url: string | null;
  mcp_token: string | null;
  mcp_enabled: boolean;
}

export const loadConnection = async (admin: SupabaseClient, userId: string): Promise<ConnectionRow | null> => {
  const { data, error } = await admin.from('ad_studio_connections').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data as ConnectionRow | null;
};

/** Shows the last 4 characters only, e.g. "••••a1b2". */
export const hint = (value: string | null) => (value ? `••••${value.slice(-4)}` : null);
