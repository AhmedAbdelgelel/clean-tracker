import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'
import App from './App'
import { AuthProvider } from './lib/auth'
import { ThemeProvider, useTheme } from './lib/theme'
import { I18nProvider, useI18n } from './i18n'
import { ApiError } from './lib/errors'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.statusCode >= 400 && err.statusCode < 500) && count < 2,
    },
  },
})

function ThemedToaster() {
  const { theme } = useTheme()
  const { dir } = useI18n()
  return <Toaster theme={theme} dir={dir} offset={{ bottom: 20, right: 20, left: 20 }} style={{ '--normal-bg': 'var(--ct-surface)', '--normal-text': 'var(--ct-ink)', '--normal-border': 'var(--ct-line-strong)' } as React.CSSProperties} position={dir === 'rtl' ? 'bottom-left' : 'bottom-right'} closeButton />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <I18nProvider>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
          <ThemedToaster />
        </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
)
