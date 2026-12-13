import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { getReadableColors, getTheme } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import { SubPageHeader } from '../components/FormPicker'
import ActionNotice from '../components/ActionNotice'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { orderServices } from '../lib/paymentServices'

// 口座 → カード・後払い（締め日・引き落とし日・引き落とし口座）を、1本の流れで設定する画面
const ASSET_TYPES = [
  { key: 'cash', label: '現金・財布' }, { key: 'bank', label: '銀行口座' }, { key: 'ewallet', label: '電子マネー' },
  { key: 'savings', label: '貯蓄口座' }, { key: 'debit', label: 'デビット' },
]
const ASSET_COLORS = ['#2d6a4f', '#3b82f6', '#f97316', '#8b5cf6', '#ef4444', '#eab308', '#06b6d4', '#ec4899']
const CARD_COLORS = ['#ef4444', '#3b82f6', '#8b5cf6', '#f97316', '#10b981', '#eab308']
const STEPS = ['口座', 'カード・後払い', '完了']

function parseDay(value) {
  const raw = String(value).trim()
  if (raw === '') return null
  const day = Number(raw)
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : false
}

export default function Setup({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const userId = session.user.id
  const [step, setStep] = useState(0)
  const [assets, setAssets] = useState([])
  const [services, setServices] = useState([])
  const [notice, setNotice] = useState(null)
  const [saving, setSaving] = useState(false)
  const [assetForm, setAssetForm] = useState({ name: '', type: 'bank', balance: '' })
  const [cardForm, setCardForm] = useState({ name: '', kind: 'credit_card', closing: '', billingDay: '', assetId: '' })

  async function load() {
    const [{ data: assetData }, { data: serviceData }] = await Promise.all([
      supabase.from('assets').select('id,name,type,balance').eq('user_id', userId).order('sort_order').order('created_at'),
      supabase.from('payment_services').select('*').eq('user_id', userId).order('sort_order').order('created_at'),
    ])
    setAssets((assetData || []).filter(asset => asset.type !== 'credit'))
    setServices(orderServices(serviceData || []))
  }
  useEffect(() => { load() }, [])

  function fail(title, error, fallback) {
    setNotice({ type: 'error', title, message: getUserErrorMessage(error, fallback) })
  }

  async function addAsset() {
    if (!assetForm.name.trim()) return setNotice({ type: 'error', title: '入力を確認してください', message: '口座の名前を入力してください' })
    if (!isOnline) return setNotice({ type: 'error', title: '保存できません', message: '通信できる状態になってから、もう一度お試しください。' })
    setSaving(true)
    const { error } = await supabase.from('assets').insert({
      user_id: userId, name: assetForm.name.trim(), type: assetForm.type,
      balance: parseFloat(assetForm.balance) || 0, color: ASSET_COLORS[assets.length % ASSET_COLORS.length],
      icon: assetForm.type, include_in_balance: true,
    })
    setSaving(false)
    if (error) return fail('口座を追加できませんでした', error, '口座の追加に失敗しました')
    setAssetForm({ name: '', type: assetForm.type, balance: '' })
    load()
  }

  async function addCard() {
    if (!cardForm.name.trim()) return setNotice({ type: 'error', title: '入力を確認してください', message: 'カードの名前を入力してください' })
    const closing = parseDay(cardForm.closing)
    const billingDay = parseDay(cardForm.billingDay)
    if (closing === false || billingDay === false) return setNotice({ type: 'error', title: '入力を確認してください', message: '締め日・引き落とし日は1〜31で入力してください' })
    if (!isOnline) return setNotice({ type: 'error', title: '保存できません', message: '通信できる状態になってから、もう一度お試しください。' })
    setSaving(true)
    const maxOrder = Math.max(0, ...services.map(service => service.sort_order ?? 0)) + 1
    const { error } = await supabase.from('payment_services').insert({
      user_id: userId, name: cardForm.name.trim(), kind: cardForm.kind, color: CARD_COLORS[services.length % CARD_COLORS.length],
      sort_order: maxOrder, billing_day: billingDay, closing_day: closing, billing_asset_id: cardForm.assetId || null,
    })
    setSaving(false)
    if (error) return fail('カードを追加できませんでした', error, 'カードの保存に失敗しました')
    setCardForm({ name: '', kind: cardForm.kind, closing: '', billingDay: '', assetId: cardForm.assetId })
    load()
  }

  const card = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px' }
  const input = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: '10px', border: `1px solid ${border}`, background: inputBg, color: ink, fontSize: '16px' }
  const label = { fontSize: '13px', color: muted, margin: '10px 0 4px' }
  const chip = active => ({ padding: '8px 12px', borderRadius: '999px', border: `1px solid ${active ? accent : border}`, background: active ? accent : 'transparent', color: active ? '#fff' : ink, fontSize: '14px', cursor: 'pointer' })
  const primary = { width: '100%', padding: '14px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '16px', fontWeight: '700', cursor: 'pointer', opacity: saving ? 0.6 : 1 }
  const incomplete = services.filter(service => !service.billing_day || !service.billing_asset_id)

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink }}>
      <SubPageHeader title="口座とカードの設定" onBack={() => navigate(-1)} colors={{ accent, accentLight, border, ink }} />
      <div style={{ padding: '12px 16px', paddingBottom: '40px' }}>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
          {STEPS.map((name, index) => (
            <div key={name} style={{ flex: 1, textAlign: 'center', fontSize: '12px', fontWeight: '700', color: index === step ? accent : muted }}>
              <div style={{ height: '4px', borderRadius: '2px', background: index <= step ? accent : border, marginBottom: '4px' }} />
              {index + 1}. {name}
            </div>
          ))}
        </div>

        {step === 0 && (
          <>
            <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7, marginBottom: '12px' }}>お金の置き場所(財布・銀行口座など)を登録します。カードの引き落とし口座に使います。</div>
            {assets.length > 0 && (
              <div style={card}>
                {assets.map(asset => (
                  <div key={asset.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '15px' }}>
                    <span>✓ {asset.name}</span><span style={{ color: muted }}>¥{(Number(asset.balance) || 0).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '700' }}>口座を追加</div>
              <div style={label}>種類</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {ASSET_TYPES.map(type => <button key={type.key} type="button" onClick={() => setAssetForm(f => ({ ...f, type: type.key }))} style={chip(assetForm.type === type.key)}>{type.label}</button>)}
              </div>
              <div style={label}>名前</div>
              <input aria-label="口座の名前" style={input} value={assetForm.name} onChange={e => setAssetForm(f => ({ ...f, name: e.target.value }))} placeholder="例：財布、〇〇銀行" />
              <div style={label}>今の残高(あとで直せます)</div>
              <input aria-label="今の残高" style={input} inputMode="numeric" value={assetForm.balance} onChange={e => setAssetForm(f => ({ ...f, balance: e.target.value.replace(/[^0-9]/g, '') }))} placeholder="0" />
              <button type="button" disabled={saving} onClick={addAsset} style={{ ...primary, marginTop: '12px', background: 'transparent', color: accent, border: `1px solid ${accent}` }}>この口座を追加</button>
            </div>
            <button type="button" onClick={() => setStep(1)} style={primary}>{assets.length === 0 ? 'あとで登録する・次へ' : '次へ'}</button>
          </>
        )}

        {step === 1 && (
          <>
            <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7, marginBottom: '12px' }}>クレジットカードと後払いを登録します。締め日と引き落とし日を入れると、請求月が自動で決まります。</div>
            {services.length > 0 && (
              <div style={card}>
                {services.map(service => (
                  <div key={service.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', padding: '6px 0', fontSize: '14px' }}>
                    <span>{service.billing_day && service.billing_asset_id ? '✓' : '△'} {service.name}</span>
                    <span style={{ color: muted, textAlign: 'right' }}>
                      {[service.closing_day ? `${service.closing_day === 31 ? '月末' : `${service.closing_day}日`}締め` : '', service.billing_day ? `毎月${service.billing_day}日払い` : '日付未設定', assets.find(asset => asset.id === service.billing_asset_id)?.name || '口座未設定'].filter(Boolean).join('・')}
                    </span>
                  </div>
                ))}
                {incomplete.length > 0 && (
                  <button type="button" onClick={() => navigate('/profile', { state: { settingsSub: 'card', settingsCardId: incomplete[0].id } })} style={{ marginTop: '8px', border: 'none', background: 'none', color: accent, fontSize: '13px', cursor: 'pointer', padding: 0 }}>
                    △の「{incomplete[0].name}」を設定する →
                  </button>
                )}
              </div>
            )}
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '700' }}>カード・後払いを追加</div>
              <div style={{ display: 'flex', gap: '6px', marginTop: '10px' }}>
                {[['credit_card', 'クレジットカード'], ['deferred', '後払い']].map(([key, text]) => <button key={key} type="button" onClick={() => setCardForm(f => ({ ...f, kind: key }))} style={chip(cardForm.kind === key)}>{text}</button>)}
              </div>
              <div style={label}>名前</div>
              <input aria-label="カードの名前" style={input} value={cardForm.name} onChange={e => setCardForm(f => ({ ...f, name: e.target.value }))} placeholder="例：楽天カード" />
              <div style={{ display: 'flex', gap: '10px' }}>
                <div style={{ flex: 1 }}>
                  <div style={label}>締め日(31=月末)</div>
                  <input aria-label="締め日" style={input} inputMode="numeric" value={cardForm.closing} onChange={e => setCardForm(f => ({ ...f, closing: e.target.value.replace(/[^0-9]/g, '') }))} placeholder="わからなければ空欄" />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={label}>引き落とし日</div>
                  <input aria-label="引き落とし日" style={input} inputMode="numeric" value={cardForm.billingDay} onChange={e => setCardForm(f => ({ ...f, billingDay: e.target.value.replace(/[^0-9]/g, '') }))} placeholder="例：27" />
                </div>
              </div>
              <div style={label}>引き落とし口座</div>
              {assets.length === 0 ? <div style={{ fontSize: '13px', color: muted }}>先に口座を登録すると選べます</div> : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {assets.map(asset => <button key={asset.id} type="button" onClick={() => setCardForm(f => ({ ...f, assetId: f.assetId === asset.id ? '' : asset.id }))} style={chip(cardForm.assetId === asset.id)}>{asset.name}</button>)}
                </div>
              )}
              <button type="button" disabled={saving} onClick={addCard} style={{ ...primary, marginTop: '12px', background: 'transparent', color: accent, border: `1px solid ${accent}` }}>このカードを追加</button>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" onClick={() => setStep(0)} style={{ ...primary, flex: 1, background: 'transparent', color: muted, border: `1px solid ${border}` }}>戻る</button>
              <button type="button" onClick={() => setStep(2)} style={{ ...primary, flex: 2 }}>次へ</button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div style={card}>
              <div style={{ fontSize: '17px', fontWeight: '800', marginBottom: '8px' }}>設定できました</div>
              <div style={{ fontSize: '15px', lineHeight: 1.8 }}>口座 {assets.length}件・カード/後払い {services.length}件</div>
              {incomplete.length > 0 && <div style={{ fontSize: '14px', color: danger, marginTop: '6px' }}>引き落とし日か口座が未設定のカード：{incomplete.map(service => service.name).join('・')}</div>}
              <div style={{ fontSize: '13px', color: muted, marginTop: '8px' }}>あとから「設定」や「資産」でいつでも変えられます。</div>
            </div>
            <button type="button" onClick={() => navigate('/add')} style={primary}>記録をはじめる</button>
            <button type="button" onClick={() => setStep(1)} style={{ ...primary, marginTop: '8px', background: 'transparent', color: muted, border: `1px solid ${border}` }}>戻る</button>
          </>
        )}
      </div>
      {notice && <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />}
    </div>
  )
}
