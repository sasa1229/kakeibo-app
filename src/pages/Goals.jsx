import { useEffect, useState, useCallback, useRef } from 'react'
import { goalAmount } from '../lib/goalSavings'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { differenceInDays } from 'date-fns'
import { CatIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import { SubPage } from '../components/FormPicker'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'

const PRESET_COLORS = [
  '#ef4444','#f97316','#f59e0b','#84cc16',
  '#10b981','#2d6a4f','#06b6d4','#3b82f6',
  '#1d4e8f','#8b5cf6','#c2185b','#5e35b1',
]


function GoalForm({ data, onChange, onSave, onCancel, saveLabel, isEvent, dm, accent = '#c47880', assets = [], usedAssetIds = [] }) {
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
    fontSize: '13px', color: muted, marginBottom: '4px',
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
      <div style={{ marginBottom: '10px' }}>
        <label style={labelStyle}>どの口座で貯める？</label>
        <select value={data.asset_id || ''} onChange={e => onChange('asset_id', e.target.value)} style={{ ...inputStyle, height: '40px' }}>
          <option value="">口座を選ばない（金額を手で入れる）</option>
          {assets.filter(asset => asset.type !== 'credit').map(asset => (
            <option key={asset.id} value={asset.id} disabled={usedAssetIds.includes(asset.id)}>
              {asset.name}（¥{(Number(asset.balance) || 0).toLocaleString()}）{usedAssetIds.includes(asset.id) ? ' ・ほかの目標で使用中' : ''}
            </option>
          ))}
        </select>
        <div style={{ fontSize: '13px', color: muted, marginTop: '4px' }}>
          {data.asset_id ? 'この口座の残高が、目標の金額になります。貯金は「振替」でこの口座に移すだけです' : '口座を選ぶと、口座の残高から自動で金額が出ます'}
        </div>
      </div>
      {!data.asset_id && (
        <div style={{ marginBottom: '10px' }}>
          <label style={labelStyle}>今の金額（円）</label>
          <input type="number" inputMode="numeric" value={data.manual_amount ?? ''} onChange={e => onChange('manual_amount', e.target.value)} placeholder="0" style={inputStyle} />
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

export default function Goals({ session, darkMode, accentColor = 'rose' }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const goalDetailId = location.state?.goalDetailId || null
  const goalNew = !!location.state?.goalNew
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'

  const [assets, setAssets] = useState([])
  const [goals, setGoals] = useState([])
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [newIsEvent, setNewIsEvent] = useState(false)
  const [newGoal, setNewGoal] = useState({ label: '', target_amount: '', color: '#2d6a4f', keyword: '', due_date: '', is_event: false, priority: 99, asset_id: '', manual_amount: '' })
  const [newEvent, setNewEvent] = useState({ label: '', target_amount: '', color: '#f97316', keyword: '', due_date: '', is_event: true, priority: 99, asset_id: '', manual_amount: '' })
  const [editGoalId, setEditGoalId] = useState(null)
  const [editGoalData, setEditGoalData] = useState(null)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  useEffect(() => { fetchAll() }, [location.pathname])
  useEffect(() => { window.scrollTo(0, 0) }, [goalDetailId])
  // 目標の一覧は資産画面にまとめたので、詳しい画面・追加の画面でなければ資産画面へ
  useEffect(() => {
    if (!loading && !goalNew && !goals.some(goal => goal.id === goalDetailId)) navigate('/assets', { replace: true })
  }, [loading, goalNew, goalDetailId, goals])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchAll() {
    setLoading(true)
    const [
      { data: assetData }, { data: goalData }, { data: profileData },
    ] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority'),
      supabase.from('profiles').select('goals_initialized').eq('id', session.user.id).single(),
    ])
    if (assetData) setAssets(assetData)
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
      asset_id: data.asset_id || null, manual_amount: data.asset_id ? null : (parseInt(data.manual_amount) || 0),
    })
    setNewGoal({ label: '', target_amount: '', color: '#2d6a4f', keyword: '', due_date: '', is_event: false, priority: 99, asset_id: '', manual_amount: '' })
    setNewEvent({ label: '', target_amount: '', color: '#f97316', keyword: '', due_date: '', is_event: true, priority: 99, asset_id: '', manual_amount: '' })
    navigate(-1)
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
      asset_id: editGoalData.asset_id || null, manual_amount: editGoalData.asset_id ? null : (parseInt(editGoalData.manual_amount) || 0),
    }).eq('id', editGoalId)
    setEditGoalId(null); setEditGoalData(null); fetchAll()
  }

  const handleEditGoalChange = useCallback((field, value) => { setEditGoalData(prev => ({ ...prev, [field]: value })) }, [])
  const handleNewGoalChange = useCallback((field, value) => { setNewGoal(prev => ({ ...prev, [field]: value })) }, [])
  const handleNewEventChange = useCallback((field, value) => { setNewEvent(prev => ({ ...prev, [field]: value })) }, [])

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

  const goalCurrent = goal => goalAmount(goal, assets)
  const usedAssetIds = exceptId => goals.filter(goal => goal.asset_id && goal.id !== exceptId).map(goal => goal.asset_id)

  function goalPct(goal, current) {
    return goal.target_amount > 0 ? Math.min(100, Math.round(current / goal.target_amount * 100)) : 0
  }

  const inputStyle = { width: '100%', padding: '8px 10px', border: `1px solid ${border}`, borderRadius: '4px', fontSize: '15px', background: inputBg, outline: 'none', color: ink }
  const isSideNav = navStyle === 'side'
  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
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
      ['貯める口座', assets.find(asset => asset.id === goal.asset_id)?.name || '選んでいない（金額は手入力）'],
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
            onCancel={() => { setEditGoalId(null); setEditGoalData(null) }} saveLabel="保存する" isEvent={goal.is_event} dm={dm}
            assets={assets} usedAssetIds={usedAssetIds(goal.id)} />
        ) : (
          <>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <span style={{ fontSize: '15px', color: muted }}>達成率</span>
                <span style={{ fontSize: '28px', fontWeight: '800', color: ink }}>{pct}%</span>
              </div>
              <div style={{ height: '8px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                <div className="bar-grow" style={{ height: '100%', width: `${Math.max(0, pct)}%`, background: goal.color || accent, borderRadius: '4px' }} />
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
            {goal.asset_id ? (
              <button onClick={() => navigate(`/add?transferTo=${goal.asset_id}`)} style={{ width: '100%', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer', marginBottom: '8px' }}>
                振替で貯金する（{assets.find(asset => asset.id === goal.asset_id)?.name}へ移す）
              </button>
            ) : (
              <div style={{ fontSize: '15px', color: muted, lineHeight: 1.6, marginBottom: '10px' }}>
                「編集」で貯める口座を選ぶと、口座の残高から自動で金額が出ます。口座を選ばない場合は、「編集」で今の金額を直せます。
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { setEditGoalId(goal.id); setEditGoalData({ label: goal.label, target_amount: goal.target_amount, color: goal.color, keyword: goal.keyword || '', due_date: goal.due_date || '', priority: goal.priority, asset_id: goal.asset_id || '', manual_amount: goal.manual_amount ?? '' }) }} style={action}>編集</button>
              <button onClick={() => handleDeleteGoal(goal.id)} style={{ ...action, color: danger }}>削除</button>
            </div>
          </>
        )}
      </SubPage>
    )
  })()

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', paddingLeft: 0, maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>
      {goalPage}

      {!goalPage && goalNew && (
        <SubPage title="目標を追加" onBack={() => navigate(-1)} colors={pageColors}>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
            {[{ key: false, label: '貯金目標' }, { key: true, label: 'イベント（日付あり）' }].map(option => (
              <button key={String(option.key)} className="compact" onClick={() => setNewIsEvent(option.key)} style={{
                flex: 1, padding: '7px 4px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer',
                border: `1px solid ${newIsEvent === option.key ? accent : border}`, background: newIsEvent === option.key ? accent : surface,
                color: newIsEvent === option.key ? '#fff' : ink, fontWeight: newIsEvent === option.key ? '700' : '400',
              }}>{option.label}</button>
            ))}
          </div>
          <GoalForm data={newIsEvent ? newEvent : newGoal} onChange={newIsEvent ? handleNewEventChange : handleNewGoalChange}
            onSave={() => handleAddGoal(newIsEvent ? newEvent : newGoal, newIsEvent)} accent={accent}
            onCancel={() => navigate(-1)} saveLabel="追加する" isEvent={newIsEvent} dm={dm}
            assets={assets} usedAssetIds={usedAssetIds(null)} />
        </SubPage>
      )}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
