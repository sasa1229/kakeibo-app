import { useLocation, useNavigate } from 'react-router-dom'

const navItems = [
  { path: '/', label: 'ホーム', icon: '🏠' },
  { path: '/add', label: '追加', icon: '＋' },
  { path: '/list', label: '明細', icon: '📋' },
  { path: '/calendar', label: 'カレンダー', icon: '📅' },
  { path: '/analysis', label: '分析', icon: '📊' },
  { path: '/goals', label: '目標', icon: '🎯' },
  { path: '/friends', label: 'フレンド', icon: '👥' },
  { path: '/profile', label: 'プロフィール', icon: '👤' },
]

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <nav style={{
      position: 'fixed', bottom: 0, left: 0, right: 0,
      background: '#fff', borderTop: '1px solid #e8e2da',
      display: 'flex', zIndex: 100,
      paddingBottom: 'env(safe-area-inset-bottom)',
    }}>
      {navItems.map(item => {
        const active = location.pathname === item.path
        return (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            style={{
              flex: 1,
              padding: '8px 2px 10px',
              background: 'none', border: 'none', cursor: 'pointer',
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', gap: '3px',
              color: active ? '#2d6a4f' : '#9a918a',
              borderTop: active ? '2px solid #2d6a4f' : '2px solid transparent',
            }}
          >
            <span style={{ fontSize: '16px', lineHeight: 1 }}>{item.icon}</span>
            <span style={{ fontSize: '8px', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}