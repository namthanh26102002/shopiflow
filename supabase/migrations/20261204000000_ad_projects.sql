-- Ad Studio: one row per animated ad being made with the AI Animation Workflow.
-- `brief` and `direction` hold the seller's form answers; `messages` is the
-- conversation with Claude ({ role, content, stage, at }[]); `checklist` marks
-- the production steps done outside the app (Higgsfield, Kling, CapCut).
CREATE TABLE public.ad_projects (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled ad',
  stage TEXT NOT NULL DEFAULT 'brief',
  brief JSONB NOT NULL DEFAULT '{}'::jsonb,
  direction JSONB NOT NULL DEFAULT '{}'::jsonb,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX ad_projects_user_id_updated_at_idx ON public.ad_projects (user_id, updated_at DESC);

ALTER TABLE public.ad_projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own ad projects"
ON public.ad_projects FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own ad projects"
ON public.ad_projects FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own ad projects"
ON public.ad_projects FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own ad projects"
ON public.ad_projects FOR DELETE
USING (auth.uid() = user_id);

CREATE TRIGGER update_ad_projects_updated_at
BEFORE UPDATE ON public.ad_projects
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
