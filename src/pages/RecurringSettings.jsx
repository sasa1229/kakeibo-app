import { useEffect, useMemo, useState } from 'react'
import { SubPageHeader } from '../components/FormPicker'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { getReadableColors, getTheme, mixColor } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import { orderServices } from '../lib/paymentServices'
import {
  currentMonthKey, isScheduleDueInMonth, monthlyAmount, previousMonthKey,
  scheduleInterval, scheduleIntervalLabel, summarizeSubscriptions,
} from '../lib/recurring'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import Switch from '../components/Switch'

// くり返しの選択肢（何ヶ月ごと）
const INTERVALS = [[1, '毎月'], [2, '2か月'], [3, '3か月'], [6, '半年'], [12, '1年']]

const EMPTY_FORM = {
  name: '', amount: '', category: '', payment_months: 1, start_month: '',
  payment_type: '', asset_id: '', credit_card: '',
}

function nextDueMonth(schedule, fromMonth) {
  const [year, month] = fromMonth.split('-').map(Number)
  for (let offset = 0; offset < 48; offset++) {
    const date = new Date(year, month - 1 + offset, 1)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    if (isScheduleDueInMonth(schedule, key)) return key
  }
  return null
}

function nextMonthStart(date = new Date()) {
  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`
}

function formatMonth(key) {
  const [year, month] = key.split('-')
  return `${year}年${Number(month)}月`
}

export default function RecurringSettings({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const [schedules, setSchedules] = useState([])
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [services, setServices] = useState([])
  const [form, setForm] = useState({ ...EMPTY_FORM, start_month: currentMonthKey() })
  const [editId, setEditId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [recordedScheduleIds, setRecordedScheduleIds] = useState(new Set())

  const thisMonth = currentMonthKey()
  const summary = useMemo(() => summarizeSubscriptions(schedules), [schedules])

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    const [{ data: scheduleData }, { data: categoryData }, { data: assetData }, { data: serviceData }, { data: recordedData }] = await Promise.all([
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).order('created_at'),
      supabase.from('categories').select('*').eq('user_id', session.user.id).eq('type', 'expense').order('sort_order').order('created_at'),
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('transactions').select('recurring_schedule_id, memo').eq('user_id', session.user.id)
        .eq('is_recurring', true).gte('date', `${currentMonthKey()}-01`).lt('date', nextMonthStart()),
    ])
    setSchedules(scheduleData || [])
    setCategories(categoryData || [])
    setAssets(assetData || [])
    setServices(orderServices(serviceData))
    // recurring_schedule_idは2026年11月20日の修正より前に自動記録された明細には入っていないため、
    // その分だけ名前（memo）で記録済みとみなす（紐づけ済みの明細のmemoは、同名の別スケジュールと
    // 混同しないよう使わない）
    const recorded = new Set()
    ;(recordedData || []).forEach(row => {
      if (row.recurring_schedule_id) recorded.add(row.recurring_schedule_id)
      else if (row.memo) recorded.add(row.memo)
    })
    setRecordedScheduleIds(recorded)
    if (!form.category && categoryData?.[0]) setForm(current => ({ ...current, category: categoryData[0].name }))
  }

  // 対象月に入った分を今すぐ明細へ記録する（オフライン時は次にホームを開いたときに記録される）
  async function recordDueSchedules() {
    if (!navigator.onLine) return
    const { data, error } = await supabase.rpc('apply_due_recurring')
    if (error) {
      setNotice({ type: 'error', title: '明細へ記録できませんでした', message: getUserErrorMessage(error, '定期支出の記録に失敗しました') })
    } else if (data?.asset_missing > 0) {
      setNotice({
        type: 'error', title: '一部、口座なしで記録されました',
        message: `${data.asset_missing}件は、紐づけていた口座が見つからず残高に反映されていません。支払い元を選び直してください。`,
      })
    }
  }

  function updateForm(field, value) {
    setForm(current => ({ ...current, [field]: value }))
  }

  function resetForm() {
    setForm({ ...EMPTY_FORM, category: categories[0]?.name || '', start_month: currentMonthKey() })
    setEditId(null)
    setShowForm(false)
  }

  function startEdit(schedule) {
    setEditId(schedule.id)
    setForm({
      name: schedule.name, amount: String(schedule.amount), category: schedule.category || categories[0]?.name || '',
      payment_months: schedule.payment_months || 1,
      start_month: schedule.start_month || schedule.last_paid_month || thisMonth,
      payment_type: schedule.credit_card ? 'credit' : schedule.asset_id ? 'asset' : '',
      asset_id: schedule.asset_id || '', credit_card: schedule.credit_card || '',
    })
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveSchedule() {
    if (!form.name.trim()) return notify('サブスク名を入力してください')
    if (!form.amount || Number(form.amount) <= 0) return notify('金額を入力してください')
    if (!/^\d{4}-\d{2}$/.test(form.start_month)) return notify('開始月を選んでください')
    const payload = {
      user_id: session.user.id,
      name: form.name.trim(), amount: Number(form.amount), category: form.category,
      payment_day: 1,
      payment_months: Math.max(1, Math.min(24, Number(form.payment_months) || 1)),
      start_month: form.start_month,
      asset_id: form.payment_type === 'asset' ? form.asset_id || null : null,
      credit_card: form.payment_type === 'credit' ? form.credit_card || null : null,
      is_credit: form.payment_type === 'credit',
    }
    setSaving(true)
    const { error } = editId
      ? await supabase.from('recurring_schedules').update(payload).eq('id', editId).eq('user_id', session.user.id)
      : await supabase.from('recurring_schedules').insert({ ...payload, is_active: true })
    if (error) {
      setSaving(false)
      setNotice({ type: 'error', title: '保存できませんでした', message: getUserErrorMessage(error, 'サブスクの保存に失敗しました'), onRetry: saveSchedule })
      return
    }
    await recordDueSchedules()
    setSaving(false)
    resetForm()
    fetchAll()
  }

  async function toggleSchedule(schedule) {
    const resuming = !schedule.is_active
    const update = { is_active: resuming }
    // 停止していた間の分をさかのぼって記録しないよう、再開時は先月までを記録済みにする
    if (resuming) {
      const previous = previousMonthKey()
      if (!schedule.last_paid_month || schedule.last_paid_month < previous) update.last_paid_month = previous
    }
    const { error } = await supabase.from('recurring_schedules')
      .update(update).eq('id', schedule.id).eq('user_id', session.user.id)
    if (error) {
      setNotice({ type: 'error', title: '変更できませんでした', message: getUserErrorMessage(error) })
      return
    }
    if (resuming) await recordDueSchedules()
    fetchAll()
  }

  function deleteSchedule(schedule) {
    setDialog({
      title: `「${schedule.name}」を削除しますか？`,
      message: 'これまでに記録された明細は残ります。この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeleteSchedule(schedule),
    })
  }

  async function doDeleteSchedule(schedule) {
    const { error } = await supabase.from('recurring_schedules').delete().eq('id', schedule.id).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '削除できませんでした', message: getUserErrorMessage(error) })
    else fetchAll()
  }

  const inputStyle = { width: '100%', padding: '11px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, fontSize: '15px', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: '13px', color: muted, marginBottom: '6px' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '10px' }
  const yen = value => `¥${Math.round(value).toLocaleString()}`
  const chip = active => ({ padding: '7px 14px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${active ? accent : border}`, background: active ? accent : surface, color: active ? '#fff' : ink, fontWeight: active ? '700' : '400' })

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '80px' }}>
      {notice && <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <SubPageHeader title="サブスク・定期支出" onBack={() => navigate('/profile')} colors={{ accent, accentLight, border, ink }} />

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        {/* しくみ：1日になると明細に自動で入る（文章ではなく動きで見せる） */}
        <div aria-hidden="true" style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px' }}>
          <div className="demo-cal" style={{ width: '46px', borderRadius: '10px', overflow: 'hidden', border: `1px solid ${border}`, flexShrink: 0, textAlign: 'center', background: surface }}>
            <div style={{ background: accent, color: '#fff', fontSize: '11px', fontWeight: '700', padding: '2px 0' }}>毎月</div>
            <div style={{ fontSize: '18px', fontWeight: '800', padding: '3px 0' }}>1</div>
          </div>
          <span className="demo-arrow" style={{ fontSize: '18px', color: accent, flexShrink: 0 }}>→</span>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="demo-row-new" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '5px 8px', borderRadius: '8px', background: accentLight }}>
              <span>Netflix</span><b style={{ color: danger }}>-¥1,490</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '5px 8px', borderRadius: '8px', background: bg, color: muted }}>
              <span>スーパー</span><span>-¥2,690</span>
            </div>
          </div>
        </div>

        {summary.count > 0 && (
          <div style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '13px', color: muted }}>毎月（{summary.count}件）</div>
              <div style={{ fontSize: '28px', fontWeight: '800', color: accent, lineHeight: 1.2 }}>{yen(summary.monthly)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '13px', color: muted }}>1年</div>
              <div style={{ fontSize: '15px', fontWeight: '700' }}>{yen(summary.yearly)}</div>
            </div>
          </div>
        )}

        {!showForm && (
          <button onClick={() => setShowForm(true)} style={{ width: '100%', padding: '13px', marginBottom: '14px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
            ＋ 追加
          </button>
        )}

        {showForm && (
          <div style={{ ...cardStyle, borderColor: accent }}>
            <div style={{ marginBottom: '12px' }}><label style={labelStyle}>名前</label><input value={form.name} onChange={e => updateForm('name', e.target.value)} placeholder="例：家賃、Netflix" style={inputStyle} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
              <div><label style={labelStyle}>金額</label><input type="number" inputMode="numeric" value={form.amount} onChange={e => updateForm('amount', e.target.value)} placeholder="0" style={inputStyle} /></div>
              <div><label style={labelStyle}>カテゴリ</label><select value={form.category} onChange={e => updateForm('category', e.target.value)} style={inputStyle}>{categories.map(category => <option key={category.id || category.name} value={category.name}>{category.name}</option>)}</select></div>
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>くり返し</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[...INTERVALS, ...(INTERVALS.some(([months]) => months === Number(form.payment_months)) ? [] : [[Number(form.payment_months), `${form.payment_months}か月`]])].map(([months, label]) => (
                  <button key={months} type="button" className="compact" data-selected={Number(form.payment_months) === months} onClick={() => updateForm('payment_months', months)} style={chip(Number(form.payment_months) === months)}>{label}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '12px' }}><label style={labelStyle}>いつから</label><input type="month" value={form.start_month} onChange={e => updateForm('start_month', e.target.value)} style={inputStyle} /></div>
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>支払い元</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[['', 'なし'], ['asset', '口座・財布'], ['credit', 'クレカ・後払い']].map(([type, label]) => (
                  <button key={type || 'none'} type="button" className="compact" data-selected={form.payment_type === type} onClick={() => setForm(current => ({ ...current, payment_type: type, asset_id: '', credit_card: '' }))} style={chip(form.payment_type === type)}>{label}</button>
                ))}
              </div>
            </div>
            {form.payment_type === 'asset' && <div style={{ marginBottom: '12px' }}><select aria-label="口座・財布" value={form.asset_id} onChange={e => updateForm('asset_id', e.target.value)} style={inputStyle}><option value="">口座・財布を選ぶ</option>{assets.filter(asset => asset.type !== 'credit').map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></div>}
            {form.payment_type === 'credit' && <div style={{ marginBottom: '12px' }}><select aria-label="クレカ・後払い" value={form.credit_card} onChange={e => updateForm('credit_card', e.target.value)} style={inputStyle}><option value="">カードを選ぶ</option>{services.map(service => <option key={service.id || service.name} value={service.name}>{service.name}</option>)}</select></div>}
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              <button onClick={resetForm} style={{ flex: 1, padding: '12px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, cursor: 'pointer' }}>キャンセル</button>
              <button onClick={saveSchedule} disabled={saving} style={{ flex: 2, padding: '12px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', cursor: 'pointer', fontWeight: '700' }}>{saving ? '保存中...' : '保存する'}</button>
            </div>
            {editId && (
              <button onClick={() => { const target = schedules.find(item => item.id === editId); if (target) deleteSchedule(target) }} style={{ width: '100%', marginTop: '10px', padding: '10px', border: 'none', background: 'none', color: danger, cursor: 'pointer', fontSize: '15px' }}>削除する</button>
            )}
          </div>
        )}

        {schedules.length === 0 ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px', padding: '28px 14px' }}>まだ登録がありません</div>
        ) : <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '12px' }}>{schedules.map((schedule, index) => {
          const interval = scheduleInterval(schedule)
          const dueNow = schedule.is_active && isScheduleDueInMonth(schedule, thisMonth)
          const recordedThisMonth = recordedScheduleIds.has(schedule.id) || recordedScheduleIds.has(schedule.name)
          const skippedThisMonth = dueNow && !recordedThisMonth && schedule.last_paid_month >= thisMonth
          const next = schedule.is_active && !dueNow ? nextDueMonth(schedule, thisMonth) : null
          const asset = assets.find(item => item.id === schedule.asset_id)
          return (
            <div key={schedule.id} className="pressable" onClick={() => startEdit(schedule)} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none', cursor: 'pointer', opacity: schedule.is_active ? 1 : 0.55 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{schedule.name}</span>
                  <span style={{ fontSize: '15px', fontWeight: '800', flexShrink: 0 }}>{yen(schedule.amount)}</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', fontSize: '13px', color: muted, marginTop: '3px' }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {[scheduleIntervalLabel(schedule), interval > 1 ? `月${yen(monthlyAmount(schedule))}` : '', schedule.credit_card || asset?.name || ''].filter(Boolean).join(' · ')}
                  </span>
                  <span style={{ flexShrink: 0, color: !schedule.is_active ? muted : skippedThisMonth ? muted : dueNow ? '#15803d' : muted }}>
                    {!schedule.is_active ? '停止中' : skippedThisMonth ? '今月はスキップ' : dueNow ? <>今月 記録済み <span className="check-pop" style={{ display: 'inline-block' }}>✓</span></> : next ? `次は${formatMonth(next)}` : ''}
                  </span>
                </div>
              </div>
              <Switch on={schedule.is_active} onChange={() => toggleSchedule(schedule)} label={`${schedule.name}を${schedule.is_active ? '停止' : '再開'}`} accent={accent} border={border} />
            </div>
          )
        })}</div>}
      </div>
    </div>
  )
}
