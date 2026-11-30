import * as React from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MyContext, Permission } from '@/lib/types'

interface AuthState {
  session: Session | null
  loading: boolean
  ctx: MyContext | null
  ctxLoading: boolean
  can: (p: Permission) => boolean
  refreshContext: () => void
  signOut: () => Promise<void>
}

const AuthCtx = React.createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null)
  const [loading, setLoading] = React.useState(true)
  const qc = useQueryClient()

  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_IN') void supabase.rpc('touch_last_login')
      if (event === 'SIGNED_OUT') qc.clear()
    })
    return () => sub.subscription.unsubscribe()
  }, [qc])

  const userId = session?.user.id
  const ctxQuery = useQuery({
    queryKey: ['my-context', userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_context')
      if (error) throw error
      return data as MyContext
    },
  })

  const ctx = ctxQuery.data ?? null
  const can = React.useCallback((p: Permission) => !!ctx && (ctx.is_super_admin || ctx.permissions.includes(p)), [ctx])

  const value: AuthState = {
    session,
    loading,
    ctx,
    ctxLoading: !!userId && ctxQuery.isLoading,
    can,
    refreshContext: () => void ctxQuery.refetch(),
    signOut: async () => { await supabase.auth.signOut() },
  }
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const v = React.useContext(AuthCtx)
  if (!v) throw new Error('useAuth must be used within AuthProvider')
  return v
}

export function RequirePermission({ perm, children }: { perm?: Permission | Permission[]; children: React.ReactNode }) {
  const { can } = useAuth()
  if (!perm) return <>{children}</>
  const perms = Array.isArray(perm) ? perm : [perm]
  if (!perms.some(can)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 py-20 text-center">
        <p className="text-base font-semibold">Access denied</p>
        <p className="text-sm text-muted-foreground">You do not have permission to view this page.</p>
      </div>
    )
  }
  return <>{children}</>
}
