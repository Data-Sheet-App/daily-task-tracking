# Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React 19 + TypeScript SPA<br/>Vite, Tailwind, shadcn-style UI]
    RQ[TanStack Query cache]
    UI --> RQ
  end
  subgraph Supabase
    AUTH[Supabase Auth<br/>email + password, JWT]
    REST[PostgREST API]
    RT[Realtime<br/>postgres_changes]
    ST[Storage<br/>private task-attachments bucket]
    EF[Edge Function<br/>admin-users service role]
    subgraph Postgres
      RLS[Row Level Security policies]
      FN[Security-definer RPCs<br/>create_task, update_task, change_task_status,<br/>review_task, bulk_update_tasks, ...]
      VW[Views & report functions<br/>v_tasks, dashboard_metrics,<br/>performance_report, task_history_range]
      CRON[pg_cron: generate_task_reminders every 5 min]
      AUD[Audit + activity triggers]
    end
  end
  RQ -->|anon key + user JWT| REST
  RQ --> AUTH
  RQ --> RT
  RQ --> ST
  RQ --> EF
  REST --> RLS --> VW
  REST --> FN
  FN --> AUD
```

## Principles
- **Database is the source of truth for business rules.** All task mutations go through transactional `security definer` functions that validate input, enforce permissions/scope, write activity/commitment history and create notifications in one transaction. Direct `insert/update/delete` on `tasks` and history tables is revoked from API roles.
- **RLS everywhere.** Every table has RLS enabled; read access is limited by role permissions and `user_access_scopes` (company → unit → department). History, remarks and audit logs are append-only (update/delete blocked by triggers).
- **No secrets in the browser.** The frontend uses only the anon/publishable key. Privileged user creation runs in the `admin-users` Edge Function with the service-role key, after checking the caller has `users.manage`.
- **Timezones.** All timestamps are stored as `timestamptz` (UTC). Display and "day" boundaries use the configured `timezone` setting (default `Asia/Kolkata`) in both SQL (`app_timezone()`) and the UI (`src/lib/format.ts`).
- **Concurrency.** `update_task` accepts `p_expected_updated_at`; stale edits are rejected with a clear message. `create_task` accepts `client_request_id` for idempotent retries.
- **Realtime.** The UI subscribes to `tasks`, `task_comments` and the user's `notifications`, debouncing cache invalidation.

## Frontend structure
```
src/
  auth/        AuthProvider (session + get_my_context + can()), LoginPage
  layout/      AppLayout (header/sidebar/footer), nav config, theme
  components/  ui primitives (button, input, overlay, confirm, misc)
  lib/         supabase client, formatting/timezone, lookups, excel, types
  features/
    tasks/         TrackerPage, TaskTable/TaskCards, TaskDrawer, InlineCells, filters, import
    dashboard/     DashboardPage (executive / department / employee)
    history/       Day-to-day history and carry-forward
    reports/       Performance reports
    masters/       Generic master-data CRUD
    notifications/ Bell, page, preferences, realtime sync
    admin/         Users & access, roles matrix, audit logs, settings, profile
supabase/
  migrations/  schema, security/RLS, task functions, views/reports, notifications/realtime/storage, reference data
  functions/   admin-users edge function
  seed.sql     demo data (local only)
  tests/       SQL test suite
```
