import { useEffect, useState } from 'react'
import { SubPageHeader } from '../components/FormPicker'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { getReadableColors, getTheme } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import ListIcn from '../components/ListIcn'
import { useCountUp } from '../hooks/useCountUp'

const EMPTY_FORM = { memo: '', amount: '', category: '', dueType: 'date', due_date: '', due_month: '' }

function todayStr() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}
function formatMonth(key) {
  const [year, month] = key.split('-')
  return `${year}年${Number(month)}月中`
}
function formatDate(dateStr) {
  const [year, month, day] = dateStr.split('-')
  return `${year}年${Number(month)}月${Number(day)}日`
}
// 並び順・期限切れ判定用：日付指定は日付そのもの、月だけ指定はその月の最終日扱い
function dueKey(payment) {
  if (payment.due_date) return payment.due_date
  if (payment.due_month) return `${payment.due_month}-31`
  return '9999-99-99'
}

export default function PlannedPayments({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const [payments, setPayments] = useState([])
  const [categories, setCategories] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [editId, setEditId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  // 「済みにする」を押した直後、チェックのアニメーションを見せている間だけ入れておくid
  const [completingIds, setCompletingIds] = useState(new Set())

  const today = todayStr()

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    const [{ data: paymentData }, { data: categoryData }] = await Promise.all([
      supabase.from('planned_payments').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id).eq('type', 'expense').order('sort_order').order('created_at'),
    ])
    setPayments((paymentData || []).sort((a, b) => dueKey(a).localeCompare(dueKey(b))))
    setCategories(categoryData || [])
    if (!form.category && categoryData?.[0]) setForm(current => ({ ...current, category: categoryData[0].name }))
  }

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  function updateForm(field, value) {
    setForm(current => ({ ...current, [field]: value }))
  }

  function resetForm() {
    setForm({ ...EMPTY_FORM, category: categories[0]?.name || '', due_date: today, due_month: currentMonthKey() })
    setEditId(null)
    setShowForm(false)
  }

  function startAdd() {
    setForm({ ...EMPTY_FORM, category: categories[0]?.name || '', due_date: today, due_month: currentMonthKey() })
    setEditId(null)
    setShowForm(true)
  }

  function startEdit(payment) {
    setEditId(payment.id)
    setForm({
      memo: payment.memo, amount: String(payment.amount), category: payment.category || categories[0]?.name || '',
      dueType: payment.due_date ? 'date' : 'month',
      due_date: payment.due_date || today, due_month: payment.due_month || currentMonthKey(),
    })
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // 内容を埋めた追加画面に移動する（保存できたらここを済みにする）
  function recordPlanned(payment) {
    navigate('/add', {
      state: {
        month: payment.due_date || today,
        plannedPaymentId: payment.id, prefillMemo: payment.memo,
        prefillAmount: payment.amount, prefillCategory: payment.category,
      },
    })
  }

  async function savePayment() {
    if (!form.memo.trim()) return notify('何の支払いか入力してください')
    if (!form.amount || Number(form.amount) <= 0) return notify('金額を入力してください')
    if (form.dueType === 'date' && !form.due_date) return notify('日付を選んでください')
    if (form.dueType === 'month' && !/^\d{4}-\d{2}$/.test(form.due_month)) return notify('月を選んでください')
    const payload = {
      user_id: session.user.id,
      memo: form.memo.trim(), amount: Number(form.amount), category: form.category,
      due_date: form.dueType === 'date' ? form.due_date : null,
      due_month: form.dueType === 'month' ? form.due_month : null,
    }
    setSaving(true)
    const { error } = editId
      ? await supabase.from('planned_payments').update(payload).eq('id', editId).eq('user_id', session.user.id)
      : await supabase.from('planned_payments').insert({ ...payload, is_done: false })
    setSaving(false)
    if (error) {
      setNotice({ type: 'error', title: '保存できませんでした', message: getUserErrorMessage(error, '支払い予定の保存に失敗しました'), onRetry: savePayment })
      return
    }
    resetForm()
    fetchAll()
  }

  async function applyToggle(payment) {
    const { error } = await supabase.from('planned_payments').update({ is_done: !payment.is_done }).eq('id', payment.id).eq('user_id', session.user.id)
    setCompletingIds(current => { const next = new Set(current); next.delete(payment.id); return next })
    if (error) setNotice({ type: 'error', title: '変更できませんでした', message: getUserErrorMessage(error) })
    else fetchAll()
  }

  // 済みにする時は、チェックが入って消えるアニメーションを見せてから実際に済みにする
  function toggleDone(payment) {
    if (payment.is_done) { applyToggle(payment); return }
    setCompletingIds(current => new Set(current).add(payment.id))
    setTimeout(() => applyToggle(payment), 320)
  }

  function deletePayment(payment) {
    setDialog({
      title: `「${payment.memo}」を削除しますか？`,
      message: 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeletePayment(payment),
    })
  }

  async function doDeletePayment(payment) {
    const { error } = await supabase.from('planned_payments').delete().eq('id', payment.id).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '削除できませんでした', message: getUserErrorMessage(error) })
    else { resetForm(); fetchAll() }
  }

  const inputStyle = { width: '100%', padding: '11px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, fontSize: '15px', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: '13px', color: muted, marginBottom: '6px' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '10px' }
  const yen = value => `¥${Math.round(value).toLocaleString()}`
  const chip = active => ({ padding: '7px 14px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${active ? accent : border}`, background: active ? accent : surface, color: active ? '#fff' : ink, fontWeight: active ? '700' : '400' })

  const activePayments = payments.filter(payment => !payment.is_done)
  const donePayments = payments.filter(payment => payment.is_done)
  const totalActive = activePayments.reduce((sum, payment) => sum + Number(payment.amount), 0)
  const shownTotal = useCountUp(totalActive)

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '80px' }}>
      {notice && <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <SubPageHeader title="今後の支払い予定" onBack={() => navigate('/profile')} colors={{ accent, accentLight, border, ink }} />

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        <div style={{ fontSize: '13px', color: muted, margin: '0 2px 14px', lineHeight: 1.7, whiteSpace: 'pre-line' }}>
          {'まだ払っていない、これから払う予定の支払いをメモしておけます。\n'
            + '・日付が決まっていれば日付を、決まっていなければ月だけ選んで登録します\n'
            + '・カレンダーや明細にも薄く表示されます（勝手には記録されません）\n'
            + '・実際に払ったら「記録する」を押すと、内容を入れた記録画面が開き、保存すると自動で「済み」になります'}
        </div>

        {activePayments.length > 0 && (
          <div style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontSize: '13px', color: muted }}>今後の支払い予定（{activePayments.length}件）</div>
              <div style={{ fontSize: '28px', fontWeight: '800', color: accent, lineHeight: 1.2 }}>{yen(shownTotal)}</div>
            </div>
          </div>
        )}

        {!showForm && (
          <button onClick={startAdd} style={{ width: '100%', padding: '13px', marginBottom: '14px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
            ＋ 追加
          </button>
        )}

        {showForm && (
          <div style={{ ...cardStyle, borderColor: accent }}>
            <div style={{ marginBottom: '12px' }}><label style={labelStyle}>何の支払い</label><input value={form.memo} onChange={e => updateForm('memo', e.target.value)} placeholder="例：薬、美容院" style={inputStyle} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
              <div><label style={labelStyle}>金額</label><input type="number" inputMode="numeric" value={form.amount} onChange={e => updateForm('amount', e.target.value)} placeholder="0" style={inputStyle} /></div>
              <div><label style={labelStyle}>カテゴリ</label><select value={form.category} onChange={e => updateForm('category', e.target.value)} style={inputStyle}>{categories.map(category => <option key={category.id || category.name} value={category.name}>{category.name}</option>)}</select></div>
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>いつ払う</label>
              <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
                {[['date', '日付を決める'], ['month', '月だけ決める']].map(([type, label]) => (
                  <button key={type} type="button" className="compact" data-selected={form.dueType === type} onClick={() => updateForm('dueType', type)} style={chip(form.dueType === type)}>{label}</button>
                ))}
              </div>
              {form.dueType === 'date'
                ? <input type="date" value={form.due_date} onChange={e => updateForm('due_date', e.target.value)} style={inputStyle} />
                : <input type="month" value={form.due_month} onChange={e => updateForm('due_month', e.target.value)} style={inputStyle} />}
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              <button onClick={resetForm} style={{ flex: 1, padding: '12px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, cursor: 'pointer' }}>キャンセル</button>
              <button onClick={savePayment} disabled={saving} style={{ flex: 2, padding: '12px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', cursor: 'pointer', fontWeight: '700' }}>{saving ? '保存中...' : '保存する'}</button>
            </div>
            {editId && (
              <button onClick={() => { const target = payments.find(item => item.id === editId); if (target) deletePayment(target) }} style={{ width: '100%', marginTop: '10px', padding: '10px', border: 'none', background: 'none', color: danger, cursor: 'pointer', fontSize: '15px' }}>削除する</button>
            )}
          </div>
        )}

        {activePayments.length === 0 ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px', padding: '28px 14px' }}>まだ登録がありません</div>
        ) : (
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '12px' }}>
            {activePayments.map((payment, index) => {
              const overdue = payment.due_date && payment.due_date < today
              const dueLabel = payment.due_date ? formatDate(payment.due_date) : payment.due_month ? formatMonth(payment.due_month) : ''
              const completing = completingIds.has(payment.id)
              return (
                <div key={payment.id} className={completing ? 'payment-complete' : (overdue ? 'glow-hint' : undefined)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px',
                    borderTop: index > 0 ? `1px solid ${border}` : 'none',
                    ...(overdue && !completing ? { '--glow': dm ? 'rgba(248,113,113,0.3)' : 'rgba(180,35,24,0.18)' } : {}),
                  }}>
                  <button className="compact" onClick={() => toggleDone(payment)} aria-label="済みにする" style={{
                    width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', flexShrink: 0, borderRadius: '50%',
                    border: completing ? 'none' : `2px solid ${border}`, background: completing ? accent : 'none',
                    color: '#fff', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    transition: 'background 0.15s ease',
                  }}>{completing && <ListIcn type="check" size={13} color="#fff" />}</button>
                  <div className="pressable" onClick={() => startEdit(payment)} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{payment.memo}</span>
                      <span style={{ fontSize: '15px', fontWeight: '800', flexShrink: 0 }}>{yen(payment.amount)}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', fontSize: '13px', color: overdue ? danger : muted, marginTop: '3px' }}>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[payment.category, dueLabel].filter(Boolean).join(' · ')}{overdue ? '（期限切れ）' : ''}
                      </span>
                    </div>
                  </div>
                  <button className="compact" onClick={() => recordPlanned(payment)} style={{ flexShrink: 0, padding: '6px 10px', borderRadius: '8px', border: `1px solid ${accent}`, background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>記録する</button>
                </div>
              )
            })}
          </div>
        )}

        {donePayments.length > 0 && (
          <>
            <button onClick={() => setShowDone(current => !current)} style={{ background: 'none', border: 'none', color: muted, fontSize: '13px', cursor: 'pointer', padding: '6px 2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ListIcn type="check" size={13} color={muted} />済み（{donePayments.length}件）を{showDone ? '隠す' : '表示'}
            </button>
            {showDone && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginTop: '8px', opacity: 0.6 }}>
                {donePayments.map((payment, index) => (
                  <div key={payment.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                    <button className="compact" onClick={() => toggleDone(payment)} aria-label="未完了に戻す" style={{
                      width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', flexShrink: 0, borderRadius: '50%', border: 'none',
                      background: accent, color: '#fff', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}><ListIcn type="check" size={13} color="#fff" /></button>
                    <div style={{ flex: 1, minWidth: 0, textDecoration: 'line-through' }} onClick={() => startEdit(payment)}>
                      <span style={{ fontSize: '15px' }}>{payment.memo}</span> <span style={{ fontSize: '13px', color: muted }}>{yen(payment.amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
