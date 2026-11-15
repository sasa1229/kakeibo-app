import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { supabase } from '../lib/supabase'
import { getReadableColors, getTheme, mixColor } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { pendingAdvances, pendingByPerson } from '../lib/advances'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import AssetBadge from '../components/AssetBadge'

const RECENT_RECEIPTS = 10

export default function Advances({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const userId = session.user.id

  const [transactions, setTransactions] = useState([])
  const [receipts, setReceipts] = useState([])
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  // 「もらった」の入力中の明細（id）と入力内容
  const [receiving, setReceiving] = useState(null)
  const [receiveForm, setReceiveForm] = useState({ amount: '', assetId: '', date: format(new Date(), 'yyyy-MM-dd') })
  // 相手の分の変更中の明細（id）と入力内容
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({ amount: '', person: '' })
  // 全部もらい終わった明細：バーが伸びきって ✓ が出てから消す
  const [completing, setCompleting] = useState(null)

  useEffect(() => { load() }, [])

  async function load() {
    try {
      const [txResult, receiptResult, assetResult] = await Promise.all([
        supabase.from('transactions').select('*').eq('user_id', userId).gt('advance_amount', 0).order('date', { ascending: false }).limit(300),
        supabase.from('advance_receipts').select('*').eq('user_id', userId).order('received_on', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('assets').select('id, name, color, type, icon').eq('user_id', userId).order('sort_order').order('created_at'),
      ])
      for (const result of [txResult, receiptResult, assetResult]) if (result.error) throw result.error
      setTransactions(txResult.data || [])
      setReceipts(receiptResult.data || [])
      setAssets(assetResult.data || [])
    } catch (error) {
      setNotice({ type: 'error', title: '読み込めませんでした', message: getUserErrorMessage(error, '立替の読み込みに失敗しました') })
    } finally {
      setLoading(false)
    }
  }

  const pending = useMemo(() => pendingAdvances(transactions, receipts), [transactions, receipts])
  const byPerson = useMemo(() => pendingByPerson(pending.items), [pending])
  const assetName = id => assets.find(asset => asset.id === id)?.name || '（削除された口座）'
  const txById = useMemo(() => new Map(transactions.map(transaction => [transaction.id, transaction])), [transactions])
  const yen = value => `¥${Math.round(value).toLocaleString()}`

  function requireOnline() {
    if (isOnline) return true
    setNotice({ type: 'error', title: '実行できません', message: '通信できる状態でお試しください' })
    return false
  }

  function startReceiving(item) {
    setEditing(null)
    setReceiving(item.transaction.id)
    setReceiveForm({
      amount: String(item.remaining),
      assetId: localStorage.getItem('advanceLastReceiveAssetId') || assets[0]?.id || '',
      date: format(new Date(), 'yyyy-MM-dd'),
    })
  }

  async function submitReceive(item) {
    if (!requireOnline()) return
    const amount = Math.round(Number(receiveForm.amount) || 0)
    if (amount <= 0) return setNotice({ type: 'error', title: '入力を確認してください', message: 'もらった金額を入力してください。' })
    if (amount > item.remaining) return setNotice({ type: 'error', title: '入力を確認してください', message: `まだもらっていない金額（${yen(item.remaining)}）を超えています。` })
    if (!receiveForm.assetId) return setNotice({ type: 'error', title: '入力を確認してください', message: '受け取った口座・財布を選んでください。' })
    setBusy(true)
    const { error } = await supabase.rpc('receive_advance', {
      p_transaction_id: item.transaction.id, p_asset_id: receiveForm.assetId, p_amount: amount, p_date: receiveForm.date,
    })
    setBusy(false)
    if (error) return setNotice({ type: 'error', title: '記録できませんでした', message: getUserErrorMessage(error, '受け取りの記録に失敗しました') })
    localStorage.setItem('advanceLastReceiveAssetId', receiveForm.assetId)
    setReceiving(null)
    setNotice({ type: 'success', title: `${yen(amount)} もらいました`, message: `${assetName(receiveForm.assetId)}に入りました` })
    if (amount >= item.remaining) {
      setCompleting(item.transaction.id)
      setTimeout(() => { setCompleting(null); load() }, 1100)
    } else load()
  }

  function startEditing(item) {
    setReceiving(null)
    setEditing(item.transaction.id)
    setEditForm({ amount: String(item.advance), person: item.transaction.advance_person || '' })
  }

  async function submitEdit(item) {
    if (!requireOnline()) return
    const amount = Math.round(Number(editForm.amount) || 0)
    setBusy(true)
    const { error } = await supabase.rpc('set_transaction_advance', {
      p_transaction_id: item.transaction.id, p_advance_amount: amount, p_advance_person: editForm.person,
    })
    setBusy(false)
    if (error) return setNotice({ type: 'error', title: '変更できませんでした', message: getUserErrorMessage(error, '立替の変更に失敗しました') })
    setEditing(null)
    load()
  }

  function confirmStop(item) {
    setDialog({
      title: '立替をやめますか？',
      message: `この明細の相手の分（${yen(item.advance)}）をなくして、全額を自分の支出にします。\n受け取りの記録がある場合は、先に取り消してください。`,
      confirmLabel: 'やめる', danger: true,
      onConfirm: async () => {
        if (!requireOnline()) return
        const { error } = await supabase.rpc('set_transaction_advance', { p_transaction_id: item.transaction.id, p_advance_amount: 0, p_advance_person: null })
        if (error) return setNotice({ type: 'error', title: '変更できませんでした', message: getUserErrorMessage(error, '立替の変更に失敗しました') })
        setEditing(null)
        load()
      },
    })
  }

  function confirmUndo(receipt) {
    const transaction = txById.get(receipt.transaction_id)
    setDialog({
      title: '受け取りを取り消しますか？',
      message: `${yen(receipt.amount)}（${transaction?.advance_person || transaction?.memo || '立替'}）の受け取りを取り消し、${assetName(receipt.asset_id)}の残高を元に戻します。`,
      confirmLabel: '取り消す', danger: true,
      onConfirm: async () => {
        if (!requireOnline()) return
        const { error } = await supabase.rpc('undo_advance_receipt', { p_receipt_id: receipt.id })
        if (error) return setNotice({ type: 'error', title: '取り消せませんでした', message: getUserErrorMessage(error, '受け取りの取り消しに失敗しました') })
        load()
      },
    })
  }

  const inputStyle = { width: '100%', padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, fontSize: '15px', boxSizing: 'border-box' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '10px' }
  const ghostButton = { flex: 1, padding: '9px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: ink, fontSize: '15px', cursor: 'pointer' }
  const primaryButton = { flex: 1, padding: '10px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '90px' }}>
      <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px' }}>
        <div style={{ maxWidth: '700px', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button onClick={() => navigate(-1)} style={{ border: 'none', background: 'transparent', color: mixColor(accent, ink, 0.35), cursor: 'pointer', fontSize: '15px' }}>← 戻る</button>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>立替</div>
        </div>
      </div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        {/* しくみ：まとめて払った金額が「自分の分」と「相手の分」に分かれる（文章ではなく動きで見せる） */}
        <div aria-hidden="true" style={{ ...cardStyle, padding: '12px 14px' }}>
          <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>ランチ ¥3,000 をまとめて払った</div>
          <div style={{ height: '16px', borderRadius: '8px', overflow: 'hidden', display: 'flex', background: '#f59e0b' }}>
            <div className="adv-split" style={{ background: accent }} />
          </div>
          <div className="adv-split-label" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginTop: '5px' }}>
            <span style={{ color: accent, fontWeight: '700' }}>自分 ¥1,500＝支出</span>
            <span style={{ color: dm ? '#fbbf24' : '#b45309', fontWeight: '700' }}>相手 ¥1,500＝あとでもらう</span>
          </div>
        </div>

        {loading ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px' }}>読み込み中...</div>
        ) : (
          <>
            <div style={{ textAlign: 'center', margin: '14px 0 12px' }}>
              <div style={{ fontSize: '13px', color: muted }}>まだもらっていない</div>
              <div style={{ fontSize: '32px', fontWeight: '800', color: pending.total > 0 ? accent : muted, lineHeight: 1.3 }}>{yen(pending.total)}</div>
            </div>

            {pending.items.length === 0 ? (
              <div style={{ ...cardStyle, textAlign: 'center', padding: '24px 14px' }}>
                <div style={{ fontSize: '15px', color: muted, marginBottom: '12px' }}>もらっていない立替はありません ✓</div>
                <button onClick={() => navigate('/add')} style={{ ...primaryButton, flex: 'none', padding: '10px 18px' }}>追加画面で記録する</button>
                <div style={{ fontSize: '13px', color: muted, marginTop: '8px' }}>「その他 → 立替・割り勘」から</div>
              </div>
            ) : byPerson.map(entry => {
              const items = pending.items.filter(item => (item.transaction.advance_person || '（名前なし）') === entry.person)
              return (
                <div key={entry.person} style={{ ...cardStyle, padding: '12px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                    <span aria-hidden="true" style={{ width: '32px', height: '32px', borderRadius: '50%', background: accentLight, color: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '800', flexShrink: 0 }}>{entry.person.replace(/[（）]/g, '').slice(0, 1)}</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700', overflowWrap: 'anywhere' }}>{entry.person}</span>
                    <span style={{ fontSize: '13px', color: muted, flexShrink: 0 }}>あと <b style={{ fontSize: '17px', color: ink }}>{yen(entry.amount)}</b></span>
                  </div>
                  {items.map(item => {
                    const transaction = item.transaction
                    const done = completing === transaction.id
                    const pct = done ? 100 : Math.round(item.received / item.advance * 100)
                    return (
                      <div key={transaction.id} className={done ? 'adv-done' : undefined} style={{ borderTop: `1px solid ${border}`, paddingTop: '10px', marginTop: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{transaction.memo || transaction.category}</div>
                            <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>
                              {format(new Date(transaction.date + 'T00:00:00'), 'M/d')} · {done ? 'もらいました ✓' : item.received > 0 ? `${yen(item.advance)} 中 ${yen(item.received)} もらった` : yen(item.advance)}
                            </div>
                            <div style={{ height: '5px', background: border, borderRadius: '3px', overflow: 'hidden', marginTop: '6px' }}>
                              <div style={{ height: '100%', width: `${pct}%`, background: '#16a34a', borderRadius: '3px', transition: 'width 0.6s ease' }} />
                            </div>
                          </div>
                          {!done && receiving !== transaction.id && editing !== transaction.id && (
                            <>
                              <button className="compact" onClick={() => startReceiving(item)} style={{ ...primaryButton, flex: 'none', padding: '8px 14px' }}>もらった</button>
                              <button className="compact" aria-label="金額・相手を変更" onClick={() => startEditing(item)} style={{ flexShrink: 0, border: 'none', background: 'none', color: muted, fontSize: '18px', padding: '4px 6px', cursor: 'pointer' }}>…</button>
                            </>
                          )}
                        </div>

                        {receiving === transaction.id && (
                          <div style={{ marginTop: '10px', padding: '12px', borderRadius: '12px', background: bg }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                              <input type="number" inputMode="numeric" aria-label="もらった金額" value={receiveForm.amount} onChange={e => setReceiveForm({ ...receiveForm, amount: e.target.value })} placeholder="金額" style={inputStyle} />
                              <input type="date" aria-label="もらった日" value={receiveForm.date} onChange={e => setReceiveForm({ ...receiveForm, date: e.target.value })} style={inputStyle} />
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                              {assets.map(asset => {
                                const active = receiveForm.assetId === asset.id
                                return (
                                  <button key={asset.id} className="compact" data-selected={active} onClick={() => setReceiveForm({ ...receiveForm, assetId: asset.id })}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 12px 5px 6px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${active ? accent : border}`, background: active ? accentLight : surface, color: ink, fontWeight: active ? '700' : '400' }}>
                                    <AssetBadge asset={asset} size={22} />{asset.name}
                                  </button>
                                )
                              })}
                            </div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button onClick={() => setReceiving(null)} style={ghostButton}>やめる</button>
                              <button onClick={() => submitReceive(item)} disabled={busy} style={{ ...primaryButton, flex: 2 }}>{busy ? '記録中...' : 'もらった'}</button>
                            </div>
                          </div>
                        )}

                        {editing === transaction.id && (
                          <div style={{ marginTop: '10px', padding: '12px', borderRadius: '12px', background: bg }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                              <input type="number" inputMode="numeric" aria-label="相手の分" value={editForm.amount} onChange={e => setEditForm({ ...editForm, amount: e.target.value })} placeholder="相手の分" style={inputStyle} />
                              <input value={editForm.person} aria-label="相手の名前" onChange={e => setEditForm({ ...editForm, person: e.target.value })} maxLength={30} placeholder="相手の名前" style={inputStyle} />
                            </div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button onClick={() => setEditing(null)} style={ghostButton}>やめる</button>
                              <button onClick={() => submitEdit(item)} disabled={busy} style={{ ...primaryButton, flex: 2 }}>保存する</button>
                            </div>
                            <button onClick={() => confirmStop(item)} style={{ width: '100%', marginTop: '8px', padding: '8px', border: 'none', background: 'none', color: danger, fontSize: '15px', cursor: 'pointer' }}>立替をやめる</button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}

            {receipts.length > 0 && (
              <>
                <div style={{ fontSize: '15px', fontWeight: '700', margin: '18px 2px 8px' }}>もらった履歴</div>
                <div style={{ ...cardStyle, padding: '4px 14px' }}>
                  {receipts.slice(0, RECENT_RECEIPTS).map((receipt, index) => {
                    const transaction = txById.get(receipt.transaction_id)
                    return (
                      <div key={receipt.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{transaction?.advance_person || transaction?.memo || '立替'}</div>
                          <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{format(new Date(receipt.received_on + 'T00:00:00'), 'M/d')} · {assetName(receipt.asset_id)}</div>
                        </div>
                        <b style={{ fontSize: '15px', color: dm ? '#4ade80' : '#15803d', flexShrink: 0 }}>+{yen(receipt.amount)}</b>
                        <button className="compact" onClick={() => confirmUndo(receipt)} style={{ flexShrink: 0, border: 'none', background: 'none', color: muted, fontSize: '13px', padding: '4px 2px', cursor: 'pointer' }}>取り消す</button>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
