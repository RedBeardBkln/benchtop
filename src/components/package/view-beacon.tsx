'use client'

import { useEffect } from 'react'

/** Tells the firm the link page was opened: once per browser tab session, so reloads don't add views */
export function ViewBeacon({ token }: { token: string }) {
  useEffect(() => {
    const key = `package-viewed:${token}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch { /* storage blocked: log anyway */ }
    fetch(`/api/package/${encodeURIComponent(token)}/viewed`, { method: 'POST', keepalive: true }).catch(() => {})
  }, [token])
  return null
}
