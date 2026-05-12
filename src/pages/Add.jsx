import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Login from './pages/Login'
import Home from './pages/Home'
import Add from './pages/Add'
import List from './pages/List'
import Calendar from './pages/Calendar'
import Analysis from './pages/Analysis'
import Goals from './pages/Goals'
import Profile from './pages/Profile'
import BottomNav from './components/BottomNav'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [darkMode, setDarkMode] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
      if (session) fetchDarkMode(session.user.id)
    })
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

  // ダークモード�ECSS変数
  useEffect(() => {
    const root = document.documentElement
    if (darkMode) {
      root.style.setProperty('--bg', '#0d0f14')
      root.style.setProperty('--surface', '#141720')
      root.style.setProperty('--surface2', '#1c2030')
      root.style.setProperty('--ink', '#e8eaf0')
      root.style.setProperty('--ink2', '#a0a8b8')
      root.style.setProperty('--muted', '#5a6070')
      root.style.setProperty('--border', '#252a3a')
      root.style.setProperty('--input-bg', '#1c2030')
      document.body.style.background = '#0d0f14'
      document.body.style.color = '#e8eaf0'
    } else {
      root.style.setProperty('--bg', '#faf8f5')
      root.style.setProperty('--surface', '#ffffff')
      root.style.setProperty('--surface2', '#f5f2ee')
      root.style.setProperty('--ink', '#1c1816')
      root.style.setProperty('--ink2', '#4a4540')
      root.style.setProperty('--muted', '#9a918a')
      root.style.setProperty('--border', '#e8e2da')
      root.style.setProperty('--input-bg', '#faf8f5')
      document.body.style.background = '#faf8f5'
      document.body.style.color = '#1c1816'
    }
  }, [darkMode])

  if (loading) return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: 'var(--bg)',
      fontSize: '13px', color: 'var(--muted)', fontFamily: 'monospace'
    }}>
      読み込み中...
    </div>
  )

  if (!session) return <Login />

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home session={session} darkMode={darkMode} />} />
        <Route path="/add" element={<Add session={session} darkMode={darkMode} />} />
        <Route path="/list" element={<List session={session} darkMode={darkMode} />} />
        <Route path="/calendar" element={<Calendar session={session} darkMode={darkMode} />} />
        <Route path="/analysis" element={<Analysis session={session} darkMode={darkMode} />} />
        <Route path="/goals" element={<Goals session={session} darkMode={darkMode} />} />
        <Route path="/profile" element={<Profile session={session} darkMode={darkMode} toggleDarkMode={toggleDarkMode} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      <BottomNav darkMode={darkMode} />
    </BrowserRouter>
  )
}
