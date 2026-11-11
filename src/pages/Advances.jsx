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

  useEffect(() => { load() }, [])

  async function load() {
    try {
      const [txResult, receiptResult, assetResult] = await Promise.all([
        supabase.from('transactions').select('*').eq('user_id', userId).gt('advance_amount', 0).order('date', { ascending: false }).limit(300),
        supabase.from('advance_receipts').select('*').eq('user_id', userId).order('received_on', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('assets').select('id, name, color').eq('user_id', userId).order('sort_order').order('created_at'),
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
    setNotice({ type: 'error', title: '実行できません', message: '残高を安全に保つため、通信できる状態でお試しください。' })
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
    setNotice({ type: 'success', title: `${yen(amount)}の受け取りを記録しました`, message: `${assetName(receiveForm.assetId)}の残高が増えました。` })
    load()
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

  const inputStyle = { width: '100%', padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '10px', background: inputBg, color: ink, fontSize: '16px', boxSizing: 'border-box' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '14px', marginBottom: '10px' }
  const ghostButton = { flex: 1, padding: '9px', border: `1px solid ${border}`, borderRadius: '10px', background: surface, color: ink, fontSize: '15px', cursor: 'pointer' }
  const primaryButton = { flex: 1, padding: '10px', border: 'none', borderRadius: '10px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '90px' }}>
      <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px' }}>
        <div style={{ maxWidth: '700px', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button onClick={() => navigate(-1)} style={{ border: 'none', background: 'transparent', color: mixColor(accent, ink, 0.35), cursor: 'pointer', fontSize: '16px' }}>← 戻る</button>
          <div style={{ fontSize: '19px', fontWeight: '700' }}>立替</div>
        </div>
      </div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        <div style={{ fontSize: '14px', color: muted, lineHeight: 1.8, marginBottom: '12px' }}>
          まとめて払った時の「相手の分」です。支出には自分の分だけが入り、相手からもらうと受け取り先の残高が増えます（収入にはなりません）。
          追加画面の「相手の分も払った」から登録できます。
        </div>

        {loading ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px' }}>読み込み中...</div>
        ) : (
          <>
            <div style={{ ...cardStyle, background: accentLight, borderColor: `${accent}44` }}>
              <div style={{ fontSize: '14px', color: muted }}>まだもらっていない合計（{pending.items.length}件）</div>
              <div style={{ fontSize: '28px', fontWeight: '800', color: accent, lineHeight: 1.3 }}>{yen(pending.total)}</div>
              {byPerson.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                  {byPerson.map(entry => (
                    <span key={entry.person} style={{ fontSize: '14px', background: surface, border: `1px solid ${border}`, borderRadius: '999px', padding: '3px 10px' }}>
                      {entry.person} {yen(entry.amount)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {pending.items.length === 0 ? (
              <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px', padding: '26px 14px' }}>
                もらっていない立替はありません
              </div>
            ) : pending.items.map(item => {
              const transaction = item.transaction
              return (
                <div key={transaction.id} style={cardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '16px', fontWeight: '700', overflowWrap: 'anywhere' }}>
                        {transaction.advance_person || '（名前なし）'}
                      </div>
                      <div style={{ fontSize: '13px', color: muted, marginTop: '3px', lineHeight: 1.6 }}>
                        {transaction.date}・{transaction.memo || transaction.category}
                        <br />全額 {yen(transaction.amount)} のうち相手の分 {yen(item.advance)}
                        {item.received > 0 && `（うち ${yen(item.received)} もらい済み）`}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '13px', color: muted }}>あと</div>
                      <div style={{ fontSize: '17px', fontWeight: '800' }}>{yen(item.remaining)}</div>
                    </div>
                  </div>

                  {receiving === transaction.id ? (
                    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${border}` }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                        <input type="number" inputMode="numeric" value={receiveForm.amount} onChange={e => setReceiveForm({ ...receiveForm, amount: e.target.value })} placeholder="もらった金額" style={inputStyle} />
                        <input type="date" value={receiveForm.date} onChange={e => setReceiveForm({ ...receiveForm, date: e.target.value })} style={inputStyle} />
                      </div>
                      <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>受け取った口座・財布（残高が増えます）</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                        {assets.map(asset => (
                          <button key={asset.id} onClick={() => setReceiveForm({ ...receiveForm, assetId: asset.id })}
                            style={{ padding: '6px 12px', borderRadius: '999px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${receiveForm.assetId === asset.id ? accent : border}`, background: receiveForm.assetId === asset.id ? accent : surface, color: receiveForm.assetId === asset.id ? '#fff' : ink }}>
                            {asset.name}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => submitReceive(item)} disabled={busy} style={primaryButton}>{busy ? '記録中...' : '受け取りを記録'}</button>
                        <button onClick={() => setReceiving(null)} style={ghostButton}>やめる</button>
                      </div>
                    </div>
                  ) : editing === transaction.id ? (
                    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${border}` }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                        <input type="number" inputMode="numeric" value={editForm.amount} onChange={e => setEditForm({ ...editForm, amount: e.target.value })} placeholder="相手の分（円）" style={inputStyle} />
                        <input value={editForm.person} onChange={e => setEditForm({ ...editForm, person: e.target.value })} maxLength={30} placeholder="相手の名前" style={inputStyle} />
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => submitEdit(item)} disabled={busy} style={primaryButton}>変更を保存</button>
                        <button onClick={() => setEditing(null)} style={ghostButton}>やめる</button>
                        <button onClick={() => confirmStop(item)} style={{ ...ghostButton, color: danger, borderColor: '#f5c4b3' }}>立替をやめる</button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      <button onClick={() => startReceiving(item)} style={primaryButton}>もらった</button>
                      <button onClick={() => startEditing(item)} style={ghostButton}>金額・相手を変更</button>
                    </div>
                  )}
                </div>
              )
            })}

            {receipts.length > 0 && (
              <>
                <div style={{ fontSize: '16px', fontWeight: '700', margin: '18px 0 9px' }}>最近の受け取り</div>
                {receipts.slice(0, RECENT_RECEIPTS).map(receipt => {
                  const transaction = txById.get(receipt.transaction_id)
                  return (
                    <div key={receipt.id} style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', marginBottom: '8px' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '15px', fontWeight: '600', overflowWrap: 'anywhere' }}>
                          {transaction?.advance_person || transaction?.memo || '立替'} から {yen(receipt.amount)}
                        </div>
                        <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{receipt.received_on}・{assetName(receipt.asset_id)}</div>
                      </div>
                      <button onClick={() => confirmUndo(receipt)} style={{ border: `1px solid ${border}`, background: surface, color: muted, borderRadius: '8px', padding: '5px 10px', fontSize: '14px', cursor: 'pointer' }}>取り消す</button>
                    </div>
                  )
                })}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
