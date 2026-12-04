// Ad Studio ↔ Kling AI: the seller's connections, and frame/clip generation.
//
// POST { action, ... } with the seller's Supabase session:
//   status                 → which connections exist (never the keys themselves)
//   save-kling             { accessKey?, secretKey?, region, videoModel, imageModel }
//   save-mcp               { url, token?, enabled }
//   disconnect             { kind: 'kling' | 'mcp' }
//   generate-image         { prompt, aspectRatio, reference? }       → task
//   generate-video         { prompt, image, imageTail?, duration, mode, aspectRatio } → task
//   task                   { kind: 'image' | 'video', taskId }        → task
//
// Kling bills the seller's own account; the keys never leave the server.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import {
  KLING_REGIONS,
  KlingError,
  checkCredentials,
  createImageTask,
  createVideoTask,
  getTask,
  isAuthError,
  type KlingCredentials,
} from '../_shared/kling.ts';
import { hint, loadConnection } from '../_shared/adStudioConnections.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const str = (value: unknown, max = 4000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const MODEL_NAME = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const ASPECTS = new Set(['9:16', '16:9', '1:1']);

const httpsUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
};

const regionUrl = (region: unknown) =>
  region === 'china' ? KLING_REGIONS.china : KLING_REGIONS.global;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  if (!token) return json({ error: 'Unauthorized' }, 401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: 'Unauthorized' }, 401);
  const userId = userData.user.id;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;

  try {
    const row = await loadConnection(admin, userId);

    if (action === 'status') {
      return json({
        kling: row?.kling_access_key
          ? {
            connected: true,
            accessKeyHint: hint(row.kling_access_key),
            region: row.kling_base_url === KLING_REGIONS.china ? 'china' : 'global',
            videoModel: row.kling_video_model,
            imageModel: row.kling_image_model,
          }
          : { connected: false },
        mcp: row?.mcp_url
          ? { connected: true, url: row.mcp_url, hasToken: !!row.mcp_token, enabled: row.mcp_enabled }
          : { connected: false },
      });
    }

    if (action === 'save-kling') {
      const accessKey = str(body?.accessKey, 200) || row?.kling_access_key || '';
      const secretKey = str(body?.secretKey, 200) || row?.kling_secret_key || '';
      const videoModel = str(body?.videoModel, 64) || row?.kling_video_model || 'kling-v2-5-turbo';
      const imageModel = str(body?.imageModel, 64) || row?.kling_image_model || 'kling-v2';
      if (!accessKey || !secretKey) return json({ error: 'Enter both the Access Key and the Secret Key.' }, 400);
      if (!MODEL_NAME.test(videoModel) || !MODEL_NAME.test(imageModel)) return json({ error: 'That model name is not valid.' }, 400);
      const baseUrl = regionUrl(body?.region);

      try {
        await checkCredentials({ accessKey, secretKey, baseUrl });
      } catch (err) {
        // Only refuse keys Kling itself rejected; other failures (an endpoint
        // change, a busy server) should not stop the seller from saving.
        if (isAuthError(err)) return json({ error: `Kling rejected these keys: ${(err as Error).message}` }, 400);
        console.warn('kling key check inconclusive', err);
      }

      const { error } = await admin.from('ad_studio_connections').upsert({
        user_id: userId,
        kling_access_key: accessKey,
        kling_secret_key: secretKey,
        kling_base_url: baseUrl,
        kling_video_model: videoModel,
        kling_image_model: imageModel,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === 'save-mcp') {
      const url = httpsUrl(str(body?.url, 500));
      if (!url) return json({ error: 'Enter the MCP server\'s https:// URL.' }, 400);
      const newToken = str(body?.token, 4000);
      const { error } = await admin.from('ad_studio_connections').upsert({
        user_id: userId,
        mcp_url: url.toString(),
        // Keep the saved token unless a new one is given or the URL changed.
        mcp_token: newToken || (row?.mcp_url === url.toString() ? row?.mcp_token ?? null : null),
        mcp_enabled: body?.enabled !== false,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === 'disconnect') {
      if (!row) return json({ ok: true });
      const patch = body?.kind === 'mcp'
        ? { mcp_url: null, mcp_token: null, mcp_enabled: false }
        : { kling_access_key: null, kling_secret_key: null };
      const { error } = await admin.from('ad_studio_connections').update(patch).eq('user_id', userId);
      if (error) throw error;
      return json({ ok: true });
    }

    // Everything below generates with the seller's Kling account.
    if (!row?.kling_access_key || !row.kling_secret_key) {
      return json({ error: 'Connect your Kling account first (Connections).' }, 400);
    }
    const creds: KlingCredentials = {
      accessKey: row.kling_access_key,
      secretKey: row.kling_secret_key,
      baseUrl: row.kling_base_url,
    };
    const aspectRatio = ASPECTS.has(String(body?.aspectRatio)) ? String(body?.aspectRatio) : '9:16';

    if (action === 'generate-image') {
      const prompt = str(body?.prompt, 2500);
      if (!prompt) return json({ error: 'The prompt is empty.' }, 400);
      const reference = body?.reference ? httpsUrl(str(body.reference, 2000))?.toString() : undefined;
      return json(await createImageTask(creds, { model: row.kling_image_model, prompt, aspectRatio, reference }));
    }

    if (action === 'generate-video') {
      const prompt = str(body?.prompt, 2500);
      const image = httpsUrl(str(body?.image, 2000))?.toString();
      const imageTail = body?.imageTail ? httpsUrl(str(body.imageTail, 2000))?.toString() : undefined;
      if (!prompt || !image) return json({ error: 'A clip needs a prompt and a start frame.' }, 400);
      return json(await createVideoTask(creds, {
        model: row.kling_video_model,
        prompt,
        image,
        imageTail,
        duration: body?.duration === '10' ? '10' : '5',
        mode: body?.mode === 'std' ? 'std' : 'pro',
        aspectRatio,
      }));
    }

    if (action === 'task') {
      const kind = body?.kind === 'image' ? 'image' : 'video';
      const taskId = str(body?.taskId, 200);
      if (!taskId) return json({ error: 'taskId is required' }, 400);
      return json(await getTask(creds, kind, taskId));
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (err) {
    if (err instanceof KlingError) {
      const message = isAuthError(err)
        ? 'Kling rejected your keys. Check them in Connections.'
        : `Kling: ${err.message}`;
      return json({ error: message }, 502);
    }
    console.error('kling function failed', err);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
