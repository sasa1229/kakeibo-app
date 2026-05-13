import { useLocation, useNavigate } from 'react-router-dom'

const navItems = [
  { path: '/', label: 'ホーム', icon: '⌂' },
  { path: '/list', label: '明細', icon: '≡' },
  { path: '/add', label: '追加', icon: '＋' },
  { path: '/goals', label: '目標', icon: '◎' },
  { path: '/profile', label: '設定', icon: '人' },
]

export default function BottomNav({ darkMode }) {
  const location = useLocation()
  const navigate = useNavigate()

  const bg = darkMode ? '#141720' : '#ffffff'
  const borderColor = darkMode ? '#252a3a' : '#e8e2da'
  const activeColor = darkMode ? '#e8eaf0' : '#1c1816'
  const inactiveColor = darkMode ? '#8892a4' : '#b8b0a8'

  return (
    <nav style={{
      position: 'fixed', bottom: 0, left: 0, right: 0,
      background: bg,
      borderTop: `0.5px solid ${borderColor}`,
      display: 'flex', zIndex: 100,
      paddingBottom: 'env(safe-area-inset-bottom)',
      maxWidth: '480px',
      margin: '0 auto',
      left: '50%',
      transform: 'translateX(-50%)',
      width: '100%',
    }}>
      {navItems.map(item => {
        const active = location.pathname === item.path
        return (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            style={{
              flex: 1,
              padding: '10px 2px 12px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '4px',
              color: active ? activeColor : inactiveColor,
              borderTop: active ? `2px solid ${activeColor}` : '2px solid transparent',
              transition: 'color 0.15s',
            }}
          >
            <span style={{
              fontSize: item.path === '/add' ? '22px' : '18px',
              lineHeight: 1,
              fontWeight: item.path === '/add' ? '300' : '400',
              fontFamily: 'monospace',
            }}>{item.icon}</span>
            <span style={{
              fontSize: '9px',
              letterSpacing: '0.06em',
              whiteSpace: 'nowrap',
              fontFamily: 'monospace',
            }}>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}