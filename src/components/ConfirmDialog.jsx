export default function ConfirmDialog({ dialog, darkMode, accent, onClose }) {
  if (!dialog) return null
  const dm = darkMode
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const danger = dm ? '#f87171' : '#b42318'

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} onClick={onClose} />
      <div className="modal-in" style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '360px', padding: '22px', zIndex: 1, boxShadow: '0 8px 28px rgba(0,0,0,0.22)' }}>
        {dialog.title && (
          <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '8px' }}>{dialog.title}</div>
        )}
        <div style={{ fontSize: '13px', color: dialog.title ? muted : ink, lineHeight: '1.7', marginBottom: '20px', whiteSpace: 'pre-line' }}>
          {dialog.message}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {dialog.onConfirm ? (
            <>
              {dialog.onSecondary && (
                <button onClick={() => { onClose(); dialog.onSecondary() }} style={{
                  padding: '11px', background: 'transparent', border: `1px solid ${border}`,
                  borderRadius: '12px', fontSize: '13px', fontWeight: '700', color: ink, cursor: 'pointer',
                }}>{dialog.secondaryLabel}</button>
              )}
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={onClose} style={{
                  flex: 1, padding: '11px', background: 'transparent', border: `1px solid ${border}`,
                  borderRadius: '12px', fontSize: '13px', color: muted, cursor: 'pointer',
                }}>{dialog.cancelLabel || 'キャンセル'}</button>
                <button onClick={() => { onClose(); dialog.onConfirm() }} style={{
                  flex: 1, padding: '11px', background: dialog.danger ? danger : accent, border: 'none',
                  borderRadius: '12px', fontSize: '13px', fontWeight: '700', color: '#fff', cursor: 'pointer',
                }}>{dialog.confirmLabel || 'OK'}</button>
              </div>
            </>
          ) : (
            <button onClick={onClose} style={{
              padding: '11px', background: accent, border: 'none',
              borderRadius: '12px', fontSize: '13px', fontWeight: '700', color: '#fff', cursor: 'pointer',
            }}>{dialog.confirmLabel || 'OK'}</button>
          )}
        </div>
      </div>
    </div>
  )
}
