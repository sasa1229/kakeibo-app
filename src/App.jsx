import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Home from './pages/Home'
import Add from './pages/Add'
import BottomNav from './components/BottomNav'
import List from './pages/List'
import Calendar from './pages/Calendar'
import Analysis from './pages/Analysis'
import Goals from './pages/Goals'
import Profile from './pages/Profile'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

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
        <Route path="/" element={<Home session={session} />} />
        <Route path="/add" element={<Add session={session} />} />
        <Route path="/list" element={<List session={session} />} />
        <Route path="/calendar" element={<Calendar session={session} />} />
        <Route path="/analysis" element={<Analysis session={session} />} />
        <Route path="/goals" element={<Goals session={session} />} />
        <Route path="/profile" element={<Profile session={session} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      <BottomNav />
    </BrowserRouter>
  )
}