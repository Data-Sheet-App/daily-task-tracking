import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth, RequirePermission } from '@/auth/AuthProvider'
import { LoginPage, ResetPasswordPage } from '@/auth/LoginPage'
import { AppLayout } from '@/layout/AppLayout'
import { TrackerPage } from '@/features/tasks/TrackerPage'
import { TaskDrawer } from '@/features/tasks/TaskDrawer'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { HistoryPage } from '@/features/history/HistoryPage'
import { ReportsPage } from '@/features/reports/ReportsPage'
import { MastersPage } from '@/features/masters/MastersPage'
import { UsersPage } from '@/features/admin/UsersPage'
import { RolesPage } from '@/features/admin/RolesPage'
import { AuditPage } from '@/features/admin/AuditPage'
import { SettingsPage } from '@/features/admin/SettingsPage'
import { ProfilePage } from '@/features/admin/ProfilePage'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { useRealtimeSync } from '@/features/notifications/api'
import { useTheme } from '@/layout/theme'

function FullScreenLoader({ label }: { label: string }) {
  return <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{label}</div>
}

function Protected() {
  const { session, loading, ctx, ctxLoading, signOut } = useAuth()
  const location = useLocation()
  useRealtimeSync()
  if (loading) return <FullScreenLoader label="Loading…" />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (ctxLoading) return <FullScreenLoader label="Loading your workspace…" />
  if (!ctx || !ctx.profile?.is_active) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-base font-semibold">Your account is inactive or not configured</p>
        <p className="max-w-sm text-sm text-muted-foreground">Contact your administrator to activate your account and assign a role.</p>
        <button className="text-sm text-primary hover:underline cursor-pointer" onClick={() => void signOut()}>Sign out</button>
      </div>
    )
  }
  return <><AppLayout /><TaskDrawer /></>
}

export default function App() {
  useTheme()
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<Protected />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/tasks" element={<TrackerPage variant="all" />} />
        <Route path="/my-tasks" element={<TrackerPage variant="mine" />} />
        <Route path="/overdue" element={<TrackerPage variant="overdue" />} />
        <Route path="/review" element={<RequirePermission perm={['task.review', 'task.approve']}><TrackerPage variant="review" /></RequirePermission>} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/reports" element={<RequirePermission perm="reports.view"><ReportsPage /></RequirePermission>} />
        <Route path="/masters/:entity" element={<RequirePermission perm="master.manage"><MastersPage /></RequirePermission>} />
        <Route path="/admin/users" element={<RequirePermission perm="users.manage"><UsersPage /></RequirePermission>} />
        <Route path="/admin/roles" element={<RequirePermission perm="roles.manage"><RolesPage /></RequirePermission>} />
        <Route path="/admin/audit" element={<RequirePermission perm="audit.view"><AuditPage /></RequirePermission>} />
        <Route path="/admin/settings" element={<RequirePermission perm="settings.manage"><SettingsPage /></RequirePermission>} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<div className="py-20 text-center"><p className="text-lg font-semibold">Page not found</p></div>} />
      </Route>
    </Routes>
  )
}
