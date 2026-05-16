import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

// 日本時間の「M/d HH:mm」形式に変換。編集済みなら updataed_at を優先
function fmtJST(created_at, updated_at) {
  const src = updated_at || created_at
  if (!src) return ''
  const d = new Date(src)
  const label = updated_at ? '編集 ' : ''
  return label + d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export default function List({ session, darkMode }) {
  const navigate = useNavigate()
  const [currentDate, setCurrentDate] = useState(() => {
    // Home.jsxのモーダルから飛んできた場合、sessionStorageに月が入ってる
    const saved = sessionStorage.getItem('listMonth')
    if (saved) {
      const [y, m] = saved.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    return new Date()
  })
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [showRecurringList, setShowRecurringList] = useState(false)
  const [paymentHistories, setPaymentHistories] = useState([])

  // 編集モーダル用
  const [editTx, setEditTx] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'

  const monthKey = format(currentDate, 'yyyy-MM')

  // BottomNav の＋ボタンに月情報を渡すため sessionStorage に保存
  useEffect(() => {
    sessionStorage.setItem('listMonth', monthKey)
    return () => sessionStorage.removeItem('listMonth')
  }, [monthKey])

  useEffect(() => { fetchData() }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: assetData }, { data: rsData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).order('created_at'),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    if (assetData) setAssets(assetData)
    if (rsData) setRecurringSchedules(rsData)
    setLoading(false)
  }

  async function handleDelete(id) {
    if (!confirm('この取引を削除しますか？')) return
    await supabase.from('transactions').delete().eq('id', id).eq('user_id', session.user.id)
    fetchData()
  }

  async function handleTogglePaid(t) {
    if (!t.is_paid) {
      // 未払い → 支払済：ホーム画面のprocessPaymentと同じ処理
      const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
      const { data: allAssets } = await supabase.from('assets').select('*').eq('user_id', session.user.id)
      const todayStr = new Date().toISOString().slice(0, 10)

      // 引き落とし先を決定：
      // 1. credit_cardsのbilling_asset_id
      // 2. 取引のasset_id（編集画面で直接設定した場合）
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = card?.billing_asset_id || t.asset_id || null
      const billingAsset = billingAssetId ? allAssets?.find(a => a.id === billingAssetId) : null

      // 引き落とし先未設定の場合はカスタムモーダル
      if (!billingAsset) {
        setPaymentAlertModal({ memo: t.memo || t.category, date: t.date })
        return
      }

      const assetBalance = billingAsset.balance || 0
      const deduct = Math.min(assetBalance, t.amount)
      await supabase.from('assets').update({ balance: assetBalance - deduct }).eq('id', billingAsset.id)
      const memo = `${billingAsset.name}から¥${t.amount.toLocaleString()}引き落とし`

      await supabase.from('transactions').insert({
        user_id: session.user.id,
        type: 'payment',
        amount: t.amount,
        date: todayStr,
        category: 'クレカ支払い',
        memo,
        asset_id: billingAsset.id,
        payment_ref_ids: [t.id],
        is_paid: true,
      })
      await supabase.from('transactions').update({ is_paid: true }).eq('id', t.id)

    } else {
      // 支払済 → 未払い：引き落とし履歴を削除＆資産を戻す
      const { data: payTxs } = await supabase.from('transactions')
        .select('*').eq('user_id', session.user.id).eq('type', 'payment')
        .contains('payment_ref_ids', [t.id])
      if (payTxs && payTxs.length > 0) {
        for (const payTx of payTxs) {
          // 引き落とし口座があった場合のみ残高を戻す
          if (payTx.asset_id) {
            const { data: asset } = await supabase.from('assets').select('balance').eq('id', payTx.asset_id).single()
            if (asset) {
              await supabase.from('assets').update({ balance: asset.balance + payTx.amount }).eq('id', payTx.asset_id)
            }
          }
          // 引き落とし履歴を削除
          await supabase.from('transactions').delete().eq('id', payTx.id)
        }
      }
      // 未払いに戻す
      await supabase.from('transactions').update({ is_paid: false }).eq('id', t.id)
    }
    fetchData()
  }

  // 編集開始
  function openEdit(t) {
    setEditTx(t)
    setEditForm({
      type: t.type,
      amount: t.amount,
      date: t.date,
      memo: t.memo || '',
      category: t.category || '',
      asset_id: t.asset_id || '',
    })
  }

  // 編集保存：資産残高を差分で更新
  async function handleEditSave() {
    if (!editForm.amount || parseInt(editForm.amount) <= 0) return alert('金額を入力してください')
    const newAmount = parseInt(editForm.amount)
    const oldAmount = editTx.amount
    const diff = newAmount - oldAmount

    // transactions を更新
    await supabase.from('transactions').update({
      type: editForm.type,
      amount: newAmount,
      date: editForm.date,
      memo: editForm.memo,
      category: editForm.category,
      asset_id: editForm.asset_id || null,
      updated_at: new Date().toISOString(),
    }).eq('id', editTx.id)

    // 資産残高の差分更新
    // credit/deferredの「引き落とし先」変更は残高に影響しない（支払い時に反映）
    // 通常取引（income/expense/saving）のみ残高更新
    const oldAssetId = editTx.asset_id
    const newAssetId = editForm.asset_id || null
    const isPaymentType = (type) => type === 'credit' || type === 'deferred' || type === 'payment'

    if (!isPaymentType(editTx.type) && !isPaymentType(editForm.type)) {
      // 通常取引の残高更新
      const oldSign = editTx.type === 'income' ? 1 : -1
      const newSign = editForm.type === 'income' ? 1 : -1

      if (oldAssetId && oldAssetId !== newAssetId) {
        // 旧資産：取引を取り消す
        const oldAsset = assets.find(a => a.id === oldAssetId)
        if (oldAsset) await supabase.from('assets').update({ balance: oldAsset.balance - oldSign * oldAmount }).eq('id', oldAssetId)
      }
      if (newAssetId && newAssetId !== oldAssetId) {
        // 新資産：新取引を適用
        const newAsset = assets.find(a => a.id === newAssetId)
        if (newAsset) await supabase.from('assets').update({ balance: newAsset.balance + newSign * newAmount }).eq('id', newAssetId)
      }
      if (oldAssetId && oldAssetId === newAssetId) {
        // 同じ資産：差分更新
        const asset = assets.find(a => a.id === oldAssetId)
        if (asset) await supabase.from('assets').update({ balance: asset.balance - oldSign * oldAmount + newSign * newAmount }).eq('id', oldAssetId)
      }
    }
    // credit/deferredはasset_idが引き落とし先なので残高は変えない（支払い時に変わる）

    setEditTx(null)
    fetchData()
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  const filtered = transactions.filter(t => {
    if (t.type === 'transfer_in') return false
    const matchSearch = search === '' || (t.memo || '').includes(search) || t.category.includes(search)
    const matchType = filterType === 'all' ? true : filterType === 'payment' ? t.type === 'payment' : t.type === filterType
    return matchSearch && matchType
  })

  const grouped = filtered.reduce((acc, t) => {
    const key = t.date
    if (!acc[key]) acc[key] = []
    acc[key].push(t)
    return acc
  }, {})
  const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a))

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)

  const isTransfer = (type) => type === 'transfer_out' || type === 'transfer_in'

  const inputStyle = {
    width: '100%', padding: '9px 11px', border: `1px solid ${border}`,
    borderRadius: '8px', fontSize: '14px', background: inputBg, color: ink,
    outline: 'none', boxSizing: 'border-box',
  }

  // 編集可能なカテゴリ一覧（editForm.type に応じて絞り込む）
  function getEditCats() {
    if (!editTx) return []
    const typeMap = { income: 'income', expense: 'expense', saving: 'saving', credit: 'expense', deferred: 'expense' }
    return categories.filter(c => c.type === (typeMap[editForm.type] || 'expense'))
  }

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh' }}>
      <style>{`
        @media (min-width: 768px) {
          .list-grid { display: grid !important; grid-template-columns: 300px 1fr; gap: 0; align-items: start; }
          .list-sidebar { position: sticky; top: 0; }
        }
      `}</style>

      {/* 引き落とし先未設定カスタムモーダル */}
      {paymentAlertModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} onClick={() => setPaymentAlertModal(null)} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '380px', padding: '24px', zIndex: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
            <div style={{ fontSize: '15px', fontWeight: '600', color: ink, marginBottom: '12px' }}>
              引き落とし先が設定されていません
            </div>
            <div style={{ fontSize: '13px', color: muted, lineHeight: '1.7', marginBottom: '20px' }}>
              クレカ・後払いを使った月の明細で編集して引き落とし先を設定してください。
              <br /><br />
              口座・財布などが未登録の場合は先に資産管理ページで登録してください。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={() => { setPaymentAlertModal(null); navigate('/assets') }}
                style={{ padding: '11px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '10px', fontSize: '13px', color: muted, cursor: 'pointer', textAlign: 'left' }}>
                🏦 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7)
                setPaymentAlertModal(null)
                if (month) {
                  // その月の明細に移動（currentDateを変更）
                  const [y, m] = month.split('-').map(Number)
                  setCurrentDate(new Date(y, m - 1, 1))
                  window.scrollTo(0, 0)
                }
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '10px', fontSize: '13px', color: muted, cursor: 'pointer', textAlign: 'left' }}>
                📋 この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)}
                style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '13px', color: muted, cursor: 'pointer' }}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 取引編集モーダル */}
      {editTx && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setEditTx(null)} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '440px', padding: '24px', zIndex: 1, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink, marginBottom: '20px' }}>✏️ 取引を編集</div>

            {/* 種別 */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', fontFamily: 'monospace' }}>種別</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[
                  { key: 'income',  label: '収入',   color: '#34d399' },
                  { key: 'expense', label: '支出',   color: '#f87171' },
                  { key: 'saving',  label: '貯金',   color: '#60a5fa' },
                  { key: 'credit',  label: 'クレカ', color: '#fb923c' },
                  { key: 'deferred',label: '後払い', color: '#c084fc' },
                ].map(({ key, label, color }) => (
                  <button key={key} onClick={() => setEditForm(f => ({ ...f, type: key, category: '' }))} style={{
                    padding: '5px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${editForm.type === key ? color : border}`,
                    background: editForm.type === key ? color : surface,
                    color: editForm.type === key ? '#fff' : ink,
                    fontWeight: editForm.type === key ? '600' : '400',
                  }}>{label}</button>
                ))}
              </div>
            </div>

            {/* 金額 */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', fontFamily: 'monospace' }}>金額</label>
              <input type="number" value={editForm.amount}
                onChange={e => setEditForm(f => ({ ...f, amount: e.target.value }))}
                style={inputStyle} />
            </div>

            {/* 日付 */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', fontFamily: 'monospace' }}>日付</label>
              <input type="date" value={editForm.date}
                onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))}
                style={inputStyle} />
            </div>

            {/* カテゴリ */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', fontFamily: 'monospace' }}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {getEditCats().map(c => (
                  <button key={c.id} onClick={() => setEditForm(f => ({ ...f, category: c.name })) } style={{
                    padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${editForm.category === c.name ? c.color : border}`,
                    background: editForm.category === c.name ? c.color : surface,
                    color: editForm.category === c.name ? '#fff' : ink,
                  }}>{c.name}</button>
                ))}
              </div>
            </div>

            {/* メモ */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', fontFamily: 'monospace' }}>メモ</label>
              <input type="text" value={editForm.memo}
                onChange={e => setEditForm(f => ({ ...f, memo: e.target.value }))}
                placeholder="メモ（任意）" style={inputStyle} />
            </div>

            {/* 資産 / 引き落とし先 */}
            {!isTransfer(editTx.type) && (
              <div style={{ marginBottom: '20px' }}>
                <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', fontFamily: 'monospace' }}>
                  {['credit', 'deferred'].includes(editTx.type) ? '引き落とし先' : '資産'}
                </label>
                {['credit', 'deferred'].includes(editTx.type) && (
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>
                    支払い時に残高が自動で減ります
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button onClick={() => setEditForm(f => ({ ...f, asset_id: '' }))} style={{
                    padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${editForm.asset_id === '' ? ink : border}`,
                    background: editForm.asset_id === '' ? ink : surface,
                    color: editForm.asset_id === '' ? bg : ink,
                  }}>未設定</button>
                  {(['credit', 'deferred'].includes(editTx.type)
                    ? assets.filter(a => a.type !== 'credit')
                    : assets
                  ).map(a => (
                    <button key={a.id} onClick={() => setEditForm(f => ({ ...f, asset_id: a.id }))} style={{
                      padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                      border: `1px solid ${editForm.asset_id === a.id ? a.color : border}`,
                      background: editForm.asset_id === a.id ? a.color : surface,
                      color: editForm.asset_id === a.id ? '#fff' : ink,
                    }}>{a.icon} {a.name}</button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setEditTx(null)} style={{
                flex: 1, padding: '12px', background: surface, border: `1px solid ${border}`,
                borderRadius: '10px', color: muted, cursor: 'pointer', fontSize: '14px',
              }}>キャンセル</button>
              <button onClick={handleEditSave} style={{
                flex: 2, padding: '12px', background: '#1c1816', border: 'none',
                borderRadius: '10px', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 'bold',
              }}>保存する</button>
            </div>
          </div>
        </div>
      )}

      {/* 定期払い一覧モーダル */}
      {showRecurringList && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowRecurringList(false)} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '480px', maxHeight: '80vh', overflow: 'hidden', zIndex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink }}>🔄 定期払い一覧</div>
              <button onClick={() => setShowRecurringList(false)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '20px' }}>×</button>
            </div>
            <div style={{ overflowY: 'auto', padding: '8px 16px' }}>
              {recurringSchedules.length === 0 ? (
                <div style={{ textAlign: 'center', color: muted, padding: '40px', fontSize: '13px' }}>定期払いがまだありませんせん</div>
              ) : recurringSchedules.map(s => {
                const asset = assets.find(a => a.id === s.asset_id)
                return (
                  <div key={s.id} style={{ padding: '12px 0', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span style={{ fontSize: '14px', fontWeight: 'bold', color: ink }}>{s.name}</span>
                        {!s.is_active && <span style={{ fontSize: '10px', color: muted, background: border, padding: '1px 6px', borderRadius: '4px' }}>停止中</span>}
                      </div>
                      <div style={{ fontSize: '11px', color: muted }}>
                        {s.payment_months > 1 ? `${s.payment_months}ヶ月ごと${s.payment_day}日` : `毎月${s.payment_day}日`} ¥{s.amount.toLocaleString()} · {s.category}
                        {asset && <span style={{ color: asset.color, marginLeft: '6px' }}>{asset.icon} {asset.name}</span>}
                        {s.credit_card && <span style={{ color: '#c8553d', marginLeft: '6px' }}>💳 {s.credit_card}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#c8553d', fontFamily: 'monospace' }}>-¥{s.amount.toLocaleString()}</span>
                      <button onClick={async () => {
                        await supabase.from('recurring_schedules').update({ is_active: !s.is_active }).eq('id', s.id)
                        fetchData()
                      }} style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', border: `1px solid ${border}`, background: 'none', color: s.is_active ? '#f87171' : '#34d399' }}>
                        {s.is_active ? '停止' : '再開'}
                      </button>
                      <button onClick={async () => {
                        if (!confirm('この定期支払いを削除しますか？')) return
                        await supabase.from('recurring_schedules').delete().eq('id', s.id)
                        fetchData()
                      }} style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', border: 'none', background: 'none', color: '#ef4444' }}>
                        削除
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
          <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888' }}>TRANSACTIONS</div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button onClick={() => navigate('/calendar')} style={{
              background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#faf8f5', cursor: 'pointer',
              fontSize: '12px', fontWeight: '600', padding: '7px 14px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px',
            }}>📅 カレンダー</button>
            <button onClick={() => navigate('/analysis')} style={{
              background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#faf8f5', cursor: 'pointer',
              fontSize: '12px', fontWeight: '600', padding: '7px 14px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px',
            }}>📊 分析</button>
            <button onClick={() => navigate('/add', { state: { month: monthKey } })} style={{
              background: '#faf8f5', border: 'none', color: '#1c1816', cursor: 'pointer',
              fontSize: '12px', fontWeight: '700', padding: '7px 14px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px',
            }}>＋ 追加</button>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '14px' }}>
          {[
            { label: '収入', val: income, color: '#34d399' },
            { label: '支出', val: expense, color: '#f87171' },
            { label: '貯金', val: saving, color: '#60a5fa' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '6px', padding: '8px 10px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: item.color, ...MONO }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* PC: サイドバー(検索+サマリー) + メイン(取引一覧) */}
      <div className="list-grid" style={{ display: 'block' }}>

        {/* サイドバー：検索・フィルター */}
        <div className="list-sidebar">
          <div style={{ padding: '12px 16px', background: surface, borderBottom: `1px solid ${border}`, borderRight: `1px solid ${border}` }}>
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="🔍 メモ・カテゴリで検索..."
              style={{ width: '100%', padding: '8px 12px', border: `1px solid ${border}`, borderRadius: '20px', fontSize: '13px', background: inputBg, outline: 'none', color: ink, marginBottom: '8px', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', paddingBottom: '2px' }}>
              {[
                { key: 'all', label: 'すべて' },
                { key: 'income', label: '収入' },
                { key: 'expense', label: '支出' },
                { key: 'saving', label: '貯金' },
                { key: 'credit', label: 'クレカ' },
                { key: 'deferred', label: '後払い' },
              ].map(f => (
                <button key={f.key} onClick={() => setFilterType(f.key)} style={{
                  padding: '4px 12px', borderRadius: '20px', fontSize: '11px', cursor: 'pointer',
                  border: `1px solid ${filterType === f.key ? ink : border}`,
                  background: filterType === f.key ? ink : surface,
                  color: filterType === f.key ? (dm ? '#0d0f14' : '#fff') : muted,
                  whiteSpace: 'nowrap',
                }}>
                  {f.label}
                </button>
              ))}
            </div>
            <button onClick={() => setShowRecurringList(true)} style={{
              marginTop: '8px', padding: '6px 14px', borderRadius: '20px', fontSize: '11px', cursor: 'pointer',
              border: `1px solid #b8860b`, background: 'transparent', color: '#b8860b', whiteSpace: 'nowrap',
            }}>🔄 定期払い一覧</button>
          </div>
        </div>

        {/* メイン：取引一覧 */}
        <div>
          <div style={{ padding: '12px 16px' }}>
            {loading ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '40px' }}>読み込み中...</div>
            ) : sortedDates.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '40px' }}>
                {search || filterType !== 'all' ? '該当する取引がありません' : 'まだ記録がありません'}
              </div>
            ) : sortedDates.map(date => (
              <div key={date} style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '6px', letterSpacing: '0.08em' }}>
                  {format(new Date(date), 'M月d日（EEE）', { locale: ja })}
                </div>

                {grouped[date].map(t => {
                  const isIncome = t.type === 'income'
                  const isSaving = t.type === 'saving'
                  const isTransferTx = isTransfer(t.type)
                  const isPaymentTx = t.type === 'payment'
                  const color = isPaymentTx ? '#2d6a4f' : isTransferTx ? '#9a918a' : isIncome ? '#2d6a4f' : isSaving ? '#1d4e8f' : '#c8553d'
                  const sign = isPaymentTx ? '' : isTransferTx ? '⇄ ' : isIncome ? '+' : '-'
                  const catColor = getCatColor(t.category)

                  return (
                    <div key={t.id} style={{
                      background: surface, border: `1px solid ${border}`, borderRadius: '6px',
                      padding: '10px 12px', marginBottom: '6px',
                      display: 'flex', alignItems: 'center', gap: '10px',
                      opacity: t.is_paid ? 0.5 : 1,
                    }}>
                      <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: catColor, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.memo || t.category}
                        </div>
                        <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontFamily: 'monospace' }}>{fmtJST(t.created_at, t.updated_at)}</span>
                          <span>{t.category}</span>
                          {t.asset_id && (() => {
                            const asset = assets.find(a => a.id === t.asset_id)
                            return asset ? (
                              <span style={{ color: asset.color, background: asset.color + '22', padding: '1px 5px', borderRadius: '3px' }}>
                                {asset.icon} {asset.name}
                              </span>
                            ) : null
                          })()}
                          {t.is_credit && (
                            <span style={{ color: '#c8553d', background: dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3', padding: '1px 5px', borderRadius: '3px' }}>
                              クレカ · {t.billing_month?.replace('-', '年')}月請求
                            </span>
                          )}
                          {t.type === 'deferred' && (
                            <span style={{ color: '#c8553d', background: dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3', padding: '1px 5px', borderRadius: '3px' }}>
                              {t.credit_card} · {t.billing_month?.replace('-', '年')}月請求
                            </span>
                          )}
                          {t.is_recurring && (
                            <span style={{ color: '#b8860b', background: dm ? 'rgba(184,134,11,0.15)' : '#fdf9ed', padding: '1px 5px', borderRadius: '3px' }}>定期</span>
                          )}
                          {isPaymentTx && (
                            <span style={{ color: '#2d6a4f', background: dm ? 'rgba(45,106,79,0.15)' : '#f2f9f5', padding: '1px 5px', borderRadius: '3px' }}>💳 引き落とし</span>
                          )}
                          {(t.is_credit || t.type === 'deferred') && (
                            <button onClick={() => handleTogglePaid(t)} style={{
                              fontSize: '10px', padding: '1px 6px', borderRadius: '3px', cursor: 'pointer', border: 'none',
                              background: t.is_paid ? (dm ? 'rgba(45,106,79,0.2)' : '#f2f9f5') : (dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3'),
                              color: t.is_paid ? '#2d6a4f' : '#c8553d',
                            }}>
                              {t.is_paid ? '✅ 支払済' : '未払い'}
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: '700', ...MONO, color, flexShrink: 0 }}>
                        {sign}¥{t.amount.toLocaleString()}
                      </div>
                      {/* 振替以外に編集ボタンを表示 */}
                      {!isTransferTx && (
                        <button onClick={() => openEdit(t)} style={{
                          background: 'none', border: 'none', color: muted, cursor: 'pointer',
                          fontSize: '12px', padding: '2px 4px', flexShrink: 0,
                        }}
                          onMouseEnter={e => e.target.style.color = ink}
                          onMouseLeave={e => e.target.style.color = muted}
                        >✏️</button>
                      )}
                      <button onClick={() => handleDelete(t.id)} style={{
                        background: 'none', border: 'none', color: muted, cursor: 'pointer',
                        fontSize: '16px', padding: '2px 4px', flexShrink: 0,
                      }}
                        onMouseEnter={e => e.target.style.color = '#c8553d'}
                        onMouseLeave={e => e.target.style.color = muted}
                      >×</button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
