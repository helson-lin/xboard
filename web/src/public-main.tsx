import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './index.css'
import { ThemeProvider } from '@/components/agndex/theme-provider'
import { ToastProvider } from '@/components/ui/toast'
import PublicHome from './public/PublicHome'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="light" storageKey="xboard-theme">
      <ToastProvider>
        <PublicHome />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)
