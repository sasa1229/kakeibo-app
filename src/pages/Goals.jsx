import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabaseOffline'
import { differenceInDays } from 'date-fns'

function ConfettiExplosion({ show, key: _k }) {
  if (!show) return null
  const colors = ['#ff6b6b','#ffd93d','#6bcb77','#4d96ff','#ff922b','#cc5de8','#ff6b9d','#63e6be','#ffd43b','#74c0fc']
  const particles = Array.from({ length: 80 }, (_, i) => ({
    id: i,
    x: 10 + Math.random() * 80,
    delay: Math.random() * 0.8,
    dur: 1.5 + Math.random() * 1.5,
    size: 6 + Math.random() * 8,
    color: colors[i % colors.length],
    rot: Math.random() * 360,
  }))
  return (
    <>
      <style>{`
        @keyframes cfFall {
          0%   { transform: translateY(-20px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(100vh) rotate(540deg); opacity: 0; }
        }
        @keyframes cfPulse {
          0%,100% { transform: scale(1); }
          50% { transform: scale(1.05); }
        }
      `}</style>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: '100vh', pointerEvents: 'none', zIndex: 9999, overflow: 'hidden' }}>
        {particles.map(p => (
          <div key={p.id} style={{
            position: 'absolute', left: `${p.x}%`, top: '-10px',
            width: p.size, height: p.size * 0.55,
            background: p.color, borderRadius: '2px',
            animation: `cfFall ${p.dur}s ${p.delay}s ease-in forwards`,
            transform: `rotate(${p.rot}deg)`,
          }} />
        ))}
        <div style={{
          position: 'absolute', top: '30%', left: '50%', transform: 'translateX(-50%)',
          fontSize: '80px', animation: 'cfPulse 0.5s ease-in-out 3',
          pointerEvents: 'none',
        }}>🎉</div>
      </div>
    </>
  )
}

const MONO = { fontFamily: 'monospace' }

const PRESET_COLORS = [
  '#ef4444','#f97316','#f59e0b','#84cc16',
  '#10b981','#2d6a4f','#06b6d4','#3b82f6',
  '#1d4e8f','#8b5cf6','#c2185b','#5e35b1',
]

function GoalForm({ data, onChange, onSave, onCancel, saveLabel, isEvent, dm, accent = '#c47880' }) {
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const surface = dm ? '#141720' : '#ffffff'

  const inputStyle = {
    width: '100%', padding: '8px 10px', border: `1px solid ${border}`,
    borderRadius: '4px', fontSize: '13px', background: inputBg,
    outline: 'none', color: ink,
  }
  const labelStyle = {
    fontSize: '10px', color: muted, marginBottom: '4px',
    display: 'block', fontFamily: 'monospace',
  }

  return (
    <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', padding: '14px', marginBottom: '10px' }}>
      <div style={{ marginBottom: '10px' }}>
        <label style={labelStyle}>名前（絵文字も使えます）</label>
        <input value={data.label} onChange={e => onChange('label', e.target.value)}
          placeholder={isEvent ? '例：🎃 新しいイベント' : '例：🛡️ 新しい目標'} style={inputStyle} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
        <div>
          <label style={labelStyle}>目標金額（円）</label>
          <input type="number" value={data.target_amount} onChange={e => onChange('target_amount', e.target.value)} placeholder="500000" style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>優先度（小さいほど上）</label>
          <input type="number" value={data.priority} onChange={e => onChange('priority', e.target.value)} placeholder="1" style={inputStyle} />
        </div>
      </div>
      <div style={{ marginBottom: '10px' }}>
        <label style={labelStyle}>{isEvent ? 'キーワード（メモの一部と一致すれば反映）' : '貯金カテゴリ名'}</label>
        <input value={data.keyword} onChange={e => onChange('keyword', e.target.value)}
          placeholder={isEvent ? '例：東京旅行' : '例：生活防衛費'} style={inputStyle} />
        <div style={{ fontSize: '10px', color: muted, marginTop: '4px', fontFamily: 'monospace' }}>
          {isEvent ? 'メモに一部含まれていれば自動で反映されます' : '追加画面の貯金カテゴリと一致させてください'}
        </div>
      </div>
      <div style={{ marginBottom: '12px' }}>
        <label style={labelStyle}>{isEvent ? '日程・期限' : '目標期限（任意）'}</label>
        <input value={data.due_date} onChange={e => onChange('due_date', e.target.value)}
          placeholder={isEvent ? '例：2027年8月' : '例：2029年'} style={inputStyle} />
      </div>
      <div style={{ marginBottom: '12px' }}>
        <label style={labelStyle}>色</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {PRESET_COLORS.map(c => (
            <div key={c} onClick={() => onChange('color', c)} style={{
              width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer',
              border: data.color === c ? '3px solid #fff' : '2px solid transparent',
            }} />
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={onSave} style={{ flex: 1, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer' }}>{saveLabel}</button>
        <button onClick={onCancel} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer' }}>キャンセル</button>
      </div>
    </div>
  )
}

function GoalCard({ goal, current, pct, days, isEditing, editData, onEditChange, onEditSave, onEditStart, onEditCancel, onDelete, onAchieved, dm, accent = '#c47880' }) {
  const border = dm ? '#252a3a' : '#e8e2da'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const surface = dm ? '#141720' : '#ffffff'
  const hasTriggered = useRef(false)

  useEffect(() => {
    if (pct >= 100 && !hasTriggered.current) {
      hasTriggered.current = true
      onAchieved?.()
    }
  }, [pct])

  if (isEditing) {
    return (
      <GoalForm data={editData} onChange={onEditChange} onSave={onEditSave} accent={accent}
        onCancel={onEditCancel} saveLabel="保存する" isEvent={goal.is_event} dm={dm} />
    )
  }

  return (
    <div style={{ background: pct >= 100 ? (dm ? '#0a1a10' : '#f2fdf5') : surface, border: `1px solid ${pct >= 100 ? (dm ? '#1a3a20' : '#a8d5b5') : border}`, borderRadius: '12px', padding: '14px 16px', marginBottom: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '14px', fontWeight: '700', color: ink }}>{goal.label}</div>
          {goal.due_date && <div style={{ fontSize: '11px', color: muted, marginTop: '2px', fontFamily: 'monospace' }}>{goal.due_date}</div>}
          {days !== null && <div style={{ fontSize: '12px', color: goal.color, marginTop: '2px', fontWeight: '700' }}>あと{days}日</div>}
        </div>
        <div style={{ textAlign: 'right', marginLeft: '10px' }}>
          <div style={{ fontSize: '11px', color: muted, fontFamily: 'monospace' }}>¥{current.toLocaleString()} / ¥{goal.target_amount.toLocaleString()}</div>
          <div style={{ fontSize: '20px', fontWeight: '900', color: pct >= 100 ? '#2d6a4f' : goal.color, fontFamily: 'monospace' }}>{pct}%</div>
        </div>
      </div>
      <div style={{ height: '6px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '3px', overflow: 'hidden', marginBottom: '6px' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? '#2d6a4f' : goal.color, borderRadius: '3px', transition: 'width 0.8s ease' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: '11px', color: pct >= 100 ? '#2d6a4f' : muted, fontFamily: 'monospace', fontWeight: pct >= 100 ? '700' : '400' }}>
          {pct >= 100 ? '🎉 目標達成！おめでとう！' : `残り ¥${(goal.target_amount - current).toLocaleString()}`}
          {days !== null && days > 0 && pct < 100 && (
            <span style={{ marginLeft: '8px' }}>月々¥{Math.ceil((goal.target_amount - current) / Math.max(1, Math.ceil(days / 30))).toLocaleString()}必要</span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button onClick={onEditStart} style={{ background: 'none', border: 'none', fontSize: '12px', color: muted, cursor: 'pointer', padding: '2px 6px' }}>編集</button>
          <button onClick={onDelete} style={{ background: 'none', border: 'none', fontSize: '12px', color: '#c8553d', cursor: 'pointer', padding: '2px 6px' }}>削除</button>
        </div>
      </div>
    </div>
  )
}

const PALETTE = {
  rose:   { a: '#c47880', al: '#fdf0f2' },
  sky:    { a: '#5a7898', al: '#eef4fa' },
  green:  { a: '#5a8a78', al: '#eef6f2' },
  yellow: { a: '#a89a30', al: '#faf8e8' },
  orchid: { a: '#8878a8', al: '#f4f0f8' },
  blue:   { a: '#6888a8', al: '#eef4fa' },
  violet: { a: '#987878', al: '#f8f0f0' },
}

export default function Goals({ session, darkMode, accentColor = 'rose' }) {
  const dm = darkMode
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = P.a
  const accentLight = dm ? P.a + '20' : P.al
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'

  const [savings, setSavings] = useState([])
  const [goals, setGoals] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [payday, setPayday] = useState(25)
  const [activeTab, setActiveTab] = useState('goals')
  const [budgets, setBudgets] = useState({})
  const [expenseCategories, setExpenseCategories] = useState([])
  const [editBudget, setEditBudget] = useState(null)
  const [budgetInput, setBudgetInput] = useState('')
  const [challenges, setChallenges] = useState([])
  const [newChallenge, setNewChallenge] = useState('')
  const [showAddGoal, setShowAddGoal] = useState(false)
  const [showAddEvent, setShowAddEvent] = useState(false)
  const [newGoal, setNewGoal] = useState({ label: '', target_amount: '', color: '#2d6a4f', keyword: '', due_date: '', is_event: false, priority: 99 })
  const [newEvent, setNewEvent] = useState({ label: '', target_amount: '', color: '#f97316', keyword: '', due_date: '', is_event: true, priority: 99 })
  const [editGoalId, setEditGoalId] = useState(null)
  const [editGoalData, setEditGoalData] = useState(null)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [showConfetti, setShowConfetti] = useState(false)
  const [confettiKey, setConfettiKey] = useState(0)
  const shownConfettiIds = useRef(new Set())

  function triggerConfetti(goalId) {
    if (shownConfettiIds.current.has(goalId)) return
    shownConfettiIds.current.add(goalId)
    setConfettiKey(k => k + 1)
    setShowConfetti(true)
    setTimeout(() => setShowConfetti(false), 4000)
  }

  useEffect(() => { fetchAll() }, [])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchAll() {
    setLoading(true)
    const [
      { data: savData }, { data: goalData }, { data: profileData },
      { data: budgetData }, { data: challengeData }, { data: txData }, { data: catData },
    ] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).eq('type', 'saving'),
      supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority'),
      supabase.from('profiles').select('payday, goals_initialized').eq('id', session.user.id).single(),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
      supabase.from('challenges').select('*').eq('user_id', session.user.id).order('created_at'),
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id).eq('type', 'expense').order('sort_order'),
    ])
    if (savData) setSavings(savData)
    if (profileData?.payday) setPayday(profileData.payday)
    if (txData) setTransactions(txData)
    if (budgetData) {
      const map = {}
      budgetData.forEach(b => { map[b.category] = b.amount })
      setBudgets(map)
    }
    if (challengeData) setChallenges(challengeData)
    if (catData) setExpenseCategories(catData)
    // 初回ログイン時だけ「貯金」1件のみ挿入
    const alreadyHasGoals = goalData && goalData.length > 0
    if (!profileData?.goals_initialized && !alreadyHasGoals) {
      await supabase.from('goals').insert({
        user_id: session.user.id,
        label: '貯金',
        target_amount: 100000,
        color: '#2d6a4f',
        keyword: '貯金',
        is_event: false,
        priority: 1,
      })
      await supabase.from('profiles').update({ goals_initialized: true }).eq('id', session.user.id)
      const { data: goalData2 } = await supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority')
      if (goalData2) setGoals(goalData2)
    } else {
      if (!profileData?.goals_initialized) {
        await supabase.from('profiles').update({ goals_initialized: true }).eq('id', session.user.id)
      }
      setGoals(goalData || [])
    }
    setLoading(false)
  }

  async function handleAddGoal(data, isEvent) {
    if (!data.label || !data.target_amount) return alert('名前と目標金額を入力してください')
    await supabase.from('goals').insert({
      user_id: session.user.id, label: data.label,
      target_amount: parseInt(data.target_amount), color: data.color,
      keyword: data.keyword || data.label, due_date: data.due_date,
      is_event: isEvent, priority: parseInt(data.priority) || 99,
    })
    setShowAddGoal(false)
    setShowAddEvent(false)
    setNewGoal({ label: '', target_amount: '', color: '#2d6a4f', keyword: '', due_date: '', is_event: false, priority: 99 })
    setNewEvent({ label: '', target_amount: '', color: '#f97316', keyword: '', due_date: '', is_event: true, priority: 99 })
    fetchAll()
  }

  async function handleDeleteGoal(id) {
    if (!confirm('この目標を削除しますか？')) return
    await supabase.from('goals').delete().eq('id', id).eq('user_id', session.user.id)
    fetchAll()
  }

  async function handleEditGoalSave() {
    if (!editGoalData.label || !editGoalData.target_amount) return alert('名前と目標金額を入力してください')
    await supabase.from('goals').update({
      label: editGoalData.label, target_amount: parseInt(editGoalData.target_amount),
      color: editGoalData.color, keyword: editGoalData.keyword,
      due_date: editGoalData.due_date, priority: parseInt(editGoalData.priority) || 99,
    }).eq('id', editGoalId)
    setEditGoalId(null); setEditGoalData(null); fetchAll()
  }

  const handleEditGoalChange = useCallback((field, value) => { setEditGoalData(prev => ({ ...prev, [field]: value })) }, [])
  const handleNewGoalChange = useCallback((field, value) => { setNewGoal(prev => ({ ...prev, [field]: value })) }, [])
  const handleNewEventChange = useCallback((field, value) => { setNewEvent(prev => ({ ...prev, [field]: value })) }, [])

  async function saveBudget(cat, amount) {
    await supabase.from('budgets').upsert({ user_id: session.user.id, category: cat, amount }, { onConflict: 'user_id,category' })
    setBudgets(p => ({ ...p, [cat]: amount }))
    setEditBudget(null)
  }

  async function addChallenge() {
    if (!newChallenge.trim()) return
    const { data } = await supabase.from('challenges').insert({ user_id: session.user.id, label: newChallenge.trim(), done: false }).select().single()
    if (data) setChallenges(p => [...p, data])
    setNewChallenge('')
  }

  async function toggleChallenge(id, done) {
    await supabase.from('challenges').update({ done: !done }).eq('id', id)
    setChallenges(p => p.map(c => c.id === id ? { ...c, done: !done } : c))
  }

  async function deleteChallenge(id) {
    await supabase.from('challenges').delete().eq('id', id).eq('user_id', session.user.id)
    setChallenges(p => p.filter(c => c.id !== id))
  }

  function fuzzyMatch(memo, keyword) {
    if (!memo || !keyword) return false
    const m = memo.toLowerCase().replace(/\s/g, '')
    const k = keyword.toLowerCase().replace(/\s/g, '')
    if (m.includes(k)) return true
    for (let i = 0; i <= k.length - 2; i++) {
      if (m.includes(k.slice(i, i + 2))) return true
    }
    return false
  }

  function getGoalSavings(keyword, isEvent) {
    if (!keyword) return 0
    return savings.filter(t => {
      if (isEvent) return fuzzyMatch(t.memo || '', keyword)
      else return t.category === keyword
    }).reduce((s, t) => s + t.amount, 0)
  }

  function getDaysUntil(dateStr) {
    if (!dateStr) return null
    const map = {
      '2026年8月': new Date(2026, 7, 1), '2026年10月中旬': new Date(2026, 9, 15),
      '2027年3月9日': new Date(2027, 2, 9),
    }
    const target = map[dateStr]
    if (!target) return null
    return Math.max(0, differenceInDays(target, new Date()))
  }

  function getDaysToPayday() {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), payday)
    thisMonth.setHours(0, 0, 0, 0)
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, payday)
    nextMonth.setHours(0, 0, 0, 0)
    const target = today < thisMonth ? thisMonth : nextMonth
    return differenceInDays(target, today)
  }

  const thisMonthKey = new Date().toISOString().slice(0, 7)
  const thisMonthTx = transactions.filter(t => t.date?.startsWith(thisMonthKey) && ['expense', 'credit', 'deferred'].includes(t.type))
  // クレカ・後払いも含めた今月の支出カテゴリMap
  const monthCatMap = {}
  thisMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { monthCatMap[t.category] = (monthCatMap[t.category] || 0) + t.amount })
  const overBudgets = Object.entries(budgets).filter(([cat, limit]) => (monthCatMap[cat] || 0) > limit)
    .map(([cat, limit]) => ({ cat, limit, spent: monthCatMap[cat] || 0, over: (monthCatMap[cat] || 0) - limit }))

  const goalList = goals.filter(g => !g.is_event)
  const eventList = goals.filter(g => g.is_event)
  const totalSavings = savings.reduce((s, t) => s + t.amount, 0)
  const daysToPayday = getDaysToPayday()

  const sectionHeaderStyle = { padding: '10px 16px', borderBottom: `1px solid ${border}`, fontSize: '11px', ...MONO, color: muted, letterSpacing: '0.1em' }
  const inputStyle = { width: '100%', padding: '8px 10px', border: `1px solid ${border}`, borderRadius: '4px', fontSize: '13px', background: inputBg, outline: 'none', color: ink }
  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: isSideNav ? '62px' : '0', maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>
      <ConfettiExplosion show={showConfetti} key={confettiKey} />
      <style>{`
        @media (min-width: 768px) {
          .goals-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
        }
      `}</style>

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, ...MONO, letterSpacing: '0.1em' }}>GOALS & EVENTS</div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>目標・イベント</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <div style={{ background: surface, borderRadius: '12px', padding: '12px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '9px', color: muted, ...MONO, marginBottom: '4px' }}>給料日まで</div>
            <div style={{ fontSize: '22px', fontWeight: '700', color: accent }}>あと{daysToPayday}日</div>
            <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>毎月{payday}日払い設定</div>
          </div>
          <div style={{ background: surface, borderRadius: '12px', padding: '12px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '9px', color: muted, ...MONO, marginBottom: '4px' }}>累計貯金</div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: dm ? '#4ade80' : '#16a34a' }}>¥{totalSavings.toLocaleString()}</div>
          </div>
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {[{ key: 'goals', label: '貯金目標' }, { key: 'events', label: 'イベント' }, { key: 'budget', label: '予算' }, { key: 'challenge', label: 'チャレンジ' }].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flex: 1, padding: '10px 4px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? `2px solid ${accent}` : '2px solid transparent',
            fontSize: '11px', cursor: 'pointer',
            color: activeTab === t.key ? accent : muted,
            fontWeight: activeTab === t.key ? '700' : '400',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '14px 16px', maxWidth: '640px', margin: '0 auto' }}>
        <div>

        {/* 貯金目標タブ */}
        {activeTab === 'goals' && (
          <>
            <div style={{ background: dm ? '#1a2540' : '#f2f6fd', border: `1px solid ${dm ? '#2a3a60' : '#b0c8f0'}`, borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: dm ? '#7098d8' : '#1d4e8f', lineHeight: '1.7' }}>
              💡 貯金カテゴリ名をキーワードと一致させると進捗に反映されます
            </div>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[...Array(3)].map((_, i) => <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '80px', borderRadius: '12px' }} />)}
              </div>
            ) : (
              <>
                {goalList.map(goal => {
                  const current = getGoalSavings(goal.keyword, false)
                  const pct = Math.min(100, Math.round(current / goal.target_amount * 100))
                  const days = getDaysUntil(goal.due_date)
                  return (
                    <GoalCard accent={accent} key={goal.id} goal={goal} current={current} pct={pct} days={days}
                      isEditing={editGoalId === goal.id} editData={editGoalData}
                      onEditChange={handleEditGoalChange} onEditSave={handleEditGoalSave}
                      onEditStart={() => { setEditGoalId(goal.id); setEditGoalData({ label: goal.label, target_amount: goal.target_amount, color: goal.color, keyword: goal.keyword || '', due_date: goal.due_date || '', priority: goal.priority }) }}
                      onEditCancel={() => { setEditGoalId(null); setEditGoalData(null) }}
                      onDelete={() => handleDeleteGoal(goal.id)}
                      onAchieved={() => triggerConfetti(goal.id)}
                      dm={dm} />
                  )
                })}
                {showAddGoal ? (
                  <GoalForm data={newGoal} onChange={handleNewGoalChange} onSave={() => handleAddGoal(newGoal, false)} accent={accent}
                    onCancel={() => setShowAddGoal(false)} saveLabel="目標を追加する" isEvent={false} dm={dm} />
                ) : (
                  <button onClick={() => setShowAddGoal(true)} style={{ width: '100%', padding: '12px', background: surface, border: `1px dashed ${muted}`, borderRadius: '6px', fontSize: '13px', cursor: 'pointer', color: muted }}>
                    ＋ 貯金目標を追加する
                  </button>
                )}
              </>
            )}
          </>
        )}

        {/* イベントタブ */}
        {activeTab === 'events' && (
          <>
            <div style={{ background: dm ? '#1c1f2a' : '#f5f2ee', borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: muted, lineHeight: '1.7' }}>
              💡 貯金時のメモにキーワードの一部を含めると自動で積み立てに反映されます
            </div>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[...Array(3)].map((_, i) => <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '80px', borderRadius: '12px' }} />)}
              </div>
            ) : (
              <>
                {eventList.map(goal => {
                  const current = getGoalSavings(goal.keyword, true)
                  const pct = Math.min(100, Math.round(current / goal.target_amount * 100))
                  const days = getDaysUntil(goal.due_date)
                  return (
                    <GoalCard accent={accent} key={goal.id} goal={goal} current={current} pct={pct} days={days}
                      isEditing={editGoalId === goal.id} editData={editGoalData}
                      onEditChange={handleEditGoalChange} onEditSave={handleEditGoalSave}
                      onEditStart={() => { setEditGoalId(goal.id); setEditGoalData({ label: goal.label, target_amount: goal.target_amount, color: goal.color, keyword: goal.keyword || '', due_date: goal.due_date || '', priority: goal.priority }) }}
                      onEditCancel={() => { setEditGoalId(null); setEditGoalData(null) }}
                      onDelete={() => handleDeleteGoal(goal.id)}
                      onAchieved={() => triggerConfetti(goal.id)}
                      dm={dm} />
                  )
                })}
                {showAddEvent ? (
                  <GoalForm data={newEvent} onChange={handleNewEventChange} onSave={() => handleAddGoal(newEvent, true)} accent={accent}
                    onCancel={() => setShowAddEvent(false)} saveLabel="イベントを追加する" isEvent={true} dm={dm} />
                ) : (
                  <button onClick={() => setShowAddEvent(true)} style={{ width: '100%', padding: '12px', background: surface, border: `1px dashed ${muted}`, borderRadius: '6px', fontSize: '13px', cursor: 'pointer', color: muted }}>
                    ＋ イベントを追加する
                  </button>
                )}
              </>
            )}
          </>
        )}

        {/* 予算タブ */}
        {activeTab === 'budget' && (
          <>
            {overBudgets.length > 0 && (
              <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '6px', padding: '12px 14px', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', color: '#c8553d', fontWeight: '700', marginBottom: '8px', ...MONO }}>⚠️ 今月の予算オーバー</div>
                {overBudgets.map(({ cat, limit, spent, over }) => (
                  <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', fontSize: '12px' }}>
                    <div>
                      <span style={{ fontWeight: '700', color: ink }}>{cat}</span>
                      <span style={{ color: muted, marginLeft: '6px', ...MONO }}>予算¥{limit.toLocaleString()} → 実績¥{spent.toLocaleString()}</span>
                    </div>
                    <span style={{ color: '#c8553d', fontWeight: '700', ...MONO }}>+¥{over.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
            <div style={{ background: dm ? '#1a1800' : '#fdf9ed', border: `1px solid ${dm ? '#3a3000' : '#f0d080'}`, borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: dm ? '#d4a800' : '#b8860b' }}>
              💰 カテゴリごとに月の予算を設定できます。超えると上にアラートが出ます。
            </div>
            {expenseCategories.map(catObj => {
              const cat = catObj.name
              const catColor = catObj.color || accent
              const spent = monthCatMap[cat] || 0
              const limit = budgets[cat]
              const isOver = limit && spent > limit
              const pct = limit ? Math.min(100, Math.round(spent / limit * 100)) : 0
              const barColor = isOver ? '#c8553d' : catColor
              return (
                <div key={cat} style={{ background: surface, border: `1px solid ${isOver ? '#f5c4b3' : border}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: limit ? '8px' : '0' }}>
                    <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: catColor, flexShrink: 0 }} />
                    <div style={{ flex: 1, fontSize: '13px', color: ink, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {catObj.icon && <span>{catObj.icon}</span>}
                      {cat}
                      {isOver && <span style={{ fontSize: '10px', color: '#c8553d', background: '#fdf5f3', padding: '1px 6px', borderRadius: '4px' }}>超過</span>}
                    </div>
                    {editBudget === cat ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '12px', color: muted }}>¥</span>
                        <input type="number" value={budgetInput} onChange={e => setBudgetInput(e.target.value)}
                          style={{ width: '80px', padding: '4px 8px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px', outline: 'none', background: inputBg, color: ink }} autoFocus />
                        <button onClick={() => saveBudget(cat, parseInt(budgetInput) || 0)}
                          style={{ padding: '4px 10px', background: catColor, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', cursor: 'pointer', fontWeight: '600' }}>保存</button>
                        <button onClick={() => setEditBudget(null)}
                          style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '8px', fontSize: '11px', cursor: 'pointer' }}>×</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '13px', ...MONO, color: isOver ? '#c8553d' : limit ? ink : muted }}>
                          {limit ? `¥${limit.toLocaleString()}` : '未設定'}
                        </span>
                        <button onClick={() => { setEditBudget(cat); setBudgetInput(budgets[cat] || '') }}
                          style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '6px', color: muted, fontSize: '11px', padding: '2px 8px', cursor: 'pointer' }}>編集</button>
                      </div>
                    )}
                  </div>
                  {limit > 0 && (
                    <div>
                      <div style={{ height: '6px', background: dm ? '#252a3a' : '#f0ede9', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{
                          height: '100%', width: `${pct}%`,
                          background: isOver ? '#c8553d' : catColor,
                          borderRadius: '3px',
                          transition: 'width 0.4s ease',
                        }} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '10px', color: muted, ...MONO }}>
                        <span>¥{spent.toLocaleString()} / ¥{limit.toLocaleString()}</span>
                        <span style={{ color: isOver ? '#c8553d' : pct >= 80 ? '#d97706' : muted, fontWeight: pct >= 80 ? '600' : '400' }}>{pct}%</span>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </>
        )}

        {/* チャレンジタブ */}
        {activeTab === 'challenge' && (
          <>
            <div style={{ background: dm ? '#0a1a10' : '#f2f9f5', border: `1px solid ${dm ? '#1a3a20' : '#a8d5b5'}`, borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: dm ? '#4a9a5a' : '#2d6a4f' }}>
              🏆 今月のチャレンジを設定しよう！達成したらチェックしてね。
            </div>
            {challenges.map(c => (
              <div key={c.id} style={{
                background: surface, border: `1px solid ${c.done ? (dm ? '#1a3a20' : '#a8d5b5') : border}`,
                borderRadius: '6px', padding: '12px 14px', marginBottom: '8px',
                display: 'flex', alignItems: 'center', gap: '10px', opacity: c.done ? 0.7 : 1,
              }}>
                <button onClick={() => toggleChallenge(c.id, c.done)} style={{
                  width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0,
                  border: `2px solid ${c.done ? '#2d6a4f' : border}`,
                  background: c.done ? '#2d6a4f' : 'transparent', cursor: 'pointer', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px',
                }}>
                  {c.done ? '✓' : ''}
                </button>
                <span style={{ flex: 1, fontSize: '13px', textDecoration: c.done ? 'line-through' : 'none', color: c.done ? muted : ink }}>
                  {c.label}
                </span>
                <button onClick={() => deleteChallenge(c.id)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '14px' }}>×</button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <input type="text" value={newChallenge} onChange={e => setNewChallenge(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addChallenge()}
                placeholder="新しいチャレンジを追加..."
                style={{ flex: 1, padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '6px', fontSize: '13px', background: inputBg, outline: 'none', color: ink }} />
              <button onClick={addChallenge} style={{ padding: '10px 16px', background: accent, color: '#fff', border: 'none', borderRadius: '6px', fontSize: '13px', cursor: 'pointer' }}>追加</button>
            </div>
            {challenges.filter(c => c.done).length > 0 && (
              <div style={{ marginTop: '16px', textAlign: 'center', padding: '12px', background: dm ? '#0a1a10' : '#f2f9f5', borderRadius: '6px' }}>
                <div style={{ fontSize: '20px', marginBottom: '4px' }}>🏆</div>
                <div style={{ fontSize: '13px', color: '#2d6a4f', fontWeight: '700' }}>
                  {challenges.filter(c => c.done).length}個達成中！すごい！
                </div>
              </div>
            )}
          </>
        )}

      </div>
      </div>
    </div>
  )
}
