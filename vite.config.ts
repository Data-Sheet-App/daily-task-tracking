import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'serve' && !isPreview ? '/daily-task-tracking/' : '/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, host: true },
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3')) return 'charts'
          if (id.includes('node_modules/xlsx')) return 'xlsx'
          if (id.includes('node_modules/@supabase')) return 'supabase'
        },
      },
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}) as never)
