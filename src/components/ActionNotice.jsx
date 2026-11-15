export default function ActionNotice({ notice, darkMode, accent, onClose }) {
  if (!notice) return null
  const isError = notice.type !== 'success'
  const color = isError ? (darkMode ? '#fca5a5' : '#b42318') : (darkMode ? '#86efac' : '#15803d')
  const background = darkMode ? '#1c2030' : '#fff'

  return (
    <div role="alert" className="toast-in" style={{
      position: 'fixed', left: '50%', bottom: '82px', transform: 'translateX(-50%)',
      zIndex: 1100, width: 'calc(100% - 32px)', maxWidth: '460px',
      background, color, border: `1px solid ${color}55`, borderRadius: '12px',
      padding: '12px 14px', boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
      boxSizing: 'border-box',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
        <span aria-hidden="true" style={{ fontWeight: '800' }}>{isError ? '！' : '✓'}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '13px', fontWeight: '700', marginBottom: '3px' }}>{notice.title}</div>
          {notice.message && <div style={{ fontSize: '13px', lineHeight: 1.55 }}>{notice.message}</div>}
          {notice.onRetry && (
            <button onClick={() => { onClose(); notice.onRetry() }} style={{
              marginTop: '8px', padding: '5px 12px', borderRadius: '8px',
              border: `1px solid ${accent}`, background: 'transparent',
              color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer',
            }}>もう一度試す</button>
          )}
        </div>
        <button onClick={onClose} aria-label="通知を閉じる" style={{
          border: 'none', background: 'transparent', color, cursor: 'pointer',
          fontSize: '18px', lineHeight: 1, padding: 0,
        }}>×</button>
      </div>
    </div>
  )
}
