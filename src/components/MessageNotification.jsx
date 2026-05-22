import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const PALETTE = {
  rose: '#c47880', sky: '#5a7898', green: '#5a8a78',
  yellow: '#a89a30', orchid: '#8878a8', blue: '#6888a8', violet: '#987878',
}

export default function MessageNotification({ session, darkMode, accentColor = 'rose', unreadMessages = [] }) {
  const navigate = useNavigate()
  const [visible, setVisible] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  const dm = darkMode
  const accent = PALETTE[accentColor] || PALETTE.rose
  const bg = dm ? '#1a1d2e' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

  useEffect(() => {
    if (unreadMessages.length > 0 && !dismissed) {
      setVisible(true)
    } else {
      setVisible(false)
    }
  }, [unreadMessages.length, dismissed])

  // 新しいメッセージが来たら再表示
  useEffect(() => {
    if (unreadMessages.length > 0) setDismissed(false)
  }, [unreadMessages.length])

  if (!visible || unreadMessages.length === 0) return null

  const count = unreadMessages.length
  // 送信者の名前（重複除去）
  const senderNames = [...new Set(unreadMessages.map(m => m.senderName).filter(Boolean))]
  const senderText = senderNames.length > 0 ? senderNames.join('・') : 'フレンド'

  function handleGoToMessages() {
    setDismissed(true)
    setVisible(false)
    navigate('/friends')
  }

  function handleDismiss() {
    setDismissed(true)
    setVisible(false)
  }

  return (
    <div style={{
      position: 'fixed', top: '12px', right: '12px', zIndex: 999,
      maxWidth: '320px', width: 'calc(100vw - 24px)',
      background: bg, borderRadius: '16px',
      border: `1px solid ${accent}44`,
      boxShadow: `0 4px 24px ${accent}22, 0 2px 8px rgba(0,0,0,0.12)`,
      padding: '14px 16px',
      animation: 'slideInNotif 0.3s ease',
    }}>
      <style>{`
        @keyframes slideInNotif {
          from { opacity: 0; transform: translateY(-12px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
        {/* アイコン */}
        <div style={{
          width: '36px', height: '36px', borderRadius: '50%',
          background: accent + '20', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px',
        }}>💬</div>

        {/* テキスト */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '13px', fontWeight: '700', color: ink, marginBottom: '3px' }}>
            {senderText}からメッセージ
          </div>
          <div style={{ fontSize: '12px', color: muted, lineHeight: '1.5' }}>
            {count > 1 ? `${count}件の未読メッセージがあります` : '未読メッセージが1件あります'}
          </div>
          {/* リンク */}
          <button onClick={handleGoToMessages} style={{
            marginTop: '8px', background: 'none', border: 'none', padding: 0,
            fontSize: '12px', color: accent, fontWeight: '600', cursor: 'pointer',
            textDecoration: 'underline', textUnderlineOffset: '2px',
          }}>
            フレンドのメッセージへ →
          </button>
        </div>

        {/* 閉じるボタン */}
        <button onClick={handleDismiss} style={{
          background: 'none', border: 'none', color: muted,
          fontSize: '16px', cursor: 'pointer', padding: '0 2px', flexShrink: 0, lineHeight: 1,
        }}>×</button>
      </div>
    </div>
  )
}
