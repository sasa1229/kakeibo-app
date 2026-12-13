import { useEffect, useState, Suspense } from 'react'
import { lazyPage } from './lib/lazyPage'
import ErrorBoundary from './components/ErrorBoundary'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import BottomNav, { NavIcon, navItems as bottomNavItems } from './components/BottomNav'
import OfflineBanner from './components/OfflineBanner'
import PullToRefresh from './components/PullToRefresh'
import { isDemoUser } from './lib/demo'
import { clearOtherAccountStorage } from './lib/accountStorage'
import { getReadableColors, PALETTE } from './lib/theme'
import Onboarding from './components/Onboarding'

const Home = lazyPage(() => import('./pages/Home'))
const Add = lazyPage(() => import('./pages/Add'))
const List = lazyPage(() => import('./pages/List'))
const Calendar = lazyPage(() => import('./pages/Calendar'))
const Analysis = lazyPage(() => import('./pages/Analysis'))
const Goals = lazyPage(() => import('./pages/Goals'))
const Profile = lazyPage(() => import('./pages/Profile'))
const Assets = lazyPage(() => import('./pages/Assets'))
const Setup = lazyPage(() => import('./pages/Setup'))
const Budget = lazyPage(() => import('./pages/BudgetSimple'))
const RecurringSettings = lazyPage(() => import('./pages/RecurringSettings'))
const PlannedPayments = lazyPage(() => import('./pages/PlannedPayments'))
const ImportCsv = lazyPage(() => import('./pages/ImportCsv'))
const Rules = lazyPage(() => import('./pages/Rules'))
const Advances = lazyPage(() => import('./pages/Advances'))

const navItems = [
  { path: '/home',    label: 'ホーム',   iconKey: 'home' },
  { path: '/list',    label: '明細',     iconKey: 'list' },
  { path: '/budget',  label: '予算',     iconKey: 'budget' },
  { path: '/add',     label: '追加',     iconKey: 'add', isAdd: true },
  { path: '/assets',  label: '資産',     iconKey: 'assets' },
  { path: '/profile', label: '設定',     iconKey: 'settings' },
]

function SideNav({ darkMode, accentColor }) {
  const location = useLocation()
  const navigate = useNavigate()
  const P = PALETTE[accentColor] || PALETTE.rose
  const { accent, muted } = getReadableColors(darkMode, accentColor)
  const accentLight = darkMode ? P.a + '22' : P.al
  const activeBg = accentLight

  return (
    <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '14px 12px', flex: 1 }}>
      {navItems.map(item => {
        const active = location.pathname === item.path
        if (item.isAdd) {
          return (
            <button key={item.path} onClick={() => navigate(item.path)} style={{
              display: 'flex', alignItems: 'center', gap: '12px',
              padding: '11px 14px', borderRadius: '14px', border: 'none', cursor: 'pointer',
              background: accent, color: '#fff',
              fontSize: '15px', fontWeight: '700', textAlign: 'left',
              margin: '6px 0',
              boxShadow: `0 2px 10px ${accent}44`,
            }}>
              <NavIcon iconKey={item.iconKey} size={19} />
              <span>{item.label}</span>
            </button>
          )
        }
        return (
          <button key={item.path} onClick={() => navigate(item.path)} style={{
            display: 'flex', alignItems: 'center', gap: '12px',
            padding: '10px 14px', borderRadius: '12px', border: 'none', cursor: 'pointer',
            background: active ? activeBg : 'none',
            color: active ? accent : muted,
            fontSize: '15px', fontWeight: active ? '700' : '500',
            textAlign: 'left', transition: 'background 0.15s, color 0.15s',
          }}>
            <NavIcon iconKey={item.iconKey} size={19} />
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

// BottomNavのnavItemsからスワイプ順を自動生成（タブ順を変えたらnavItemsだけ編集でOK）

// 画面でエラーが起きても白い画面にしない（別の画面へ移ったら、もう一度表示してみる）
// 別の画面へ移ったら、いつも一番上から開く（前の画面のスクロール位置を持ち越さない）。
// 各画面の中の「戻ったら元の位置へ」などは、このあとに動くので、そちらが優先される
function ScrollToTopOnPageChange() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

function RouteErrorBoundary({ children }) {
  const location = useLocation()
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>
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
  const [showOnboarding, setShowOnboarding] = useState(false)

  // 初めて開いた人には、かんたんな初期設定の案内を出す（端末ごと・1回だけ）。
  // デモ用アカウントは案内そのものを見てもらうためのものなので、毎回出す
  useEffect(() => {
    if (!session) { setShowOnboarding(false); return }
    if (isDemoUser(session.user)) { setShowOnboarding(true); return }
    try {
      setShowOnboarding(!localStorage.getItem(`onboardingDone_${session.user.id}`))
    } catch { setShowOnboarding(false) }
  }, [session])

  useEffect(() => {
    const initAuth = async () => {
      const params = new URLSearchParams(window.location.search)
      const code = params.get('code')
      if (code) {
        await supabase.auth.exchangeCodeForSession(code)
        window.history.replaceState({}, document.title, window.location.pathname)
      }
      const { data: { session } } = await supabase.auth.getSession()
      clearOtherAccountStorage(session?.user)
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
      clearOtherAccountStorage(session?.user)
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

  useEffect(() => {
    document.body.style.background = darkMode ? '#0d0f14' : '#faf8f5'
    document.body.style.color = darkMode ? '#e8eaf0' : '#1c1816'
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
  }, [darkMode])

  // アプリのアイコンに、期限切れの支払い予定の件数をバッジで出す（対応ブラウザのみ）
  useEffect(() => {
    if (!('setAppBadge' in navigator)) return
    if (!session) { navigator.clearAppBadge().catch(() => {}); return }
    async function updateBadge() {
      const now = new Date()
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const { count } = await supabase.from('planned_payments').select('id', { count: 'exact', head: true })
        .eq('user_id', session.user.id).eq('is_done', false).lt('due_date', todayStr)
      if (count > 0) navigator.setAppBadge(count).catch(() => {})
      else navigator.clearAppBadge().catch(() => {})
    }
    updateBadge()
    const visibilityHandler = () => { if (document.visibilityState === 'visible') updateBadge() }
    document.addEventListener('visibilitychange', visibilityHandler)
    // 「今後の支払い予定」画面で追加・編集・削除・済みにした直後にも反映する
    window.addEventListener('plannedPaymentsChanged', updateBadge)
    return () => {
      document.removeEventListener('visibilitychange', visibilityHandler)
      window.removeEventListener('plannedPaymentsChanged', updateBadge)
    }
  }, [session])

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
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#faf8f5', fontSize: '13px', color: '#6b635c', fontFamily: 'monospace' }}>
      読み込み中...
    </div>
  )

  if (!session) return <Login />

  const P = PALETTE[accentColor] || PALETTE.rose
  const sidebarBg = darkMode ? '#141720' : '#ffffff'
  const borderColor = darkMode ? '#252a3a' : '#e8e2da'
  const ink = darkMode ? '#e8eaf0' : '#1c1816'
  const { muted } = getReadableColors(darkMode, accentColor)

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
          <div style={{ fontSize: '13px', fontFamily: 'monospace', letterSpacing: '0.1em', color: muted }}>KAKEIBO</div>
          <div style={{ fontSize: '18px', fontWeight: '700', color: ink, marginTop: '2px' }}>家計簿</div>
        </div>
        <SideNav darkMode={darkMode} accentColor={accentColor} />
        {/* ユーザー情報 */}
        <div style={{ padding: '12px 16px', borderTop: `1px solid ${borderColor}`, fontSize: '15px', color: muted }}>
          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isDemoUser(session.user) ? 'デモ用アカウント' : session.user.email}
          </div>
        </div>
      </div>

      {/* メインコンテンツ */}
      {showOnboarding && (
        <Onboarding session={session} darkMode={darkMode} accentColor={accentColor} setAccentColor={setAccentColor} onFinish={() => setShowOnboarding(false)} />
      )}
      <div className="main-content">
          {isDemoUser(session.user) && (
            <div style={{ background: darkMode ? '#3a3000' : '#fff7d6', color: darkMode ? '#fde68a' : '#7a5b00', fontSize: '13px', textAlign: 'center', padding: '6px 12px' }}>
              デモ中・自由に触ってOK（毎朝4時にリセット）
            </div>
          )}
          <ScrollToTopOnPageChange />
          <RouteErrorBoundary>
          <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', color: '#6b635c' }}>読み込み中...</div>}>
            <Routes>
              <Route path="/" element={<Navigate to="/add" replace />} />
              <Route path="/home" element={<Home {...commonProps} setAccentColor={setAccentColor} />} />
              <Route path="/add" element={<AddWithMonth {...commonProps} />} />
              <Route path="/list" element={<List {...commonProps} />} />
              <Route path="/calendar" element={<Calendar {...commonProps} />} />
              <Route path="/analysis" element={<Analysis {...commonProps} />} />
              <Route path="/goals" element={<Goals {...commonProps} />} />
              <Route path="/profile" element={<Profile session={session} darkMode={darkMode} toggleDarkMode={toggleDarkMode} setAppAccentColor={setAccentColor} />} />
              <Route path="/assets" element={<Assets {...commonProps} />} />
              <Route path="/setup" element={<Setup {...commonProps} />} />
              <Route path="/budget" element={<Budget {...commonProps} />} />
              <Route path="/recurring" element={<RecurringSettings {...commonProps} />} />
              <Route path="/planned-payments" element={<PlannedPayments {...commonProps} />} />
              <Route path="/import" element={<ImportCsv {...commonProps} />} />
              <Route path="/rules" element={<Rules {...commonProps} />} />
              <Route path="/advances" element={<Advances {...commonProps} />} />
              <Route path="*" element={<Navigate to="/add" />} />
            </Routes>
          </Suspense>
          </RouteErrorBoundary>
        </div>

      {/* スマホ用BottomNav */}
      <BottomNav darkMode={darkMode} accentColor={accentColor} unreadCount={0} />
      <OfflineBanner />
      <PullToRefresh darkMode={darkMode} accentColor={accentColor} />
    </BrowserRouter>
  )
}
