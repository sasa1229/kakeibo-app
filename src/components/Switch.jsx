// ON/OFF のスイッチ（つまみの弾む動きは index.css の .switch）
export default function Switch({ on, onChange, label, accent, border, disabled = false }) {
  return (
    <button type="button" className="switch" aria-label={label} aria-pressed={on} disabled={disabled}
      onClick={event => { event.stopPropagation(); onChange(!on) }}
      style={{ width: '48px', height: '28px', minHeight: '28px', borderRadius: '14px', background: on ? accent : border, border: 'none', cursor: disabled ? 'default' : 'pointer', position: 'relative', flexShrink: 0, padding: 0 }}>
      <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: on ? '23px' : '3px', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
    </button>
  )
}
