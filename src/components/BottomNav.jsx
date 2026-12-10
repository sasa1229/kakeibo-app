import { useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { getReadableColors } from '../lib/theme'

// スマホ下バー：5タブ構成
// スワイプ順もここから自動生成されるので、変更はここだけでOK
export const navItems = [
  { path: '/home',     label: 'ホーム',     iconKey: 'home' },
  { path: '/list',     label: '明細',       iconKey: 'list' },
  { path: '/add',      label: '追加',       iconKey: 'add', isAdd: true },
  { path: '/budget',   label: '予算',       iconKey: 'budget' },
  { path: '/assets',   label: '資産',       iconKey: 'assets' },
]

const sideNavItems = [
  { path: '/home',     label: 'ホーム',     iconKey: 'home' },
  { path: '/list',     label: '明細',       iconKey: 'list' },
  { path: '/budget',   label: '予算',       iconKey: 'budget' },
  { path: '/add',      label: '追加',       iconKey: 'add', isAdd: true },
  { path: '/assets',   label: '資産',       iconKey: 'assets' },
  { path: '/profile',  label: '設定',       iconKey: 'settings' },
]


export function NavIcon({ iconKey, size = 22 }) {
  const p = { width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24' }
  switch (iconKey) {
    case 'home':
      return (
        <svg {...p}>
          <path d="M3 9.5L12 3L21 9.5V20a1 1 0 01-1 1H5a1 1 0 01-1-1V9.5z"/>
          <path d="M9 21V12h6v9"/>
        </svg>
      )
    case 'calendar':
      return (
        <svg {...p}>
          <rect x="3" y="4" width="18" height="18" rx="2"/>
          <line x1="16" y1="2" x2="16" y2="6"/>
          <line x1="8" y1="2" x2="8" y2="6"/>
          <line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
      )
    case 'list':
      return (
        <svg {...p}>
          <line x1="8" y1="6" x2="21" y2="6"/>
          <line x1="8" y1="12" x2="21" y2="12"/>
          <line x1="8" y1="18" x2="21" y2="18"/>
          <circle cx="3" cy="6" r="1" fill="currentColor" stroke="none"/>
          <circle cx="3" cy="12" r="1" fill="currentColor" stroke="none"/>
          <circle cx="3" cy="18" r="1" fill="currentColor" stroke="none"/>
        </svg>
      )
    case 'add':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      )
    case 'assets':
      return (
        <svg {...p}>
          <line x1="3" y1="21" x2="21" y2="21"/>
          <line x1="3" y1="10" x2="21" y2="10"/>
          <line x1="5" y1="10" x2="5" y2="21"/>
          <line x1="8" y1="10" x2="8" y2="21"/>
          <line x1="11" y1="10" x2="11" y2="21"/>
          <line x1="13" y1="10" x2="13" y2="21"/>
          <line x1="16" y1="10" x2="16" y2="21"/>
          <line x1="19" y1="10" x2="19" y2="21"/>
          <polygon points="12,3 3,10 21,10"/>
        </svg>
      )
    case 'settings':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="3"/>
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
        </svg>
      )
    case 'budget':
      return (
        <svg {...p}>
          <rect x="2" y="5" width="20" height="14" rx="2"/>
          <line x1="2" y1="10" x2="22" y2="10"/>
          <circle cx="17" cy="15" r="1.5" fill="currentColor" stroke="none"/>
        </svg>
      )
    default:
      return null
  }
}

export default function BottomNav({ darkMode, accentColor = 'rose' }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')

  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  const { accent, muted: inactiveColor } = getReadableColors(darkMode, accentColor)
  const bg = darkMode ? '#141720' : '#ffffff'
  const border = darkMode ? '#252a3a' : '#e8e2da'
  const activeColor = accent

  function handleNav(path) {
    if (path === '/add') {
      const month = sessionStorage.getItem('listMonth')
      if (month) { navigate('/add', { state: { month } }); return }
    }
    navigate(path)
  }

  // ========== 左バー ==========
  if (navStyle === 'side') {
    return (
      <>
        <style>{`
          @media (min-width: 768px) { .mobile-sidenav { display: none !important; } }
          .side-btn-item { transition: background 0.15s, color 0.15s; }
          .side-btn-item:active { transform: scale(0.93); }
        `}</style>
        <div className="mobile-sidenav" style={{
          position: 'fixed', top: 0, left: 0, bottom: 0, width: '62px',
          background: bg, borderRight: '0.5px solid ' + border,
          zIndex: 100, display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}>
          {sideNavItems.map(item => {
            const active = location.pathname === item.path
            if (item.isAdd) {
              return (
                <button key={item.path} onClick={() => handleNav(item.path)} className="side-btn-item" style={{
                  width: '62px', height: '56px', background: 'none', border: 'none', cursor: 'pointer',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
                }}>
                  <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px ' + accent + '55', border: '2.5px solid ' + bg, color: '#fff' }}>
                    <NavIcon iconKey="add" size={19} />
                  </div>
                  <span style={{ fontSize: '13px', color: active ? accent : inactiveColor }}>{item.label}</span>
                </button>
              )
            }
            return (
              <button key={item.path} onClick={() => handleNav(item.path)} className="side-btn-item" style={{
                width: '62px', height: '56px', background: active ? accent + '18' : 'none',
                border: 'none', cursor: 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
                color: active ? activeColor : inactiveColor,
                borderLeft: active ? '2.5px solid ' + accent : '2.5px solid transparent',
                position: 'relative',
              }}>
                <NavIcon iconKey={item.iconKey} size={20} />
                <span style={{ fontSize: '13px', fontWeight: active ? '600' : '400' }}>{item.label}</span>
              </button>
            )
          })}
        </div>
      </>
    )
  }

  // ========== 下バー ==========
  return (
    <>
      <style>{`
        @media (min-width: 768px) { .mobile-bottomnav { display: none !important; } }
        .nav-btn-item { transition: color 0.15s; }
        .nav-btn-item:active { transform: scale(0.92); }
      `}</style>
      <div className="mobile-bottomnav" style={{
        position: 'fixed', bottom: 0, left: 0, right: 0,
        height: 'calc(62px + env(safe-area-inset-bottom, 0px))',
        background: bg, borderTop: '0.5px solid ' + border,
        zIndex: 100, display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
      }}>
        <nav style={{ display: 'flex', width: '100%', maxWidth: '560px', height: '62px', alignItems: 'center' }}>
          {navItems.map(item => {
            const active = location.pathname === item.path
            if (item.isAdd) {
              return (
                <button key={item.path} onClick={() => handleNav(item.path)} className="nav-btn-item" style={{
                  flex: 1, height: '62px', background: 'none', border: 'none', cursor: 'pointer',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
                }}>
                  <div style={{
                    width: '46px', height: '46px', borderRadius: '50%',
                    background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    marginTop: '-18px', border: '3px solid ' + bg,
                    boxShadow: '0 2px 8px ' + accent + '55',
                    color: '#fff',
                  }}>
                    <NavIcon iconKey="add" size={24} />
                  </div>
                  <span style={{ fontSize: '13px', color: active ? accent : inactiveColor }}>{item.label}</span>
                </button>
              )
            }
            return (
              <button key={item.path} onClick={() => handleNav(item.path)} className="nav-btn-item" style={{
                flex: 1, height: '62px', background: 'none', border: 'none', cursor: 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
                color: active ? activeColor : inactiveColor,
                borderTop: active ? '2px solid ' + accent : '2px solid transparent',
                position: 'relative',
              }}>
                {active
                  ? <span className="nav-pop"><NavIcon iconKey={item.iconKey} size={22} /></span>
                  : <NavIcon iconKey={item.iconKey} size={22} />}
                <span style={{ fontSize: '13px', fontWeight: active ? '700' : '400' }}>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </>
  )
}
