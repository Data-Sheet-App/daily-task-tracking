# Deployment (Supabase + Vercel)

1. **Create a Supabase project** and note the project ref, URL and anon/publishable key.
2. **Apply the schema**
   ```bash
   supabase login
   supabase link --project-ref <ref>
   supabase db push            # applies supabase/migrations (do NOT run seed.sql in production)
   ```
3. **Enable pg_cron** (Database → Extensions) and re-run the scheduling block at the end of `20261130000500_notifications_realtime_storage.sql` if it was skipped. It schedules `generate_task_reminders()` every 5 minutes.
4. **Deploy the Edge Function**
   ```bash
   supabase functions deploy admin-users
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically.
5. **Auth settings**: disable public sign-ups; set Site URL to the Vercel domain and add `https://<domain>/reset-password` to redirect URLs; configure SMTP for password-reset emails.
6. **Bootstrap the first Super Admin**: create a user in Auth → Users, then in the SQL editor:
   ```sql
   insert into user_roles(user_id, role_id)
   select '<user-id>', id from roles where role_code = 'super_admin';
   ```
   Then sign in and create companies, units, departments, employees and further users from the UI.
7. **Vercel**: import the GitHub repo, framework preset *Vite*, build `npm run build`, output `dist`. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. `vercel.json` rewrites all routes to `index.html` for client-side routing.
8. **Backups**: enable Point-in-Time Recovery or daily backups in Supabase.
