'use client'
import { useEffect, useState } from 'react'

// A suspended tab must also hide a finished scope before any further action.
export function useShareExpiry(until?: string | null): boolean {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!until) return
    const end = Date.parse(until)
    let timer: number
    function update(): void {
      clearTimeout(timer)
      const at = Date.now()
      if (at >= end) setNow(at)
      else timer = window.setTimeout(update, Math.min(end - at, 2147483647))
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [until])
  return !!until && Date.parse(until) <= now
}
