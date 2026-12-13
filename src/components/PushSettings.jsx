import { useEffect, useState } from 'react'
import {
  RECORD_HOUR_OPTIONS,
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
  'ios-not-installed': 'iPhoneは「ホーム画面に追加」したアプリで使えます',
  unsupported: 'このブラウザは通知に対応していません。',
  'not-configured': '通知の設定がまだ完了していません（管理者向け: docs/PUSH_NOTIFICATIONS.md）。',
}

function pushErrorMessage(error) {
  if (error?.message === 'permission-denied') return '通知がブロックされています。端末の設定で許可してください'
  if (error?.message === 'service-worker-unavailable') return '準備中です。少し待ってからお試しください'
  return getUserErrorMessage(error, '通知の設定に失敗しました')
}

export default function PushSettings({ userId, colors, sectionStyle, sectionHeaderStyle }) {
  const { accent, accentLight, border, ink, muted, inputBg } = colors
  const support = getPushSupport()
  const [settings, setSettings] = useState({ enabled: false, daysBefore: 3, recordEnabled: false, recordHour: 21, budgetEnabled: false, weeklyEnabled: false, pendingEmailEnabled: false })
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

  // この端末で受け取るか（端末ごと）。どの通知を送るかは下の項目ごとに決める
  async function toggleDevice() {
    setBusy(true)
    setMessage(null)
    try {
      if (deviceOn) {
        await disablePush()
        setDeviceOn(false)
      } else {
        await enablePush()
        // はじめて ON にしたときは、カード引き落としのお知らせを ON にする（以前と同じ）
        const anyOn = settings.enabled || settings.recordEnabled || settings.budgetEnabled || settings.weeklyEnabled || settings.pendingEmailEnabled
        const next = anyOn ? settings : { ...settings, enabled: true }
        await saveNotificationSettings(userId, next)
        setSettings(next)
        setDeviceOn(true)
        setMessage({ type: 'ok', text: '通知をオンにしました' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: pushErrorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  async function update(patch) {
    const previous = settings
    const next = { ...settings, ...patch }
    setSettings(next)
    setMessage(null)
    try {
      await saveNotificationSettings(userId, next)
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
        ? { type: 'ok', text: 'テスト通知を送りました' }
        : { type: 'error', text: '送れませんでした。オフ→オンを試してください' })
    } catch (error) {
      setMessage({ type: 'error', text: pushErrorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  const bubble = message && (
    <div className="card-in" style={{ fontSize: '15px', lineHeight: 1.6, padding: '8px 10px', borderRadius: '8px', marginTop: '12px', background: message.type === 'ok' ? accentLight : '#fdf5f3', color: message.type === 'ok' ? accent : '#b42318' }}>
      {message.text}
    </div>
  )
  const switchButton = (on, onClick, label, disabled = false) => (
    <button className="switch" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={on}
      style={{ width: '48px', height: '26px', borderRadius: '12px', background: on ? accent : border, border: 'none', cursor: disabled ? 'default' : 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0, opacity: disabled ? 0.6 : 1 }}>
      <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: on ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
    </button>
  )
  const selectStyle = { height: '34px', padding: '0 8px', border: `1px solid ${border}`, borderRadius: '8px', background: inputBg, color: ink, fontSize: '15px' }
  const row = (title, description, on, onToggle, extra = null) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 0', borderTop: `1px solid ${border}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '15px', color: ink }}>{title}</div>
        <div style={{ fontSize: '13px', color: muted, marginTop: '2px', lineHeight: 1.5 }}>{description}</div>
        {on && extra && <div style={{ marginTop: '6px' }}>{extra}</div>}
      </div>
      {switchButton(on, onToggle, title)}
    </div>
  )

  return (
    <div className="card-in" style={sectionStyle}>
      <div style={sectionHeaderStyle}>
        <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        スマホ通知
      </div>
      <div style={{ padding: '16px' }}>
        {!support.supported ? (
          <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7 }}>{SUPPORT_MESSAGES[support.reason]}</div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', paddingBottom: deviceOn ? '12px' : 0 }}>
              <div>
                <div style={{ fontSize: '15px', color: ink, fontWeight: '700' }}>この端末で通知を受け取る</div>
                <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>ONで下の通知を選べます</div>
              </div>
              {switchButton(deviceOn, toggleDevice, 'この端末で通知を受け取る', busy)}
            </div>

            {deviceOn && (
              <div className="rise-stagger">
                {row('カード引き落とし', '引き落とし前に金額と残高（朝9時）', settings.enabled, () => update({ enabled: !settings.enabled }),
                  <select aria-label="お知らせのタイミング" value={settings.daysBefore} onChange={e => update({ daysBefore: Number(e.target.value) })} style={selectStyle}>
                    {REMINDER_DAY_OPTIONS.map(days => <option key={days} value={days}>引き落とし日の{days === 0 ? '当日' : reminderDaysLabel(days)}</option>)}
                  </select>)}
                {row('記録のリマインド', '記録がない日にお知らせ', settings.recordEnabled, () => update({ recordEnabled: !settings.recordEnabled }),
                  <select aria-label="リマインドの時間" value={settings.recordHour} onChange={e => update({ recordHour: Number(e.target.value) })} style={selectStyle}>
                    {RECORD_HOUR_OPTIONS.map(hour => <option key={hour} value={hour}>毎日 {hour}時</option>)}
                  </select>)}
                {row('予算の通知', '予算の8割・超えたとき', settings.budgetEnabled, () => update({ budgetEnabled: !settings.budgetEnabled }))}
                {row('週1回の振り返り', '日曜20時に今週のふりかえり', settings.weeklyEnabled, () => update({ weeklyEnabled: !settings.weeklyEnabled }))}
                {row('確認待ちのお知らせ', 'メールから検出した確認待ちがある日の19時', settings.pendingEmailEnabled, () => update({ pendingEmailEnabled: !settings.pendingEmailEnabled }))}
                <button onClick={sendTest} disabled={busy}
                  style={{ width: '100%', marginTop: '4px', padding: '10px', background: 'none', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', color: ink, cursor: busy ? 'default' : 'pointer' }}>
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
