# Shopiflow Pro

A multi-tenant SaaS for dropshipping operators, built as five modules on a
shared auth and custom-domain layer.

| Module | Routes | Purpose |
|---|---|---|
| Quiz builder | `/builder`, `/quiz/:id` | Product-recommendation quizzes with scoring, results mapping, live preview, analytics |
| Advertorial builder | `/advertorial-builder`, `/advertorial/:id` | Block-based advertorial/landing pages with rich text and analytics |
| Info (LMS) | `/info/*` | Classrooms, lessons, document editor, student view |
| Orders | `/orders/*` | Order tracking with public timelines |
| Ad Studio | `/ad-studio`, `/ad-studio/:adId` | AI animated ads (Pixar / claymation) made step by step with Claude |

Customers can publish quizzes and advertorials on their own domains. A
non-recognised hostname routes through `SlugResolver` instead of the app
shell — see `isCustomDomain()` in `src/App.tsx`.

**Stack:** Vite 5 · React 18 · TypeScript · Tailwind · shadcn/ui ·
React Router 6 · TanStack Query · Supabase (Postgres + Auth + Storage +
Edge Functions).

---

## Environments

`shopiflow-dev` (`pxixzxajqzlqxlpuvvzc`) is the project of record. It backs
both local development and the deployed app.

The original database (`franprkgpunrzwblsrzq`) belonged to a Lovable-managed
Supabase organization, not to this account — it could not be migrated,
backed up, or administered with the CLI, so it was retired rather than
carried forward. Nothing in it was worth keeping.

> **Local development and the deployed site currently share one database.**
> Running the dev server writes real rows: a test quiz is a real quiz, and
> preview clicks land in `quiz_page_views` and `advertorial_events`.
>
> That is a deliberate trade while there are no customers. Before onboarding
> anyone, split it: create a second Supabase project, apply
> `supabase/migrations` and `supabase/seed-dev.sql` to it, and point local
> `.env` there — leaving this one for the deployment. Note the free plan
> allows two active projects per organisation, so one may need pausing.

## Local setup

Requires Node 20+ and npm.

```sh
npm install
```

Create `.env` from the template and fill in your **dev** project's values
(Supabase dashboard → Project Settings → API):

```sh
cp .env.example .env
```

Use the **anon / public** key, never `service_role` — Vite inlines these
into the browser bundle.

```sh
npm run dev
```

Runs on http://localhost:8080.

### Bootstrapping a fresh dev database

A new database has no users and no access codes, and signup is gated behind
a valid code — so you cannot register until one exists.

1. Apply schema and functions:

   ```sh
   npx supabase link --project-ref <your-dev-ref>
   npx supabase db push
   npx supabase functions deploy
   ```

2. In the Supabase SQL Editor, run **STEP 1** of `supabase/seed-dev.sql`.
   This creates the access code `DEV-LOCAL`.

3. Disable **Authentication → Sign In / Providers → Email → Confirm email**.
   Signup claims the access code using the session returned by `signUp()`;
   with confirmation on there is no session, and the claim fails with a
   misleading "invalid access code" error.

4. Register at http://localhost:8080 using access code `DEV-LOCAL`.

5. Run **STEP 2** of `supabase/seed-dev.sql` with your email to grant
   yourself the `admin` role, then sign out and back in.

Only `check-dns` needs a manual secret, and only for custom-domain work:

```sh
npx supabase secrets set PROXY_IP=<ip>
```

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Dev server on port 8080 |
| `npm run build` | Production build |
| `npm run preview` | Serve the build locally |
| `npm run lint` | ESLint |
| `npm test` | Vitest (single run) |
| `npm run test:watch` | Vitest in watch mode |

---

## Layout

```
src/
  components/   ui/ (shadcn) · builder/ · advertorial/ · orders/ ·
                info/ · admin/ · shared/
  contexts/     Quiz, Advertorial, Lesson editor state
  hooks/        useAuth, useAdmin, useOrders, useLessons, …
  integrations/ Supabase client + generated types
  pages/        Route components
supabase/
  migrations/   Schema history — applied in filename order
  functions/    access-code · ad-studio · admin-users · check-dns ·
                track-visit · verify_domain · _shared/
  seed-dev.sql  Dev bootstrap (access code + admin role)
```

## Deployment (Vercel)

The app is a static Vite SPA. Vercel auto-detects the framework; `vercel.json`
supplies the catch-all rewrite, without which every deep link
(`/builder/:quizId`, `/quiz/:id`, customer slugs) 404s on direct load.

Set these in **Vercel → Project → Settings → Environment Variables**, to the
same values as local `.env`. They are read at build time, so changing one
requires a redeploy:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://pxixzxajqzlqxlpuvvzc.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | anon key (never `service_role`) |
| `VITE_SUPABASE_PROJECT_ID` | `pxixzxajqzlqxlpuvvzc` |

Before pointing a domain at a deployment, make sure the database has every
migration this code expects (`npx supabase db push`), or the app will hit
tables and triggers that are not there.

### Custom domains

A domain is only served when **two** things are true, and `public.domains`
tracks them separately:

| Column | Meaning |
|---|---|
| `host_ok` | Vercel has the domain and reports it verified — **authoritative** |
| `dns_ok` | Our own A-record lookup against `PROXY_IP` — informational only |

`status` is generated from `host_ok`: `active` when it holds, `error` when
`last_error` is set, otherwise `pending`. Pointing DNS alone is not enough —
Vercel serves only domains added to the project, which is what the
`domain-host` edge function does via Vercel's API.

`dns_ok` deliberately does **not** gate the status. It only describes apex
domains: a subdomain is pointed with a CNAME, which resolves to the host's
rotating addresses and never matches `PROXY_IP`, so such a domain would serve
correctly while showing as pending forever. Vercel reports `verified` only once
it has confirmed DNS itself, so `host_ok` already implies working DNS.

`dnsRecordsFor()` derives the record a domain needs — A records at `PROXY_IP`
for an apex, a CNAME for a subdomain — and the Domains dialog shows it per
domain rather than giving one apex-shaped instruction to everyone.

`domain-host` needs these secrets:

```sh
npx supabase secrets set VERCEL_TOKEN=<token>
npx supabase secrets set VERCEL_PROJECT_ID=<project id>
npx supabase secrets set VERCEL_TEAM_ID=<team id>   # only for team accounts
```

`custom_domains` stays the `(domain, path) -> content` mapping, with
`UNIQUE (domain, path)` preventing two projects claiming one address. Domains
are managed account-wide in `DomainsManager`; each project only picks one in
`ProjectDomainAssignment`.

Any host serving the app must be listed in `isCustomDomain()` in `src/App.tsx`.
An unlisted host is treated as a customer domain and routed to `SlugResolver`.

`verify_domain` is a leftover Caddy on-demand-TLS hook from the previous
hosting setup. Vercel terminates TLS itself, so nothing calls it.

## Ad Studio

Ad Studio turns the *AI Animation Workflow Prompt Document* (a Notion
playbook for Pixar- and claymation-style animated ads) into a guided tool.
Each ad is a row in `ad_projects` holding the seller's brief, their creative
direction, one conversation with Claude and a production checklist.

The steps follow the document:

| Step in the app | Workflow step | What happens |
|---|---|---|
| Research brief | 3 | The Master Research Prompt, filled with the brand, website and product; Claude searches the web and reads the site |
| Creative direction | 4 | "Fill in from the research" has Claude propose 3 options per field (angle, characters, customer, proof point, CTA) plus a style and variant; the seller picks, or asks Claude what it needs in the chat |
| Script | 5 | A 60-second script with 5 hooks, in two columns, iterated in the chat |
| Start frames | 6–7 | Nano Banana Pro prompts P1…Pn; each can be generated with Kling (P1 as the reference image) or uploaded |
| Animation | 8–9 | Kling / Veo / Seedream prompts, one per frame pair; clips V1…Vn generated with Kling from P1 → P2, P2 → P3… |
| Voice & music | 11 | ElevenLabs and Suno briefs (before the frames for sung-VO claymation) |
| Edit & export | 10 | A checklist for CapCut, upscaling and captions |

Claude runs in the `ad-studio` edge function. Its system prompt is the
workflow's Claude Project setup: the *Claude Project System Instructions* plus
the three knowledge documents, which are kept, as exported, in
`supabase/functions/_shared/adStudioKnowledge.ts`. The app imports the same
file for its in-app **Playbook** and for the Master Research Prompt, so there is
one copy of the documents. To update it, re-export the Notion page as Markdown
and regenerate the file rather than editing it by hand.

Less manual work:

- **Next: …, and run it** opens the next step and sends its prompt in one click.
- **Run the next steps automatically** (a switch, remembered per browser) goes on
  from the direction to the script, and from the frames to the animation and
  audio prompts. It always stops after the research and the script, the
  workflow's review points.
- **Quick changes** (a dropdown per step) sends common follow-ups, such as
  "5 new hooks" or "Simpler motion"; **Copy all prompts** copies every prompt in
  a step's latest reply.

### Kling AI

**Connections** (in the Ad Studio header) links the seller's own Kling account
in either of two ways. Both are stored in `ad_studio_connections`, which the
browser cannot read (RLS on, no policies). Only the edge functions use it, and
the app only sees a 4-character key hint.

- **API key** (Access Key + Secret Key from Kling's developer console). The
  `kling` edge function signs a short-lived HS256 JWT per call
  (`supabase/functions/_shared/kling.ts`). It starts image tasks
  (`/v1/images/generations`) and image-to-video tasks (`/v1/videos/image2video`,
  with `image_tail` as the end frame), and the app polls them.
  Results are stored in `ad_projects.media`. Kling's file URLs expire, so
  sellers should download clips they keep. Region, video model and image model
  are dropdowns, and "Other…" accepts any model name Kling adds later.
- **MCP server**: a remote (https) MCP server with Kling tools, e.g. a hosted
  third-party Kling MCP. When it is switched on, `ad-studio` passes it to Claude
  through the MCP connector (`mcp_servers` + an `mcp_toolset`, beta
  `mcp-client-2025-11-20`). Claude can then generate when asked in the chat.

Setup:

```sh
npx supabase db push                                  # creates ad_projects, ad_studio_connections
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase functions deploy ad-studio
npx supabase functions deploy kling
```

Only signed-in users can call the function, and every call costs API credit.
A research step with web search costs more than the other steps.

## Dashboard theme

Sellers pick Light, Dark or System (follow the device) from the sun/moon button in
the headers, or from the Theme section of the module switcher. The choice is kept in
`localStorage` (`shopiflow:theme`) and on the account (`user_metadata.dashboard_theme`),
so it follows the seller to other devices. Logic lives in `src/lib/theme.ts`.

- Only seller screens go dark (`isDashboardPath`). Public quizzes, advertorials, order
  tracking, custom domains and `/info` (which has its own switch) stay as designed.
- Builder previews sit in a `.light-scope` box, which restores the light palette, so
  they show what visitors see.
- A small script in `index.html` applies the dark class before React loads, so
  dashboard pages don't flash white. Keep its path list in step with `theme.ts`.

## Project limits

Each builder is multi-project, but there is no project list page: signing in
lands directly in the editor. `/builder` and `/advertorial-builder` resolve to
the user's most recently edited project, creating one if they have none, then
redirect to `/builder/:quizId` or `/advertorial-builder/:advertorialId`.

Switching, creating and deleting all happen in the header dropdown
(`ProjectSwitcher`), next to the project name.

Non-admins may keep **2 projects per builder**; admins are unlimited. The cap
is enforced by a `BEFORE INSERT` trigger (`public.enforce_project_limit`) on
`quizzes` and `advertorials`, so it holds even for direct PostgREST calls —
the checks in `useProjects` only keep the UI in step.

The trigger blocks inserts only. A user who already holds more than the cap
keeps every project and simply cannot create another until they delete one.

## Authentication

Email/password and Google, both gated by an access code.

Google cannot carry a code — the user returns from the provider already
authenticated — so the gate is applied afterwards. `has_access_code()` answers
whether the signed-in user has claimed one; `check_trial_status` cannot, since
it returns NULL both for "no code" and for a code granting permanent access.
Both the Auth screen and `ProtectedRoute` hold an unclaimed session on the
"enter your access code" step, so a provider sign-in cannot reach the app
without one.

Password reset uses Supabase's own mailer, returning the user to `/auth` where
a `PASSWORD_RECOVERY` event puts the page into set-a-new-password mode. That
session is only good for setting the password and does not fall through to the
app. The confirmation message is identical whether or not the email has an
account, so the form cannot be used to enumerate users.

### Dashboard setup

Google sign-in needs the provider enabled in **Authentication -> Sign In /
Providers -> Google**, with a client ID and secret from the Google Cloud
console, and `<project>.supabase.co/auth/v1/callback` as an authorised redirect
URI. Add the site's URL under **Authentication -> URL Configuration**, or the
post-login redirect will bounce to localhost.

Password reset emails go through Supabase's built-in SMTP, which is heavily
rate-limited (a few per hour). Configure custom SMTP before relying on it.

## Quiz themes

Ten presets from the Quiz Palettes design, in `src/types/quizTheme.ts`.
Applying one writes its values into the quiz's `settings.theme`, so every colour
stays editable afterwards and a published quiz never shifts because a preset was
edited later.

A theme carries more roles than the original settings did: a three-stop
background gradient, a panel surface with its own border, separate heading and
muted text colours, tinted answer options, and heading/body font families.

`resolveQuizTheme()` turns settings into concrete CSS values, falling back
through the original `backgroundColor` / `fontColor` / `primaryColor` fields to
hard defaults — so a quiz created before themes existed renders exactly as it
did, with no migration. Both renderers (`LivePreview`, `QuizPublic`) consume the
resolved theme, so the preview and the public page cannot drift.

Webfonts load on demand via `useWebFonts`, only when a theme names one. Quizzes
on system fonts fetch nothing, which matters on the public page a respondent is
waiting for.

## Quiz overview

`QuizOverview`, opened from the Overview button beside Publish, maps the whole
funnel as numbered cards: the welcome page, every question in order, then the
results page. Welcome and results are pages respondents see but the editor
lists separately, so the flow only reads correctly with them included.

Cards are schematic rather than real previews — `LivePreview` already renders
one page at full fidelity, and mounting it per card would be expensive. Each
card shows the headline plus a per-type body: options for choice questions,
thumbnails for image selection, bar labels for analyzing. Clicking a question
card selects it and switches to the questions tab.

## Templates

Admin-authored starting points for both builders, in `public.content_templates`
— deliberately not a flag on the project tables, since templates are not user
projects: they must not count toward the project limit, must not appear in
anyone's project switcher, and need the opposite access rule (readable by all,
writable by admins). RLS shows published templates to every signed-in user and
drafts to admins only.

One table serves both builders. The payloads differ — a quiz carries
`questions`/`products`/`results`, an advertorial carries `blocks` — so the body
is a single `content` jsonb column whose shape is owned by the builder that
reads it, keyed by `content_type`.

Everything lives in the project dropdown:

| Action | Who | Where |
|---|---|---|
| Start from a template | everyone | Dropdown -> Start from a template |
| Publish / unpublish, rename, duplicate, delete | admin | Inline in the gallery |
| Save the open project as a template | admin | Dropdown -> Save as template |

Importing copies `content` into a new project row. There is no link back, so the
imported project is independent by construction — no ownership checks are needed
to keep users out of templates.

There is no separate template editor. To change a template's content, import it,
edit the resulting project, then **Save as template** and overwrite the original.

## Gotchas

- **Access code rules live in `src/lib/accessCode.ts`.** The signup form,
  the admin creator and the `access-code` edge function must agree
  (`/^[A-Z0-9-]{4,32}$/`). The inputs used to cap at 12 characters, so a
  longer valid code was silently truncated and then rejected as invalid.
- **Routes are lazily loaded** (`src/App.tsx`). Keep new routes lazy, and
  avoid naming a heavy library in `manualChunks` — doing so makes it an
  initial chunk that every page preloads, which is what happened to
  recharts.
- **`src/integrations/supabase/types.ts` is generated.** Regenerate with
  `npx supabase gen types typescript --linked > src/integrations/supabase/types.ts`
  rather than editing it.
- **Vite reads `.env` only at startup.** Restart the dev server after
  changing it.
