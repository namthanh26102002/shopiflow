// The workflow document and its knowledge pages, readable inside the app.
import React from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useT } from '@/i18n';
import {
  ANIMATION_PROMPT_REFERENCE,
  MASTER_RESEARCH_PROMPT,
  SCRIPT_EXAMPLES,
  STYLE_GUIDE,
  SYSTEM_INSTRUCTIONS,
  WORKFLOW,
} from '../../../supabase/functions/_shared/adStudioKnowledge';
import { Markdown } from './Markdown';

const DOCS = [
  { id: 'workflow', label: 'Workflow', text: WORKFLOW },
  { id: 'style', label: 'Style Guide', text: STYLE_GUIDE },
  { id: 'animation', label: 'Kling / Veo', text: ANIMATION_PROMPT_REFERENCE },
  { id: 'scripts', label: 'Script Examples', text: SCRIPT_EXAMPLES },
  { id: 'research', label: 'Research Prompt', text: MASTER_RESEARCH_PROMPT },
  { id: 'system', label: 'System Instructions', text: SYSTEM_INSTRUCTIONS },
];

export const PlaybookDialog: React.FC = () => {
  const t = useT();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" title={t('Playbook')}>
          <BookOpen className="h-3.5 w-3.5 sm:mr-1.5" />
          <span className="hidden sm:inline">{t('Playbook')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="flex h-[85vh] max-w-4xl flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{t('AI Animation Workflow playbook')}</DialogTitle>
          <p className="text-xs text-muted-foreground">
            {t('Claude follows these documents at every step. They are shown here as written.')}
          </p>
        </DialogHeader>
        <Tabs defaultValue="workflow" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="h-auto flex-wrap justify-start">
            {DOCS.map((d) => <TabsTrigger key={d.id} value={d.id}>{d.label}</TabsTrigger>)}
          </TabsList>
          {DOCS.map((d) => (
            <TabsContent key={d.id} value={d.id} className="min-h-0 flex-1 overflow-y-auto pr-2">
              <Markdown>{d.text}</Markdown>
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};
