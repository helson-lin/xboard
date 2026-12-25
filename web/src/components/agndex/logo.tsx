import type { SVGProps } from 'react'
import { cn } from '@/lib/utils'

/**
 * XBoard brand emblem — "Architectural Interlocking X".
 * 0.92:1 vertical poise, 58.4deg editorial slope, 11.3% negative-space channel.
 */
export const XBoardLogo = ({ className, ...props }: SVGProps<SVGSVGElement>) => (
  <svg
    width={24}
    height={24}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={cn('size-6', className)}
    {...props}
  >
    <path d="M9 6H23L55 58H41L9 6Z" fill="currentColor" />
    <path
      d="M42 6H55L43.25 25.09L36.75 14.53L42 6Z"
      fill="var(--brand, #5e6e16)"
    />
    <path d="M22 58H9L20.75 38.91L27.25 49.47L22 58Z" fill="currentColor" />
  </svg>
)

export const AgndexLogo = XBoardLogo
