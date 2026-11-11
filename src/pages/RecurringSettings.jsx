import { useEffect, useMemo, useState } from 'react'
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

  const thisMonth = currentMonthKey()
  const summary = useMemo(() => summarizeSubscriptions(schedules), [schedules])

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    const [{ data: scheduleData }, { data: categoryData }, { data: assetData }, { data: serviceData }] = await Promise.all([
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).order('created_at'),
      supabase.from('categories').select('*').eq('user_id', session.user.id).eq('type', 'expense').order('sort_order').order('created_at'),
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
    ])
    setSchedules(scheduleData || [])
    setCategories(categoryData || [])
    setAssets(assetData || [])
    setServices(orderServices(serviceData))
    if (!form.category && categoryData?.[0]) setForm(current => ({ ...current, category: categoryData[0].name }))
  }

  // 対象月に入った分を今すぐ明細へ記録する（オフライン時は次にホームを開いたときに記録される）
  async function recordDueSchedules() {
    if (!navigator.onLine) return
    const { error } = await supabase.rpc('apply_due_recurring')
    if (error) setNotice({ type: 'error', title: '明細へ記録できませんでした', message: getUserErrorMessage(error, '定期支出の記録に失敗しました') })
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

  const inputStyle = { width: '100%', padding: '11px 12px', border: `1px solid ${border}`, borderRadius: '10px', background: inputBg, color: ink, fontSize: '16px', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: '14px', color: muted, marginBottom: '5px' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '14px', marginBottom: '10px' }
  const yen = value => `¥${Math.round(value).toLocaleString()}`

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '80px' }}>
      {notice && <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px' }}>
        <div style={{ maxWidth: '700px', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button onClick={() => navigate('/profile')} style={{ border: 'none', background: 'transparent', color: mixColor(accent, ink, 0.35), cursor: 'pointer', fontSize: '16px' }}>← 設定</button>
          <div style={{ fontSize: '19px', fontWeight: '700' }}>サブスク・定期支出</div>
        </div>
      </div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        <div style={{ fontSize: '14px', color: muted, lineHeight: 1.7, marginBottom: '12px' }}>
          家賃やサブスクなど、決まった間隔で払うものを登録します。支払日の入力は不要で、
          <b style={{ color: ink }}>その月に入ると自動で1日付の支出として記録されます</b>。
        </div>

        {summary.count > 0 && (
          <div style={{ ...cardStyle, background: accentLight, borderColor: `${accent}44` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '14px', color: muted }}>毎月の合計（{summary.count}件）</div>
                <div style={{ fontSize: '28px', fontWeight: '800', color: accent, lineHeight: 1.2 }}>{yen(summary.monthly)}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '13px', color: muted }}>1年間では</div>
                <div style={{ fontSize: '16px', fontWeight: '700' }}>{yen(summary.yearly)}</div>
              </div>
            </div>
            <div style={{ fontSize: '12px', color: muted, marginTop: '6px' }}>年払いなど月をまたぐものは、月あたりに割った金額で計算しています</div>
            {summary.categories.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
                {summary.categories.map(category => (
                  <span key={category.name} style={{ fontSize: '13px', background: surface, border: `1px solid ${border}`, borderRadius: '999px', padding: '3px 9px' }}>
                    {category.name} {yen(category.amount)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {!showForm && (
          <button onClick={() => setShowForm(true)} style={{ width: '100%', padding: '13px', marginBottom: '14px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}>
            ＋ 新しいサブスク・定期支出を追加
          </button>
        )}

        {showForm && (
          <div style={{ ...cardStyle, borderColor: accent }}>
            <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '12px' }}>{editId ? '内容を編集' : '新しく追加'}</div>
            <div style={{ marginBottom: '10px' }}><label style={labelStyle}>名前</label><input value={form.name} onChange={e => updateForm('name', e.target.value)} placeholder="例：家賃、Netflix" style={inputStyle} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={labelStyle}>金額（1回の支払い）</label><input type="number" inputMode="numeric" value={form.amount} onChange={e => updateForm('amount', e.target.value)} placeholder="0" style={inputStyle} /></div>
              <div><label style={labelStyle}>カテゴリ</label><select value={form.category} onChange={e => updateForm('category', e.target.value)} style={inputStyle}>{categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}</select></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={labelStyle}>何ヶ月ごと（毎月＝1、年払い＝12）</label><input type="number" inputMode="numeric" min="1" max="24" value={form.payment_months} onChange={e => updateForm('payment_months', e.target.value)} style={inputStyle} /></div>
              <div><label style={labelStyle}>いつから</label><input type="month" value={form.start_month} onChange={e => updateForm('start_month', e.target.value)} style={inputStyle} /></div>
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>支払い元</label>
              <select value={form.payment_type} onChange={e => setForm(current => ({ ...current, payment_type: e.target.value, asset_id: '', credit_card: '' }))} style={inputStyle}>
                <option value="">未設定</option><option value="asset">口座・財布</option><option value="credit">クレカ・後払い</option>
              </select>
            </div>
            {form.payment_type === 'asset' && <div style={{ marginBottom: '10px' }}><label style={labelStyle}>口座・財布（記録時に残高から引かれます）</label><select value={form.asset_id} onChange={e => updateForm('asset_id', e.target.value)} style={inputStyle}><option value="">選択してください</option>{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></div>}
            {form.payment_type === 'credit' && <div style={{ marginBottom: '10px' }}><label style={labelStyle}>クレカ・後払い</label><select value={form.credit_card} onChange={e => updateForm('credit_card', e.target.value)} style={inputStyle}><option value="">選択してください</option>{services.map(service => <option key={service.id} value={service.name}>{service.name}</option>)}</select></div>}
            <div style={{ fontSize: '13px', color: muted, lineHeight: 1.6 }}>
              「いつから」の月に入った時点で、1日付の支出として記録されます。
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
              <button onClick={saveSchedule} disabled={saving} style={{ flex: 1, padding: '11px', border: 'none', borderRadius: '10px', background: accent, color: '#fff', cursor: 'pointer', fontWeight: '700' }}>{saving ? '保存中...' : editId ? '変更を保存' : '登録する'}</button>
              <button onClick={resetForm} style={{ flex: 1, padding: '11px', border: `1px solid ${border}`, borderRadius: '10px', background: surface, color: muted, cursor: 'pointer' }}>キャンセル</button>
            </div>
          </div>
        )}

        <div style={{ fontSize: '16px', fontWeight: '700', margin: '18px 0 9px' }}>登録済み</div>
        {schedules.length === 0 ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px', padding: '28px 14px' }}>まだ登録がありません</div>
        ) : schedules.map(schedule => {
          const interval = scheduleInterval(schedule)
          const dueNow = schedule.is_active && isScheduleDueInMonth(schedule, thisMonth)
          const next = schedule.is_active && !dueNow ? nextDueMonth(schedule, thisMonth) : null
          const asset = assets.find(item => item.id === schedule.asset_id)
          return (
            <div key={schedule.id} style={{ ...cardStyle, opacity: schedule.is_active ? 1 : 0.65 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '16px', fontWeight: '700' }}>{schedule.name}</div>
                  <div style={{ fontSize: '13px', color: muted, marginTop: '3px', lineHeight: 1.6 }}>
                    {schedule.category || 'カテゴリなし'}・{scheduleIntervalLabel(schedule)}
                    {interval > 1 && `・月あたり${yen(monthlyAmount(schedule))}`}
                    {schedule.credit_card ? `・${schedule.credit_card}` : asset ? `・${asset.name}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: '16px', fontWeight: '800' }}>{yen(schedule.amount)}</div>
                  <div style={{ fontSize: '12px', color: !schedule.is_active ? muted : dueNow ? '#16a34a' : muted }}>
                    {!schedule.is_active ? '停止中' : dueNow ? '今月分は記録済み' : next ? `次は${formatMonth(next)}` : ''}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '7px' }}>
                <button onClick={() => startEdit(schedule)} style={{ flex: 1, padding: '7px', border: `1px solid ${border}`, borderRadius: '8px', background: surface, color: ink, cursor: 'pointer' }}>編集</button>
                <button onClick={() => toggleSchedule(schedule)} style={{ flex: 1, padding: '7px', border: `1px solid ${border}`, borderRadius: '8px', background: surface, color: accent, cursor: 'pointer' }}>{schedule.is_active ? '一時停止' : '再開'}</button>
                <button onClick={() => deleteSchedule(schedule)} style={{ padding: '7px 12px', border: '1px solid #f5c4b3', borderRadius: '8px', background: surface, color: danger, cursor: 'pointer' }}>削除</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
