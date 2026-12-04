import { describe, expect, it } from 'vitest';
import {
  CLARIFY_PROMPT,
  buildDirectionMessage,
  buildImagePrompt,
  buildResearchPrompt,
  emptyBrief,
  emptyDirection,
  productionChecklist,
  stagesFor,
} from './playbook';

const brief = {
  ...emptyBrief(),
  brand: 'Glowly',
  website: 'https://glowly.example',
  product: 'Vitamin C serum',
  productDetails: 'Brightens dark spots in 4 weeks.',
};

describe('buildResearchPrompt', () => {
  const prompt = buildResearchPrompt(brief);

  it('fills in this brand instead of the example brand', () => {
    expect(prompt).toContain('**Brand:** Glowly');
    expect(prompt).toContain('**Website:** https://glowly.example');
    expect(prompt).toContain('**Product to feature:** Vitamin C serum');
    expect(prompt).toContain('Brightens dark spots in 4 weeks.');
    expect(prompt).not.toMatch(/Peptonix|Hair Regrowth/i);
  });

  it('keeps every section of the Master Research Prompt', () => {
    expect(prompt.startsWith('I need you to research this brand')).toBe(true);
    for (const section of ['THE PRODUCT', 'CASTABLE CHARACTERS', 'THE CUSTOMER', 'THE LANGUAGE', 'THE PROOF', 'VISUALISABLE MOMENTS', 'WHAT NOT TO SAY']) {
      expect(prompt).toContain(section);
    }
  });

  it('mentions a non-English voiceover only when there is one', () => {
    expect(prompt).not.toContain('**Language:**');
    expect(buildResearchPrompt({ ...brief, voLanguage: 'Vietnamese' })).toContain('voiceover will be in Vietnamese');
  });
});

describe('direction and later steps', () => {
  it('asks Claude to default anything left blank', () => {
    const text = buildDirectionMessage(emptyDirection(), brief);
    expect(text).toContain('**Animation style:** Not decided: default this');
    expect(text).toContain('60 seconds, 9:16');
  });

  it('names the chosen variant as the style guide does', () => {
    const text = buildDirectionMessage({ ...emptyDirection(), style: 'claymation', variant: 'clay-spoken' }, brief);
    expect(text).toContain('Claymation Variant A — Spoken VO over silent characters');
  });

  it('uses the workflow wording for steps 4 and 6', () => {
    expect(CLARIFY_PROMPT).toMatch(/^This is solid\. Let's work on the script next\./);
    expect(buildImagePrompt(emptyDirection())).toMatch(/^Now turn this script into Nano Banana Pro prompts/);
  });

  it('makes the song before the frames for sung voice-over', () => {
    expect(stagesFor(emptyDirection()).map((s) => s.id)).toEqual(
      ['research', 'direction', 'script', 'images', 'animation', 'audio', 'production'],
    );
    expect(stagesFor({ ...emptyDirection(), style: 'claymation', variant: 'clay-sung' }).map((s) => s.id)).toEqual(
      ['research', 'direction', 'script', 'audio', 'images', 'animation', 'production'],
    );
  });

  it('speed maps by style', () => {
    const speed = (d: Parameters<typeof productionChecklist>[0]) =>
      productionChecklist(d).find((i) => i.id === 'cut-speed')?.vars?.speed;
    expect(speed({ ...emptyDirection(), style: 'pixar' })).toBe('2–2.5x');
    expect(speed({ ...emptyDirection(), style: 'claymation' })).toBe('1.5–2x');
    expect(speed({ ...emptyDirection(), style: 'claymation', variant: 'clay-sung' })).toBe('1.3–1.7x');
  });
});
