
import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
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
import InviteAccept from './pages/InviteAccept'
import BottomNav from './components/BottomNav'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [darkMode, setDarkMode] = useState(false)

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
        <Route path="/friends" element={<Friends session={session} darkMode={darkMode} />} />
        <Route path="/invite/:token" element={<InviteAccept session={session} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      <BottomNav darkMode={darkMode} />
    </BrowserRouter>
  )
}