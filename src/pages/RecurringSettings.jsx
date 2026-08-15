import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { getTheme } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'

const EMPTY_FORM = {
  name: '', amount: '', category: '', payment_day: 1, payment_months: 1,
  payment_type: '', asset_id: '', credit_card: '',
}

export default function RecurringSettings({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const { dm, accent, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const [schedules, setSchedules] = useState([])
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [services, setServices] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [editId, setEditId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    const [{ data: scheduleData }, { data: categoryData }, { data: assetData }, { data: serviceData }] = await Promise.all([
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).order('created_at'),
      supabase.from('categories').select('*').eq('user_id', session.user.id).eq('type', 'expense').order('sort_order'),
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    setSchedules(scheduleData || [])
    setCategories(categoryData || [])
    setAssets(assetData || [])
    setServices(serviceData || [])
    if (!form.category && categoryData?.[0]) setForm(current => ({ ...current, category: categoryData[0].name }))
  }

  function updateForm(field, value) {
    setForm(current => ({ ...current, [field]: value }))
  }

  function resetForm() {
    setForm({ ...EMPTY_FORM, category: categories[0]?.name || '' })
    setEditId(null)
    setShowForm(false)
  }

  function startEdit(schedule) {
    setEditId(schedule.id)
    setForm({
      name: schedule.name, amount: String(schedule.amount), category: schedule.category || categories[0]?.name || '',
      payment_day: schedule.payment_day, payment_months: schedule.payment_months || 1,
      payment_type: schedule.credit_card ? 'credit' : schedule.asset_id ? 'asset' : '',
      asset_id: schedule.asset_id || '', credit_card: schedule.credit_card || '',
    })
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveSchedule() {
    if (!form.name.trim()) return notify('支出名を入力してください')
    if (!form.amount || Number(form.amount) <= 0) return notify('金額を入力してください')
    const payload = {
      user_id: session.user.id,
      name: form.name.trim(), amount: Number(form.amount), category: form.category,
      payment_day: Math.max(1, Math.min(28, Number(form.payment_day) || 1)),
      payment_months: Math.max(1, Math.min(24, Number(form.payment_months) || 1)),
      asset_id: form.payment_type === 'asset' ? form.asset_id || null : null,
      credit_card: form.payment_type === 'credit' ? form.credit_card || null : null,
      is_credit: form.payment_type === 'credit',
    }
    setSaving(true)
    const { error } = editId
      ? await supabase.from('recurring_schedules').update(payload).eq('id', editId).eq('user_id', session.user.id)
      : await supabase.from('recurring_schedules').insert({ ...payload, is_active: true })
    setSaving(false)
    if (error) {
      setNotice({ type: 'error', title: '保存できませんでした', message: getUserErrorMessage(error, '定期支出の保存に失敗しました'), onRetry: saveSchedule })
      return
    }
    resetForm()
    fetchAll()
  }

  async function toggleSchedule(schedule) {
    const { error } = await supabase.from('recurring_schedules')
      .update({ is_active: !schedule.is_active }).eq('id', schedule.id).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '変更できませんでした', message: getUserErrorMessage(error) })
    else fetchAll()
  }

  function deleteSchedule(schedule) {
    setDialog({
      title: `「${schedule.name}」を削除しますか？`,
      message: 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeleteSchedule(schedule),
    })
  }

  async function doDeleteSchedule(schedule) {
    const { error } = await supabase.from('recurring_schedules').delete().eq('id', schedule.id).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '削除できませんでした', message: getUserErrorMessage(error) })
    else fetchAll()
  }

  const inputStyle = { width: '100%', padding: '11px 12px', border: `1px solid ${border}`, borderRadius: '10px', background: inputBg, color: ink, fontSize: '14px', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: '12px', color: muted, marginBottom: '5px' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '14px', marginBottom: '10px' }

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '80px' }}>
      {notice && <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px' }}>
        <div style={{ maxWidth: '700px', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button onClick={() => navigate('/profile')} style={{ border: 'none', background: 'transparent', color: accent, cursor: 'pointer', fontSize: '14px' }}>← 設定</button>
          <div style={{ fontSize: '19px', fontWeight: '700' }}>定期支出・固定費</div>
        </div>
      </div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        <div style={{ fontSize: '12px', color: muted, lineHeight: 1.7, marginBottom: '12px' }}>
          家賃やサブスクなど、決まった間隔で支払うものを管理します。
        </div>

        {!showForm && (
          <button onClick={() => setShowForm(true)} style={{ width: '100%', padding: '13px', marginBottom: '14px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '14px', fontWeight: '700', cursor: 'pointer' }}>
            ＋ 新しい定期支出を追加
          </button>
        )}

        {showForm && (
          <div style={{ ...cardStyle, borderColor: accent }}>
            <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '12px' }}>{editId ? '定期支出を編集' : '新しい定期支出'}</div>
            <div style={{ marginBottom: '10px' }}><label style={labelStyle}>支出名</label><input value={form.name} onChange={e => updateForm('name', e.target.value)} placeholder="例：家賃、Netflix" style={inputStyle} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={labelStyle}>金額</label><input type="number" value={form.amount} onChange={e => updateForm('amount', e.target.value)} placeholder="0" style={inputStyle} /></div>
              <div><label style={labelStyle}>支払日（1〜28日）</label><input type="number" min="1" max="28" value={form.payment_day} onChange={e => updateForm('payment_day', e.target.value)} style={inputStyle} /></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={labelStyle}>カテゴリ</label><select value={form.category} onChange={e => updateForm('category', e.target.value)} style={inputStyle}>{categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}</select></div>
              <div><label style={labelStyle}>何ヶ月ごと</label><input type="number" min="1" max="24" value={form.payment_months} onChange={e => updateForm('payment_months', e.target.value)} style={inputStyle} /></div>
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle}>支払い元</label>
              <select value={form.payment_type} onChange={e => setForm(current => ({ ...current, payment_type: e.target.value, asset_id: '', credit_card: '' }))} style={inputStyle}>
                <option value="">未設定</option><option value="asset">口座・財布</option><option value="credit">クレカ・後払い</option>
              </select>
            </div>
            {form.payment_type === 'asset' && <div style={{ marginBottom: '10px' }}><label style={labelStyle}>口座・財布</label><select value={form.asset_id} onChange={e => updateForm('asset_id', e.target.value)} style={inputStyle}><option value="">選択してください</option>{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></div>}
            {form.payment_type === 'credit' && <div style={{ marginBottom: '10px' }}><label style={labelStyle}>クレカ・後払い</label><select value={form.credit_card} onChange={e => updateForm('credit_card', e.target.value)} style={inputStyle}><option value="">選択してください</option>{services.map(service => <option key={service.id} value={service.name}>{service.name}</option>)}</select></div>}
            <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
              <button onClick={saveSchedule} disabled={saving} style={{ flex: 1, padding: '11px', border: 'none', borderRadius: '10px', background: accent, color: '#fff', cursor: 'pointer', fontWeight: '700' }}>{saving ? '保存中...' : editId ? '変更を保存' : '登録する'}</button>
              <button onClick={resetForm} style={{ flex: 1, padding: '11px', border: `1px solid ${border}`, borderRadius: '10px', background: surface, color: muted, cursor: 'pointer' }}>キャンセル</button>
            </div>
          </div>
        )}

        <div style={{ fontSize: '14px', fontWeight: '700', margin: '18px 0 9px' }}>登録済み</div>
        {schedules.length === 0 ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '13px', padding: '28px 14px' }}>定期支出はまだありません</div>
        ) : schedules.map(schedule => (
          <div key={schedule.id} style={{ ...cardStyle, opacity: schedule.is_active ? 1 : 0.65 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
              <div><div style={{ fontSize: '14px', fontWeight: '700' }}>{schedule.name}</div><div style={{ fontSize: '11px', color: muted, marginTop: '3px' }}>{schedule.category || 'カテゴリなし'}・毎月{schedule.payment_day}日{schedule.payment_months > 1 ? `・${schedule.payment_months}ヶ月ごと` : ''}</div></div>
              <div style={{ textAlign: 'right' }}><div style={{ fontSize: '16px', fontWeight: '800' }}>¥{Number(schedule.amount).toLocaleString()}</div><div style={{ fontSize: '10px', color: schedule.is_active ? '#16a34a' : muted }}>{schedule.is_active ? '有効' : '停止中'}</div></div>
            </div>
            <div style={{ display: 'flex', gap: '7px' }}>
              <button onClick={() => startEdit(schedule)} style={{ flex: 1, padding: '7px', border: `1px solid ${border}`, borderRadius: '8px', background: surface, color: ink, cursor: 'pointer' }}>編集</button>
              <button onClick={() => toggleSchedule(schedule)} style={{ flex: 1, padding: '7px', border: `1px solid ${border}`, borderRadius: '8px', background: surface, color: accent, cursor: 'pointer' }}>{schedule.is_active ? '一時停止' : '再開'}</button>
              <button onClick={() => deleteSchedule(schedule)} style={{ padding: '7px 12px', border: '1px solid #f5c4b3', borderRadius: '8px', background: surface, color: '#c8553d', cursor: 'pointer' }}>削除</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
