import * as React from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, ChevronsLeft, ChevronsRight, LogOut, Maximize, Menu, Minimize, Moon, Search, Sun, User, X, Plus } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useSettings } from '@/lib/lookups'
import { cn, initials, useLocalStorage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/misc'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlay'
import { NAV } from './nav'
import { NotificationBell } from '@/features/notifications/NotificationBell'
import { useTheme } from './theme'
import { useTaskDrawer } from '@/features/tasks/TaskDrawerContext'
import { setAppTimeZone } from '@/lib/format'

export function AppLayout() {
  const { ctx, can, signOut } = useAuth()
  const { data: settings } = useSettings()
  const [collapsed, setCollapsed] = useLocalStorage('dtt.sidebar.collapsed', false)
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [fullscreen, setFullscreen] = React.useState(false)
  const [search, setSearch] = React.useState('')
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const { openCreate } = useTaskDrawer()

  React.useEffect(() => { if (settings?.timezone) setAppTimeZone(String(settings.timezone)) }, [settings])
  React.useEffect(() => setMobileOpen(false), [location.pathname])
  React.useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', h)
    return () => document.removeEventListener('fullscreenchange', h)
  }, [])

  const appName = String(settings?.app_name ?? 'Daily Task Tracking')
  const companyName = String(settings?.company_name ?? '')
  const logo = String(settings?.company_logo_url ?? '')
  const version = String(settings?.app_version ?? '1.0.0')
  const copyright = String(settings?.copyright_text ?? 'All rights reserved.')
  const displayName = ctx?.employee?.employee_name ?? ctx?.profile.full_name ?? ctx?.profile.email ?? ''
  const roleName = ctx?.is_super_admin ? 'Super Admin' : ctx?.roles.map((r) => r.name).join(', ') || 'No role'

  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || (Array.isArray(i.perm) ? i.perm.some(can) : can(i.perm))) }))
    .filter((g) => g.items.length)

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    navigate(`/tasks?q=${encodeURIComponent(search.trim())}`)
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  }

  const sidebar = (mobile: boolean) => (
    <nav className="flex-1 overflow-y-auto px-2 py-3 scrollbar-thin" aria-label="Main navigation">
      {groups.map((g) => (
        <div key={g.label} className="mb-3">
          {(!collapsed || mobile) && <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{g.label}</p>}
          {g.items.map((item) => {
            const link = (
              <NavLink key={item.to} to={item.to}
                className={({ isActive }) => cn('flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-slate-300 hover:bg-white/10 hover:text-white',
                  isActive && 'bg-primary text-white hover:bg-primary', collapsed && !mobile && 'justify-center')}>
                <item.icon className="size-4 shrink-0" />
                {(!collapsed || mobile) && <span className="truncate">{item.label}</span>}
              </NavLink>
            )
            return collapsed && !mobile ? <Tooltip key={item.to} content={item.label} side="right">{link}</Tooltip> : link
          })}
        </div>
      ))}
    </nav>
  )

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <header className="no-print z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-card px-3">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu /></Button>
        <div className="flex min-w-0 items-center gap-2">
          {logo ? <img src={logo} alt="" className="size-8 rounded object-contain" /> : (
            <div className="flex size-8 items-center justify-center rounded-md bg-primary text-xs font-bold text-white">{initials(companyName || appName)}</div>
          )}
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-sm font-semibold leading-tight">{appName}</p>
            {companyName && <p className="truncate text-[11px] leading-tight text-muted-foreground">{companyName}</p>}
          </div>
        </div>
        <form onSubmit={submitSearch} className="mx-auto hidden w-full max-w-md md:block" role="search">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks, IDs, employees…"
              className="h-9 w-full rounded-md border border-input bg-muted/50 pl-8 pr-3 text-sm focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring" aria-label="Global search" />
          </div>
        </form>
        <div className="ml-auto flex items-center gap-1">
          {can('task.create') && (
            <Button size="sm" onClick={() => openCreate()} className="hidden sm:inline-flex"><Plus />New Task</Button>
          )}
          <Tooltip content={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
            <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label="Toggle theme">{theme === 'dark' ? <Sun /> : <Moon />}</Button>
          </Tooltip>
          <Tooltip content={fullscreen ? 'Exit full screen' : 'Full screen'}>
            <Button variant="ghost" size="icon-sm" onClick={toggleFullscreen} className="hidden sm:inline-flex" aria-label="Toggle full screen">{fullscreen ? <Minimize /> : <Maximize />}</Button>
          </Tooltip>
          <NotificationBell />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="ml-1 flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted cursor-pointer" aria-label="User menu">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{initials(displayName)}</span>
                <span className="hidden text-left lg:block">
                  <span className="block max-w-40 truncate text-xs font-medium">{displayName}</span>
                  <span className="block max-w-40 truncate text-[11px] text-muted-foreground">{roleName}</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>{ctx?.profile.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate('/profile')}><User />My profile</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate('/notifications')}><Bell />Notifications</DropdownMenuItem>
              {can('settings.manage') && <DropdownMenuItem onSelect={() => navigate('/admin/settings')}><Menu />Settings</DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void signOut()} className="text-destructive"><LogOut />Log out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        <aside className={cn('no-print hidden shrink-0 flex-col bg-slate-900 transition-[width] duration-200 lg:flex', collapsed ? 'w-14' : 'w-60')}>
          {sidebar(false)}
          <button onClick={() => setCollapsed(!collapsed)} className="flex h-10 items-center justify-center border-t border-white/10 text-slate-400 hover:text-white cursor-pointer" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </aside>

        {/* Mobile sidebar */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-slate-900">
              <div className="flex h-14 items-center justify-between px-3 text-white">
                <span className="text-sm font-semibold">{appName}</span>
                <Button variant="ghost" size="icon-sm" className="text-white hover:bg-white/10" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X /></Button>
              </div>
              {sidebar(true)}
            </aside>
          </div>
        )}

        <main className="print-full min-w-0 flex-1 overflow-y-auto scrollbar-thin">
          <div className="mx-auto max-w-[1800px] p-3 sm:p-5">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Footer */}
      <footer className="no-print flex h-8 shrink-0 items-center justify-between gap-2 border-t bg-card px-3 text-[11px] text-muted-foreground">
        <span className="truncate">© {new Date().getFullYear()} {companyName || appName}. {copyright}</span>
        <span className="hidden sm:inline">Version {version}</span>
        <span className="hidden truncate md:inline">{displayName} · {roleName}</span>
      </footer>
    </div>
  )
}
