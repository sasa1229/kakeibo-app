import { mixColor } from '../lib/theme'

// 入力画面をすっきりさせるための部品。
// 画面には「項目名と今の選択」を PickerRow で1行ずつ並べ、押した先の SubPage で選ぶ。

export function PickerRow({ label, value, placeholder = '選択してください', required = false, onClick, colors, style }) {
  const { surface, border, ink, muted, danger } = colors
  const empty = !value
  return (
    <button type="button" className="card-subtle" onClick={onClick} style={{
      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
      minHeight: '50px', padding: '10px 14px', marginBottom: '8px', boxSizing: 'border-box',
      background: surface, border: `1px solid ${border}`, borderRadius: '16px', cursor: 'pointer', textAlign: 'left',
      ...style,
    }}>
      <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{label}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
        <span style={{
          fontSize: '15px', fontWeight: empty ? '400' : '600',
          color: empty ? (required ? danger : muted) : ink,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>{empty ? placeholder : value}</span>
        <span aria-hidden="true" style={{ fontSize: '18px', lineHeight: 1, color: muted, flexShrink: 0 }}>›</span>
      </span>
    </button>
  )
}

// 戻るボタンの矢印アイコン（文字なし、アイコンだけ）
export function BackIcon({ color }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  )
}

// 画面の中で開くページの上の帯（戻るアイコンと画面名）。設定の中の画面でも同じ形を使う
export function SubPageHeader({ title, onBack, colors }) {
  const { accent, accentLight, border, ink } = colors
  return (
    <div style={{ position: 'sticky', top: 'env(safe-area-inset-top, 0px)', zIndex: 5, background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
      <button type="button" className="compact" aria-label="戻る" onClick={onBack} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px', marginTop: '2px', display: 'flex', flexShrink: 0 }}>
        <BackIcon color={mixColor(accent, ink, 0.35)} />
      </button>
      <div style={{ fontSize: '17px', fontWeight: '700', color: ink, minWidth: 0 }}>{title}</div>
    </div>
  )
}

export function SubPage({ title, onBack, colors, children }) {
  const { accent, accentLight, border, ink } = colors
  return (
    <div className="subpage-in">
      <div style={{ position: 'sticky', top: 'env(safe-area-inset-top, 0px)', zIndex: 5, background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button type="button" aria-label="戻る" onClick={onBack} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px', marginTop: '2px', display: 'flex', flexShrink: 0 }}>
          <BackIcon color={mixColor(accent, ink, 0.35)} />
        </button>
        <div style={{ fontSize: '17px', fontWeight: '700', color: ink, minWidth: 0 }}>{title}</div>
      </div>
      <div style={{ padding: '12px 16px', boxSizing: 'border-box' }}>{children}</div>
    </div>
  )
}

// options: [{ key, label, sub, icon, color }]
export function OptionList({ options, value, onSelect, emptyText, colors }) {
  const { accent, accentLight, surface, border, ink, muted } = colors
  if (options.length === 0) {
    return <div style={{ fontSize: '15px', color: muted, padding: '24px 12px', textAlign: 'center' }}>{emptyText}</div>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {options.map(option => {
        const selected = option.key === value
        return (
          <button type="button" key={option.key} onClick={() => onSelect(option.key)} style={{
            width: '100%', display: 'flex', alignItems: 'center', gap: '12px',
            minHeight: '52px', padding: '10px 14px', boxSizing: 'border-box', textAlign: 'left', cursor: 'pointer',
            background: selected ? accentLight : surface,
            border: `${selected ? 2 : 1}px solid ${selected ? accent : border}`, borderRadius: '12px',
          }}>
            {option.icon && <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '20px', flexShrink: 0 }}>{option.icon}</span>}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '15px', fontWeight: selected ? '700' : '500', color: ink, overflowWrap: 'anywhere' }}>{option.label}</span>
              {option.description && <span style={{ display: 'block', fontSize: '13px', color: muted, marginTop: '2px', lineHeight: 1.5 }}>{option.description}</span>}
            </span>
            {option.sub && <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{option.sub}</span>}
            {selected && <span aria-label="選択中" style={{ color: accent, fontWeight: '700', flexShrink: 0 }}>✓</span>}
          </button>
        )
      })}
    </div>
  )
}
