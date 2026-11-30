import {
  LayoutDashboard, ListChecks, UserCheck, ClipboardCheck, History, BarChart3, Building2, MapPin, Network, GitBranch,
  Users, Tags, Flag, CircleDot, UserCog, ShieldCheck, Settings, ScrollText, Bell, AlarmClock, BadgeCheck } from 'lucide-react'
import type { Permission } from '@/lib/types'

export interface NavItem { to: string; label: string; icon: typeof LayoutDashboard; perm?: Permission | Permission[] }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: 'Overview', items: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/notifications', label: 'Notifications', icon: Bell },
  ] },
  { label: 'Tasks', items: [
    { to: '/tasks', label: 'Task Tracker', icon: ListChecks },
    { to: '/my-tasks', label: 'My Tasks', icon: UserCheck },
    { to: '/overdue', label: 'Overdue Tasks', icon: AlarmClock },
    { to: '/review', label: 'Pending Review', icon: ClipboardCheck, perm: ['task.review', 'task.approve'] },
    { to: '/history', label: 'Day-to-Day History', icon: History },
  ] },
  { label: 'Reports', items: [
    { to: '/reports', label: 'Performance Reports', icon: BarChart3, perm: 'reports.view' },
  ] },
  { label: 'Master Data', items: [
    { to: '/masters/companies', label: 'Companies', icon: Building2, perm: 'master.manage' },
    { to: '/masters/units', label: 'Units / Locations', icon: MapPin, perm: 'master.manage' },
    { to: '/masters/departments', label: 'Departments', icon: Network, perm: 'master.manage' },
    { to: '/masters/designations', label: 'Designations', icon: BadgeCheck, perm: 'master.manage' },
    { to: '/masters/mappings', label: 'Dept–Unit Mapping', icon: GitBranch, perm: 'master.manage' },
    { to: '/masters/employees', label: 'Employees', icon: Users, perm: 'master.manage' },
    { to: '/masters/task-types', label: 'Task Types', icon: Tags, perm: 'master.manage' },
    { to: '/masters/priorities', label: 'Priorities', icon: Flag, perm: 'master.manage' },
    { to: '/masters/statuses', label: 'Task Statuses', icon: CircleDot, perm: 'master.manage' },
  ] },
  { label: 'Administration', items: [
    { to: '/admin/users', label: 'Users & Access', icon: UserCog, perm: 'users.manage' },
    { to: '/admin/roles', label: 'Roles & Permissions', icon: ShieldCheck, perm: 'roles.manage' },
    { to: '/admin/audit', label: 'Audit Logs', icon: ScrollText, perm: 'audit.view' },
    { to: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings.manage' },
  ] },
]
