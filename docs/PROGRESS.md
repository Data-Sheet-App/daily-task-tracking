# Development progress checklist

## Phase 1 – Foundation
- [x] Project setup (Vite + React + TS, Tailwind, Supabase CLI local stack)
- [x] Database architecture (migrations 0100–0600), RLS, audit triggers, immutable history
- [x] Reference data (roles, permissions, masters, settings) and demo seed
- [ ] Authentication, layout, RBAC in UI, master data modules

## Phase 2 – Core task tracking
- [x] Server-side task functions (create/update/status/bulk/duplicate/delete)
- [ ] Task Tracker Table, drawer, inline editing, filters

## Phase 3 – Workflow and history
- [x] Review workflow, remarks, history reconstruction functions
- [ ] Day-to-day history UI, timeline, audit log UI

## Phase 4 – Dashboard and reports
- [x] dashboard_metrics / performance_report functions
- [ ] Dashboards, charts, reports, Excel import/export UI

## Phase 5 – Notifications and optimisation
- [x] Reminder generator (pg_cron), realtime publication, attachments bucket
- [ ] Notification centre, realtime UI, mobile card view, admin screens

## Frontend status (in progress)
- [x] Auth/login/reset, protected routes, layout (header/sidebar/footer), theme, fullscreen
- [x] Task tracker (all/mine/overdue/review), drawer, inline editing, quick add, bulk, saved views, import/export, mobile cards
- [x] Dashboards, day-to-day history, performance reports, master data, notifications + preferences, realtime sync
- [x] Admin: users & access (edge function for user creation), roles/permissions matrix, audit logs, settings, profile
- [x] Docs (architecture, ERD, workflow, wireframes, permission matrix), README, deployment guide, DB tests (41 checks)
