// /ad-studio: the seller's animated ads, each made with the AI Animation Workflow.
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { Clapperboard, LogOut, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { BuilderSwitcher } from '@/components/shared/BuilderSwitcher';
import { LanguageSwitch } from '@/components/shared/LanguageSwitch';
import { ThemeSwitch } from '@/components/shared/ThemeSwitch';
import { PlaybookDialog } from '@/components/adStudio/PlaybookDialog';
import { ConnectionsDialog } from '@/components/adStudio/ConnectionsDialog';
import { useAuth } from '@/hooks/useAuth';
import { useAdProjects } from '@/hooks/useAdProjects';
import { useDateLocale, useT } from '@/i18n';
import { stageInfo } from '@/lib/adStudio/playbook';

const AdStudio: React.FC = () => {
  const t = useT();
  const dateLocale = useDateLocale();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { projects, loading, busy, createProject, deleteProject } = useAdProjects();

  const handleCreate = async () => {
    const id = await createProject();
    if (id) navigate(`/ad-studio/${id}`);
  };

  return (
    <div className="min-h-screen bg-secondary/20">
      <header className="flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-4">
        <BuilderSwitcher />
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">{user?.email}</span>
          <ThemeSwitch />
          <LanguageSwitch />
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={signOut} title={t('Sign out')}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold text-foreground">{t('Ad Studio')}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('Make Pixar and claymation-style animated ads with Claude: research, script, start-frame prompts, animation prompts, voice and music, step by step.')}
            </p>
          </div>
          <div className="flex gap-2">
            <ConnectionsDialog />
            <PlaybookDialog />
            <Button size="sm" onClick={handleCreate} disabled={busy}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              {t('New ad')}
            </Button>
          </div>
        </div>

        <ol className="grid gap-2 text-xs sm:grid-cols-4">
          {[
            t('Brief Claude on the brand and product'),
            t('Lock the angle, style and script'),
            t('Generate frames and clips from its prompts'),
            t('Edit in CapCut with the checklist'),
          ].map((step, i) => (
            <li key={step} className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-muted-foreground">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center">
            <Clapperboard className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium text-foreground">{t('No ads yet')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('Start with a brand and a product. Claude does the research.')}</p>
            <Button size="sm" className="mt-4" onClick={handleCreate} disabled={busy}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              {t('New ad')}
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div key={p.id} className="group relative rounded-xl border border-border bg-card transition-all hover:border-primary/40 hover:shadow-md">
                <button
                  type="button"
                  onClick={() => navigate(`/ad-studio/${p.id}`)}
                  className="block w-full rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <h3 className="truncate pr-8 font-medium text-foreground group-hover:text-primary">{p.title || t('Untitled ad')}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('Edited {time}', { time: formatDistanceToNow(new Date(p.updated_at), { addSuffix: true, locale: dateLocale }) })}
                  </p>
                  <p className="mt-4 inline-flex rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                    {t(stageInfo(p.stage).title)}
                  </p>
                </button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="absolute right-2 top-2 h-7 w-7 text-muted-foreground opacity-60 hover:text-destructive group-hover:opacity-100" title={t('Delete')}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t('Delete "{title}"?', { title: p.title || t('Untitled ad') })}</AlertDialogTitle>
                      <AlertDialogDescription>{t('The brief, the conversation with Claude and every prompt in it are deleted for good.')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
                      <AlertDialogAction onClick={() => deleteProject(p.id)}>{t('Delete')}</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default AdStudio;
