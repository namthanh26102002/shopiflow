// Ad Studio projects: one animated ad each, with its brief, creative
// direction, conversation with Claude and production checklist.
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { tr } from '@/i18n';
import {
  emptyBrief,
  emptyDirection,
  isStageId,
  type AdBrief,
  type AdDirection,
  type ChatEntry,
  type StageId,
} from '@/lib/adStudio/playbook';
import { asMedia, type AdMedia } from '@/lib/adStudio/media';

export interface AdProjectSummary {
  id: string;
  title: string;
  stage: StageId;
  updated_at: string;
}

export interface AdProject extends AdProjectSummary {
  brief: AdBrief;
  direction: AdDirection;
  messages: ChatEntry[];
  checklist: Record<string, boolean>;
  /** Frames and clips generated with Kling, or uploaded. */
  media: AdMedia;
}

const asObject = (value: Json | null | undefined): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const toProject = (row: {
  id: string; title: string; stage: string; updated_at: string;
  brief: Json; direction: Json; messages: Json; checklist: Json; media?: Json;
}): AdProject => ({
  id: row.id,
  title: row.title,
  stage: isStageId(row.stage) ? row.stage : 'research',
  updated_at: row.updated_at,
  brief: { ...emptyBrief(), ...asObject(row.brief) } as AdBrief,
  direction: { ...emptyDirection(), ...asObject(row.direction) } as AdDirection,
  messages: Array.isArray(row.messages) ? (row.messages as unknown as ChatEntry[]) : [],
  checklist: asObject(row.checklist) as Record<string, boolean>,
  media: asMedia(row.media),
});

export const useAdProjects = () => {
  const { user } = useAuth();
  const [projects, setProjects] = useState<AdProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('ad_projects')
      .select('id, title, stage, updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });
    if (error) {
      console.error('Error loading ad projects:', error);
      toast.error(tr('Failed to load your projects'));
    } else {
      setProjects((data ?? []).map((p) => ({ ...p, stage: isStageId(p.stage) ? p.stage : 'research' })));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const createProject = async (): Promise<string | null> => {
    if (!user) return null;
    setBusy(true);
    const { data, error } = await supabase
      .from('ad_projects')
      .insert({
        user_id: user.id,
        title: tr('Untitled ad'),
        stage: 'research',
        brief: emptyBrief() as unknown as Json,
        direction: emptyDirection() as unknown as Json,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error) {
      console.error('Error creating ad project:', error);
      toast.error(tr('Could not create the ad'));
      return null;
    }
    return data.id;
  };

  const deleteProject = async (id: string) => {
    const { error } = await supabase.from('ad_projects').delete().eq('id', id);
    if (error) {
      console.error('Error deleting ad project:', error);
      toast.error(tr('Could not delete the ad'));
      return;
    }
    setProjects((prev) => prev.filter((p) => p.id !== id));
  };

  return { projects, loading, busy, createProject, deleteProject };
};

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

type Patch = Partial<Pick<AdProject, 'title' | 'stage' | 'brief' | 'direction' | 'messages' | 'checklist' | 'media'>>;

/** One project, with local edits saved shortly after they stop. */
export const useAdProject = (id: string | undefined) => {
  const [project, setProject] = useState<AdProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const pending = useRef<Patch>({});
  // The latest project, for changes computed from it (several Kling tasks can
  // finish between renders).
  const latest = useRef<AdProject | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    supabase
      .from('ad_projects')
      .select('id, title, stage, updated_at, brief, direction, messages, checklist, media')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.error('Error loading ad project:', error);
        if (!data) setNotFound(true);
        else {
          latest.current = toProject(data);
          setProject(latest.current);
        }
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [id]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!id || Object.keys(pending.current).length === 0) return;
    const patch = pending.current;
    pending.current = {};
    setSaveState('saving');
    const { error } = await supabase
      .from('ad_projects')
      .update(patch as unknown as Record<string, Json>)
      .eq('id', id);
    if (error) {
      console.error('Error saving ad project:', error);
      // Keep the unsaved fields so the next save retries them.
      pending.current = { ...patch, ...pending.current };
      setSaveState('error');
    } else {
      setSaveState('saved');
    }
  }, [id]);

  /** Applies a change now and saves it; `immediate` skips the short delay. */
  const update = useCallback((patch: Patch, immediate = false) => {
    if (latest.current) latest.current = { ...latest.current, ...patch };
    setProject((prev) => (prev ? { ...prev, ...patch } : prev));
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    if (immediate) void flush();
    else timer.current = setTimeout(() => void flush(), 800);
  }, [flush]);

  /** Changes the frames and clips from their latest state. */
  const updateMedia = useCallback((change: (media: AdProject['media']) => AdProject['media'], immediate = true) => {
    if (!latest.current) return;
    update({ media: change(latest.current.media) }, immediate);
  }, [update]);

  /** The project as of the latest change, even before React re-renders. */
  const current = useCallback(() => latest.current, []);

  // Save what is left when leaving the page.
  useEffect(() => () => { void flush(); }, [flush]);

  return { project, loading, notFound, saveState, update, updateMedia, current, flush };
};
