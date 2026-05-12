import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { differenceInDays } from 'date-fns'

const MONO = { fontFamily: 'monospace' }

const PRESET_COLORS = [
  '#ef4444','#f97316','#f59e0b','#84cc16',
  '#10b981','#2d6a4f','#06b6d4','#3b82f6',
  '#1d4e8f','#8b5cf6','#c2185b','#5e35b1',
]

const inputStyle = {
  width: '100%', padding: '8px 10px', border: '1px solid #e8e2da',
  borderRadius: '4px', fontSize: '13px', background: '#faf8f5', outline: 'none',
}
const labelStyle = {
  fontSize: '10px', color: '#9a918a', marginBottom: '4px',
  display: 'block', fontFamily: 'monospace',
}

// あいまいキーワードマッチ（メモにキーワードの一部が含まれていればOK）
function fuzzyMatch(memo, keyword) {
  if (!memo || !keyword) return false
  const m = memo.toLowerCase().replace(/\s/g, '')
  const k = keyword.toLowerCase().replace(/\s/g, '')
  // 完全一致
  if (m.includes(k)) return true
  // キーワードを2文字以上のチャンクに分けて部分マッチ
  for (let i = 0; i <= k.length - 2; i++) {
    const chunk = k.slice(i, i + 2)
    if (m.includes(chunk)) return true
  }
  return false
}

// GoalFormをコンポーネントの外に定義（再レンダリング問題を回避）
function GoalForm({ data, onChange, onSave, onCancel, saveLabel, isEvent }) {
  return (
    <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '8px', padding: '14px', marginBottom: '10px' }}>
      <div style={{ marginBottom: '10px' }}>
        <label style={labelStyle}>名前（絵文字も使えます）</label>
        <input
          value={data.label}
          onChange={e => onChange('label', e.target.value)}
          placeholder={isEvent ? '例：🎃 新しいイベント' : '例：🛡️ 新しい目標'}
          style={inputStyle}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
        <div>
          <label style={labelStyle}>目標金額（円）</label>
          <input
            type="number" value={data.target_amount}
            onChange={e => onChange('target_amount', e.target.value)}
            placeholder="500000" style={inputStyle}
          />
        </div>
        <div>
          <label style={labelStyle}>優先度（小さいほど上）</label>
          <input
            type="number" value={data.priority}
            onChange={e => onChange('priority', e.target.value)}
            placeholder="1" style={inputStyle}
          />
        </div>
      </div>

      <div style={{ marginBottom: '10px' }}>
        <label style={labelStyle}>
          {isEvent ? 'キーワード（メモの一部と一致すれば反映）' : '貯金カテゴリ名（追加画面のカテゴリ名と一致させる）'}
        </label>
        <input
          value={data.keyword}
          onChange={e => onChange('keyword', e.target.value)}
          placeholder={isEvent ? '例：東京旅行' : '例：生活防衛費'}
          style={inputStyle}
        />
        <div style={{ fontSize: '10px', color: '#9a918a', marginTop: '4px', fontFamily: 'monospace' }}>
          {isEvent
            ? 'メモに「東京」「旅行」など一部含まれていれば自動で反映されます'
            : '追加画面の貯金カテゴリにこの名前を追加してから使ってください'}
        </div>
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label style={labelStyle}>{isEvent ? '日程・期限' : '目標期限（任意）'}</label>
        <input
          value={data.due_date}
          onChange={e => onChange('due_date', e.target.value)}
          placeholder={isEvent ? '例：2027年8月' : '例：2029年'}
          style={inputStyle}
        />
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label style={labelStyle}>色</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {PRESET_COLORS.map(c => (
            <div key={c} onClick={() => onChange('color', c)} style={{
              width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer',
              border: data.color === c ? '3px solid #1c1816' : '2px solid transparent',
            }} />
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={onSave} style={{
          flex: 1, padding: '10px', background: '#1c1816', color: '#fff',
          border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
        }}>{saveLabel}</button>
        <button onClick={onCancel} style={{
          flex: 1, padding: '10px', background: '#f5f2ee', color: '#9a918a',
          border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
        }}>キャンセル</button>
      </div>
    </div>
  )
}

// GoalCardもコンポーネントの外に定義
function GoalCard({ goal, current, pct, days, isEditing, editData, onEditChange, onEditSave, onEditStart, onEditCancel, onDelete }) {
  if (isEditing) {
    return (
      <GoalForm
        data={editData}
        onChange={onEditChange}
        onSave={onEditSave}
        onCancel={onEditCancel}
        saveLabel="保存する"
        isEvent={goal.is_event}
      />
    )
  }

  return (
    <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '8px', padding: '14px 16px', marginBottom: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '14px', fontWeight: '700' }}>{goal.label}</div>
          {goal.due_date && <div style={{ fontSize: '10px', color: '#9a918a', marginTop: '2px', fontFamily: 'monospace' }}>{goal.due_date}</div>}
          {days !== null && <div style={{ fontSize: '11px', color: goal.color, marginTop: '2px', fontWeight: '700' }}>あと{days}日</div>}
        </div>
        <div style={{ textAlign: 'right', marginLeft: '10px' }}>
          <div style={{ fontSize: '11px', color: '#9a918a', fontFamily: 'monospace' }}>
            ¥{current.toLocaleString()} / ¥{goal.target_amount.toLocaleString()}
          </div>
          <div style={{ fontSize: '20px', fontWeight: '900', color: goal.color, fontFamily: 'monospace' }}>{pct}%</div>
        </div>
      </div>

      <div style={{ height: '6px', background: '#f5f2ee', borderRadius: '3px', overflow: 'hidden', marginBottom: '6px' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: goal.color, borderRadius: '3px', transition: 'width 0.8s ease' }} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: '11px', color: '#9a918a', fontFamily: 'monospace' }}>
          {pct >= 100 ? '✅ 目標達成！' : `残り ¥${(goal.target_amount - current).toLocaleString()}`}
          {days !== null && days > 0 && pct < 100 && (
            <span style={{ marginLeft: '8px' }}>
              月々¥{Math.ceil((goal.target_amount - current) / Math.max(1, Math.ceil(days / 30))).toLocaleString()}必要
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button onClick={onEditStart}
            style={{ background: 'none', border: 'none', fontSize: '11px', color: '#9a918a', cursor: 'pointer', padding: '2px 6px' }}>編集</button>
          <button onClick={onDelete}
            style={{ background: 'none', border: 'none', fontSize: '11px', color: '#c8553d', cursor: 'pointer', padding: '2px 6px' }}>削除</button>
        </div>
      </div>
    </div>
  )
}

export default function Goals({ session }) {
  const [savings, setSavings] = useState([])
  const [goals, setGoals] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [payday, setPayday] = useState(25)
  const [editPayday, setEditPayday] = useState(false)
  const [activeTab, setActiveTab] = useState('goals')

  const [budgets, setBudgets] = useState({})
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

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const [
      { data: savData },
      { data: goalData },
      { data: settingData },
      { data: budgetData },
      { data: challengeData },
      { data: txData },
    ] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).eq('type', 'saving'),
      supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority'),
      supabase.from('user_settings').select('*').eq('user_id', session.user.id).single(),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
      supabase.from('challenges').select('*').eq('user_id', session.user.id).order('created_at'),
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
    ])

    if (savData) setSavings(savData)
    if (settingData) setPayday(settingData.payday)
    if (txData) setTransactions(txData)

    if (budgetData) {
      const map = {}
      budgetData.forEach(b => { map[b.category] = b.amount })
      setBudgets(map)
    }

    if (challengeData) setChallenges(challengeData)

    if (!goalData || goalData.length === 0) {
      await supabase.rpc('insert_default_goals', { uid: session.user.id })
      const { data: goalData2 } = await supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority')
      if (goalData2) setGoals(goalData2)
    } else {
      setGoals(goalData)
    }
    setLoading(false)
  }

  async function savePayday(val) {
    const { data: existing } = await supabase.from('user_settings').select('id').eq('user_id', session.user.id).single()
    if (existing) {
      await supabase.from('user_settings').update({ payday: val }).eq('user_id', session.user.id)
    } else {
      await supabase.from('user_settings').insert({ user_id: session.user.id, payday: val })
    }
    setPayday(val)
    setEditPayday(false)
  }

  async function handleAddGoal(data, isEvent) {
    if (!data.label || !data.target_amount) return alert('名前と目標金額を入力してください')
    await supabase.from('goals').insert({
      user_id: session.user.id,
      label: data.label,
      target_amount: parseInt(data.target_amount),
      color: data.color,
      keyword: data.keyword || data.label,
      due_date: data.due_date,
      is_event: isEvent,
      priority: parseInt(data.priority) || 99,
    })
    setShowAddGoal(false)
    setShowAddEvent(false)
    setNewGoal({ label: '', target_amount: '', color: '#2d6a4f', keyword: '', due_date: '', is_event: false, priority: 99 })
    setNewEvent({ label: '', target_amount: '', color: '#f97316', keyword: '', due_date: '', is_event: true, priority: 99 })
    fetchAll()
  }

  async function handleDeleteGoal(id) {
    if (!confirm('この目標を削除しますか？')) return
    await supabase.from('goals').delete().eq('id', id)
    fetchAll()
  }

  async function handleEditGoalSave() {
    if (!editGoalData.label || !editGoalData.target_amount) return alert('名前と目標金額を入力してください')
    await supabase.from('goals').update({
      label: editGoalData.label,
      target_amount: parseInt(editGoalData.target_amount),
      color: editGoalData.color,
      keyword: editGoalData.keyword,
      due_date: editGoalData.due_date,
      priority: parseInt(editGoalData.priority) || 99,
    }).eq('id', editGoalId)
    setEditGoalId(null)
    setEditGoalData(null)
    fetchAll()
  }

  // editGoalDataのフィールドを個別に更新
  const handleEditGoalChange = useCallback((field, value) => {
    setEditGoalData(prev => ({ ...prev, [field]: value }))
  }, [])

  const handleNewGoalChange = useCallback((field, value) => {
    setNewGoal(prev => ({ ...prev, [field]: value }))
  }, [])

  const handleNewEventChange = useCallback((field, value) => {
    setNewEvent(prev => ({ ...prev, [field]: value }))
  }, [])

  async function saveBudget(cat, amount) {
    await supabase.from('budgets').upsert({
      user_id: session.user.id,
      category: cat,
      amount: amount,
    }, { onConflict: 'user_id,category' })
    setBudgets(p => ({ ...p, [cat]: amount }))
    setEditBudget(null)
  }

  async function addChallenge() {
    if (!newChallenge.trim()) return
    const { data } = await supabase.from('challenges').insert({
      user_id: session.user.id,
      label: newChallenge.trim(),
      done: false,
    }).select().single()
    if (data) setChallenges(p => [...p, data])
    setNewChallenge('')
  }

  async function toggleChallenge(id, done) {
    await supabase.from('challenges').update({ done: !done }).eq('id', id)
    setChallenges(p => p.map(c => c.id === id ? { ...c, done: !done } : c))
  }

  async function deleteChallenge(id) {
    await supabase.from('challenges').delete().eq('id', id)
    setChallenges(p => p.filter(c => c.id !== id))
  }

  // あいまい検索で貯金を集計
  function getGoalSavings(keyword, isEvent) {
    if (!keyword) return 0
    return savings.filter(t => {
      if (isEvent) {
        // イベントはメモのあいまいマッチ
        return fuzzyMatch(t.memo || '', keyword)
      } else {
        // 貯金目標はカテゴリ名の完全一致
        return t.category === keyword
      }
    }).reduce((s, t) => s + t.amount, 0)
  }

  function getDaysUntil(dateStr) {
    if (!dateStr) return null
    const map = {
      '2026年8月': new Date(2026, 7, 1),
      '2026年10月中旬': new Date(2026, 9, 15),
      '2027年3月9日': new Date(2027, 2, 9),
    }
    const target = map[dateStr]
    if (!target) return null
    return Math.max(0, differenceInDays(target, new Date()))
  }

  function getDaysToPayday() {
    const today = new Date()
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), payday)
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, payday)
    const target = today.getDate() <= payday ? thisMonth : nextMonth
    return differenceInDays(target, today)
  }

  const thisMonthKey = new Date().toISOString().slice(0, 7)
  const thisMonthTx = transactions.filter(t =>
    t.date?.startsWith(thisMonthKey) &&
    ['expense', 'credit', 'deferred'].includes(t.type)
  )
  const monthCatMap = {}
  thisMonthTx.forEach(t => {
    monthCatMap[t.category] = (monthCatMap[t.category] || 0) + t.amount
  })

  const overBudgets = Object.entries(budgets).filter(([cat, limit]) => {
    return (monthCatMap[cat] || 0) > limit
  }).map(([cat, limit]) => ({
    cat, limit,
    spent: monthCatMap[cat] || 0,
    over: (monthCatMap[cat] || 0) - limit,
  }))

  const goalList = goals.filter(g => !g.is_event)
  const eventList = goals.filter(g => g.is_event)
  const totalSavings = savings.reduce((s, t) => s + t.amount, 0)
  const daysToPayday = getDaysToPayday()

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto' }}>

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>GOALS & EVENTS</div>
        <div style={{ fontSize: '18px', fontWeight: '700', marginBottom: '14px' }}>目標・イベント</div>

        <div style={{ background: '#2a2725', borderRadius: '8px', padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '4px' }}>給料日まで</div>
            <div style={{ fontSize: '22px', fontWeight: '900', ...MONO, color: '#fbbf24' }}>あと{daysToPayday}日</div>
            <div style={{ fontSize: '10px', color: '#888', marginTop: '2px' }}>毎月{payday}日払い設定</div>
          </div>
          <div>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '4px' }}>累計貯金</div>
            <div style={{ fontSize: '18px', fontWeight: '700', ...MONO, color: '#60a5fa' }}>¥{totalSavings.toLocaleString()}</div>
          </div>
        </div>

        {editPayday ? (
          <div style={{ marginTop: '10px', display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>給料日：毎月</span>
            <input type="number" min={1} max={31} value={payday}
              onChange={e => setPayday(parseInt(e.target.value) || 25)}
              style={{ width: '50px', padding: '4px 8px', borderRadius: '4px', border: 'none', fontSize: '13px', textAlign: 'center' }} />
            <span style={{ fontSize: '12px', color: '#888' }}>日</span>
            <button onClick={() => savePayday(payday)} style={{ padding: '4px 12px', background: '#2d6a4f', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>保存</button>
            <button onClick={() => setEditPayday(false)} style={{ padding: '4px 8px', background: 'none', border: 'none', color: '#888', fontSize: '11px', cursor: 'pointer' }}>×</button>
          </div>
        ) : (
          <button onClick={() => setEditPayday(true)} style={{ marginTop: '8px', background: 'none', border: 'none', color: '#888', fontSize: '11px', cursor: 'pointer', ...MONO }}>
            ✏️ 給料日を変更する
          </button>
        )}
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: '#fff', borderBottom: '1px solid #e8e2da' }}>
        {[
          { key: 'goals', label: '貯金目標' },
          { key: 'events', label: 'イベント' },
          { key: 'budget', label: '予算' },
          { key: 'challenge', label: 'チャレンジ' },
        ].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flex: 1, padding: '10px 4px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? '2px solid #1c1816' : '2px solid transparent',
            fontSize: '11px', cursor: 'pointer',
            color: activeTab === t.key ? '#1c1816' : '#9a918a',
            fontWeight: activeTab === t.key ? '700' : '400',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '14px 16px' }}>

        {/* 貯金目標タブ */}
        {activeTab === 'goals' && (
          <>
            <div style={{ background: '#f2f6fd', border: '1px solid #b0c8f0', borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: '#1d4e8f', lineHeight: '1.7' }}>
              💡 貯金カテゴリ名をキーワードと一致させると進捗に反映されます
            </div>
            {loading ? (
              <div style={{ textAlign: 'center', color: '#9a918a', fontSize: '12px', padding: '40px' }}>読み込み中...</div>
            ) : (
              <>
                {goalList.map(goal => {
                  const current = getGoalSavings(goal.keyword, false)
                  const pct = Math.min(100, Math.round(current / goal.target_amount * 100))
                  const days = getDaysUntil(goal.due_date)
                  return (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      current={current}
                      pct={pct}
                      days={days}
                      isEditing={editGoalId === goal.id}
                      editData={editGoalData}
                      onEditChange={handleEditGoalChange}
                      onEditSave={handleEditGoalSave}
                      onEditStart={() => setEditGoalId(goal.id) || setEditGoalData({ label: goal.label, target_amount: goal.target_amount, color: goal.color, keyword: goal.keyword || '', due_date: goal.due_date || '', priority: goal.priority })}
                      onEditCancel={() => { setEditGoalId(null); setEditGoalData(null) }}
                      onDelete={() => handleDeleteGoal(goal.id)}
                    />
                  )
                })}

                {showAddGoal ? (
                  <GoalForm
                    data={newGoal}
                    onChange={handleNewGoalChange}
                    onSave={() => handleAddGoal(newGoal, false)}
                    onCancel={() => setShowAddGoal(false)}
                    saveLabel="目標を追加する"
                    isEvent={false}
                  />
                ) : (
                  <button onClick={() => setShowAddGoal(true)} style={{
                    width: '100%', padding: '12px', background: '#faf8f5',
                    border: '1px dashed #9a918a', borderRadius: '6px',
                    fontSize: '13px', cursor: 'pointer', color: '#9a918a',
                  }}>＋ 貯金目標を追加する</button>
                )}
              </>
            )}
          </>
        )}

        {/* イベントタブ */}
        {activeTab === 'events' && (
          <>
            <div style={{ background: '#f5f2ee', borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: '#9a918a', lineHeight: '1.7' }}>
              💡 貯金時のメモにキーワードの一部（例：「東京」）を含めると自動で積み立てに反映されます。メモなしの場合は累計貯金のみに含まれます。
            </div>
            {loading ? (
              <div style={{ textAlign: 'center', color: '#9a918a', fontSize: '12px', padding: '40px' }}>読み込み中...</div>
            ) : (
              <>
                {eventList.map(goal => {
                  const current = getGoalSavings(goal.keyword, true)
                  const pct = Math.min(100, Math.round(current / goal.target_amount * 100))
                  const days = getDaysUntil(goal.due_date)
                  return (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      current={current}
                      pct={pct}
                      days={days}
                      isEditing={editGoalId === goal.id}
                      editData={editGoalData}
                      onEditChange={handleEditGoalChange}
                      onEditSave={handleEditGoalSave}
                      onEditStart={() => setEditGoalId(goal.id) || setEditGoalData({ label: goal.label, target_amount: goal.target_amount, color: goal.color, keyword: goal.keyword || '', due_date: goal.due_date || '', priority: goal.priority })}
                      onEditCancel={() => { setEditGoalId(null); setEditGoalData(null) }}
                      onDelete={() => handleDeleteGoal(goal.id)}
                    />
                  )
                })}

                {showAddEvent ? (
                  <GoalForm
                    data={newEvent}
                    onChange={handleNewEventChange}
                    onSave={() => handleAddGoal(newEvent, true)}
                    onCancel={() => setShowAddEvent(false)}
                    saveLabel="イベントを追加する"
                    isEvent={true}
                  />
                ) : (
                  <button onClick={() => setShowAddEvent(true)} style={{
                    width: '100%', padding: '12px', background: '#faf8f5',
                    border: '1px dashed #9a918a', borderRadius: '6px',
                    fontSize: '13px', cursor: 'pointer', color: '#9a918a',
                  }}>＋ イベントを追加する</button>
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
                      <span style={{ fontWeight: '700' }}>{cat}</span>
                      <span style={{ color: '#9a918a', marginLeft: '6px', ...MONO }}>予算¥{limit.toLocaleString()} → 実績¥{spent.toLocaleString()}</span>
                    </div>
                    <span style={{ color: '#c8553d', fontWeight: '700', ...MONO }}>+¥{over.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ background: '#fdf9ed', border: '1px solid #f0d080', borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: '#b8860b' }}>
              💰 カテゴリごとに月の予算を設定できます。超えると上にアラートが出ます。
            </div>

            {['食費', '美容・コスメ', 'ファッション', '娯楽・趣味', '交際費', '日用品', '医療・薬', '交通費'].map(cat => {
              const spent = monthCatMap[cat] || 0
              const limit = budgets[cat]
              const isOver = limit && spent > limit
              return (
                <div key={cat} style={{ background: '#fff', border: `1px solid ${isOver ? '#f5c4b3' : '#e8e2da'}`, borderRadius: '6px', padding: '12px 14px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: limit ? '8px' : '0' }}>
                    <div style={{ flex: 1, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {cat}
                      {isOver && <span style={{ fontSize: '10px', color: '#c8553d', background: '#fdf5f3', padding: '1px 6px', borderRadius: '3px' }}>オーバー</span>}
                    </div>
                    {editBudget === cat ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '12px', color: '#9a918a' }}>¥</span>
                        <input type="number" value={budgetInput}
                          onChange={e => setBudgetInput(e.target.value)}
                          style={{ width: '80px', padding: '4px 8px', border: '1px solid #e8e2da', borderRadius: '4px', fontSize: '13px', outline: 'none' }}
                          autoFocus />
                        <button onClick={() => saveBudget(cat, parseInt(budgetInput) || 0)}
                          style={{ padding: '4px 10px', background: '#2d6a4f', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>保存</button>
                        <button onClick={() => setEditBudget(null)}
                          style={{ padding: '4px 8px', background: '#f5f2ee', color: '#9a918a', border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>×</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '13px', ...MONO, color: isOver ? '#c8553d' : limit ? '#1c1816' : '#9a918a' }}>
                          {limit ? `¥${limit.toLocaleString()}` : '未設定'}
                        </span>
                        <button onClick={() => { setEditBudget(cat); setBudgetInput(budgets[cat] || '') }}
                          style={{ background: 'none', border: 'none', color: '#9a918a', fontSize: '11px', cursor: 'pointer' }}>編集</button>
                      </div>
                    )}
                  </div>
                  {limit > 0 && (
                    <div>
                      <div style={{ height: '4px', background: '#f5f2ee', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.min(100, Math.round(spent / limit * 100))}%`, background: isOver ? '#c8553d' : '#2d6a4f', borderRadius: '2px' }} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '10px', color: '#9a918a', ...MONO }}>
                        <span>今月 ¥{spent.toLocaleString()}</span>
                        <span>{Math.min(100, Math.round(spent / limit * 100))}%使用</span>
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
            <div style={{ background: '#f2f9f5', border: '1px solid #a8d5b5', borderRadius: '6px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: '#2d6a4f' }}>
              🏆 今月のチャレンジを設定しよう！達成したらチェックしてね。
            </div>

            {challenges.map(c => (
              <div key={c.id} style={{
                background: '#fff', border: `1px solid ${c.done ? '#a8d5b5' : '#e8e2da'}`,
                borderRadius: '6px', padding: '12px 14px', marginBottom: '8px',
                display: 'flex', alignItems: 'center', gap: '10px',
                opacity: c.done ? 0.7 : 1,
              }}>
                <button onClick={() => toggleChallenge(c.id, c.done)} style={{
                  width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0,
                  border: `2px solid ${c.done ? '#2d6a4f' : '#e8e2da'}`,
                  background: c.done ? '#2d6a4f' : 'transparent',
                  cursor: 'pointer', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px',
                }}>
                  {c.done ? '✓' : ''}
                </button>
                <span style={{ flex: 1, fontSize: '13px', textDecoration: c.done ? 'line-through' : 'none', color: c.done ? '#9a918a' : '#1c1816' }}>
                  {c.label}
                </span>
                <button onClick={() => deleteChallenge(c.id)} style={{ background: 'none', border: 'none', color: '#d0cac4', cursor: 'pointer', fontSize: '14px' }}>×</button>
              </div>
            ))}

            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <input type="text" value={newChallenge}
                onChange={e => setNewChallenge(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addChallenge()}
                placeholder="新しいチャレンジを追加..."
                style={{ flex: 1, padding: '10px 12px', border: '1px solid #e8e2da', borderRadius: '6px', fontSize: '13px', background: '#faf8f5', outline: 'none' }} />
              <button onClick={addChallenge} style={{ padding: '10px 16px', background: '#1c1816', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '13px', cursor: 'pointer' }}>追加</button>
            </div>

            {challenges.filter(c => c.done).length > 0 && (
              <div style={{ marginTop: '16px', textAlign: 'center', padding: '12px', background: '#f2f9f5', borderRadius: '6px' }}>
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
  )
}
