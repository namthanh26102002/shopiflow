// The card beside the conversation: what this step is, the workflow's advice
// for it, the inputs it needs and the button that sends the workflow's prompt.
import React, { useState } from 'react';
import { ArrowRight, ChevronDown, Copy, Lightbulb, Loader2, Send, Sparkles, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useT, type MessageKey } from '@/i18n';
import { cn } from '@/lib/utils';
import {
  ANIMATION_TOOLS,
  AUTO_CONTINUE_FROM,
  CLARIFY_PROMPT,
  QUICK_CHANGES,
  STAGE_TIPS,
  STYLES,
  VARIANTS,
  buildAnimationPrompt,
  buildAudioPrompt,
  buildDirectionMessage,
  buildImagePrompt,
  buildResearchPrompt,
  buildScriptPrompt,
  isSungVariant,
  stagePrompt,
  productionChecklist,
  stageInfo,
  type AdBrief,
  type AdDirection,
  type AnimationTool,
  type StageId,
  type StageInfo,
} from '@/lib/adStudio/playbook';
import type { AdProject } from '@/hooks/useAdProjects';
import { codeBlocks, type AdMedia } from '@/lib/adStudio/media';
import { ClipsBoard, FramesBoard } from './MediaBoards';

interface StagePanelProps {
  project: AdProject;
  stage: StageId;
  nextStage?: StageInfo;
  busy: boolean;
  /** Whether Claude has already answered in this stage. */
  answered: boolean;
  onBrief: (brief: AdBrief) => void;
  onDirection: (direction: AdDirection) => void;
  onChecklist: (checklist: Record<string, boolean>) => void;
  onSend: (content: string) => void;
  /** Opens a step; `run` sends that step's prompt straight away. */
  onGoTo: (stage: StageId, run?: string) => void;
  onSuggest: () => void;
  suggesting: boolean;
  updateMedia: (change: (media: AdMedia) => AdMedia) => void;
  autoContinue: boolean;
  onAutoContinue: (on: boolean) => void;
}

const LANGUAGES = ['English', 'Vietnamese', 'Spanish', 'Portuguese', 'French', 'German', 'Italian', 'Indonesian', 'Thai', 'Japanese', 'Korean', 'Chinese', 'Arabic', 'Hindi'];
const OTHER = '__other__';

/** One-click options under a field: Claude's suggestions from the research. */
const Picks: React.FC<{ options?: string[]; value: string; onPick: (v: string) => void }> = ({ options, value, onPick }) => {
  if (!options?.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onPick(o)}
          title={o}
          className={cn(
            'max-w-full truncate rounded-full border px-2 py-0.5 text-left text-[11px] transition-colors',
            value === o ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
};

const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div className="space-y-1">
    <Label htmlFor={id} className="text-xs">{label}</Label>
    {children}
    {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
  </div>
);

/** The exact text a button sends, for sellers who want to see it. */
const PromptPreview: React.FC<{ text: string }> = ({ text }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="text-xs">
      <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
        <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} />
        {t('See what will be sent')}
      </button>
      {open && (
        <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-secondary/40 p-2 font-mono text-[11px] text-muted-foreground">
          {text}
        </pre>
      )}
    </div>
  );
};

const ActionButton: React.FC<{ label: string; disabled?: boolean; onClick: () => void }> = ({ label, disabled, onClick }) => (
  <Button className="w-full" onClick={onClick} disabled={disabled}>
    <Sparkles className="mr-1.5 h-4 w-4" />
    {label}
  </Button>
);

const BriefForm: React.FC<{ brief: AdBrief; onChange: (b: AdBrief) => void }> = ({ brief, onChange }) => {
  const t = useT();
  const set = (key: keyof AdBrief) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...brief, [key]: e.target.value });
  return (
    <div className="space-y-3">
      <Field id="brief-brand" label={t('Brand *')}>
        <Input id="brief-brand" value={brief.brand} onChange={set('brand')} placeholder="Peptonix" />
      </Field>
      <Field id="brief-website" label={t('Website *')}>
        <Input
          id="brief-website"
          value={brief.website}
          onChange={set('website')}
          onBlur={() => {
            const w = brief.website.trim();
            if (w && !/^https?:\/\//i.test(w)) onChange({ ...brief, website: `https://${w}` });
          }}
          placeholder="https://peptonix.com"
        />
      </Field>
      <Field id="brief-product" label={t('Product to feature *')}>
        <Input id="brief-product" value={brief.product} onChange={set('product')} placeholder={t('e.g. Hair regrowth serum')} />
      </Field>
      <Field id="brief-details" label={t('Product description (optional)')} hint={t('Claude reads the website itself. Paste copy only for what is not on it.')}>
        <Textarea id="brief-details" rows={5} value={brief.productDetails} onChange={set('productDetails')} />
      </Field>
      <Field id="brief-notes" label={t('Anything else Claude should know')} hint={t('Review quotes, competitors, past winning ads, offers.')}>
        <Textarea id="brief-notes" rows={3} value={brief.notes} onChange={set('notes')} />
      </Field>
      <Field id="brief-language" label={t('Voiceover language')} hint={t('Image and animation prompts are always written in English.')}>
        <Select
          value={LANGUAGES.includes(brief.voLanguage) ? brief.voLanguage : OTHER}
          onValueChange={(v) => onChange({ ...brief, voLanguage: v === OTHER ? '' : v })}
        >
          <SelectTrigger id="brief-language"><SelectValue /></SelectTrigger>
          <SelectContent>
            {LANGUAGES.map((l) => <SelectItem key={l} value={l}>{t(l as MessageKey)}</SelectItem>)}
            <SelectItem value={OTHER}>{t('Other…')}</SelectItem>
          </SelectContent>
        </Select>
        {!LANGUAGES.includes(brief.voLanguage) && (
          <Input value={brief.voLanguage} onChange={set('voLanguage')} placeholder={t('e.g. Tagalog')} aria-label={t('Voiceover language')} />
        )}
      </Field>
    </div>
  );
};

const DirectionForm: React.FC<{ direction: AdDirection; onChange: (d: AdDirection) => void }> = ({ direction, onChange }) => {
  const t = useT();
  const set = <K extends keyof AdDirection>(key: K, value: AdDirection[K]) => onChange({ ...direction, [key]: value });
  const text = (key: 'angle' | 'characters' | 'customer' | 'proofPoint' | 'cta') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value);
  const variants = VARIANTS.filter((v) => !direction.style || v.style === direction.style);
  const s = direction.suggestions;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label className="text-xs">{t('Animation style')}</Label>
        <div className="grid grid-cols-3 gap-2" role="radiogroup">
          {[{ id: '' as const, name: t('Let Claude pick') }, ...STYLES.map((s) => ({ id: s.id, name: t(s.name) }))].map((option) => (
            <button
              key={option.id || 'auto'}
              type="button"
              role="radio"
              aria-checked={direction.style === option.id}
              onClick={() => onChange({
                ...direction,
                style: option.id,
                variant: VARIANTS.find((v) => v.id === direction.variant)?.style === option.id ? direction.variant : '',
              })}
              className={cn(
                'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                direction.style === option.id ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              {option.name}
            </button>
          ))}
        </div>
        {direction.style && (() => {
          const info = STYLES.find((x) => x.id === direction.style)!;
          return (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 rounded-md bg-secondary/40 p-2 text-[11px]">
              <dt className="text-muted-foreground">{t('Feels like')}</dt><dd>{t(info.feelsLike)}</dd>
              <dt className="text-muted-foreground">{t('Tone')}</dt><dd>{t(info.tone)}</dd>
              <dt className="text-muted-foreground">{t('Best for')}</dt><dd>{t(info.bestFor)}</dd>
              <dt className="text-muted-foreground">{t('Speed map')}</dt><dd>{info.speed}</dd>
              <dt className="text-muted-foreground">{t('Lip-sync')}</dt><dd>{t(info.lipSync)}</dd>
            </dl>
          );
        })()}
        {s?.why && <p className="text-[11px] text-muted-foreground"><Sparkles className="mr-1 inline h-3 w-3 text-primary" />{s.why}</p>}
      </div>

      <div className="space-y-1">
        <Label className="text-xs">{t('Format variant')}</Label>
        <div className="space-y-1.5" role="radiogroup">
          {[{ id: '', label: t('Let Claude pick'), description: t('Claude suggests the variant that fits the brand.') as string, style: '' }, ...variants.map((v) => ({
            id: v.id, label: t(v.label), description: t(v.description) as string, style: v.style,
          }))].map((v) => (
            <button
              key={v.id || 'auto'}
              type="button"
              role="radio"
              aria-checked={direction.variant === v.id}
              onClick={() => onChange({ ...direction, variant: v.id, style: (v.style || direction.style) as AdDirection['style'] })}
              className={cn(
                'block w-full rounded-md border px-2.5 py-1.5 text-left transition-colors',
                direction.variant === v.id ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40',
              )}
            >
              <span className="block text-xs font-medium text-foreground">
                {v.label}
                {!direction.style && v.style && <span className="ml-1 font-normal text-muted-foreground">· {v.style === 'pixar' ? 'Pixar' : 'Claymation'}</span>}
              </span>
              <span className="block text-[11px] text-muted-foreground">{v.description}</span>
            </button>
          ))}
        </div>
      </div>

      <Field id="dir-angle" label={t('Angle / story direction')} hint={t('Which pain or desire to lead with.')}>
        <Textarea id="dir-angle" rows={2} value={direction.angle} onChange={text('angle')} />
        <Picks options={s?.angles} value={direction.angle} onPick={(v) => set('angle', v)} />
      </Field>
      <Field id="dir-characters" label={t('Talking characters')} hint={t('Ingredients, body parts, the product itself, competing products…')}>
        <Textarea id="dir-characters" rows={2} value={direction.characters} onChange={text('characters')} />
        <Picks options={s?.characters} value={direction.characters} onPick={(v) => set('characters', v)} />
      </Field>
      <Field id="dir-customer" label={t('Primary customer')} hint={t('One specific person, not a demographic.')}>
        <Input id="dir-customer" value={direction.customer} onChange={text('customer')} />
        <Picks options={s?.customers} value={direction.customer} onPick={(v) => set('customer', v)} />
      </Field>
      <Field id="dir-proof" label={t('Hero proof point')}>
        <Input id="dir-proof" value={direction.proofPoint} onChange={text('proofPoint')} />
        <Picks options={s?.proofPoints} value={direction.proofPoint} onPick={(v) => set('proofPoint', v)} />
      </Field>
      <Field id="dir-cta" label={t('CTA + offer')}>
        <Input id="dir-cta" value={direction.cta} onChange={text('cta')} placeholder={t('e.g. 20% off today, link below')} />
        <Picks options={s?.ctas} value={direction.cta} onPick={(v) => set('cta', v)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field id="dir-length" label={t('Length')}>
          <Select value={String(direction.lengthSeconds)} onValueChange={(v) => set('lengthSeconds', Number(v))}>
            <SelectTrigger id="dir-length"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[30, 45, 60, 90].map((s) => <SelectItem key={s} value={String(s)}>{t('{seconds} seconds', { seconds: s })}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field id="dir-aspect" label={t('Format')}>
          <Select value={direction.aspect} onValueChange={(v) => set('aspect', v as AdDirection['aspect'])}>
            <SelectTrigger id="dir-aspect"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="9:16">{t('9:16 vertical (mobile)')}</SelectItem>
              <SelectItem value="16:9">{t('16:9 landscape')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
    </div>
  );
};

const Checklist: React.FC<{ project: AdProject; onChange: (c: Record<string, boolean>) => void }> = ({ project, onChange }) => {
  const t = useT();
  const items = productionChecklist(project.direction);
  const done = items.filter((i) => project.checklist[i.id]).length;
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <div className="space-y-4">
      <div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{t('{done} of {total} done', { done, total: items.length })}</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
          <div className="h-full bg-primary transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      </div>
      {groups.map((group) => (
        <div key={group} className="space-y-2">
          <p className="text-xs font-semibold text-foreground">{t(group)}</p>
          {items.filter((i) => i.group === group).map((item) => (
            <label key={item.id} className="flex cursor-pointer items-start gap-2 text-xs text-muted-foreground">
              <Checkbox
                className="mt-0.5"
                checked={!!project.checklist[item.id]}
                onCheckedChange={(checked) => onChange({ ...project.checklist, [item.id]: checked === true })}
              />
              <span className={cn(project.checklist[item.id] && 'line-through opacity-60')}>{t(item.label, item.vars)}</span>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
};

/** The step's one-click follow-ups, in a dropdown. */
const QuickChanges: React.FC<{ stage: StageId; disabled: boolean; onSend: (c: string) => void }> = ({ stage, disabled, onSend }) => {
  const t = useT();
  const changes = QUICK_CHANGES[stage];
  if (!changes?.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="min-w-[140px] flex-1" disabled={disabled}>
          <Wand2 className="mr-1.5 h-3.5 w-3.5" />
          {t('Quick changes')}
          <ChevronDown className="ml-auto h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('Ask Claude to…')}</DropdownMenuLabel>
        {changes.map((c) => (
          <DropdownMenuItem key={c.label} onSelect={() => onSend(c.prompt)} className="text-xs">
            {t(c.label)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** Copies every prompt (code block) from the step's latest reply at once. */
const CopyAllPrompts: React.FC<{ project: AdProject; stage: StageId }> = ({ project, stage }) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const last = [...project.messages].reverse().find((m) => m.role === 'assistant' && m.stage === stage);
  const blocks = last ? codeBlocks(last.content) : [];
  if (blocks.length < 2) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      className="min-w-[140px] flex-1"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(blocks.join('\n\n'));
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked: the per-prompt copy buttons still work.
        }
      }}
    >
      <Copy className="mr-1.5 h-3.5 w-3.5" />
      {copied ? t('Copied') : t('Copy all {count} prompts', { count: blocks.length })}
    </Button>
  );
};

export const StagePanel: React.FC<StagePanelProps> = ({
  project, stage, nextStage, busy, answered, onBrief, onDirection, onChecklist, onSend, onGoTo,
  onSuggest, suggesting, updateMedia, autoContinue, onAutoContinue,
}) => {
  const t = useT();
  const info = stageInfo(stage);
  const { brief, direction } = project;
  const briefReady = !!(brief.brand.trim() && brief.website.trim() && brief.product.trim());

  let body: React.ReactNode = null;
  if (stage === 'research') {
    const prompt = buildResearchPrompt(brief);
    body = (
      <>
        <BriefForm brief={brief} onChange={onBrief} />
        <ActionButton label={answered ? t('Run the research again') : t('Run the research')} disabled={busy || !briefReady} onClick={() => onSend(prompt)} />
        {!briefReady && <p className="text-[11px] text-muted-foreground">{t('Fill in the brand, website and product first.')}</p>}
        <PromptPreview text={prompt} />
      </>
    );
  } else if (stage === 'direction') {
    const answers = buildDirectionMessage(direction, brief);
    body = (
      <>
        <Button className="w-full" disabled={busy || suggesting || project.messages.length === 0} onClick={onSuggest}>
          {suggesting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Wand2 className="mr-1.5 h-4 w-4" />}
          {direction.suggestions ? t('Suggest new options') : t('Fill in from the research')}
        </Button>
        <p className="text-[11px] text-muted-foreground">
          {direction.suggestions
            ? t('Empty fields were filled with Claude\'s top pick. Click another option under a field to switch.')
            : t('Claude proposes options for every field from the research; you pick.')}
        </p>
        <Button variant="ghost" size="sm" className="h-7 w-full text-xs text-muted-foreground" disabled={busy} onClick={() => onSend(CLARIFY_PROMPT)}>
          <Lightbulb className="mr-1.5 h-3.5 w-3.5" />
          {t('Or ask Claude what it needs, in the chat')}
        </Button>
        <DirectionForm direction={direction} onChange={onDirection} />
        <Button variant={direction.suggestions ? 'default' : 'outline'} className="w-full" disabled={busy} onClick={() => onSend(answers)}>
          <Send className="mr-1.5 h-4 w-4" />
          {t('Send my direction')}
        </Button>
        <PromptPreview text={answers} />
      </>
    );
  } else if (stage === 'script') {
    const prompt = buildScriptPrompt(direction);
    body = (
      <>
        <ActionButton label={answered ? t('Write a new version') : t('Write the script')} disabled={busy} onClick={() => onSend(prompt)} />
        <PromptPreview text={prompt} />
      </>
    );
  } else if (stage === 'images') {
    const prompt = buildImagePrompt(direction);
    body = (
      <>
        <ActionButton label={answered ? t('Rewrite the start-frame prompts') : t('Write the start-frame prompts')} disabled={busy} onClick={() => onSend(prompt)} />
        <PromptPreview text={prompt} />
        <FramesBoard project={project} updateMedia={updateMedia} onDirection={onDirection} />
      </>
    );
  } else if (stage === 'animation') {
    const prompt = buildAnimationPrompt(direction);
    body = (
      <>
        <Field id="anim-tool" label={t('Animation tool')}>
          <Select value={direction.animationTool} onValueChange={(v) => onDirection({ ...direction, animationTool: v as AnimationTool })}>
            <SelectTrigger id="anim-tool"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ANIMATION_TOOLS.map((tool) => <SelectItem key={tool} value={tool}>{tool}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <ActionButton label={answered ? t('Rewrite the animation prompts') : t('Write the animation prompts')} disabled={busy} onClick={() => onSend(prompt)} />
        <PromptPreview text={prompt} />
        <ClipsBoard project={project} updateMedia={updateMedia} onDirection={onDirection} />
      </>
    );
  } else if (stage === 'audio') {
    const prompt = buildAudioPrompt(direction);
    body = (
      <>
        {isSungVariant(direction) && (
          <p className="rounded-md bg-primary/10 p-2 text-[11px] text-foreground">
            {t('Sung voice-over: the song comes before the frames, so its beats can set the pacing.')}
          </p>
        )}
        <ActionButton label={isSungVariant(direction) ? t('Write the song') : t('Write the voice & music briefs')} disabled={busy} onClick={() => onSend(prompt)} />
        <PromptPreview text={prompt} />
      </>
    );
  } else if (stage === 'production') {
    body = <Checklist project={project} onChange={onChecklist} />;
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('Workflow step {steps}', { steps: info.steps })}</p>
        <h2 className="text-base font-semibold text-foreground">{t(info.title)}</h2>
        <p className="text-xs text-muted-foreground">{t(info.summary)}</p>
      </div>

      {STAGE_TIPS[stage].length > 0 && (
        <ul className="space-y-1.5 rounded-lg border border-border bg-secondary/30 p-3">
          {STAGE_TIPS[stage].map((tip) => (
            <li key={tip} className="flex gap-2 text-[11px] leading-relaxed text-muted-foreground">
              <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
              {t(tip)}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3">{body}</div>

      {answered && info.usesClaude && (
        <div className="flex flex-wrap gap-2">
          <QuickChanges stage={stage} disabled={busy} onSend={onSend} />
          {(stage === 'images' || stage === 'animation' || stage === 'audio') && <CopyAllPrompts project={project} stage={stage} />}
        </div>
      )}

      {nextStage && (answered || !info.usesClaude) && (() => {
        // Opening a step and pressing its main button is one click.
        const nextAnswered = project.messages.some((m) => m.role === 'assistant' && m.stage === nextStage.id);
        const run = nextAnswered ? null : stagePrompt(nextStage.id, direction);
        return (
          <Button variant="secondary" className="w-full" disabled={busy} onClick={() => onGoTo(nextStage.id, run ?? undefined)}>
            {run ? t('Next: {stage}, and run it', { stage: t(nextStage.title) }) : t('Next: {stage}', { stage: t(nextStage.title) })}
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        );
      })()}

      {AUTO_CONTINUE_FROM.includes(stage) && (
        <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
          <span className="text-[11px]">
            <span className="block font-medium text-foreground">{t('Run the next steps automatically')}</span>
            <span className="block text-muted-foreground">{t('After the direction, frames and animation, Claude goes straight on. It always stops at the script for your review.')}</span>
          </span>
          <Switch checked={autoContinue} onCheckedChange={onAutoContinue} aria-label={t('Run the next steps automatically')} />
        </label>
      )}
    </div>
  );
};
