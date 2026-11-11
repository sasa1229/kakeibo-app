import { useEffect, useState } from 'react'
import {
  REMINDER_DAY_OPTIONS,
  disablePush,
  enablePush,
  getCurrentSubscription,
  getPushSupport,
  loadNotificationSettings,
  reminderDaysLabel,
  saveNotificationSettings,
  sendTestPush,
} from '../lib/push'
import { getUserErrorMessage } from '../lib/userError'

const SUPPORT_MESSAGES = {
  'ios-not-installed': 'iPhoneでは、Safariの共有ボタンから「ホーム画面に追加」したアプリで開くと通知を使えます。',
  unsupported: 'このブラウザは通知に対応していません。',
  'not-configured': '通知の設定がまだ完了していません（管理者向け: docs/PUSH_NOTIFICATIONS.md）。',
}

function pushErrorMessage(error) {
  if (error?.message === 'permission-denied') return '通知がブロックされています。端末やブラウザの設定で、このアプリの通知を許可してください。'
  if (error?.message === 'service-worker-unavailable') return 'アプリの準備がまだできていません。少し待ってからもう一度お試しください。'
  return getUserErrorMessage(error, '通知の設定に失敗しました')
}

export default function PushSettings({ userId, colors, sectionStyle, sectionHeaderStyle }) {
  const { accent, accentLight, border, ink, muted, inputBg } = colors
  const support = getPushSupport()
  const [settings, setSettings] = useState({ enabled: false, daysBefore: 3 })
  const [deviceOn, setDeviceOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    if (!support.supported) return
    let cancelled = false
    async function load() {
      try {
        const [loaded, subscription] = await Promise.all([loadNotificationSettings(userId), getCurrentSubscription()])
        if (cancelled) return
        setSettings(loaded)
        setDeviceOn(!!subscription && Notification.permission === 'granted')
      } catch (error) {
        if (!cancelled) setMessage({ type: 'error', text: pushErrorMessage(error) })
      }
    }
    load()
    return () => { cancelled = true }
  }, [userId, support.supported])

  const active = settings.enabled && deviceOn

  async function toggle() {
    setBusy(true)
    setMessage(null)
    try {
      if (active) {
        await disablePush()
        await saveNotificationSettings(userId, { ...settings, enabled: false })
        setSettings(current => ({ ...current, enabled: false }))
        setDeviceOn(false)
      } else {
        await enablePush()
        await saveNotificationSettings(userId, { ...settings, enabled: true })
        setSettings(current => ({ ...current, enabled: true }))
        setDeviceOn(true)
        setMessage({ type: 'ok', text: 'この端末への通知をオンにしました。「テスト通知」で確認できます。' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: pushErrorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  async function changeDays(value) {
    const daysBefore = Number(value)
    const previous = settings
    setSettings({ ...settings, daysBefore })
    setMessage(null)
    try {
      await saveNotificationSettings(userId, { ...settings, daysBefore })
    } catch (error) {
      setSettings(previous)
      setMessage({ type: 'error', text: pushErrorMessage(error) })
    }
  }

  async function sendTest() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await sendTestPush()
      setMessage(result?.delivered > 0
        ? { type: 'ok', text: 'テスト通知を送りました。数秒以内に届きます。' }
        : { type: 'error', text: '通知を送れませんでした。いったんオフにして、もう一度オンにしてください。' })
    } catch (error) {
      setMessage({ type: 'error', text: pushErrorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  const bubble = message && (
    <div style={{ fontSize: '14px', lineHeight: 1.6, padding: '8px 10px', borderRadius: '8px', marginTop: '12px', background: message.type === 'ok' ? accentLight : '#fdf5f3', color: message.type === 'ok' ? accent : '#c8553d' }}>
      {message.text}
    </div>
  )

  return (
    <div style={sectionStyle}>
      <div style={sectionHeaderStyle}>
        <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        スマホ通知
      </div>
      <div style={{ padding: '16px' }}>
        {!support.supported ? (
          <div style={{ fontSize: '14px', color: muted, lineHeight: 1.7 }}>{SUPPORT_MESSAGES[support.reason]}</div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '16px', color: ink }}>カード引き落としのお知らせ</div>
                <div style={{ fontSize: '13px', color: muted, marginTop: '2px', lineHeight: 1.6 }}>
                  引き落とし日の前に、金額と口座の残高をお知らせします（毎朝9時ごろ）
                </div>
              </div>
              <button className="switch" onClick={toggle} disabled={busy} aria-label="カード引き落としの通知" aria-pressed={active}
                style={{ width: '48px', height: '26px', borderRadius: '13px', background: active ? accent : border, border: 'none', cursor: busy ? 'default' : 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0, opacity: busy ? 0.6 : 1 }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: active ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
              </button>
            </div>

            {active && (
              <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: `1px solid ${border}` }}>
                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', fontSize: '15px', color: ink }}>
                  お知らせのタイミング
                  <select value={settings.daysBefore} onChange={e => changeDays(e.target.value)}
                    style={{ height: '38px', padding: '0 10px', border: `1px solid ${border}`, borderRadius: '10px', background: inputBg, color: ink, fontSize: '16px' }}>
                    {REMINDER_DAY_OPTIONS.map(days => (
                      <option key={days} value={days}>引き落とし日の{days === 0 ? '当日' : reminderDaysLabel(days)}</option>
                    ))}
                  </select>
                </label>
                <button onClick={sendTest} disabled={busy}
                  style={{ width: '100%', marginTop: '12px', padding: '10px', background: 'none', border: `1px solid ${border}`, borderRadius: '10px', fontSize: '15px', color: ink, cursor: busy ? 'default' : 'pointer' }}>
                  この端末にテスト通知を送る
                </button>
              </div>
            )}
            {bubble}
          </>
        )}
      </div>
    </div>
  )
}
