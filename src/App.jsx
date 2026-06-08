import { useEffect, useState, useRef, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import BottomNav, { navItems as bottomNavItems } from './components/BottomNav'
import OfflineBanner from './components/OfflineBanner'
import MessageNotification from './components/MessageNotification'

const Home = lazy(() => import('./pages/Home'))
const Add = lazy(() => import('./pages/Add'))
const List = lazy(() => import('./pages/List'))
const Calendar = lazy(() => import('./pages/Calendar'))
const Analysis = lazy(() => import('./pages/Analysis'))
const Goals = lazy(() => import('./pages/Goals'))
const Profile = lazy(() => import('./pages/Profile'))
const Friends = lazy(() => import('./pages/Friends'))
const Assets = lazy(() => import('./pages/Assets'))
const InviteAccept = lazy(() => import('./pages/InviteAccept'))
const Budget = lazy(() => import('./pages/Budget'))

const PALETTE = {
  rose:   { a: '#c47880', al: '#fdf0f2' },
  sky:    { a: '#5a7898', al: '#eef4fa' },
  green:  { a: '#5a8a78', al: '#eef6f2' },
  yellow: { a: '#a89a30', al: '#faf8e8' },
  orchid: { a: '#8878a8', al: '#f4f0f8' },
  blue:   { a: '#6888a8', al: '#eef4fa' },
  violet: { a: '#987878', al: '#f8f0f0' },
}

const navItems = [
  { path: '/home',    label: 'ホーム',   icon: 'ti-home' },
  { path: '/list',    label: '明細',     icon: 'ti-list' },
  { path: '/goals',   label: '目標',     icon: 'ti-target' },
  { path: '/budget',  label: '予算',     icon: 'ti-wallet' },
  { path: '/add',     label: '追加',     icon: 'ti-plus', isAdd: true },
  { path: '/assets',  label: '資産',     icon: 'ti-building-bank' },
  { path: '/friends', label: 'フレンド', icon: 'ti-users' },
  { path: '/profile', label: '設定',     icon: 'ti-settings' },
]

function SideNav({ darkMode, accentColor }) {
  const location = useLocation()
  const navigate = useNavigate()
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = P.a
  const accentLight = darkMode ? P.a + '22' : P.al
  const ink = darkMode ? '#e8eaf0' : '#1c1816'
  const muted = darkMode ? '#8892a4' : '#9a918a'
  const activeBg = accentLight

  return (
    <nav style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '12px 10px', flex: 1 }}>
      {navItems.map(item => {
        const active = location.pathname === item.path
        if (item.isAdd) {
          return (
            <button key={item.path} onClick={() => navigate(item.path)} style={{
              display: 'flex', alignItems: 'center', gap: '12px',
              padding: '10px 14px', borderRadius: '10px', border: 'none', cursor: 'pointer',
              background: accent, color: '#fff',
              fontSize: '15px', fontWeight: '600', textAlign: 'left',
              margin: '6px 0',
            }}>
              <i className={`ti ${item.icon}`} style={{ fontSize: '18px' }} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          )
        }
        return (
          <button key={item.path} onClick={() => navigate(item.path)} style={{
            display: 'flex', alignItems: 'center', gap: '12px',
            padding: '10px 14px', borderRadius: '10px', border: 'none', cursor: 'pointer',
            background: active ? activeBg : 'none',
            color: active ? accent : muted,
            fontSize: '15px', fontWeight: active ? '600' : '400',
            textAlign: 'left', transition: 'background 0.15s, color 0.15s',
          }}>
            <i className={`ti ${item.icon}`} style={{ fontSize: '18px' }} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

// BottomNavのnavItemsからスワイプ順を自動生成（タブ順を変えたらnavItemsだけ編集でOK）
const SWIPE_PAGE_ORDER = bottomNavItems.map(item => item.path)

function SwipeWrapper({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const ref = useRef(null)
  const touch = useRef({ x: null, y: null, horiz: null, dx: 0 })

  const isEnabled = () => (localStorage.getItem('navStyle') || 'bottom') === 'bottom'

  const getTargetIdx = (dx) => {
    const i = SWIPE_PAGE_ORDER.indexOf(location.pathname)
    if (i < 0) return -1
    if (dx < 0) return i < SWIPE_PAGE_ORDER.length - 1 ? i + 1 : -1
    return i > 0 ? i - 1 : -1
  }

  function onTouchStart(e) {
    if (!isEnabled()) return
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, horiz: null, dx: 0 }
    if (ref.current) ref.current.style.transition = 'none'
  }

  function onTouchMove(e) {
    const s = touch.current
    if (!isEnabled() || s.x === null) return
    const dx = e.touches[0].clientX - s.x
    const dy = e.touches[0].clientY - s.y
    if (s.horiz === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      s.horiz = Math.abs(dx) > Math.abs(dy)
    }
    if (!s.horiz) return
    if (getTargetIdx(dx) < 0) return
    s.dx = dx
    if (ref.current) ref.current.style.transform = `translateX(${dx}px)`
  }

  function onTouchEnd() {
    const s = touch.current
    if (!isEnabled() || s.x === null) return
    const { dx } = s
    touch.current = { x: null, y: null, horiz: null, dx: 0 }

    const nextI = getTargetIdx(dx)
    if (nextI >= 0 && Math.abs(dx) > 70) {
      // ページをスライドアウトしてからナビゲート
      if (ref.current) {
        ref.current.style.transition = 'transform 0.15s ease-in'
        ref.current.style.transform = `translateX(${dx < 0 ? -window.innerWidth : window.innerWidth}px)`
      }
      document.documentElement.dataset.pageDir = dx < 0 ? 'fwd' : 'back'
      setTimeout(() => {
        if (ref.current) {
          ref.current.style.transition = 'none'
          ref.current.style.transform = ''
        }
        navigate(SWIPE_PAGE_ORDER[nextI])
        setTimeout(() => { delete document.documentElement.dataset.pageDir }, 350)
      }, 150)
    } else {
      // スナップバック
      if (ref.current) {
        ref.current.style.transition = 'transform 0.25s cubic-bezier(0.25, 1, 0.5, 1)'
        ref.current.style.transform = ''
        setTimeout(() => { if (ref.current) ref.current.style.transition = '' }, 260)
      }
    }
  }

  return (
    <div ref={ref}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{ touchAction: 'pan-y', willChange: 'transform', overflowX: 'hidden' }}>
      {children}
    </div>
  )
}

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
  const [unreadMessages, setUnreadMessages] = useState([])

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
    }
    initAuth()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session) fetchDarkMode(session.user.id)
    })
    return () => subscription.unsubscribe()
  }, [])

  async function fetchDarkMode(userId) {
    const { data } = await supabase.from('profiles').select('dark_mode, accent_color').eq('id', userId).single()
    if (data) {
      setDarkMode(data.dark_mode || false)
      if (data.accent_color) setAccentColor(data.accent_color)
    }
  }

  async function toggleDarkMode() {
    const newMode = !darkMode
    setDarkMode(newMode)
    if (session) await supabase.from('profiles').update({ dark_mode: newMode }).eq('id', session.user.id)
  }

  // 未読メッセージをポーリング（30秒ごと）
  useEffect(() => {
    if (!session) return
    async function checkUnread() {
      const userId = session.user.id

      // 自分宛のメッセージを全件取得
      const { data: msgs } = await supabase
        .from('friend_comments')
        .select('id, from_user_id, content, created_at')
        .eq('to_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50)

      if (!msgs || msgs.length === 0) { setUnreadMessages([]); return }

      // 既読管理：localStorageで既読済みIDセットを管理
      const readIdsRaw = localStorage.getItem('readMessageIds')
      const readIds = readIdsRaw ? new Set(JSON.parse(readIdsRaw).map(String)) : new Set()

      const unread = msgs.filter(m => !readIds.has(String(m.id)))
      if (unread.length === 0) { setUnreadMessages([]); return }

      // 送信者名を取得
      const senderIds = [...new Set(unread.map(m => m.from_user_id))]
      const { data: profiles } = await supabase
        .from('profiles').select('id, display_name, avatar_emoji').in('id', senderIds)

      const withNames = unread.map(m => ({
        ...m,
        senderName: profiles?.find(p => p.id === m.from_user_id)?.display_name || 'フレンド',
        senderAvatar: profiles?.find(p => p.id === m.from_user_id)?.avatar_emoji || '🐱',
      }))
      setUnreadMessages(withNames)
    }
    checkUnread()
    const interval = setInterval(checkUnread, 30000)
    return () => clearInterval(interval)
  }, [session])

  // フレンドページを開いたら既読にする（IDベース）
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const handleFriendsVisit = () => {
        // 現在の未読メッセージIDを全部既読に
        setUnreadMessages(prev => {
          if (prev.length > 0) {
            const readIdsRaw = localStorage.getItem('readMessageIds')
            const readIds = readIdsRaw ? JSON.parse(readIdsRaw) : []
            const newReadIds = [...new Set([...readIds, ...prev.map(m => m.id)])]
            // 古すぎるIDは削除（最大200件）
            const trimmed = newReadIds.slice(-200)
            localStorage.setItem('readMessageIds', JSON.stringify(trimmed))
          }
          return []
        })
      }
      window.addEventListener('friendsPageVisited', handleFriendsVisit)
      return () => window.removeEventListener('friendsPageVisited', handleFriendsVisit)
    }
  }, [])

  useEffect(() => {
    document.body.style.background = darkMode ? '#0d0f14' : '#faf8f5'
    document.body.style.color = darkMode ? '#e8eaf0' : '#1c1816'
  }, [darkMode])

  useEffect(() => {
    function syncNavStyle() {
      const s = window.innerWidth >= 768 ? 'side' : 'bottom'
      if (localStorage.getItem('navStyle') !== s) {
        localStorage.setItem('navStyle', s)
        window.dispatchEvent(new Event('navStyleChange'))
      }
    }
    syncNavStyle()
    window.addEventListener('resize', syncNavStyle)
    return () => window.removeEventListener('resize', syncNavStyle)
  }, [])

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#faf8f5', fontSize: '13px', color: '#9a918a', fontFamily: 'monospace' }}>
      読み込み中...
    </div>
  )

  if (!session) return <Login />

  const P = PALETTE[accentColor] || PALETTE.rose
  const sidebarBg = darkMode ? '#141720' : '#ffffff'
  const borderColor = darkMode ? '#252a3a' : '#e8e2da'
  const ink = darkMode ? '#e8eaf0' : '#1c1816'
  const muted = darkMode ? '#8892a4' : '#9a918a'

  const commonProps = { session, darkMode, accentColor, setAccentColor }

  return (
    <BrowserRouter>
      <style>{`
        @media (min-width: 768px) {
          .pc-sidenav { display: flex !important; }
          .main-content { margin-left: 220px; }
        }
        @media (max-width: 767px) {
          .pc-sidenav { display: none !important; }
          .main-content { margin-left: 0; }
        }
        @keyframes pageIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes slideFromRight {
          from { opacity: 0.3; transform: translateX(45vw); }
          to   { opacity: 1;   transform: translateX(0); }
        }
        @keyframes slideFromLeft {
          from { opacity: 0.3; transform: translateX(-45vw); }
          to   { opacity: 1;   transform: translateX(0); }
        }
        .page-root { animation: pageIn 0.22s ease; }
        html[data-page-dir="fwd"]  .page-root { animation: slideFromRight 0.22s ease; }
        html[data-page-dir="back"] .page-root { animation: slideFromLeft  0.22s ease; }
        @keyframes shimmer {
          0%   { background-position: -600px 0; }
          100% { background-position:  600px 0; }
        }
        .sk {
          background: linear-gradient(90deg, #ece8e2 25%, #f5f2ee 50%, #ece8e2 75%);
          background-size: 1200px 100%;
          animation: shimmer 1.5s infinite linear;
          border-radius: 6px;
        }
        .sk-dark {
          background: linear-gradient(90deg, #1e2334 25%, #252e42 50%, #1e2334 75%);
          background-size: 1200px 100%;
          animation: shimmer 1.5s infinite linear;
          border-radius: 6px;
        }
      `}</style>

      {/* PC サイドナビ */}
      <div className="pc-sidenav" style={{
        display: 'none',
        position: 'fixed', top: 0, left: 0, bottom: 0, width: '220px',
        background: sidebarBg, borderRight: `1px solid ${borderColor}`,
        flexDirection: 'column', zIndex: 100,
      }}>
        {/* ロゴ */}
        <div style={{ padding: '24px 20px 16px', borderBottom: `1px solid ${borderColor}` }}>
          <div style={{ fontSize: '11px', fontFamily: 'monospace', letterSpacing: '0.1em', color: muted }}>KAKEIBO</div>
          <div style={{ fontSize: '20px', fontWeight: '700', color: ink, marginTop: '2px' }}>家計簿</div>
        </div>
        <SideNav darkMode={darkMode} accentColor={accentColor} />
        {/* ユーザー情報 */}
        <div style={{ padding: '12px 16px', borderTop: `1px solid ${borderColor}`, fontSize: '12px', color: muted }}>
          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {session.user.email}
          </div>
        </div>
      </div>

      {/* メインコンテンツ */}
      <SwipeWrapper>
        <div className="main-content">
          <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', color: '#9a918a' }}>読み込み中...</div>}>
            <Routes>
              <Route path="/" element={<Navigate to="/add" replace />} />
              <Route path="/home" element={<Home {...commonProps} setAccentColor={setAccentColor} />} />
              <Route path="/add" element={<AddWithMonth {...commonProps} />} />
              <Route path="/list" element={<List {...commonProps} />} />
              <Route path="/calendar" element={<Calendar {...commonProps} />} />
              <Route path="/analysis" element={<Analysis {...commonProps} />} />
              <Route path="/goals" element={<Goals {...commonProps} />} />
              <Route path="/profile" element={<Profile session={session} darkMode={darkMode} toggleDarkMode={toggleDarkMode} setAppAccentColor={setAccentColor} />} />
              <Route path="/friends" element={<Friends {...commonProps} />} />
              <Route path="/assets" element={<Assets {...commonProps} />} />
              <Route path="/budget" element={<Budget {...commonProps} />} />
              <Route path="/invite/:token" element={<InviteAccept session={session} />} />
              <Route path="*" element={<Navigate to="/add" />} />
            </Routes>
          </Suspense>
        </div>
      </SwipeWrapper>

      {/* 未読メッセージ通知（PC/スマホ両対応） */}
      <MessageNotification
        session={session}
        darkMode={darkMode}
        accentColor={accentColor}
        unreadMessages={unreadMessages}
      />

      {/* スマホ用BottomNav */}
      <BottomNav darkMode={darkMode} accentColor={accentColor} unreadCount={unreadMessages.length} />
      <OfflineBanner />
    </BrowserRouter>
  )
}
