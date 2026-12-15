# CRM Comercial EasyFunnel

A multi-tenant sales CRM: pipeline, leads, contacts, companies, tasks and calendar, conversations, goals, reports and a visual automation editor. Built in 18 days (501 commits) by [Marcos Bertoni](https://github.com/ViniciusBertonii).

The interface is in Portuguese; the setup notes in [README.pt-BR.md](README.pt-BR.md) are the original working documentation.

![Sales pipeline](docs/screenshots/pipeline.png)

| Reports | Automation editor |
|---|---|
| ![Reports](docs/screenshots/reports.png) | ![Automations](docs/screenshots/automations.png) |

*Screens with demo data.*

## Stack

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS v4 · shadcn/ui · Supabase (Postgres, Auth, RLS, `pg_cron`, `pg_net`, Vault) · React Flow · Recharts · dnd-kit · Zod · Resend · Vitest · Testing Library · Playwright · Vercel

## Architecture

- **Tenancy lives in the database.** Every tenant-owned table has Row-Level Security enabled (39 of 39). Writes that must cross the user's own permissions go through `SECURITY DEFINER` RPCs that check membership and role themselves.
- **Server code in one place.** `src/server/` holds data access and Server Actions. Actions never throw to the client: they return a typed `ActionResult`, so the UI always gets a message it can show.
- **The service-role client is server-only** (`import 'server-only'` in `src/lib/supabase/admin.ts`). The browser only ever sees the anon key.
- **Automations run on a database cron.** `pg_cron` calls `/api/automations/tick` every minute with a secret kept in Supabase Vault. The route compares it in constant time and processes due enrollments under one time budget, with leases, so two ticks never process the same step.
- **Types are generated from the schema** (`src/types/database.types.ts`), so a migration that breaks a query breaks the build.

## Tests

232 test files: unit, integration and end-to-end.

- **Unit and integration** (Vitest) run against a **local Supabase stack** in Docker, never the cloud project. Integration tests sign in as real users of two different companies and assert that neither can read the other's rows.
- **End-to-end** (Playwright): signup and onboarding, leads to contacts, the deal pipeline, tasks and calendar, reports and goals.

Why local: the suite used to run against the cloud project. After it left 17,000 junk deals and 5,000 junk organisations behind and tripped the auth rate limit (121 sign-ins per run against a limit of 30 per 5 minutes), it moved to a disposable local stack. Now `npx supabase db reset` restores a clean database in seconds.

```bash
npm ci
npx supabase start      # local Postgres, Auth and PostgREST with every migration applied
npm test                # unit + integration
npm run test:e2e        # Playwright
```

`.env.test` is committed on purpose. It holds the fixed demo keys that `supabase start` generates, which only work against `127.0.0.1`.

## Run it locally

```bash
cp .env.local.example .env.local   # fill in a Supabase project's URL and keys
npm ci
npm run dev
```

## Status

Feature-complete through phase 7. Paused in September 2026 before the polish phase. Known gaps before real customers are listed in [README.pt-BR.md](README.pt-BR.md#endurecimento-de-auth-antes-de-expor-a-usuários-reais): auth rate limits, leaked-password protection, MFA for admins and backups.

## License

No licence is granted. The code is published so people can read and evaluate it. Please ask before reusing it.
