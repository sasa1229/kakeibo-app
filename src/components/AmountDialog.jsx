import { useState } from 'react'

// 金額を1つ入れる小窓（画面の真ん中）。候補のボタンを押すとワンタップで入る。
// chips: [{ label, value }]（その金額にする）または [{ label, add }]（今の金額に足す）
export default function AmountDialog({ title, dotColor, note, initial = 0, chips = [], allowClear = false, onSave, onAuto, onClose, colors }) {
  const { surface, surface2, border, ink, muted, accent, inputBg, danger } = colors
  const [input, setInput] = useState(initial > 0 ? String(initial) : '')
  const [saving, setSaving] = useState(false)
  const [autoSaving, setAutoSaving] = useState(false)
  const chipStyle = { padding: '7px 12px', borderRadius: '999px', border: `1px solid ${border}`, background: surface2, color: ink, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }

  async function save() {
    if (saving) return
    setSaving(true)
    const ok = await onSave(Math.max(0, parseInt(input) || 0))
    setSaving(false)
    if (ok) onClose()
  }

  async function useAuto() {
    if (autoSaving) return
    setAutoSaving(true)
    await onAuto()
    setAutoSaving(false)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
      <div className="modal-in" style={{ position: 'relative', width: '100%', maxWidth: '400px', background: surface, borderRadius: '20px', padding: '18px', boxShadow: '0 12px 32px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          {dotColor && <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: dotColor, flexShrink: 0 }} />}
          <span style={{ fontSize: '17px', fontWeight: '800' }}>{title}</span>
          {note && <span style={{ marginLeft: 'auto', fontSize: '13px', color: muted }}>{note}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '12px 0' }}>
          <span style={{ fontSize: '22px', fontWeight: '800', color: muted }}>¥</span>
          <input type="number" inputMode="numeric" data-size="big" aria-label={`${title}の金額`} value={input} onChange={event => setInput(event.target.value)} autoFocus placeholder="0"
            onKeyDown={event => { if (event.key === 'Enter') save() }}
            style={{ flex: 1, minWidth: 0, fontSize: '28px', fontWeight: '800', padding: '8px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, outline: 'none', textAlign: 'right' }} />
        </div>
        {(chips.length > 0 || allowClear) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
            {chips.map(chip => (
              <button key={chip.label} className="compact" style={chipStyle}
                onClick={() => setInput(value => String(chip.add ? (parseInt(value) || 0) + chip.add : chip.value))}>{chip.label}</button>
            ))}
            {allowClear && <button className="compact" onClick={() => setInput('0')} style={{ ...chipStyle, color: danger }}>なしにする</button>}
          </div>
        )}
        {onAuto && (
          <button onClick={useAuto} disabled={autoSaving} style={{ width: '100%', padding: '11px', marginBottom: '8px', border: `1px solid ${accent}`, borderRadius: '12px', background: 'none', color: accent, fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
            {autoSaving ? '…' : '自動にする（今の口座残高を使う）'}
          </button>
        )}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '13px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, fontSize: '15px', cursor: 'pointer' }}>やめる</button>
          <button onClick={save} disabled={saving} style={{ flex: 2, padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>{saving ? '保存中...' : '保存する'}</button>
        </div>
      </div>
    </div>
  )
}
