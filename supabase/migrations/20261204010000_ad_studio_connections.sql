-- Ad Studio: each seller's own Kling AI connection.
--
-- Keys are secrets, so no policy lets the browser read or write this table:
-- only the `kling` and `ad-studio` edge functions (service role) touch it, and
-- the app only ever sees whether a connection exists and a short key hint.
--   kling_*  Kling's API (Access Key + Secret Key, signed into a JWT per call)
--   mcp_*    a remote MCP server (e.g. a hosted Kling MCP) Claude may call in the chat
CREATE TABLE public.ad_studio_connections (
  user_id UUID NOT NULL PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  kling_access_key TEXT,
  kling_secret_key TEXT,
  kling_base_url TEXT NOT NULL DEFAULT 'https://api-singapore.klingai.com',
  kling_video_model TEXT NOT NULL DEFAULT 'kling-v2-5-turbo',
  kling_image_model TEXT NOT NULL DEFAULT 'kling-v2',
  mcp_url TEXT,
  mcp_token TEXT,
  mcp_enabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.ad_studio_connections ENABLE ROW LEVEL SECURITY;
-- Deliberately no policies: the browser has no access at all.
REVOKE ALL ON public.ad_studio_connections FROM anon, authenticated;

CREATE TRIGGER update_ad_studio_connections_updated_at
BEFORE UPDATE ON public.ad_studio_connections
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Frames and clips made from the ad's prompts, keyed P1, P2… and V1, V2…:
-- { frames: { P1: { status, url, taskId, error, prompt, source } }, clips: { V1: {…} } }
ALTER TABLE public.ad_projects ADD COLUMN media JSONB NOT NULL DEFAULT '{}'::jsonb;
