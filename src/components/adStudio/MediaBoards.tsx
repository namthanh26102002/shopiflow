// Start frames and clips, made from Claude's prompts without copy-pasting:
// generated with the seller's Kling account, or uploaded (frames from Nano
// Banana, say). Kling tasks run in the background; useMediaPolling checks them.
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, ExternalLink, ImagePlus, Loader2, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useAdStudioConnections } from '@/hooks/useAdStudioConnections';
import type { AdProject } from '@/hooks/useAdProjects';
import { trKnown, useT } from '@/i18n';
import { cn } from '@/lib/utils';
import { generateImage, generateVideo, getTask } from '@/lib/adStudio/kling';
import { latestPrompts, planClips, type AdMedia, type MediaItem, type PromptItem } from '@/lib/adStudio/media';
import type { AdDirection } from '@/lib/adStudio/playbook';
import { CopyButton } from './Markdown';
import { ConnectionsDialog } from './ConnectionsDialog';

type UpdateMedia = (change: (media: AdMedia) => AdMedia) => void;
type Slot = 'frames' | 'clips';

const now = () => new Date().toISOString();
const setItem = (slot: Slot, id: string, item: MediaItem): ((m: AdMedia) => AdMedia) =>
  (m) => ({ ...m, [slot]: { ...m[slot], [id]: item } });

const errorText = (err: unknown) => trKnown(err instanceof Error ? err.message : String(err));

/** Checks running Kling tasks every few seconds and stores what they made. */
export const useMediaPolling = (media: AdMedia | undefined, updateMedia: UpdateMedia) => {
  const running = media
    ? (['frames', 'clips'] as Slot[]).flatMap((slot) =>
      Object.entries(media[slot]).filter(([, i]) => i.status === 'pending' && i.taskId).map(([id, i]) => ({ slot, id, item: i })))
    : [];
  const key = running.map((r) => `${r.slot}:${r.id}:${r.item.taskId}`).join('|');
  const runningRef = useRef(running);
  runningRef.current = running;

  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const tick = async () => {
      for (const { slot, id, item } of runningRef.current) {
        try {
          const task = await getTask(slot === 'frames' ? 'image' : 'video', item.taskId!);
          if (stopped) return;
          if (task.status === 'succeed' && task.url) {
            updateMedia((m) => (m[slot][id]?.taskId === item.taskId ? setItem(slot, id, { ...item, status: 'done', url: task.url, at: now() })(m) : m));
          } else if (task.status === 'failed') {
            updateMedia((m) => (m[slot][id]?.taskId === item.taskId ? setItem(slot, id, { ...item, status: 'failed', error: task.error, at: now() })(m) : m));
          }
        } catch (err) {
          console.warn('Kling task check failed', err);
        }
      }
    };
    const timer = setInterval(() => void tick(), 6000);
    void tick();
    return () => { stopped = true; clearInterval(timer); };
  }, [key, updateMedia]);
};

const Thumb: React.FC<{ item?: MediaItem; video?: boolean; className?: string; label?: string }> = ({ item, video, className, label }) => {
  const t = useT();
  const box = cn('relative flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary/40', className);
  if (item?.status === 'pending') {
    return (
      <div className={box} title={item.queued ? t('Waiting for P1') : t('Generating…')}>
        <Loader2 className={cn('h-4 w-4 text-muted-foreground', item.queued ? 'opacity-40' : 'animate-spin')} />
      </div>
    );
  }
  if (item?.status === 'failed') {
    return <div className={box} title={item.error}><AlertCircle className="h-4 w-4 text-destructive" /></div>;
  }
  if (item?.url) {
    return video
      ? <video src={item.url} className={cn(box, 'object-cover')} controls playsInline preload="metadata" />
      : <a href={item.url} target="_blank" rel="noreferrer noopener" className={box}><img src={item.url} alt={label ?? ''} className="h-full w-full object-cover" /></a>;
  }
  return <div className={box}><span className="text-[10px] text-muted-foreground">{label}</span></div>;
};

/** Shown in place of the generate buttons until Kling is connected. */
const ConnectHint: React.FC = () => {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{t('Connect Kling to generate these here instead of copy-pasting.')}</p>
      <ConnectionsDialog open={open} onOpenChange={setOpen} />
    </div>
  );
};

const aspectClass = (aspect: AdDirection['aspect']) => (aspect === '9:16' ? 'h-16 w-9' : 'h-9 w-16');

export const FramesBoard: React.FC<{
  project: AdProject;
  updateMedia: UpdateMedia;
  onDirection: (d: AdDirection) => void;
}> = ({ project, updateMedia, onDirection }) => {
  const t = useT();
  const { klingConnected } = useAdStudioConnections();
  const prompts = latestPrompts(project.messages, 'images', 'P');
  const { frames } = project.media;
  const { aspect, frameReference } = project.direction;
  const [uploading, setUploading] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string>('');

  // Frames queued behind P1 start as soon as P1 is ready.
  const p1Url = frames.P1?.status === 'done' ? frames.P1.url : undefined;
  const queuedKey = Object.entries(frames).filter(([, i]) => i.queued).map(([id]) => id).join(',');
  const startQueued = useRef<(ids: string[]) => void>(() => {});
  const started = useRef(new Set<string>());
  useEffect(() => {
    if (queuedKey) {
      if (p1Url) startQueued.current(queuedKey.split(','));
      else if (frames.P1?.status === 'failed') {
        for (const id of queuedKey.split(',')) updateMedia(setItem('frames', id, { ...frames[id], queued: false, status: 'failed', error: t('P1 failed, so this frame was not started.'), at: now() }));
      }
    }
  }, [p1Url, queuedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (prompts.length === 0) return null;

  const reference = (id: string) =>
    frameReference && id !== 'P1' && frames.P1?.status === 'done' ? frames.P1.url : undefined;

  const generate = async (p: PromptItem) => {
    updateMedia(setItem('frames', p.id, { status: 'pending', prompt: p.prompt, source: 'kling', at: now() }));
    try {
      const task = await generateImage({ prompt: p.prompt, aspectRatio: aspect, reference: reference(p.id) });
      updateMedia(setItem('frames', p.id, { status: task.status === 'failed' ? 'failed' : task.url ? 'done' : 'pending', taskId: task.taskId, url: task.url, error: task.error, prompt: p.prompt, source: 'kling', at: now() }));
    } catch (err) {
      updateMedia(setItem('frames', p.id, { status: 'failed', error: errorText(err), prompt: p.prompt, source: 'kling', at: now() }));
      toast.error(errorText(err));
    }
  };

  startQueued.current = (ids) => {
    for (const id of ids) {
      const p = prompts.find((x) => x.id === id);
      // Once per queued request, even if the effect runs twice.
      const key = `${id}:${frames[id]?.at}`;
      if (p && !started.current.has(key)) {
        started.current.add(key);
        void generate(p);
      }
    }
  };

  const missing = prompts.filter((p) => !frames[p.id] || frames[p.id].status === 'failed');
  const generateAll = async () => {
    // P1 sets the look: when the others use it as a reference, they wait for it.
    const waitForP1 = frameReference && frames.P1?.status !== 'done' && prompts.some((p) => p.id === 'P1');
    if (waitForP1) {
      const rest = missing.filter((p) => p.id !== 'P1');
      updateMedia((m) => rest.reduce((acc, p) => setItem('frames', p.id, { status: 'pending', queued: true, prompt: p.prompt, source: 'kling', at: now() })(acc), m));
      if (missing.some((p) => p.id === 'P1')) await generate(prompts.find((p) => p.id === 'P1')!);
      return;
    }
    await Promise.all(missing.map(generate));
  };

  const onFile = async (file: File | undefined) => {
    const id = uploadFor.current;
    if (!file || !id) return;
    if (!file.type.startsWith('image/')) { toast.error(t('Choose an image file.')); return; }
    setUploading(id);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Your session has expired. Sign in again.');
      const path = `${user.id}/ad-studio/${project.id}/${id}-${Date.now()}.${file.name.split('.').pop() || 'png'}`;
      const { error } = await supabase.storage.from('quiz-assets').upload(path, file);
      if (error) throw error;
      const url = supabase.storage.from('quiz-assets').getPublicUrl(path).data.publicUrl;
      const prompt = prompts.find((p) => p.id === id)?.prompt;
      updateMedia(setItem('frames', id, { status: 'done', url, prompt, source: 'upload', at: now() }));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setUploading(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const done = prompts.filter((p) => frames[p.id]?.status === 'done').length;

  return (
    <section className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-foreground">{t('Start frames')} <span className="font-normal text-muted-foreground">· {done}/{prompts.length}</span></h3>
        {klingConnected && missing.length > 0 && (
          <Button size="sm" className="h-7 text-xs" onClick={() => void generateAll()}>
            <Sparkles className="mr-1 h-3 w-3" />
            {missing.length === prompts.length ? t('Generate all') : t('Generate {count} missing', { count: missing.length })}
          </Button>
        )}
      </div>
      {klingConnected ? (
        <label className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          {t('Use P1 as the reference image for the others')}
          <Switch checked={frameReference} onCheckedChange={(v) => onDirection({ ...project.direction, frameReference: v })} aria-label={t('Use P1 as the reference image for the others')} />
        </label>
      ) : <ConnectHint />}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      <ul className="space-y-2">
        {prompts.map((p) => {
          const item = frames[p.id];
          const stale = item?.status === 'done' && item.prompt && item.prompt !== p.prompt;
          return (
            <li key={p.id} className="flex gap-2">
              <Thumb item={item} label={p.id} className={aspectClass(aspect)} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">{p.id}{p.title && <span className="font-normal text-muted-foreground"> · {p.title}</span>}</p>
                {item?.status === 'failed' && <p className="line-clamp-2 text-[11px] text-destructive">{item.error}</p>}
                {item?.queued && <p className="text-[11px] text-muted-foreground">{t('Waiting for P1, to match its look.')}</p>}
                {stale && <p className="text-[11px] text-amber-600 dark:text-amber-400">{t('The prompt changed since this was made.')}</p>}
                <div className="mt-1 flex flex-wrap gap-1">
                  {klingConnected && (
                    <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={item?.status === 'pending'} onClick={() => void generate(p)}>
                      {item ? <RefreshCw className="mr-1 h-3 w-3" /> : <Sparkles className="mr-1 h-3 w-3" />}
                      {item ? t('Redo') : t('Generate')}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    disabled={uploading === p.id}
                    onClick={() => { uploadFor.current = p.id; fileRef.current?.click(); }}
                    title={t('Upload a frame you made elsewhere (e.g. Nano Banana Pro)')}
                  >
                    {uploading === p.id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}
                    {t('Upload')}
                  </Button>
                  <CopyButton text={p.prompt} label={t('Prompt')} className="h-6 px-2 py-0 text-[11px]" />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export const ClipsBoard: React.FC<{
  project: AdProject;
  updateMedia: UpdateMedia;
  onDirection: (d: AdDirection) => void;
}> = ({ project, updateMedia, onDirection }) => {
  const t = useT();
  const { klingConnected } = useAdStudioConnections();
  const plans = planClips(latestPrompts(project.messages, 'animation', 'V'));
  const { frames, clips } = project.media;
  const { aspect, clipDuration, clipMode } = project.direction;

  if (plans.length === 0) return null;

  const frameUrl = (id?: string) => (id && frames[id]?.status === 'done' ? frames[id].url : undefined);
  const ready = (p: (typeof plans)[number]) => !!frameUrl(p.startFrame) && (!p.endFrame || !!frameUrl(p.endFrame) || !frames[p.endFrame]);

  const generate = async (p: (typeof plans)[number]) => {
    const image = frameUrl(p.startFrame);
    if (!image) return;
    updateMedia(setItem('clips', p.id, { status: 'pending', prompt: p.prompt, source: 'kling', at: now() }));
    try {
      const task = await generateVideo({
        prompt: p.prompt,
        image,
        imageTail: frameUrl(p.endFrame),
        duration: clipDuration,
        mode: clipMode,
        aspectRatio: aspect,
      });
      updateMedia(setItem('clips', p.id, { status: task.status === 'failed' ? 'failed' : task.url ? 'done' : 'pending', taskId: task.taskId, url: task.url, error: task.error, prompt: p.prompt, source: 'kling', at: now() }));
    } catch (err) {
      updateMedia(setItem('clips', p.id, { status: 'failed', error: errorText(err), prompt: p.prompt, source: 'kling', at: now() }));
      toast.error(errorText(err));
    }
  };

  const missing = plans.filter((p) => (!clips[p.id] || clips[p.id].status === 'failed') && ready(p));
  const done = plans.filter((p) => clips[p.id]?.status === 'done').length;

  return (
    <section className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-foreground">{t('Clips')} <span className="font-normal text-muted-foreground">· {done}/{plans.length}</span></h3>
        {klingConnected && missing.length > 0 && (
          <Button size="sm" className="h-7 text-xs" onClick={() => void Promise.all(missing.map(generate))}>
            <Sparkles className="mr-1 h-3 w-3" />
            {t('Generate {count} clips', { count: missing.length })}
          </Button>
        )}
      </div>
      {klingConnected ? (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="clip-duration" className="text-[11px]">{t('Clip length')}</Label>
            <Select value={clipDuration} onValueChange={(v) => onDirection({ ...project.direction, clipDuration: v as '5' | '10' })}>
              <SelectTrigger id="clip-duration" className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="5">{t('{seconds} seconds', { seconds: 5 })}</SelectItem>
                <SelectItem value="10">{t('{seconds} seconds', { seconds: 10 })}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="clip-mode" className="text-[11px]">{t('Quality')}</Label>
            <Select value={clipMode} onValueChange={(v) => onDirection({ ...project.direction, clipMode: v as 'std' | 'pro' })}>
              <SelectTrigger id="clip-mode" className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pro">{t('Pro · 1080p')}</SelectItem>
                <SelectItem value="std">{t('Standard · 720p')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : <ConnectHint />}
      <ul className="space-y-3">
        {plans.map((p) => {
          const item = clips[p.id];
          const canGenerate = ready(p);
          return (
            <li key={p.id} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                  {p.id} <span className="font-normal text-muted-foreground">· {p.startFrame}{p.endFrame ? ` → ${p.endFrame}` : ''}</span>
                </p>
                {klingConnected && (
                  <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={!canGenerate || item?.status === 'pending'} onClick={() => void generate(p)}>
                    {item ? <RefreshCw className="mr-1 h-3 w-3" /> : <Sparkles className="mr-1 h-3 w-3" />}
                    {item ? t('Redo') : t('Generate')}
                  </Button>
                )}
                <CopyButton text={p.prompt} label={t('Prompt')} className="h-6 px-2 py-0 text-[11px]" />
              </div>
              <div className="flex items-center gap-1.5">
                <Thumb item={frames[p.startFrame]} label={p.startFrame} className={aspectClass(aspect)} />
                {p.endFrame && <Thumb item={frames[p.endFrame]} label={p.endFrame} className={aspectClass(aspect)} />}
                {item && <Thumb item={item} video label={p.id} className={cn('ml-1', aspect === '9:16' ? 'h-28 w-16' : 'h-16 w-28')} />}
                {item?.status === 'done' && item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer noopener" className="text-muted-foreground hover:text-foreground" title={t('Open the clip')}>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              {!canGenerate && klingConnected && (
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <ImagePlus className="h-3 w-3" />
                  {t('Make or upload {frame} in Start frames first.', { frame: p.startFrame })}
                </p>
              )}
              {item?.status === 'failed' && <p className="line-clamp-2 text-[11px] text-destructive">{item.error}</p>}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">{t('Kling keeps generated files for a limited time: download the clips you keep.')}</p>
    </section>
  );
};
