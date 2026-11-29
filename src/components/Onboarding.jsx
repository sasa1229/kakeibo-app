import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { ACCENT_SWATCHES, getReadableColors, getTheme } from '../lib/theme'
import PushSettings from './PushSettings'
import HmIcn from './HmIcn'

const STEP_COUNT = 5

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

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: bg, display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      <div style={{ display: 'flex', gap: '6px', padding: '16px 16px 0' }}>
        {Array.from({ length: STEP_COUNT }).map((_, index) => (
          <div key={index} style={{ flex: 1, height: '4px', borderRadius: '2px', background: index <= step ? accent : border }} />
        ))}
      </div>

      <div className="card-in" key={step} style={{ flex: 1, overflowY: 'auto', padding: '24px 20px' }}>
        {step === 0 && (
          <div style={{ textAlign: 'center', paddingTop: '40px' }}>
            <div style={{ width: '88px', height: '88px', borderRadius: '50%', background: accent + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <HmIcn type="card" size={40} color={accent} />
            </div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: ink, marginBottom: '10px' }}>ようこそ！</div>
            <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7 }}>
              家計簿へようこそ。使い始める前に、かんたんな設定をいくつか済ませておきましょう。
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: ink, marginBottom: '6px' }}>テーマカラーを選ぼう</div>
            <div style={{ fontSize: '15px', color: muted, marginBottom: '18px' }}>好きな色を選んでください。あとからいつでも変更できます。</div>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              {ACCENT_SWATCHES.map(c => (
                <button key={c.key} className={localAccent === c.key ? 'swatch swatch-select' : 'swatch'} aria-pressed={localAccent === c.key} onClick={() => setLocalAccent(c.key)} title={c.label}
                  style={{ width: '44px', height: '44px', borderRadius: '50%', background: c.color, border: localAccent === c.key ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer', boxShadow: localAccent === c.key ? `0 0 0 2px ${c.color}55` : 'none', transition: 'all 0.15s' }} />
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: ink, marginBottom: '6px' }}>通知を受け取る？</div>
            <div style={{ fontSize: '15px', color: muted, marginBottom: '14px' }}>記録忘れや支払いの予定をお知らせできます。あとから設定でいつでもオン・オフできます。</div>
            <PushSettings userId={session.user.id} colors={{ accent, accentLight: accent + '15', border, ink, muted, inputBg }} sectionStyle={sectionStyle} sectionHeaderStyle={sectionHeaderStyle} />
          </div>
        )}

        {step === 3 && (
          <div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: ink, marginBottom: '6px' }}>予算を決めよう</div>
            <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7, marginBottom: '16px' }}>
              カテゴリーごとに「今月いくらまで使うか」を決めておくと、ホーム画面で残りが一目でわかります。あとで「予算」タブからいつでも設定できます。
            </div>
            <button onClick={() => { setPendingGoTo('/budget'); setStep(s => s + 1) }} style={{ width: '100%', padding: '13px', background: pendingGoTo === '/budget' ? accent : 'transparent', border: `1px solid ${accent}`, color: pendingGoTo === '/budget' ? '#fff' : accent, borderRadius: '12px', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
              {pendingGoTo === '/budget' ? '✓ 案内が終わったら予算画面を開きます' : '今すぐ予算を決める'}
            </button>
          </div>
        )}

        {step === 4 && (
          <div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: ink, marginBottom: '14px' }}>使い方はシンプルです</div>
            {[
              ['追加', '買い物をしたら「追加」タブからすぐ記録'],
              ['明細', '記録した内容は「明細」タブで確認・修正'],
              ['予算', 'カテゴリーごとの残り予算を「予算」タブで確認'],
              ['資産', '口座やカードの残高は「資産」タブでまとめて管理'],
            ].map(([label, text]) => (
              <div key={label} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', marginBottom: '14px' }}>
                <div style={{ flexShrink: 0, minWidth: '52px', textAlign: 'center', padding: '6px 10px', borderRadius: '10px', background: accent + '18', color: accent, fontSize: '13px', fontWeight: '700' }}>{label}</div>
                <div style={{ fontSize: '15px', color: ink, lineHeight: 1.6 }}>{text}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ padding: '14px 20px', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)', display: 'flex', gap: '10px', borderTop: `1px solid ${border}` }}>
        {step > 0 && step < STEP_COUNT - 1 && (
          <button onClick={finish} style={{ flexShrink: 0, padding: '13px 16px', background: 'transparent', border: 'none', color: muted, fontSize: '15px', cursor: 'pointer' }}>
            あとで
          </button>
        )}
        <button
          onClick={() => step === 1 ? saveAccentAndNext() : step === STEP_COUNT - 1 ? finish() : setStep(s => s + 1)}
          style={{ flex: 1, padding: '13px', background: accent, color: '#fff', border: 'none', borderRadius: '12px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}
        >
          {step === STEP_COUNT - 1 ? 'はじめる！' : '次へ'}
        </button>
      </div>
    </div>
  )
}
