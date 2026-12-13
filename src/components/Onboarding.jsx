import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { ACCENT_SWATCHES, getReadableColors, getTheme } from '../lib/theme'
import PushSettings from './PushSettings'

const STEP_COUNT = 4

// ステップごとのアイコン（絵文字は使わず、他の画面と同じ線画アイコンで統一）
function StepIcon({ type, size = 32, color }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (type === 'sparkle') return <svg {...p}><path d="M12 2l2 7 7 2-7 2-2 7-2-7-7-2 7-2z" /></svg>
  if (type === 'bell') return <svg {...p}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
  if (type === 'coin') return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2c1.5 0 2.5-.8 2.5-2s-1-1.6-2.5-2-2.5-.7-2.5-2 1-2 2.5-2a2.5 2.5 0 0 1 2.5 2" /></svg>
  if (type === 'rocket') return <svg {...p}><path d="M12 2c3 2 5 5 5 9 0 2.5-.8 4.3-1.7 5.6l-.8 2.9-2.5-.9-2.5.9-.8-2.9C8.8 15.3 8 13.5 8 11c0-4 2-7 4-9z" /><circle cx="12" cy="10" r="1.6" /><path d="M8.3 16.5 6 19M15.7 16.5 18 19" /></svg>
  return null
}

export default function Onboarding({ session, darkMode, accentColor, setAccentColor, onFinish }) {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [localAccent, setLocalAccent] = useState(accentColor)
  const [pendingGoTo, setPendingGoTo] = useState(null)
  const { bg, surface, ink, border, inputBg } = getTheme(darkMode, localAccent)
  const { accent, muted } = getReadableColors(darkMode, localAccent)

  async function saveAccentAndNext() {
    setAccentColor(localAccent)
    if (localAccent !== accentColor) {
      await supabase.from('profiles').update({ accent_color: localAccent }).eq('id', session.user.id)
    }
    setStep(s => s + 1)
  }

  function finish() {
    try { localStorage.setItem(`onboardingDone_${session.user.id}`, '1') } catch { /* 保存できなくても閉じる */ }
    onFinish()
    if (pendingGoTo) navigate(pendingGoTo)
  }

  const sectionStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '12px' }
  const sectionHeaderStyle = { padding: '10px 16px', borderBottom: `1px solid ${border}`, fontSize: '15px', fontWeight: '700', color: ink }

  const iconType = ['sparkle', 'bell', 'coin', 'rocket'][step]
  const iconBadge = (
    <div className="pop-in" style={{ width: '72px', height: '72px', borderRadius: '50%', background: accent + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
      <StepIcon type={iconType} color={accent} />
    </div>
  )

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: bg, display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      <div style={{ display: 'flex', gap: '6px', padding: '16px 16px 0' }}>
        {Array.from({ length: STEP_COUNT }).map((_, index) => (
          <div key={index} style={{ flex: 1, height: '4px', borderRadius: '2px', background: index <= step ? accent : border, transition: 'background 0.2s' }} />
        ))}
      </div>

      <div className="card-in" key={step} style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {step === 0 && (
          <div className="rise-stagger" style={{ textAlign: 'center' }}>
            {iconBadge}
            <div style={{ fontSize: '25px', fontWeight: '800', color: ink, marginBottom: '8px' }}>好きな色にしよう！</div>
            <div style={{ fontSize: '16px', color: muted, lineHeight: 1.7, marginBottom: '28px' }}>
              気分の上がる色を選んでね。あとからいつでも変えられます。
            </div>
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', justifyContent: 'center' }}>
              {ACCENT_SWATCHES.map(c => (
                <button key={c.key} className={localAccent === c.key ? 'swatch swatch-select' : 'swatch'} aria-pressed={localAccent === c.key} onClick={() => setLocalAccent(c.key)} title={c.label}
                  style={{ width: '52px', height: '52px', borderRadius: '50%', background: c.color, border: localAccent === c.key ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer', boxShadow: localAccent === c.key ? `0 0 0 2px ${c.color}55` : 'none', transition: 'all 0.15s' }} />
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="rise-stagger">
            <div style={{ textAlign: 'center' }}>
              {iconBadge}
              <div style={{ fontSize: '25px', fontWeight: '800', color: ink, marginBottom: '8px' }}>通知、オンにする？</div>
              <div style={{ fontSize: '16px', color: muted, lineHeight: 1.7, marginBottom: '20px' }}>
                記録忘れや支払いの予定を教えてくれます。あとからいつでもオン・オフできます。
              </div>
            </div>
            <PushSettings userId={session.user.id} colors={{ accent, accentLight: accent + '15', border, ink, muted, inputBg }} sectionStyle={sectionStyle} sectionHeaderStyle={sectionHeaderStyle} />
          </div>
        )}

        {step === 2 && (
          <div className="rise-stagger" style={{ textAlign: 'center' }}>
            {iconBadge}
            <div style={{ fontSize: '25px', fontWeight: '800', color: ink, marginBottom: '8px' }}>予算を決めよう</div>
            <div style={{ fontSize: '16px', color: muted, lineHeight: 1.7, marginBottom: '28px' }}>
              使っていい金額を決めておくと、ホーム画面で残りが一目でわかります。あとで「予算」タブからいつでも設定できます。
            </div>
            <button onClick={() => { setPendingGoTo('/setup'); setStep(s => s + 1) }} style={{ width: '100%', padding: '15px', marginBottom: '10px', background: pendingGoTo === '/setup' ? accent : 'transparent', border: `1px solid ${accent}`, color: pendingGoTo === '/setup' ? '#fff' : accent, borderRadius: '12px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}>
              {pendingGoTo === '/setup' ? '✓ 案内が終わったら口座・カードの設定を開きます' : '口座・カードを設定する'}
            </button>
            <button onClick={() => { setPendingGoTo('/budget'); setStep(s => s + 1) }} style={{ width: '100%', padding: '15px', background: pendingGoTo === '/budget' ? accent : 'transparent', border: `1px solid ${accent}`, color: pendingGoTo === '/budget' ? '#fff' : accent, borderRadius: '12px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}>
              {pendingGoTo === '/budget' ? '✓ 案内が終わったら予算画面を開きます' : '今すぐ予算を決める'}
            </button>
          </div>
        )}

        {step === 3 && (
          <div>
            <div className="rise-stagger" style={{ textAlign: 'center', marginBottom: '8px' }}>
              {iconBadge}
              <div style={{ fontSize: '25px', fontWeight: '800', color: ink, marginBottom: '8px' }}>さあ、はじめよう！</div>
              <div style={{ fontSize: '16px', color: muted, lineHeight: 1.7, marginBottom: '20px' }}>使い方はこれだけ、シンプルです</div>
            </div>
            <div className="rise-stagger">
              {[
                ['追加', '買い物をしたら「追加」タブからすぐ記録'],
                ['明細', '記録した内容は「明細」タブで確認・修正'],
                ['予算', 'カテゴリーごとの残り予算を「予算」タブで確認'],
                ['資産', '口座やカードの残高は「資産」タブでまとめて管理'],
              ].map(([label, text]) => (
                <div key={label} style={{ display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '16px', background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '12px 14px' }}>
                  <div style={{ flexShrink: 0, minWidth: '56px', textAlign: 'center', padding: '8px 10px', borderRadius: '10px', background: accent + '18', color: accent, fontSize: '14px', fontWeight: '700' }}>{label}</div>
                  <div style={{ fontSize: '16px', color: ink, lineHeight: 1.5 }}>{text}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ padding: '14px 20px', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)', display: 'flex', gap: '10px', borderTop: `1px solid ${border}` }}>
        {step < STEP_COUNT - 1 && (
          <button onClick={finish} style={{ flexShrink: 0, padding: '13px 16px', background: 'transparent', border: 'none', color: muted, fontSize: '15px', cursor: 'pointer' }}>
            あとで
          </button>
        )}
        <button
          onClick={() => step === 0 ? saveAccentAndNext() : step === STEP_COUNT - 1 ? finish() : setStep(s => s + 1)}
          style={{ flex: 1, padding: '15px', background: accent, color: '#fff', border: 'none', borderRadius: '12px', fontSize: '17px', fontWeight: '800', cursor: 'pointer' }}
        >
          {step === STEP_COUNT - 1 ? 'さっそく使ってみる！' : '次へ'}
        </button>
      </div>
    </div>
  )
}
