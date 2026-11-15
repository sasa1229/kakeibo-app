import { useState, useEffect } from 'react'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import db from '../lib/localDb'

export default function OfflineBanner() {
  const isOnline = useOnlineStatus()
  const [pendingCount, setPendingCount] = useState(0)
  const [justSynced, setJustSynced] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)

  useEffect(() => {
    const check = async () => {
      try {
        setPendingCount(await db.pending.count())
      } catch (error) {
        console.warn('同期待ち件数を取得できませんでした', error)
      }
    }
    check()
    const interval = setInterval(check, 3000)
    return () => clearInterval(interval)
  }, [isOnline])

  useEffect(() => {
    const handler = () => {
      setSyncFailed(false)
      setJustSynced(true)
      setPendingCount(0)
      setTimeout(() => setJustSynced(false), 3000)
    }
    window.addEventListener('offline-sync-complete', handler)
    const failedHandler = () => {
      setJustSynced(false)
      setSyncFailed(true)
    }
    window.addEventListener('offline-sync-failed', failedHandler)
    return () => {
      window.removeEventListener('offline-sync-complete', handler)
      window.removeEventListener('offline-sync-failed', failedHandler)
    }
  }, [])

  if (isOnline && !justSynced && !syncFailed) return null

  if (justSynced) return (
    <div style={{
      position: 'fixed', top: 'env(safe-area-inset-top, 0px)', left: 0, right: 0, zIndex: 9999,
      background: '#2d6a4f', color: '#fff',
      padding: '8px 16px', textAlign: 'center', fontSize: '13px',
    }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: '6px', flexShrink: 0 }}><polyline points="20 6 9 17 4 12"/></svg>
      オフライン中のデータを同期しました
    </div>
  )

  return (
    <div style={{
      position: 'fixed', top: 'env(safe-area-inset-top, 0px)', left: 0, right: 0, zIndex: 9999,
      background: syncFailed ? '#b42318' : '#b8860b', color: '#fff',
      padding: '8px 16px', fontSize: '13px',
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
    }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flexShrink: 0 }}><line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.56 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20" strokeWidth="3"/></svg>
      <span>{syncFailed ? '同期できなかった操作があります' : 'オフライン中'}</span>
      {pendingCount > 0 && (
        <span style={{ background: 'rgba(0,0,0,0.2)', padding: '2px 8px', borderRadius: '12px', fontSize: '12px' }}>
          {pendingCount}件の操作を同期待ち
        </span>
      )}
    </div>
  )
}
