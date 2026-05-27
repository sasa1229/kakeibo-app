import { useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'

// 下バー：フレンド追加・追加が真ん中（7タブ）
const navItems = [
  { path: '/home',     label: 'ホーム',   icon: 'ti-home' },
  { path: '/list',     label: '明細',     icon: 'ti-list' },
  { path: '/friends',  label: 'フレンド', icon: 'ti-users' },
  { path: '/add',      label: '追加',     icon: 'ti-plus', isAdd: true },
  { path: '/goals',    label: '目標',     icon: 'ti-target' },
  { path: '/assets',   label: '資産',     icon: 'ti-building-bank' },
  { path: '/profile',  label: '設定',     icon: 'ti-settings' },
]

const sideNavItems = [
  { path: '/home',     label: 'ホーム',   icon: 'ti-home' },
  { path: '/list',     label: '明細',     icon: 'ti-list' },
  { path: '/goals',    label: '目標',     icon: 'ti-target' },
  { path: '/add',      label: '追加',     icon: 'ti-plus', isAdd: true },
  { path: '/assets',   label: '資産',     icon: 'ti-building-bank' },
  { path: '/friends',  label: 'フレンド', icon: 'ti-users' },
  { path: '/profile',  label: '設定',     icon: 'ti-settings' },
]

const PALETTE = {
  rose: '#c47880', sky: '#5a7898', green: '#5a8a78',
  yellow: '#a89a30', orchid: '#8878a8', blue: '#6888a8', violet: '#987878',
}

export default function BottomNav({ darkMode, accentColor = 'rose', unreadCount = 0 }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')

  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  const accent = PALETTE[accentColor] || PALETTE.rose
  const bg = darkMode ? '#141720' : '#ffffff'
  const border = darkMode ? '#252a3a' : '#e8e2da'
  const activeColor = accent
  const inactiveColor = darkMode ? '#5a6070' : '#c0b8b0'

  function handleNav(path) {
    if (path === '/add') {
      const month = sessionStorage.getItem('listMonth')
      if (month) { navigate('/add', { state: { month } }); return }
    }
    navigate(path)
  }

  // バッジコンポーネント
  const Badge = () => unreadCount > 0 ? (
    <div style={{
      position: 'absolute', top: '4px', right: '50%', transform: 'translateX(10px)',
      minWidth: '16px', height: '16px', borderRadius: '8px',
      background: '#ef4444', border: `2px solid ${bg}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: '9px', color: '#fff', fontWeight: '700',
    }}>{unreadCount > 9 ? '9+' : unreadCount}</div>
  ) : null

  // ========== 左バー ==========
  if (navStyle === 'side') {
    return (
      <>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css" />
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
            const isFriends = item.path === '/friends'
            if (item.isAdd) {
              return (
                <button key={item.path} onClick={() => handleNav(item.path)} className="side-btn-item" style={{
                  width: '62px', height: '56px', background: 'none', border: 'none', cursor: 'pointer',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
                }}>
                  <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px ' + accent + '55', border: '2.5px solid ' + bg }}>
                    <i className={'ti ' + item.icon} style={{ fontSize: '19px', color: '#fff' }} />
                  </div>
                  <span style={{ fontSize: '8px', color: active ? accent : inactiveColor, fontFamily: 'monospace' }}>{item.label}</span>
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
                <i className={'ti ' + item.icon} style={{ fontSize: '20px' }} />
                {isFriends && <Badge />}
                <span style={{ fontSize: '8px', fontFamily: 'monospace', fontWeight: active ? '600' : '400' }}>{item.label}</span>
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
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css" />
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
            const isFriends = item.path === '/friends'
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
                  }}>
                    <i className={'ti ' + item.icon} style={{ fontSize: '22px', color: '#fff' }} />
                  </div>
                  <span style={{ fontSize: '9px', color: active ? accent : inactiveColor, fontFamily: 'monospace', letterSpacing: '0.04em' }}>{item.label}</span>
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
                <i className={'ti ' + item.icon} style={{ fontSize: '20px' }} />
                {isFriends && <Badge />}
                <span style={{ fontSize: '9px', fontFamily: 'monospace', letterSpacing: '0.04em', fontWeight: active ? '600' : '400' }}>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </>
  )
}
