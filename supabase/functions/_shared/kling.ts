// A small client for Kling AI's API (image and image-to-video generation).
//
// Kling authenticates with an Access Key + Secret Key pair: every call carries
// a short-lived JWT (HS256) whose issuer is the Access Key, signed with the
// Secret Key. Generation is asynchronous: a POST returns a task id, and the
// task is polled until it succeeds or fails.

export const KLING_REGIONS = {
  global: 'https://api-singapore.klingai.com',
  china: 'https://api.klingai.com',
} as const;

export interface KlingCredentials {
  accessKey: string;
  secretKey: string;
  baseUrl: string;
}

export type KlingTaskKind = 'image' | 'video';
export type KlingTaskStatus = 'submitted' | 'processing' | 'succeed' | 'failed';

export interface KlingTask {
  taskId: string;
  status: KlingTaskStatus;
  /** First result's URL once the task succeeded. */
  url?: string;
  error?: string;
}

export class KlingError extends Error {
  constructor(message: string, readonly status: number, readonly code?: number) {
    super(message);
  }
}

const base64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
};

/** The JWT Kling expects: iss = Access Key, valid 30 minutes, signed HS256 with the Secret Key. */
export const klingToken = async (accessKey: string, secretKey: string, now = Date.now()) => {
  const seconds = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64url(JSON.stringify({ iss: accessKey, exp: seconds + 1800, nbf: seconds - 5 }));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64url(signature)}`;
};

const PATHS: Record<KlingTaskKind, string> = {
  image: '/v1/images/generations',
  video: '/v1/videos/image2video',
};

const call = async (creds: KlingCredentials, method: 'GET' | 'POST', path: string, body?: unknown) => {
  const token = await klingToken(creds.accessKey, creds.secretKey);
  const res = await fetch(`${creds.baseUrl.replace(/\/+$/, '')}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null) as { code?: number; message?: string; data?: unknown } | null;
  // Kling answers { code: 0, message, data } on success; anything else is an error.
  if (!res.ok || !data || (typeof data.code === 'number' && data.code !== 0)) {
    const message = data?.message || `Kling answered HTTP ${res.status}`;
    throw new KlingError(message, res.status, data?.code);
  }
  return data.data as Record<string, unknown>;
};

/** True when Kling rejected the keys themselves (not the request). */
export const isAuthError = (err: unknown) =>
  err instanceof KlingError && (err.status === 401 || err.status === 403 || (err.code !== undefined && err.code >= 1000 && err.code < 1100));

const toTask = (data: Record<string, unknown>): KlingTask => {
  const result = (data.task_result ?? {}) as { images?: { url?: string }[]; videos?: { url?: string }[] };
  const status = String(data.task_status ?? 'submitted') as KlingTaskStatus;
  return {
    taskId: String(data.task_id ?? ''),
    status,
    url: result.videos?.[0]?.url ?? result.images?.[0]?.url,
    error: status === 'failed' ? String(data.task_status_msg || 'Kling could not generate this.') : undefined,
  };
};

export interface ImageRequest {
  model: string;
  prompt: string;
  aspectRatio: string;
  /** A reference image (URL) to keep characters and style consistent. */
  reference?: string;
}

export const createImageTask = async (creds: KlingCredentials, req: ImageRequest) =>
  toTask(await call(creds, 'POST', PATHS.image, {
    model_name: req.model,
    prompt: req.prompt,
    aspect_ratio: req.aspectRatio,
    n: 1,
    ...(req.reference ? { image: req.reference } : {}),
  }));

export interface VideoRequest {
  model: string;
  prompt: string;
  /** Start frame URL. */
  image: string;
  /** End frame URL (Kling interpolates from the start frame to it). */
  imageTail?: string;
  duration: '5' | '10';
  mode: 'std' | 'pro';
  aspectRatio: string;
  negativePrompt?: string;
}

export const createVideoTask = async (creds: KlingCredentials, req: VideoRequest) =>
  toTask(await call(creds, 'POST', PATHS.video, {
    model_name: req.model,
    prompt: req.prompt,
    image: req.image,
    ...(req.imageTail ? { image_tail: req.imageTail } : {}),
    duration: req.duration,
    mode: req.mode,
    aspect_ratio: req.aspectRatio,
    ...(req.negativePrompt ? { negative_prompt: req.negativePrompt } : {}),
  }));

export const getTask = async (creds: KlingCredentials, kind: KlingTaskKind, taskId: string) =>
  toTask(await call(creds, 'GET', `${PATHS[kind]}/${encodeURIComponent(taskId)}`));

/** A cheap authenticated call, to check keys when they are saved. */
export const checkCredentials = async (creds: KlingCredentials) => {
  await call(creds, 'GET', `${PATHS.video}?pageNum=1&pageSize=1`);
};
