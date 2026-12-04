// The AI Animation Workflow, turned into the steps Ad Studio walks through.
// Wording sent to Claude is the workflow document's own (see
// supabase/functions/_shared/adStudioKnowledge.ts); UI labels are messages
// translated with t().
import { msg, type MessageKey } from '@/i18n';
import { MASTER_RESEARCH_PROMPT } from '../../../supabase/functions/_shared/adStudioKnowledge';

export type StageId = 'research' | 'direction' | 'script' | 'images' | 'animation' | 'audio' | 'production';
export type AnimationStyle = 'pixar' | 'claymation';
export type AnimationTool = 'Kling 3.0' | 'Google Veo 3.1' | 'Seedream 1.5' | 'Higgsfield';

export interface AdBrief {
  brand: string;
  website: string;
  product: string;
  productDetails: string;
  notes: string;
  voLanguage: string;
}

export interface AdDirection {
  /** Empty means "let Claude pick and tell me". */
  style: AnimationStyle | '';
  variant: string;
  angle: string;
  characters: string;
  customer: string;
  proofPoint: string;
  cta: string;
  lengthSeconds: number;
  aspect: '9:16' | '16:9';
  animationTool: AnimationTool;
  /** Kling clip settings, when clips are generated in the app. */
  clipDuration: '5' | '10';
  clipMode: 'std' | 'pro';
  /** Use P1 as the reference image for every other frame (the workflow's consistency tip). */
  frameReference: boolean;
  /** Options Claude suggested from the research, offered as one-click picks. */
  suggestions?: DirectionSuggestions;
}

export interface DirectionSuggestions {
  angles: string[];
  characters: string[];
  customers: string[];
  proofPoints: string[];
  ctas: string[];
  style: AnimationStyle;
  variant: string;
  why: string;
}

/** Fills every field the seller left empty with Claude's first suggestion. */
export const applySuggestions = (direction: AdDirection, s: DirectionSuggestions): AdDirection => {
  const variant = VARIANTS.find((v) => v.id === s.variant && v.style === s.style);
  const style = direction.style || s.style;
  return {
    ...direction,
    suggestions: s,
    style,
    variant: direction.variant || (variant && variant.style === style ? variant.id : ''),
    angle: direction.angle || s.angles[0] || '',
    characters: direction.characters || s.characters[0] || '',
    customer: direction.customer || s.customers[0] || '',
    proofPoint: direction.proofPoint || s.proofPoints[0] || '',
    cta: direction.cta || s.ctas[0] || '',
  };
};

export interface ChatEntry {
  role: 'user' | 'assistant';
  content: string;
  stage: StageId;
  at: string;
}

export const emptyBrief = (): AdBrief => ({
  brand: '', website: '', product: '', productDetails: '', notes: '', voLanguage: 'English',
});

export const emptyDirection = (): AdDirection => ({
  style: '', variant: '', angle: '', characters: '', customer: '', proofPoint: '', cta: '',
  lengthSeconds: 60, aspect: '9:16', animationTool: 'Kling 3.0',
  clipDuration: '10', clipMode: 'pro', frameReference: true,
});

// ---------------------------------------------------------------------------
// Styles and format variants (Animated Ads Style Guide)

export interface StyleInfo {
  id: AnimationStyle;
  name: MessageKey;
  feelsLike: MessageKey;
  tone: MessageKey;
  bestFor: MessageKey;
  speed: string;
  lipSync: MessageKey;
}

export const STYLES: StyleInfo[] = [
  {
    id: 'pixar',
    name: msg('Pixar'),
    feelsLike: msg('A Pixar movie trailer'),
    tone: msg('Warm, aspirational, playful, uplifting'),
    bestFor: msg('Health, wellness, family, subscriptions, transformations'),
    speed: '2–2.5x',
    lipSync: msg('Lip-sync only in the talking-character variant'),
  },
  {
    id: 'claymation',
    name: msg('Claymation'),
    feelsLike: msg('A handcrafted stop-motion short'),
    tone: msg('Tactile, intimate, trustworthy, artisan'),
    bestFor: msg('Skincare, supplements, food/bev, craft brands, anything that needs a trust signal'),
    speed: '1.5–2x',
    lipSync: msg('Never: voice-over only, mouths stay closed'),
  },
];

export interface VariantInfo {
  id: string;
  style: AnimationStyle;
  /** English name, as the style guide calls it: also what is sent to Claude. */
  name: string;
  label: MessageKey;
  description: MessageKey;
}

export const VARIANTS: VariantInfo[] = [
  { id: 'pixar-cast', style: 'pixar', name: 'Pixar Variant A — Talking-character cast', label: msg('Talking-character cast'), description: msg('Problem, symptom and product characters speak to camera. Best when the problem is invisible or has several symptoms.') },
  { id: 'pixar-narrator', style: 'pixar', name: 'Pixar Variant B — Narrator-led', label: msg('Narrator-led'), description: msg('One narrator carries the script; characters react silently. Best for explaining a mechanism step by step.') },
  { id: 'pixar-hybrid', style: 'pixar', name: 'Pixar Variant C — Hybrid (animation + live-action)', label: msg('Hybrid (animation + live-action)'), description: msg('Animation intercut with real footage of the product in use. Needs filmed footage.') },
  { id: 'pixar-follow', style: 'pixar', name: 'Pixar Variant D — Character-follow', label: msg('Character-follow'), description: msg('One silent person or animal goes through the problem and the transformation.') },
  { id: 'clay-spoken', style: 'claymation', name: 'Claymation Variant A — Spoken VO over silent characters', label: msg('Spoken voice-over'), description: msg('One intimate narrator, like a friend telling a secret. The safe default for most claymation ads.') },
  { id: 'clay-sung', style: 'claymation', name: 'Claymation Variant B — Sung / musical VO', label: msg('Sung / musical voice-over'), description: msg('The script is a custom song. Strong scroll-stop for playful brands with a short message.') },
  { id: 'clay-multi', style: 'claymation', name: 'Claymation Variant C — Multiple narrator layers', label: msg('Multiple narrators'), description: msg('An emotional voice for the setup, an authority voice for proof and CTA.') },
  { id: 'clay-follow', style: 'claymation', name: 'Claymation Variant D — Character-follow', label: msg('Character-follow'), description: msg('One silent clay character goes through the problem; great for body and mechanism stories.') },
];

export const isSungVariant = (direction: AdDirection) => direction.variant === 'clay-sung';

export const ANIMATION_TOOLS: AnimationTool[] = ['Kling 3.0', 'Google Veo 3.1', 'Seedream 1.5', 'Higgsfield'];

// ---------------------------------------------------------------------------
// Stages

export interface StageInfo {
  id: StageId;
  /** Workflow step numbers from the document. */
  steps: string;
  title: MessageKey;
  summary: MessageKey;
  /** Stages done outside Claude have no messages. */
  usesClaude: boolean;
}

const STAGE_INFO: Record<StageId, StageInfo> = {
  research: { id: 'research', steps: '3', title: msg('Research brief'), summary: msg('Claude researches the brand, reviews and customers'), usesClaude: true },
  direction: { id: 'direction', steps: '4', title: msg('Creative direction'), summary: msg('Angle, style, format variant and characters'), usesClaude: true },
  script: { id: 'script', steps: '5', title: msg('Script'), summary: msg('60-second script with 5 hooks: the most important step'), usesClaude: true },
  images: { id: 'images', steps: '6–7', title: msg('Start frames'), summary: msg('Nano Banana Pro prompts, P1, P2, P3…'), usesClaude: true },
  animation: { id: 'animation', steps: '8–9', title: msg('Animation'), summary: msg('Kling / Veo prompts for every clip'), usesClaude: true },
  audio: { id: 'audio', steps: '11', title: msg('Voice & music'), summary: msg('ElevenLabs voice and Suno music briefs'), usesClaude: true },
  production: { id: 'production', steps: '10', title: msg('Edit & export'), summary: msg('CapCut assembly, upscaling and captions'), usesClaude: false },
};

/** Sung-VO claymation makes the song before the frames: the song sets the pacing. */
export const stagesFor = (direction: AdDirection): StageInfo[] => {
  const order: StageId[] = isSungVariant(direction)
    ? ['research', 'direction', 'script', 'audio', 'images', 'animation', 'production']
    : ['research', 'direction', 'script', 'images', 'animation', 'audio', 'production'];
  return order.map((id) => STAGE_INFO[id]);
};

export const stageInfo = (id: StageId) => STAGE_INFO[id];

export const isStageId = (value: unknown): value is StageId =>
  typeof value === 'string' && value in STAGE_INFO;

// ---------------------------------------------------------------------------
// Messages sent to Claude

const orDefault = (value: string) => value.trim() || 'Not decided: default this and tell me what you chose.';

/** Step 3: the Master Research Prompt with this brand filled in. */
export const buildResearchPrompt = (brief: AdBrief): string => {
  const [intro] = MASTER_RESEARCH_PROMPT.replace(/^# Master Research Prompt\s*/, '').split('**Brand:**');
  const rest = MASTER_RESEARCH_PROMPT.slice(MASTER_RESEARCH_PROMPT.indexOf("Search the brand's website"));
  const product = [
    `**Product to feature:** ${brief.product.trim()}`,
    brief.productDetails.trim(),
  ].filter(Boolean).join('\n\n');
  const extra = [
    brief.notes.trim() && `**What I already know (use it, but verify against real sources):**\n\n${brief.notes.trim()}`,
    brief.voLanguage.trim() && brief.voLanguage.trim().toLowerCase() !== 'english'
      && `**Language:** the ad's voiceover will be in ${brief.voLanguage.trim()}. Pull customer language that works in ${brief.voLanguage.trim()} where you can, and note it.`,
  ].filter(Boolean).join('\n\n');

  return [
    intro.trim(),
    `**Brand:** ${brief.brand.trim()}`,
    `**Website:** ${brief.website.trim()}`,
    product,
    extra,
    rest.trim(),
  ].filter(Boolean).join('\n\n');
};

/** Step 4, word for word. */
export const CLARIFY_PROMPT =
  "This is solid. Let's work on the script next. What do you need to know before we come up with the script and scenes, then move to the start image nano banana prompts?";

/** Step 4 answers, from the direction form. */
export const buildDirectionMessage = (direction: AdDirection, brief: AdBrief): string => {
  const variant = VARIANTS.find((v) => v.id === direction.variant);
  const style = direction.style ? (direction.style === 'pixar' ? 'Pixar' : 'Claymation') : '';
  const lines = [
    "Here's my direction. For anything I haven't decided, default it and tell me what you chose so I can override it.",
    '',
    `- **Angle / story direction:** ${orDefault(direction.angle)}`,
    `- **Animation style:** ${orDefault(style)}`,
    `- **Format variant:** ${variant ? variant.name : orDefault('')}`,
    `- **Castable characters:** ${orDefault(direction.characters)}`,
    `- **Primary customer:** ${orDefault(direction.customer)}`,
    `- **Hero proof point:** ${orDefault(direction.proofPoint)}`,
    `- **CTA + offer:** ${orDefault(direction.cta)}`,
    `- **Length and format:** ${direction.lengthSeconds} seconds, ${direction.aspect} ${direction.aspect === '9:16' ? '(vertical, mobile)' : '(landscape)'}`,
    `- **Voiceover language:** ${brief.voLanguage.trim() || 'English'}`,
    '',
    "Confirm the full direction back to me in a short summary (including anything you defaulted). Don't write the script yet.",
  ];
  return lines.join('\n');
};

/** Step 5. */
export const buildScriptPrompt = (direction: AdDirection): string =>
  isSungVariant(direction)
    ? `Write the ${direction.lengthSeconds}-second script now as song lyrics (verses, chorus, bridge), with 5 hook variations at the top. Format it as two columns: lyrics on the left, visual scene description on the right. Keep it simple enough for a 5-year-old to understand.`
    : `Write the ${direction.lengthSeconds}-second direct response script now, using the five-part framework (hook → agitation → solution → proof → CTA). Put 5 hook variations at the top, then the script as two columns: voiceover text on the left, visual scene description on the right. Keep it simple enough for a 5-year-old to understand.`;

/** Step 6, word for word, plus the format. */
export const buildImagePrompt = (direction: AdDirection): string =>
  `Now turn this script into Nano Banana Pro prompts that I can put directly into the model to create my start frames for each scene. Each scene will be 8-10 seconds for reference. The ad is ${direction.aspect}.` +
  (isSungVariant(direction) ? ' Map the frames to the song\'s beat structure from the song you wrote.' : '');

/** Step 8. */
export const buildAnimationPrompt = (direction: AdDirection): string =>
  `Now write me the animation prompts. I'm animating my start frames in ${direction.animationTool}, image to video, ${direction.aspect}, 8-10 seconds per clip, one prompt per image pair (V1 = P1 → P2, V2 = P2 → P3, and so on).`;

/** Step 11 (Step 5 for sung VO). */
export const buildAudioPrompt = (direction: AdDirection): string =>
  isSungVariant(direction)
    ? 'Generate the Suno song first: a full song prompt covering genre, vocalist, instrumentation and emotional arc, with the lyrics from the script formatted into verses and chorus. Then list the song\'s beat structure (where each verse, chorus and key emphasis falls) so I can map the frames to it. Mention whether Lyric 3 Pro would suit this song better.'
    : "I'm ready for the soundtrack and voiceover. Give me the ElevenLabs voiceover direction for this variant and the Suno music brief.";

/** What a step's main button sends; null where the seller must fill something in first. */
export const stagePrompt = (stage: StageId, direction: AdDirection): string | null => {
  switch (stage) {
    case 'script': return buildScriptPrompt(direction);
    case 'images': return buildImagePrompt(direction);
    case 'animation': return buildAnimationPrompt(direction);
    case 'audio': return buildAudioPrompt(direction);
    default: return null;
  }
};

/**
 * Steps that can run on their own once the one before is done. Research and
 * the script are the workflow's review points ("do not move on until you love
 * it"), so they always wait for the seller.
 */
export const AUTO_CONTINUE_FROM: StageId[] = ['direction', 'images', 'animation'];

/** One-click follow-ups for each step, in the workflow's own terms. */
export const QUICK_CHANGES: Partial<Record<StageId, { label: MessageKey; prompt: string }[]>> = {
  research: [
    { label: msg('Dig deeper into reviews'), prompt: 'Dig deeper into customer reviews (Amazon, Trustpilot, Reddit, TikTok comments). Add 10 more verbatim quotes, grouped by pain point, and update the brief.' },
    { label: msg('Find competitor angles'), prompt: 'Look at 3–5 direct competitors and the angles their ads use. Which angles are crowded, and which are open for this brand?' },
    { label: msg('Shorter brief'), prompt: 'Condense the research brief to the 10 most useful findings for writing the ad.' },
  ],
  script: [
    { label: msg('Simpler words'), prompt: 'Rewrite the voiceover so a 5-year-old could understand every line. Keep the structure and the visuals.' },
    { label: msg('5 new hooks'), prompt: 'Give me 5 new hook variations: declarative statements, not questions, with specific numbers where possible.' },
    { label: msg('Punchier'), prompt: 'Make the script punchier: cut every line that does not earn its place, and tighten the agitation.' },
    { label: msg('Try another angle'), prompt: 'Write an alternative version of the script with a different angle from the research. Keep the same style and variant.' },
    { label: msg('Make a 30-second cut'), prompt: 'Make a 30-second cut of this script: keep the strongest hook, one agitation beat, the product, one proof point and the CTA.' },
  ],
  images: [
    { label: msg('Make characters consistent'), prompt: 'Rewrite the frame prompts so every recurring character and set is described identically in each prompt (same colours, materials, proportions), and say which frames should use P1 as a reference image.' },
    { label: msg('Simpler scenes'), prompt: 'Simplify the frame prompts: one clear subject per frame, fewer props, plain backgrounds. Keep the numbering.' },
    { label: msg('Add a product hero frame'), prompt: 'Add a product hero frame prompt (the product alone in the chosen style, for placing into scenes and the end card) as the next P number.' },
  ],
  animation: [
    { label: msg('Simpler motion'), prompt: 'Simplify every animation prompt: one main motion per clip, no background motion, gentle camera. Keep the numbering.' },
    { label: msg('Add camera moves'), prompt: 'Add a specific camera move to each animation prompt (slow push-in, orbit, tilt) that suits the beat of the script.' },
    { label: msg('Fix a clip'), prompt: 'One of the clips animated badly. Give me a simpler alternative prompt for each clip, marked as a fallback.' },
  ],
  audio: [
    { label: msg('Another voice'), prompt: 'Suggest a different ElevenLabs voice direction (age, accent, energy, pacing) and explain when it would beat the first one.' },
    { label: msg('Another music style'), prompt: 'Give me an alternative Suno music brief in a different genre that still fits the brand and the pacing.' },
  ],
};

// ---------------------------------------------------------------------------
// Tips shown beside each stage (the workflow's own advice)

export const STAGE_TIPS: Record<StageId, MessageKey[]> = {
  research: [
    msg('Claude searches the brand site, reviews (Amazon, Trustpilot, Reddit) and social posts, then writes a 1–2 page brief.'),
    msg('Read it critically: fix anything wrong before moving on. Customer language beats brand language.'),
  ],
  direction: [
    msg('Ask Claude what it needs, then answer. Anything you leave blank is defaulted, and Claude tells you what it picked.'),
    msg('Pick the format variant for the brand, not by habit. Feed in other scripts you like as inspiration.'),
  ],
  script: [
    msg('Good script + visual direction = easy to make a good ad with AI. Do not move on until you love it.'),
    msg('Hooks should be statements, not questions, with specific numbers where possible.'),
  ],
  images: [
    msg('Generate P1 first to lock the palette, lighting and character look; then use it as a reference image for every later frame with the same character or set.'),
    msg('Run in Nano Banana 2 / Nano Banana Pro (e.g. in Higgsfield): 2K, 9:16 for mobile, up to 4 variations.'),
    msg('Want a specific look? Add a reference image from Pinterest or another ad to the prompt.'),
    msg('Generate ALL frames before any video. Name them P1, P2, P3… in one folder.'),
  ],
  animation: [
    msg('P1 = start frame and P2 = end frame make Video 1; P2 → P3 makes Video 2, and so on.'),
    msg('Generate all clips at once, 8–10 seconds each, 1080p. Re-run a clip until you are happy with it.'),
    msg('If a clip animates badly, simplify: drop the background motion or shorten the line.'),
  ],
  audio: [
    msg('Voice with ElevenLabs, music with Suno (or Lyric 3 Pro for longer songs with intro, verses and choruses).'),
    msg('Layer one continuous voiceover or song over the whole edit; mute the clips\' own audio.'),
  ],
  production: [],
};

// ---------------------------------------------------------------------------
// Production checklist (Steps 7, 9, 10 and the General Production Notes)

export interface ChecklistItem {
  id: string;
  group: MessageKey;
  label: MessageKey;
  vars?: Record<string, string>;
}

export const productionChecklist = (direction: AdDirection): ChecklistItem[] => {
  const clay = direction.style === 'claymation';
  const speed = clay ? (isSungVariant(direction) ? '1.3–1.7x' : '1.5–2x') : direction.style === 'pixar' ? '2–2.5x' : 'Pixar 2–2.5x / Claymation 1.5–2x';
  return [
    { id: 'img-p1', group: msg('Start frames'), label: msg('Generate P1 and lock the visual world (palette, lighting, character look)') },
    { id: 'img-all', group: msg('Start frames'), label: msg('Generate every frame with P1 as the reference image; name them P1, P2, P3…') },
    { id: 'img-product', group: msg('Start frames'), label: msg('Generate the product separately in the chosen style, then place it into scenes') },
    { id: 'vid-all', group: msg('Clips'), label: msg('Generate all clips at once: P1 → P2 = V1, P2 → P3 = V2…') },
    { id: 'vid-format', group: msg('Clips'), label: msg('{aspect}, ~8 seconds per clip, 1080p'), vars: { aspect: direction.aspect } },
    { id: 'cut-import', group: msg('CapCut'), label: msg('Import V1, V2, V3… in order') },
    { id: 'cut-speed', group: msg('CapCut'), label: msg('Speed map every clip to {speed}'), vars: { speed } },
    { id: 'cut-transitions', group: msg('CapCut'), label: msg('Mix transitions of 0.5–0.7 s between clips (hard cuts are fine for fast list beats)') },
    { id: 'cut-trim', group: msg('CapCut'), label: msg('Trim dead space where animation stops moving: no stagnant frames') },
    { id: 'cut-audio', group: msg('CapCut'), label: msg('Layer one continuous voiceover or song; mute generated audio') },
    { id: 'cut-export', group: msg('CapCut'), label: msg('Export at 1080p, 30 fps') },
    { id: 'up-4k', group: msg('Upscale'), label: msg('2x upscale to 4K 60 fps (Topaz or Kling built-in), grain amount 2, size 1') },
    { id: 'up-export', group: msg('Upscale'), label: msg('Re-import into CapCut and export 4K 60 fps (target 250–300 MB)') },
    { id: 'cap-add', group: msg('Captions'), label: msg('Add captions in the Captions app, "Mini" or a similar clean style') },
    { id: 'cap-end', group: msg('Captions'), label: msg('Keep the final end frame free of text for the product shot + CTA') },
  ];
};
