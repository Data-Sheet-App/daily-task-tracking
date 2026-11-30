# Daily Task Tracking

Multi-company daily task assignment, execution, follow-up, review and reporting — React + TypeScript + Vite frontend on Supabase (Auth, Postgres with RLS, Realtime, Storage, Edge Functions).

## Features
- Task tracker with server-side search/filter/sort/pagination, inline editing, quick add, bulk actions, saved views, column chooser/resizing, Excel/CSV import & export, mobile card view
- Task drawer: create/draft/assign, commitment revisions with mandatory reason, status workflow, review & approval, reopen/cancel with reason, duplicate, append-only remarks, activity timeline, commitment history, attachments
- Dashboards (executive / department / personal), day-to-day history with carry-forward, performance reports, overdue aging
- Notifications (in-app + realtime), scheduled reminders (pg_cron), notification preferences
- Master data, users & access scopes, roles/permission matrix, audit logs, application settings, light/dark theme

Design docs: [Architecture](docs/ARCHITECTURE.md) · [ER diagram](docs/ERD.md) · [Workflow](docs/WORKFLOW.md) · [Permission matrix](docs/PERMISSIONS.md) · [Wireframes](docs/WIREFRAMES.md) · [Progress checklist](docs/PROGRESS.md) · [Deployment](docs/DEPLOYMENT.md)

## Local development
Prerequisites: Node 20+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
supabase start                    # starts local Postgres/Auth/Storage/Realtime
supabase db reset                 # applies migrations + seed.sql demo data
cp .env.example .env.local        # set VITE_SUPABASE_ANON_KEY from `supabase status`
supabase functions serve          # (separate terminal) admin-users edge function
npm run dev                       # http://localhost:5173/daily-task-tracking/
```

Demo accounts (local seed only, password `Demo@1234`):

| Email | Role |
|---|---|
| superadmin@demo.local | Super Admin |
| admin@demo.local | Admin |
| manager@demo.local | Department Head / Manager |
| employee@demo.local, employee2@demo.local | Employee |
| viewer@demo.local | Viewer / Management |

## Tests
```bash
npm test              # unit tests (Vitest)
npm run test:db       # database suite: task IDs, validation, commitments, workflow, RLS, immutability, metrics, reminders
npm run lint && npm run build
```

## Security notes
- Only the anon/publishable key is used in the browser. The service-role key is used solely by the `admin-users` Edge Function.
- All task writes go through `security definer` RPCs; direct table writes are revoked. History tables and audit logs are append-only.
