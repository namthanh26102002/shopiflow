import { describe, expect, it } from 'vitest';
import { asMedia, codeBlocks, extractPrompts, latestPrompts, planClips } from './media';
import type { ChatEntry } from './playbook';

const FRAMES = `## Start frames

### P1 — Hook: the sulking dark spot
\`\`\`
High-end claymation style, a sulking dark spot, 9:16
\`\`\`

### **P2: Bottle reveal**
Some notes Claude added.
\`\`\`text
Amber dropper bottle on a clay shelf
\`\`\`

### Tips
\`\`\`
not a prompt
\`\`\`

#### P10 - Ending
~~~
End card
~~~
`;

describe('extractPrompts', () => {
  it('reads each P heading and its code block', () => {
    expect(extractPrompts(FRAMES, 'P')).toEqual([
      { id: 'P1', title: 'Hook: the sulking dark spot', prompt: 'High-end claymation style, a sulking dark spot, 9:16' },
      { id: 'P2', title: 'Bottle reveal', prompt: 'Amber dropper bottle on a clay shelf' },
      { id: 'P10', title: 'Ending', prompt: 'End card' },
    ]);
  });

  it('ignores blocks under other headings and other kinds', () => {
    expect(extractPrompts(FRAMES, 'V')).toEqual([]);
    expect(extractPrompts('### V1 (P1 → P2)\n```\nslow push in\n```', 'V')).toEqual([
      { id: 'V1', title: '(P1 → P2)', prompt: 'slow push in' },
    ]);
  });
});

describe('latestPrompts', () => {
  it('lets later replies in the stage replace earlier prompts', () => {
    const at = '2026-12-04T00:00:00Z';
    const messages: ChatEntry[] = [
      { role: 'assistant', stage: 'images', content: '### P1\n```\nold\n```\n### P2\n```\ntwo\n```', at },
      { role: 'assistant', stage: 'script', content: '### P1\n```\nwrong stage\n```', at },
      { role: 'assistant', stage: 'images', content: '### P1\n```\nnew\n```', at },
    ];
    expect(latestPrompts(messages, 'images', 'P').map((p) => `${p.id}:${p.prompt}`)).toEqual(['P1:new', 'P2:two']);
  });
});

describe('planClips', () => {
  it('pairs frames by default and follows named frames', () => {
    const plans = planClips([
      { id: 'V1', title: '', prompt: 'a' },
      { id: 'V2', title: '(P3 → P5)', prompt: 'b' },
      { id: 'V3', title: 'from P6 only', prompt: 'c' },
    ]);
    expect(plans.map((p) => [p.startFrame, p.endFrame])).toEqual([['P1', 'P2'], ['P3', 'P5'], ['P6', undefined]]);
  });
});

describe('codeBlocks / asMedia', () => {
  it('collects all code blocks', () => {
    expect(codeBlocks(FRAMES)).toHaveLength(4);
  });
  it('tolerates missing or malformed media', () => {
    expect(asMedia(null)).toEqual({ frames: {}, clips: {} });
    expect(asMedia({ frames: [], clips: { V1: { status: 'done', source: 'kling', at: 'x' } } }).clips.V1.status).toBe('done');
  });
});
