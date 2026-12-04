// /ad-studio/:adId — one animated ad, made with Claude one workflow step at a time.
//
// The conversation is a single thread, like the workflow's Claude Project chat:
// every step's reply builds on what came before. Each message remembers the
// step it was sent in, so the rail can show progress and jump to it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft, Bot, CheckCircle2, Circle, Download, Globe, Loader2, Send, Square, User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SaveStatus } from '@/components/shared/SaveStatus';
import { LanguageSwitch } from '@/components/shared/LanguageSwitch';
import { ThemeSwitch } from '@/components/shared/ThemeSwitch';
import { PlaybookDialog } from '@/components/adStudio/PlaybookDialog';
import { ConnectionsDialog } from '@/components/adStudio/ConnectionsDialog';
import { useMediaPolling } from '@/components/adStudio/MediaBoards';
import { StagePanel } from '@/components/adStudio/StagePanel';
import { CopyButton, Markdown } from '@/components/adStudio/Markdown';
import { useAdProject, type AdProject } from '@/hooks/useAdProjects';
import { trKnown, useT } from '@/i18n';
import { cn } from '@/lib/utils';
import {
  AUTO_CONTINUE_FROM,
  applySuggestions,
  stageInfo,
  stagePrompt,
  stagesFor,
  type ChatEntry,
  type StageId,
} from '@/lib/adStudio/playbook';
import { streamAdStudioReply, suggestDirection, type AdStudioStatus } from '@/lib/adStudio/stream';

const AUTO_KEY = 'shopiflow:ad-studio:auto-continue';
const readAuto = () => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
};

const exportMarkdown = (project: AdProject) => {
  const parts = [`# ${project.title}`, ''];
  let stage: StageId | null = null;
  for (const m of project.messages) {
    if (m.stage !== stage) {
      stage = m.stage;
      parts.push(`---\n\n# ${stageInfo(stage).title}\n`);
    }
    parts.push(m.role === 'user' ? `> **You:** ${m.content.replace(/\n/g, '\n> ')}\n` : `${m.content}\n`);
  }
  const blob = new Blob([parts.join('\n')], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.title.replace(/[^\w\- ]+/g, '').trim() || 'ad'}.md`;
  a.click();
  URL.revokeObjectURL(url);
};

const StatusLine: React.FC<{ status: AdStudioStatus | null; tool: string | null; sources: { title: string; url: string }[] }> = ({ status, tool, sources }) => {
  const t = useT();
  const label = status === 'searching' ? t('Searching the web…')
    : status === 'reading' ? t('Reading the website…')
    : status === 'tool' ? t('Using {tool}…', { tool: tool || 'MCP' })
    : status === 'tool_error' ? t('A tool call failed; Claude is working around it…')
    : status === 'writing' ? t('Writing…') : t('Thinking…');
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {label}
      </p>
      {sources.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sources.slice(0, 12).map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <Globe className="h-3 w-3 shrink-0" />
              <span className="truncate">{s.title || new URL(s.url).hostname}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
};

const MessageView: React.FC<{ entry: ChatEntry; showStage: boolean }> = ({ entry, showStage }) => {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const long = entry.role === 'user' && entry.content.length > 600;
  return (
    <div data-stage={entry.stage}>
      {showStage && (
        <div className="my-6 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          {t(stageInfo(entry.stage).title)}
          <span className="h-px flex-1 bg-border" />
        </div>
      )}
      <div className={cn('flex gap-3', entry.role === 'user' && 'flex-row-reverse')}>
        <span className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
          entry.role === 'user' ? 'bg-secondary text-muted-foreground' : 'bg-primary text-primary-foreground',
        )}>
          {entry.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
        </span>
        {entry.role === 'user' ? (
          <div className="max-w-[85%] rounded-xl bg-secondary px-3 py-2 text-sm text-foreground">
            <p className={cn('whitespace-pre-wrap', long && !expanded && 'line-clamp-4')}>{entry.content}</p>
            {long && (
              <button type="button" onClick={() => setExpanded((e) => !e)} className="mt-1 text-xs text-muted-foreground underline">
                {expanded ? t('Show less') : t('Show all')}
              </button>
            )}
          </div>
        ) : (
          <div className="min-w-0 flex-1 rounded-xl border border-border bg-card px-4 py-3">
            <Markdown>{entry.content}</Markdown>
            <div className="mt-2 flex justify-end">
              <CopyButton text={entry.content} label={t('Copy reply')} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const AdStudioProject: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const { adId } = useParams<{ adId: string }>();
  const { project, loading, notFound, saveState, update, updateMedia, current, flush } = useAdProject(adId);

  const [viewStage, setViewStage] = useState<StageId | null>(null);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [partial, setPartial] = useState('');
  const [status, setStatus] = useState<AdStudioStatus | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [autoContinue, setAutoContinue] = useState(readAuto);
  const [sources, setSources] = useState<{ title: string; url: string }[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  // Refs, so a reply that finishes later still sees the current settings.
  const autoContinueRef = useRef(autoContinue);
  autoContinueRef.current = autoContinue;
  const streamingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  const stage: StageId = viewStage ?? project?.stage ?? 'research';
  const stages = useMemo(() => (project ? stagesFor(project.direction) : []), [project]);
  const answeredStages = useMemo(
    () => new Set((project?.messages ?? []).filter((m) => m.role === 'assistant').map((m) => m.stage)),
    [project?.messages],
  );

  useEffect(() => () => abortRef.current?.abort(), []);
  useMediaPolling(project?.media, updateMedia);

  const changeAuto = useCallback((on: boolean) => {
    setAutoContinue(on);
    try {
      localStorage.setItem(AUTO_KEY, on ? '1' : '0');
    } catch {
      // Not remembered, but still on for this visit.
    }
  }, []);
  useEffect(() => {
    if (streaming) bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [partial, streaming]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (notFound || !project) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-muted-foreground">{t('This ad does not exist or was deleted.')}</p>
        <Button variant="outline" onClick={() => navigate('/ad-studio')}>{t('Back to Ad Studio')}</Button>
      </div>
    );
  }

  // `run` sends the step's prompt as soon as it opens.
  const goTo = (next: StageId, run?: string) => {
    setViewStage(next);
    update({ stage: next });
    if (run) {
      void send(run, { stage: next });
      return;
    }
    const first = threadRef.current?.querySelector(`[data-stage="${next}"]`);
    first?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const suggest = async () => {
    if (suggesting) return;
    setSuggesting(true);
    try {
      const latestProject = current() ?? project;
      const history = latestProject.messages.map(({ role, content }) => ({ role, content }));
      // The request must end with Claude's reply; drop a trailing unanswered message.
      if (history.length && history[history.length - 1].role === 'user') history.pop();
      const suggestions = await suggestDirection(history);
      update({ direction: applySuggestions((current() ?? project).direction, suggestions) }, true);
    } catch (err) {
      toast.error(trKnown(err instanceof Error ? err.message : String(err)));
    } finally {
      setSuggesting(false);
    }
  };

  const send = async (content: string, opts: { fromComposer?: boolean; stage?: StageId } = {}) => {
    const text = content.trim();
    if (!text || streamingRef.current) return;
    streamingRef.current = true;
    const { fromComposer = false } = opts;
    // Read the latest state: an auto-continued step runs after earlier replies
    // were added, which this render's `project` does not have yet.
    const latestProject = current() ?? project;
    const stage: StageId = opts.stage ?? viewStage ?? latestProject.stage;

    // Naming the ad after the brief, the first time Claude is asked about it.
    let title = latestProject.title;
    if (title === t('Untitled ad') && latestProject.brief.brand.trim()) {
      title = [latestProject.brief.brand.trim(), latestProject.brief.product.trim()].filter(Boolean).join(' — ');
    }

    const now = () => new Date().toISOString();
    const userEntry: ChatEntry = { role: 'user', content: text, stage, at: now() };
    // A reply that failed before any text leaves a trailing user message; merge into it.
    const history = [...latestProject.messages];
    if (history.length && history[history.length - 1].role === 'user') {
      userEntry.content = `${history.pop()!.content}\n\n${text}`;
    }
    const withUser = [...history, userEntry];
    update({ messages: withUser, stage, title }, true);
    setDraft('');
    setStreaming(true);
    setPartial('');
    setStatus(null);
    setTool(null);
    setSources([]);
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ block: 'end' }));

    const controller = new AbortController();
    abortRef.current = controller;
    let reply = '';
    let failure: string | null = null;
    try {
      await streamAdStudioReply(
        withUser.map(({ role, content: c }) => ({ role, content: c })),
        {
          onText: (chunk) => { reply += chunk; setPartial(reply); },
          onStatus: (s, name) => { setStatus(s); if (name) setTool(name); },
          onSources: (s) => setSources((prev) => [...prev, ...s.filter((x) => !prev.some((p) => p.url === x.url))]),
        },
        controller.signal,
      );
    } catch (err) {
      failure = controller.signal.aborted ? t('Stopped.') : trKnown(err instanceof Error ? err.message : String(err));
    }

    abortRef.current = null;
    streamingRef.current = false;
    setStreaming(false);
    setPartial('');
    setStatus(null);

    if (reply.trim()) {
      const content = failure ? `${reply}\n\n*(${failure})*` : reply;
      update({ messages: [...withUser, { role: 'assistant', content, stage, at: now() }] }, true);
    }
    if (failure && !controller.signal.aborted) toast.error(failure);
    if (failure && !reply.trim()) {
      // Nothing came back: take the message out again so it can be resent.
      update({ messages: history }, true);
      if (fromComposer) setDraft(text);
    }

    // Auto-continue: go straight on to the next step after a step's own button.
    if (!failure && reply.trim() && !fromComposer && autoContinueRef.current && AUTO_CONTINUE_FROM.includes(stage)) {
      const direction = (current() ?? latestProject).direction;
      const order = stagesFor(direction);
      const next = order[order.findIndex((s) => s.id === stage) + 1];
      const answeredNext = (current() ?? latestProject).messages.some((m) => m.role === 'assistant' && m.stage === next?.id);
      const run = next && !answeredNext && stagePrompt(next.id, direction);
      if (next && run) {
        streamingRef.current = false;
        setViewStage(next.id);
        update({ stage: next.id });
        await send(run, { stage: next.id });
      }
    }
  };

  let lastStage: StageId | null = null;
  const currentIndex = stages.findIndex((s) => s.id === stage);

  return (
    <div className="flex h-screen flex-col bg-secondary/20">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-3">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate('/ad-studio')} title={t('Back to Ad Studio')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <Input
          value={project.title}
          onChange={(e) => update({ title: e.target.value })}
          onBlur={() => void flush()}
          className="h-8 min-w-0 flex-1 sm:max-w-xs border-transparent bg-transparent font-medium shadow-none hover:border-border focus-visible:border-border"
          aria-label={t('Ad name')}
        />
        <div className="hidden shrink-0 sm:block">
          <SaveStatus saving={saveState === 'saving'} failed={saveState === 'error'} onRetry={() => void flush()} />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ConnectionsDialog />
          <PlaybookDialog />
          <Button variant="outline" size="sm" onClick={() => exportMarkdown(project)} disabled={project.messages.length === 0}>
            <Download className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">{t('Export')}</span>
          </Button>
          <ThemeSwitch />
          <LanguageSwitch />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Steps */}
        <nav aria-label={t('Workflow steps')} className="shrink-0 border-b border-border bg-card lg:w-56 lg:border-b-0 lg:border-r">
          <ol className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible">
            {stages.map((s, i) => {
              const done = s.usesClaude ? answeredStages.has(s.id) : false;
              const active = s.id === stage;
              return (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(s.id)}
                    className={cn(
                      'flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                      active ? 'bg-primary/10' : 'hover:bg-secondary',
                    )}
                  >
                    {done
                      ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      : <Circle className={cn('mt-0.5 h-4 w-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground/50')} />}
                    <span>
                      <span className={cn('block text-xs font-medium', active ? 'text-primary' : 'text-foreground')}>
                        {i + 1}. {t(s.title)}
                      </span>
                      <span className="hidden text-[11px] leading-snug text-muted-foreground lg:block">{t(s.summary)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Step card: first on small screens, right-hand column on large ones */}
        <aside className="max-h-[45vh] shrink-0 overflow-y-auto border-b border-border bg-card p-4 lg:order-last lg:max-h-none lg:w-[360px] lg:border-b-0 lg:border-l">
          <StagePanel
            project={project}
            stage={stage}
            nextStage={stages[currentIndex + 1]}
            busy={streaming}
            answered={answeredStages.has(stage)}
            onBrief={(brief) => update({ brief })}
            onDirection={(direction) => update({ direction })}
            onChecklist={(checklist) => update({ checklist })}
            onSend={(c) => void send(c, { stage })}
            onGoTo={goTo}
            onSuggest={() => void suggest()}
            suggesting={suggesting}
            updateMedia={updateMedia}
            autoContinue={autoContinue}
            onAutoContinue={changeAuto}
          />
        </aside>

        {/* Conversation */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="mx-auto max-w-3xl space-y-4">
              {project.messages.length === 0 && !streaming && (
                <div className="rounded-xl border border-dashed border-border p-8 text-center">
                  <Bot className="mx-auto h-6 w-6 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium text-foreground">{t('Start with the research brief')}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('Fill in the brand and product, then run the research. Claude replies here, and every step after builds on it.')}
                  </p>
                </div>
              )}
              {project.messages.map((m, i) => {
                const showStage = m.stage !== lastStage;
                lastStage = m.stage;
                return <MessageView key={`${m.at}-${i}`} entry={m} showStage={showStage} />;
              })}
              {streaming && (
                <div className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Bot className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-2 rounded-xl border border-border bg-card px-4 py-3">
                    {partial && <Markdown>{partial}</Markdown>}
                    <StatusLine status={status} tool={tool} sources={sources} />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          {stageInfo(stage).usesClaude && (
            <form
              className="shrink-0 border-t border-border bg-card p-3"
              onSubmit={(e) => { e.preventDefault(); void send(draft, { fromComposer: true, stage }); }}
            >
              <div className="mx-auto flex max-w-3xl items-end gap-2">
                <Textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send(draft, { fromComposer: true, stage });
                    }
                  }}
                  rows={2}
                  placeholder={t('Reply to Claude: ask for changes, answer its questions…')}
                  className="min-h-[44px] resize-none"
                  disabled={streaming}
                />
                {streaming ? (
                  <Button type="button" variant="outline" size="icon" onClick={() => abortRef.current?.abort()} title={t('Stop')}>
                    <Square className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="submit" size="icon" disabled={!draft.trim()} title={t('Send')}>
                    <Send className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};

export default AdStudioProject;
