import { useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'

const navItems = [
  { path: '/', label: 'ホーム', icon: '🏠' },
  { path: '/list', label: '明細', icon: '📋' },
  { path: '/add', label: '追加', icon: '＋' },
  { path: '/goals', label: '目標', icon: '🎯' },
  { path: '/assets', label: '資産', icon: '💰' },
  { path: '/profile', label: '設定', icon: '👤' },
]

export default function BottomNav({ darkMode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')

  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  // /add への遷移：/list にいるときは sessionStorage の月情報を乗せる
  function handleNav(path) {
    if (path === '/add') {
      const month = sessionStorage.getItem('listMonth')
      if (month) {
        navigate('/add', { state: { month } })
        return
      }
    }
    navigate(path)
  }

  const bg = darkMode ? '#141720' : '#ffffff'
  const borderColor = darkMode ? '#252a3a' : '#e8e2da'
  const activeColor = darkMode ? '#e8eaf0' : '#1c1816'
  const inactiveColor = darkMode ? '#8892a4' : '#b8b0a8'
  const activeBg = darkMode ? '#252a3a' : '#f0ede8'

  // PC（768px以上）では何も表示しない
  if (typeof window !== 'undefined' && window.innerWidth >= 768) return null

  // 左バーモード（スマホのみ）
  if (navStyle === 'side') {
    return (
      <>
        <style>{`@media (min-width: 768px) { .mobile-sidenav { display: none !important; } }`}</style>
        <div className="mobile-sidenav" style={{
          position: 'fixed', top: 0, left: 0, bottom: 0, width: '64px',
          background: bg, borderRight: `1px solid ${borderColor}`,
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', paddingTop: '0', zIndex: 100, gap: '2px',
        }}>
          {navItems.map(item => {
            const active = location.pathname === item.path
            return (
              <button key={item.path} onClick={() => handleNav(item.path)} style={{
                width: '52px', height: '52px', borderRadius: '12px',
                background: active ? activeBg : 'none',
                border: 'none', cursor: 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px',
                color: active ? activeColor : inactiveColor,
                transition: 'background 0.15s, color 0.15s',
              }}>
                <span style={{ fontSize: item.path === '/add' ? '20px' : '18px', lineHeight: 1 }}>{item.icon}</span>
                <span style={{ fontSize: '8px', letterSpacing: '0.03em', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{item.label}</span>
              </button>
            )
          })}
        </div>
      </>
    )
  }

  // 下バーモード（スマホのみ）
  return (
    <>
      <style>{`@media (min-width: 768px) { .mobile-bottomnav { display: none !important; } }`}</style>
      <div className="mobile-bottomnav" style={{
        position: 'fixed', bottom: 0, left: 0, right: 0,
        height: 'calc(60px + env(safe-area-inset-bottom, 0px))',
        background: bg, borderTop: `0.5px solid ${borderColor}`,
        zIndex: 100, display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
      }}>
        <nav style={{ display: 'flex', width: '100%', maxWidth: '480px', height: '60px' }}>
          {navItems.map(item => {
            const active = location.pathname === item.path
            return (
              <button key={item.path} onClick={() => handleNav(item.path)} style={{
                flex: 1, height: '60px', background: 'none', border: 'none', cursor: 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px',
                color: active ? activeColor : inactiveColor,
                borderTop: active ? `2px solid ${activeColor}` : '2px solid transparent',
                transition: 'color 0.15s',
              }}>
                <span style={{ fontSize: item.path === '/add' ? '22px' : '18px', lineHeight: 1 }}>{item.icon}</span>
                <span style={{ fontSize: '9px', letterSpacing: '0.06em', whiteSpace: 'nowrap', fontFamily: 'monospace' }}>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </>
  )
}
