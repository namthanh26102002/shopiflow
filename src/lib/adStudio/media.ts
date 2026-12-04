// Frames (P1, P2…) and clips (V1, V2…) made from the prompts Claude writes.
//
// Claude is told (ad-studio APP_NOTES) to put each prompt in its own code block
// under a heading such as "### P1 — Hook: …" or "### V1 (P1 → P2)", so the
// prompts can be read straight out of its replies.
import type { Json } from '@/integrations/supabase/types';
import type { ChatEntry, StageId } from './playbook';

export interface PromptItem {
  /** "P1", "V2"… */
  id: string;
  /** The heading after the id, e.g. "Hook: grumpy nose in the sink". */
  title: string;
  prompt: string;
}

export interface ClipPlan extends PromptItem {
  startFrame: string;
  endFrame?: string;
}

export type MediaStatus = 'pending' | 'done' | 'failed';

export interface MediaItem {
  status: MediaStatus;
  url?: string;
  taskId?: string;
  error?: string;
  /** The prompt it was made from, to spot when the prompt has changed since. */
  prompt?: string;
  source: 'kling' | 'upload';
  at: string;
  /** Waiting for P1, to use it as the reference image; starts once P1 is done. */
  queued?: boolean;
}

export interface AdMedia {
  frames: Record<string, MediaItem>;
  clips: Record<string, MediaItem>;
}

export const emptyMedia = (): AdMedia => ({ frames: {}, clips: {} });

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const asMedia = (value: Json | null | undefined): AdMedia => {
  const raw = isRecord(value) ? value : {};
  return {
    frames: isRecord(raw.frames) ? (raw.frames as unknown as AdMedia['frames']) : {},
    clips: isRecord(raw.clips) ? (raw.clips as unknown as AdMedia['clips']) : {},
  };
};

const HEADING = /^#{1,6}\s*(?:\*\*)?\s*(P|V)\s?(\d{1,2})\b\s*(?:\*\*)?\s*[—–:\-.]?\s*(.*?)\s*(?:\*\*)?\s*$/i;
const FENCE = /^\s*(```|~~~)/;

/** Every "P1"/"V1"-headed prompt in one reply, in order. */
export const extractPrompts = (markdown: string, kind: 'P' | 'V'): PromptItem[] => {
  const lines = markdown.split('\n');
  const found: PromptItem[] = [];
  let current: { id: string; title: string } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const heading = lines[i].match(HEADING);
    if (heading) {
      current = heading[1].toUpperCase() === kind ? { id: `${kind}${Number(heading[2])}`, title: heading[3].replace(/\*\*/g, '').trim() } : null;
      continue;
    }
    if (/^#{1,6}\s/.test(lines[i])) {
      current = null;
      continue;
    }
    const fence = lines[i].match(FENCE);
    if (fence && current) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].trimStart().startsWith(fence[1]); i++) body.push(lines[i]);
      const prompt = body.join('\n').trim();
      if (prompt) found.push({ ...current, prompt });
      current = null; // one prompt per heading
    }
  }
  return found;
};

const order = (id: string) => Number(id.slice(1));

/** The latest prompt for each id across a stage's replies (later replies win). */
export const latestPrompts = (messages: ChatEntry[], stage: StageId, kind: 'P' | 'V'): PromptItem[] => {
  const byId = new Map<string, PromptItem>();
  for (const m of messages) {
    if (m.role !== 'assistant' || m.stage !== stage) continue;
    for (const item of extractPrompts(m.content, kind)) byId.set(item.id, item);
  }
  return [...byId.values()].sort((a, b) => order(a.id) - order(b.id));
};

/** V1 = P1 → P2 unless the heading names its frames, e.g. "V3 (P3 → P5)". */
export const planClips = (clips: PromptItem[]): ClipPlan[] =>
  clips.map((clip) => {
    const named = clip.title.match(/P\s?(\d+)\s*(?:→|->|to|=>)\s*P\s?(\d+)/i) ?? clip.title.match(/P\s?(\d+)/i);
    const n = order(clip.id);
    const start = named ? Number(named[1]) : n;
    const end = named?.[2] ? Number(named[2]) : named ? undefined : n + 1;
    return { ...clip, startFrame: `P${start}`, endFrame: end ? `P${end}` : undefined };
  });

/** Every fenced code block in a reply: the prompts to copy, in order. */
export const codeBlocks = (markdown: string): string[] => {
  const blocks: string[] = [];
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].match(FENCE);
    if (!fence) continue;
    const body: string[] = [];
    for (i++; i < lines.length && !lines[i].trimStart().startsWith(fence[1]); i++) body.push(lines[i]);
    if (body.join('').trim()) blocks.push(body.join('\n').trim());
  }
  return blocks;
};
