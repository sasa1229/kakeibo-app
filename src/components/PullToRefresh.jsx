import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { getReadableColors, getTheme } from '../lib/theme'

// 画面の一番上で下に引っ張って離すと、表示中の画面が最新の内容を読み込み直す（'app-refresh' を受け取った画面が再読み込み）
const REFRESH_PATHS = new Set(['/home', '/list', '/budget', '/assets'])
const TRIGGER = 64

export default function PullToRefresh({ darkMode, accentColor }) {
  const location = useLocation()
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startY = useRef(null)
  const pullRef = useRef(0)
  // 選択画面・詳細画面を開いているときは使わない
  const enabled = REFRESH_PATHS.has(location.pathname) && !Object.values(location.state || {}).some(Boolean)

  useEffect(() => {
    if (!enabled) return undefined
    const setDistance = value => { pullRef.current = value; setPull(value) }
    const onStart = event => {
      startY.current = window.scrollY <= 0 && event.touches.length === 1 ? event.touches[0].clientY : null
    }
    const onMove = event => {
      if (startY.current === null) return
      const distance = event.touches[0].clientY - startY.current
      if (distance <= 0 || window.scrollY > 0) { setDistance(0); return }
      setDistance(Math.min(100, distance * 0.5))
    }
    const onEnd = () => {
      if (startY.current !== null && pullRef.current >= TRIGGER) {
        setRefreshing(true)
        window.dispatchEvent(new Event('app-refresh'))
        setTimeout(() => setRefreshing(false), 900)
      }
      startY.current = null
      setDistance(0)
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [enabled])

  if (!enabled || (pull === 0 && !refreshing)) return null
  const { surface, border, ink } = getTheme(darkMode, accentColor)
  const { accent } = getReadableColors(darkMode, accentColor)
  const ready = pull >= TRIGGER
  return (
    <div role="status" style={{
      position: 'fixed', top: `calc(env(safe-area-inset-top, 0px) + ${refreshing ? 12 : Math.max(0, pull - 30)}px)`, left: '50%', transform: 'translateX(-50%)',
      zIndex: 600, background: surface, border: `1px solid ${border}`, borderRadius: '999px', padding: '6px 14px',
      fontSize: '14px', fontWeight: '700', color: refreshing || ready ? accent : ink, boxShadow: '0 2px 10px rgba(0,0,0,0.12)', pointerEvents: 'none',
    }}>
      {refreshing ? '更新中…' : ready ? '↑ 離すと更新' : '↓ 引っ張って更新'}
    </div>
  )
}
