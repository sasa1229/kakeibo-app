import { useEffect, useState, useCallback, useRef } from 'react'
import { goalWithdrawn } from '../lib/goalSavings'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { differenceInDays } from 'date-fns'
import { CatIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import { SubPage } from '../components/FormPicker'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'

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
          animation: 'cfPulse 0.5s ease-in-out 3',
          pointerEvents: 'none',
        }}><svg width="80" height="80" viewBox="0 0 24 24" fill="#ffd43b" stroke="none"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg></div>
      </div>
    </>
  )
}

const PRESET_COLORS = [
  '#ef4444','#f97316','#f59e0b','#84cc16',
  '#10b981','#2d6a4f','#06b6d4','#3b82f6',
  '#1d4e8f','#8b5cf6','#c2185b','#5e35b1',
]

function GoalForm({ data, onChange, onSave, onCancel, saveLabel, isEvent, dm, accent = '#c47880' }) {
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#a8b0c0' : '#6b635c'
  const surface = dm ? '#141720' : '#ffffff'

  const inputStyle = {
    width: '100%', padding: '8px 10px', border: `1px solid ${border}`,
    borderRadius: '4px', fontSize: '15px', background: inputBg,
    outline: 'none', color: ink,
  }
  const labelStyle = {
    fontSize: '12px', color: muted, marginBottom: '4px',
    display: 'block',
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
      {isEvent && (
        <div style={{ marginBottom: '10px' }}>
          <label style={labelStyle}>キーワード（メモの一部と一致すれば反映）</label>
          <input value={data.keyword} onChange={e => onChange('keyword', e.target.value)}
            placeholder="例：東京旅行" style={inputStyle} />
          <div style={{ fontSize: '12px', color: muted, marginTop: '4px' }}>
            メモに一部含まれていれば自動で反映されます
          </div>
        </div>
      )}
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
        <button onClick={onSave} style={{ flex: 1, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '4px', fontSize: '15px', cursor: 'pointer' }}>{saveLabel}</button>
        <button onClick={onCancel} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '4px', fontSize: '15px', cursor: 'pointer' }}>キャンセル</button>
      </div>
    </div>
  )
}

function GoalCard({ goal, current, pct, onAchieved, onOpen, dm }) {
  const border = dm ? '#252a3a' : '#e8e2da'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#a8b0c0' : '#6b635c'
  const surface = dm ? '#141720' : '#ffffff'
  const achievedColor = dm ? '#4ade80' : '#2d6a4f'
  const hasTriggered = useRef(false)

  useEffect(() => {
    if (pct >= 100 && !hasTriggered.current) {
      hasTriggered.current = true
      onAchieved?.()
    }
  }, [pct])

  return (
    <button onClick={onOpen} style={{ width: '100%', display: 'block', textAlign: 'left', cursor: 'pointer', background: surface, border: `1px solid ${pct >= 100 ? achievedColor : border}`, borderRadius: '12px', padding: '14px', marginBottom: '8px', boxSizing: 'border-box' }}>
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
        <span style={{ fontSize: '16px', fontWeight: '700', color: ink, minWidth: 0, overflowWrap: 'anywhere' }}>{goal.label}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <span style={{ fontSize: '18px', fontWeight: '800', color: pct >= 100 ? achievedColor : ink }}>{pct}%</span>
          <span aria-hidden="true" style={{ fontSize: '18px', color: muted }}>›</span>
        </span>
      </span>
      <span style={{ display: 'block', height: '8px', background: border, borderRadius: '4px', overflow: 'hidden', marginBottom: '6px' }}>
        <span style={{ display: 'block', height: '100%', width: `${Math.max(0, pct)}%`, background: pct >= 100 ? achievedColor : (goal.color || muted), borderRadius: '4px' }} />
      </span>
      <span style={{ display: 'block', fontSize: '14px', color: pct >= 100 ? achievedColor : muted }}>
        {pct >= 100 ? '目標達成！' : `残り ¥${(goal.target_amount - current).toLocaleString()}`}
      </span>
    </button>
  )
}

export default function Goals({ session, darkMode, accentColor = 'rose' }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const goalDetailId = location.state?.goalDetailId || null
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'

  const [savings, setSavings] = useState([])
  const [goals, setGoals] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [activeTab, setActiveTab] = useState('goals')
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

  useEffect(() => { fetchAll() }, [location.pathname])
  useEffect(() => { window.scrollTo(0, 0) }, [goalDetailId])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchAll() {
    setLoading(true)
    const [
      { data: savData }, { data: goalData }, { data: profileData }, { data: txData },
    ] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).eq('type', 'saving'),
      supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority'),
      supabase.from('profiles').select('goals_initialized').eq('id', session.user.id).single(),
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
    ])
    if (savData) setSavings(savData)
    if (txData) setTransactions(txData)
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

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  async function handleAddGoal(data, isEvent) {
    if (!data.label || !data.target_amount) return notify('名前と目標金額を入力してください')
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

  function handleDeleteGoal(id) {
    setDialog({
      title: 'この目標を削除しますか？',
      message: 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeleteGoal(id),
    })
  }

  async function doDeleteGoal(id) {
    await supabase.from('goals').delete().eq('id', id).eq('user_id', session.user.id)
    if (goalDetailId === id) navigate(-1)
    fetchAll()
  }

  async function handleEditGoalSave() {
    if (!editGoalData.label || !editGoalData.target_amount) return notify('名前と目標金額を入力してください')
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

  function getSavingsForGoal(goal) {
    return savings.filter(transaction => {
      if (transaction.goal_id) return transaction.goal_id === goal.id
      return transaction.category === (goal.keyword || goal.label)
    }).reduce((sum, transaction) => sum + transaction.amount, 0) - goalWithdrawn(transactions, goal.id)
  }

  function getDaysUntil(dateStr) {
    if (!dateStr) return null
    let target = null
    const full = dateStr.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/)
    if (full) {
      target = new Date(+full[1], +full[2] - 1, +full[3])
    } else {
      const dekade = dateStr.match(/^(\d{4})年(\d{1,2})月(上旬|中旬|下旬)$/)
      if (dekade) {
        const day = dekade[3] === '上旬' ? 1 : dekade[3] === '中旬' ? 15 : new Date(+dekade[1], +dekade[2], 0).getDate()
        target = new Date(+dekade[1], +dekade[2] - 1, day)
      } else {
        const ym = dateStr.match(/^(\d{4})年(\d{1,2})月$/)
        if (ym) {
          target = new Date(+ym[1], +ym[2] - 1, 1)
        } else {
          const y = dateStr.match(/^(\d{4})年$/)
          if (y) {
            target = new Date(+y[1], 0, 1)
          } else {
            const iso = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/)
            if (iso) target = new Date(+iso[1], +iso[2] - 1, +iso[3])
          }
        }
      }
    }
    if (!target || isNaN(target.getTime())) return null
    return Math.max(0, differenceInDays(target, new Date()))
  }

  // 目標は紐づけのない古い貯金をカテゴリで、イベントはメモの言葉で数える
  function goalCurrent(goal) {
    if (!goal.is_event) return getSavingsForGoal(goal)
    const linked = savings.filter(transaction => transaction.goal_id === goal.id).reduce((sum, transaction) => sum + transaction.amount, 0)
    const byMemo = savings
      .filter(transaction => !transaction.goal_id && fuzzyMatch(transaction.memo || '', goal.keyword))
      .reduce((sum, transaction) => sum + transaction.amount, 0)
    return linked + byMemo - goalWithdrawn(transactions, goal.id)
  }

  function goalPct(goal, current) {
    return goal.target_amount > 0 ? Math.min(100, Math.round(current / goal.target_amount * 100)) : 0
  }

  const goalList = goals.filter(g => !g.is_event)
  const eventList = goals.filter(g => g.is_event)
  const totalSavings = savings.reduce((s, t) => s + t.amount, 0)
    - transactions.filter(t => t.type === 'expense' && t.goal_id).reduce((s, t) => s + t.amount, 0)

  const inputStyle = { width: '100%', padding: '8px 10px', border: `1px solid ${border}`, borderRadius: '4px', fontSize: '15px', background: inputBg, outline: 'none', color: ink }
  const isSideNav = navStyle === 'side'
  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const openGoal = id => navigate('/goals', { state: { goalDetailId: id } })
  const closeGoal = () => { setEditGoalId(null); setEditGoalData(null); navigate(-1) }

  const goalPage = (() => {
    const goal = goals.find(item => item.id === goalDetailId)
    if (!goal) return null
    const current = goalCurrent(goal)
    const pct = goalPct(goal, current)
    const days = getDaysUntil(goal.due_date)
    const remaining = goal.target_amount - current
    const fields = [
      ['貯金額', `¥${current.toLocaleString()}`],
      ['目標金額', `¥${goal.target_amount.toLocaleString()}`],
      ['残り', remaining > 0 ? `¥${remaining.toLocaleString()}` : '達成'],
      ...(goal.due_date ? [['期限', goal.due_date]] : []),
      ...(days !== null ? [['期限まで', days === 0 ? '今日' : `あと${days}日`]] : []),
      ...(days !== null && days > 0 && pct < 100 ? [['月々の目安', `¥${Math.ceil(remaining / Math.max(1, Math.ceil(days / 30))).toLocaleString()}`]] : []),
    ]
    const action = { flex: 1, padding: '12px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer', background: surface, border: `1px solid ${border}`, color: ink }
    return (
      <SubPage title={goal.label} onBack={closeGoal} colors={pageColors}>
        {editGoalId === goal.id ? (
          <GoalForm data={editGoalData} onChange={handleEditGoalChange} onSave={handleEditGoalSave} accent={accent}
            onCancel={() => { setEditGoalId(null); setEditGoalData(null) }} saveLabel="保存する" isEvent={goal.is_event} dm={dm} />
        ) : (
          <>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '14px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <span style={{ fontSize: '14px', color: muted }}>達成率</span>
                <span style={{ fontSize: '26px', fontWeight: '800', color: ink }}>{pct}%</span>
              </div>
              <div style={{ height: '8px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.max(0, pct)}%`, background: goal.color || accent, borderRadius: '4px' }} />
              </div>
            </div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '4px 14px', marginBottom: '12px' }}>
              {fields.map(([label, value], index) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderTop: index ? `1px solid ${border}` : 'none' }}>
                  <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{label}</span>
                  <span style={{ fontSize: '15px', color: ink, textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</span>
                </div>
              ))}
            </div>
            <button onClick={() => navigate(`/add?savingGoal=${goal.id}`)} style={{ width: '100%', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '16px', fontWeight: '700', cursor: 'pointer', marginBottom: '8px' }}>
              {goal.is_event ? 'このイベントに貯金する' : 'この目標に貯金する'}
            </button>
            {current > 0 && (
              <button onClick={() => navigate(`/add?savingGoal=${goal.id}&withdraw=1`)} style={{ ...action, width: '100%', marginBottom: '8px' }}>貯金から出す（引き出す・使った）</button>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { setEditGoalId(goal.id); setEditGoalData({ label: goal.label, target_amount: goal.target_amount, color: goal.color, keyword: goal.keyword || '', due_date: goal.due_date || '', priority: goal.priority }) }} style={action}>編集</button>
              <button onClick={() => handleDeleteGoal(goal.id)} style={{ ...action, color: danger }}>削除</button>
            </div>
          </>
        )}
      </SubPage>
    )
  })()

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', paddingLeft: 0, maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>
      <ConfettiExplosion show={showConfetti} key={confettiKey} />
      <style>{`
        @media (min-width: 768px) {
          .goals-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
        }
      `}</style>

      {goalPage}

      {!goalPage && <>
      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>目標・イベント</div>
          <div style={{ fontSize: '15px', color: muted }}>累計貯金 <b style={{ color: ink }}>¥{totalSavings.toLocaleString()}</b></div>
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {[{ key: 'goals', label: '貯金目標' }, { key: 'events', label: 'イベント' }].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flex: 1, padding: '10px 4px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? `2px solid ${accent}` : '2px solid transparent',
            fontSize: '15px', cursor: 'pointer',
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
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[...Array(3)].map((_, i) => <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '80px', borderRadius: '12px' }} />)}
              </div>
            ) : (
              <>
                {goalList.map(goal => {
                  const current = goalCurrent(goal)
                  return <GoalCard key={goal.id} goal={goal} current={current} pct={goalPct(goal, current)} dm={dm} onOpen={() => openGoal(goal.id)} onAchieved={() => triggerConfetti(goal.id)} />
                })}
                {showAddGoal ? (
                  <GoalForm data={newGoal} onChange={handleNewGoalChange} onSave={() => handleAddGoal(newGoal, false)} accent={accent}
                    onCancel={() => setShowAddGoal(false)} saveLabel="目標を追加する" isEvent={false} dm={dm} />
                ) : (
                  <button onClick={() => setShowAddGoal(true)} style={{ width: '100%', padding: '12px', background: surface, border: `1px dashed ${muted}`, borderRadius: '6px', fontSize: '15px', cursor: 'pointer', color: muted }}>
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
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[...Array(3)].map((_, i) => <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '80px', borderRadius: '12px' }} />)}
              </div>
            ) : (
              <>
                {eventList.map(goal => {
                  const current = goalCurrent(goal)
                  return <GoalCard key={goal.id} goal={goal} current={current} pct={goalPct(goal, current)} dm={dm} onOpen={() => openGoal(goal.id)} onAchieved={() => triggerConfetti(goal.id)} />
                })}
                {showAddEvent ? (
                  <GoalForm data={newEvent} onChange={handleNewEventChange} onSave={() => handleAddGoal(newEvent, true)} accent={accent}
                    onCancel={() => setShowAddEvent(false)} saveLabel="イベントを追加する" isEvent={true} dm={dm} />
                ) : (
                  <button onClick={() => setShowAddEvent(true)} style={{ width: '100%', padding: '12px', background: surface, border: `1px dashed ${muted}`, borderRadius: '6px', fontSize: '15px', cursor: 'pointer', color: muted }}>
                    ＋ イベントを追加する
                  </button>
                )}
              </>
            )}
          </>
        )}


      </div>
      </div>
      </>}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
