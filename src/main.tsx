import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'
import App from './App'
import { AuthProvider } from './auth/AuthProvider'
import { ConfirmProvider } from './components/ui/confirm'
import { TooltipProvider } from './components/ui/misc'
import { TaskDrawerProvider } from './features/tasks/TaskDrawerContext'
import { supabaseConfigured } from './lib/supabase'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 } },
})

const root = createRoot(document.getElementById('root')!)

if (!supabaseConfigured) {
  root.render(
    <div className="mx-auto max-w-lg p-8 text-sm">
      <h1 className="mb-2 text-lg font-semibold">App is not configured</h1>
      <p>
        Create a <code>.env.local</code> file in the project folder with <code>VITE_SUPABASE_URL</code> and{' '}
        <code>VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code>), then restart <code>npm run dev</code>.
      </p>
    </div>,
  )
} else root.render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AuthProvider>
          <TooltipProvider>
            <ConfirmProvider>
              <TaskDrawerProvider>
                <App />
              </TaskDrawerProvider>
            </ConfirmProvider>
          </TooltipProvider>
        </AuthProvider>
      </BrowserRouter>
      <Toaster richColors position="top-right" closeButton />
    </QueryClientProvider>
  </StrictMode>,
)
