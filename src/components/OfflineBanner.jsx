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
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999,
      background: '#2d6a4f', color: '#fff',
      padding: '8px 16px', textAlign: 'center', fontSize: '13px',
    }}>
      ✅ オフライン中のデータを同期しました
    </div>
  )

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999,
      background: '#b8860b', color: '#fff',
      padding: '8px 16px', fontSize: '13px',
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
    }}>
      <span>📡 オフライン中</span>
      {pendingCount > 0 && (
        <span style={{ background: 'rgba(0,0,0,0.2)', padding: '2px 8px', borderRadius: '10px', fontSize: '11px' }}>
          {pendingCount}件の操作を同期待ち
        </span>
      )}
    </div>
  )
}
