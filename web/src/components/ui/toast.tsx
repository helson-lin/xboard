import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

import { cn } from '@/lib/utils'

type ToastKind = 'success' | 'error' | 'info'

interface ToastOptions {
  id?: string
}

interface ToastItem {
  id: string
  kind: ToastKind
  message: string
}

interface ToastApi {
  success: (message: string, options?: ToastOptions) => void
  error: (message: string, options?: ToastOptions) => void
  info: (message: string, options?: ToastOptions) => void
  dismissAll: () => void
}

const ToastContext = createContext<ToastApi | null>(null)

const NOOP_TOAST: ToastApi = {
  success: () => undefined,
  error: () => undefined,
  info: () => undefined,
  dismissAll: () => undefined,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)
  const timers = useRef<Map<string, number>>(new Map())

  const dismiss = useCallback((id: string) => {
    const t = timers.current.get(id)
    if (t !== undefined) {
      window.clearTimeout(t)
      timers.current.delete(id)
    }
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const dismissAll = useCallback(() => {
    for (const timer of timers.current.values()) {
      window.clearTimeout(timer)
    }
    timers.current.clear()
    setItems([])
  }, [])

  const push = useCallback(
    (kind: ToastKind, message: string, options?: ToastOptions) => {
      const id = options?.id ?? String(nextId.current++)
      const prevTimer = timers.current.get(id)
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer)
        timers.current.delete(id)
      }
      setItems((prev) => {
        const filtered = prev.filter((item) => item.id !== id)
        return [...filtered.slice(-2), { id, kind, message }]
      })
      const duration = kind === 'error' ? 4500 : 2800
      const timer = window.setTimeout(() => dismiss(id), duration)
      timers.current.set(id, timer)
    },
    [dismiss],
  )

  useEffect(() => {
    const active = timers.current
    return () => {
      for (const timer of active.values()) window.clearTimeout(timer)
      active.clear()
    }
  }, [])

  const api = useMemo<ToastApi>(
    () => ({
      success: (message: string, options?: ToastOptions) =>
        push('success', message, options),
      error: (message: string, options?: ToastOptions) =>
        push('error', message, options),
      info: (message: string, options?: ToastOptions) =>
        push('info', message, options),
      dismissAll,
    }),
    [push, dismissAll],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        data-toast-container
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex flex-col items-center gap-2 px-4"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto flex max-w-md items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-medium backdrop-blur-md',
              item.kind === 'error'
                ? 'border-[#f4c7c9] bg-[#fdecec] text-[#a91d22] shadow-[0_8px_24px_-8px_rgba(169,29,34,0.18)] dark:border-[#5c2b2b] dark:bg-[#3b1c1c] dark:text-[#ff948e]'
                : 'border-black/[0.08] bg-white/95 text-[#111113] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.14)] dark:border-white/[0.12] dark:bg-[#1c1c20]/95 dark:text-[#f5f5f7] dark:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.6)]',
            )}
          >
            {item.kind === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0 text-[#16a34a] dark:text-[#4ade80]" />
            ) : item.kind === 'error' ? (
              <AlertCircle className="size-4 shrink-0" />
            ) : (
              <Info className="size-4 shrink-0 opacity-70" />
            )}
            <span className="min-w-0 break-words">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="关闭提示"
              className="ml-1 flex size-5 shrink-0 items-center justify-center rounded-full opacity-60 transition-opacity hover:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  return useContext(ToastContext) ?? NOOP_TOAST
}
