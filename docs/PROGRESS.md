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
