import { useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'

const navItems = [
  { path: '/',         label: 'ホーム',  icon: 'ti-home' },
  { path: '/list',     label: '明細',    icon: 'ti-list' },
  { path: '/add',      label: '追加',    icon: 'ti-plus', isAdd: true },
  { path: '/goals',    label: '目標',    icon: 'ti-target' },
  { path: '/assets',   label: '資産',    icon: 'ti-building-bank' },
  { path: '/profile',  label: '設定',    icon: 'ti-settings' },
]

export default function BottomNav({ darkMode, accentColor = 'rose' }) {
  const location = useLocation()
  const navigate = useNavigate()

  const PALETTE = {
    rose:   '#c47880', sky: '#5a7898', green: '#5a8a78',
    yellow: '#a89a30', orchid: '#8878a8', blue: '#6888a8', violet: '#987878',
  }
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
        background: bg, borderTop: `0.5px solid ${border}`,
        zIndex: 100, display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
      }}>
        <nav style={{ display: 'flex', width: '100%', maxWidth: '480px', height: '62px', alignItems: 'center' }}>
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
                    marginTop: '-18px', border: `3px solid ${bg}`,
                    boxShadow: `0 2px 8px ${accent}55`,
                  }}>
                    <i className={`ti ${item.icon}`} style={{ fontSize: '22px', color: '#fff' }} aria-hidden="true" />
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
                borderTop: active ? `2px solid ${accent}` : '2px solid transparent',
              }}>
                <i className={`ti ${item.icon}`} style={{ fontSize: '20px' }} aria-hidden="true" />
                <span style={{ fontSize: '9px', fontFamily: 'monospace', letterSpacing: '0.04em', fontWeight: active ? '600' : '400' }}>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </>
  )
}
