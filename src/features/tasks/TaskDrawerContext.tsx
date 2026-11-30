import * as React from 'react'

interface DrawerState { mode: 'create' | 'view'; taskId?: string; defaults?: Record<string, unknown> }
interface Ctx { state: DrawerState | null; openCreate: (defaults?: Record<string, unknown>) => void; openTask: (id: string) => void; close: () => void }

const TaskDrawerCtx = React.createContext<Ctx | null>(null)

export function TaskDrawerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<DrawerState | null>(null)
  const value = React.useMemo<Ctx>(() => ({
    state,
    openCreate: (defaults) => setState({ mode: 'create', defaults }),
    openTask: (id) => setState({ mode: 'view', taskId: id }),
    close: () => setState(null),
  }), [state])
  return <TaskDrawerCtx.Provider value={value}>{children}</TaskDrawerCtx.Provider>
}

export function useTaskDrawer() {
  const v = React.useContext(TaskDrawerCtx)
  if (!v) throw new Error('useTaskDrawer must be used inside TaskDrawerProvider')
  return v
}
