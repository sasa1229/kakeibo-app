import { useState, useEffect } from 'react'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import db from '../lib/localDb'

export default function OfflineBanner() {
  const isOnline = useOnlineStatus()
  const [pendingCount, setPendingCount] = useState(0)
  const [justSynced, setJustSynced] = useState(false)

  useEffect(() => {
    const check = async () => { try { setPendingCount(await db.pending.count()) } catch {} }
    check()
    const interval = setInterval(check, 3000)
    return () => clearInterval(interval)
  }, [isOnline])

  useEffect(() => {
    const handler = () => {
      setJustSynced(true)
      setPendingCount(0)
      setTimeout(() => setJustSynced(false), 3000)
    }
    window.addEventListener('offline-sync-complete', handler)
    return () => window.removeEventListener('offline-sync-complete', handler)
  }, [])

  if (isOnline && !justSynced) return null

  if (justSynced) return (
    <div style={{
      position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, pointerEvents: 'none',
      background: 'rgba(45, 106, 79, 0.82)', color: '#fff',
      backdropFilter: 'blur(8px)',
      padding: '5px 14px', borderRadius: '20px',
      fontSize: '12px', fontWeight: 600,
      boxShadow: '0 2px 10px rgba(0,0,0,0.15)',
      whiteSpace: 'nowrap',
      animation: 'slideDown 0.2s ease',
    }}>
      ✅ 同期しました
    </div>
  )

  return (
    <div style={{
      position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, pointerEvents: 'none',
      background: 'rgba(120, 90, 20, 0.72)', color: '#fff',
      backdropFilter: 'blur(8px)',
      padding: '5px 14px', borderRadius: '20px',
      fontSize: '12px', fontWeight: 600,
      boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
      display: 'flex', alignItems: 'center', gap: '6px',
      whiteSpace: 'nowrap',
    }}>
      <span>📡 オフライン</span>
      {pendingCount > 0 && (
        <span style={{
          background: 'rgba(0,0,0,0.25)', padding: '1px 7px',
          borderRadius: '10px', fontSize: '11px',
        }}>
          {pendingCount}件待機中
        </span>
      )}
    </div>
  )
}
