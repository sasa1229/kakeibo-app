import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Home from './pages/Home'
import Add from './pages/Add'
import List from './pages/List'
import Calendar from './pages/Calendar'
import Analysis from './pages/Analysis'
import Goals from './pages/Goals'
import Profile from './pages/Profile'
import Friends from './pages/Friends'
import Assets from './pages/Assets'
import InviteAccept from './pages/InviteAccept'
import BottomNav from './components/BottomNav'

const navItems = [
  { path: '/', label: 'ホーム', icon: '🏠' },
  { path: '/list', label: '明細', icon: '📋' },
  { path: '/add', label: '追加', icon: '＋' },
  { path: '/goals', label: '目標', icon: '🎯' },
  { path: '/assets', label: '資産', icon: '💰' },
  { path: '/friends', label: 'フレンド', icon: '👥' },
  { path: '/profile', label: '設定', icon: '👤' },
]

function SideNav({ darkMode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const activeColor = darkMode ? '#e8eaf0' : '#1c1816'
  const inactiveColor = darkMode ? '#8892a4' : '#9a918a'
  const hoverBg = darkMode ? '#1c2030' : '#f5f2ee'
  const activeBg = darkMode ? '#252a3a' : '#f0ede8'

  return (
    <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '16px 12px', flex: 1 }}>
      {navItems.map(item => {
        const active = location.pathname === item.path
        return (
          <button key={item.path} onClick={() => navigate(item.path)} style={{
            display: 'flex', alignItems: 'center', gap: '12px',
            padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer',
            background: active ? activeBg : 'none',
            color: active ? activeColor : inactiveColor,
            fontSize: '14px', fontWeight: active ? '700' : '400',
            textAlign: 'left', transition: 'background 0.15s',
          }}>
            <span style={{ fontSize: '18px', lineHeight: 1 }}>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

// List から月情報を受け取って Add に渡す wrapper
function AddWithMonth(props) {
  const location = useLocation()
  const initialDate = location.state?.month
  return <Add {...props} initialDate={initialDate} />
}

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [darkMode, setDarkMode] = useState(false)
  const [accentColor, setAccentColor] = useState('rose')
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')

  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

useEffect(() => {
  const initAuth = async () => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')

    if (code) {
      await supabase.auth.exchangeCodeForSession(code)
      window.history.replaceState({}, document.title, window.location.pathname)
    }

    const { data: { session } } = await supabase.auth.getSession()
    setSession(session)
    if (session) {
      const { data: prof } = await supabase.from('profiles').select('dark_mode, accent_color').eq('id', session.user.id).single()
      if (prof?.dark_mode) setDarkMode(true)
      if (prof?.accent_color) setAccentColor(prof.accent_color)
    }
    setLoading(false)

    if (session) fetchDarkMode(session.user.id)
  }

  initAuth()

  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    setSession(session)
    if (session) fetchDarkMode(session.user.id)
  })

  return () => subscription.unsubscribe()
}, [])

  async function fetchDarkMode(userId) {
    const { data } = await supabase.from('profiles').select('dark_mode').eq('id', userId).single()
    if (data) setDarkMode(data.dark_mode || false)
  }

  async function toggleDarkMode() {
    const newMode = !darkMode
    setDarkMode(newMode)
    if (session) {
      await supabase.from('profiles').update({ dark_mode: newMode }).eq('id', session.user.id)
    }
  }

  useEffect(() => {
    if (darkMode) {
      document.body.style.background = '#0d0f14'
      document.body.style.color = '#e8eaf0'
    } else {
      document.body.style.background = '#faf8f5'
      document.body.style.color = '#1c1816'
    }
  }, [darkMode])

  if (loading) return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#faf8f5',
      fontSize: '13px', color: '#9a918a', fontFamily: 'monospace'
    }}>
      読み込み中...
    </div>
  )

  if (!session) return <Login />

  const bg = darkMode ? '#0d0f14' : '#faf8f5'
  const sidebarBg = darkMode ? '#141720' : '#ffffff'
  const borderColor = darkMode ? '#252a3a' : '#e8e2da'

  return (
    <BrowserRouter>
      {/* PC: サイドナビ＋メイン、スマホ: 下バー or 左バー */}
      <style>{`
        @media (min-width: 768px) {
          .side-nav { display: flex !important; }
          .main-content { margin-left: 220px; }
        }
        @media (max-width: 767px) {
          .side-nav { display: none !important; }
          .main-content { margin-left: ${navStyle === 'side' ? '64px' : '0'}; }
        }
      `}</style>

      {/* サイドナビ (PC) */}
      <div className="side-nav" style={{
        display: 'none',
        position: 'fixed', top: 0, left: 0, bottom: 0, width: '220px',
        background: sidebarBg, borderRight: `1px solid ${borderColor}`,
        flexDirection: 'column', zIndex: 100, padding: '24px 0',
      }}>
        <div style={{ padding: '0 20px 24px', borderBottom: `1px solid ${borderColor}` }}>
          <div style={{ fontSize: '13px', fontFamily: 'monospace', letterSpacing: '0.1em', color: darkMode ? '#8892a4' : '#9a918a' }}>KAKEIBO</div>
          <div style={{ fontSize: '18px', fontWeight: '700', color: darkMode ? '#e8eaf0' : '#1c1816', marginTop: '2px' }}>家計簿</div>
        </div>
        <SideNav darkMode={darkMode} />
      </div>

      {/* メインコンテンツ */}
      <div className="main-content">
        <Routes>
          <Route path="/" element={<Home session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/add" element={<AddWithMonth session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/list" element={<List session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/calendar" element={<Calendar session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/analysis" element={<Analysis session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/goals" element={<Goals session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/profile" element={<Profile session={session} darkMode={darkMode} toggleDarkMode={toggleDarkMode} setAppAccentColor={setAccentColor} />} />
          <Route path="/friends" element={<Friends session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/assets" element={<Assets session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} />} />
          <Route path="/invite/:token" element={<InviteAccept session={session} />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </div>

      {/* ナビ（スマホ:左サイド / PC:非表示） */}
      <BottomNav darkMode={darkMode} />
    </BrowserRouter>
  )
}