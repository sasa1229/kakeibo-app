// 明細の見え方の切り替え（リスト／カレンダー）
export default function ViewSwitch({ value, onChange, colors }) {
  const { accent, surface, border, muted } = colors
  const items = [{ key: 'list', label: 'リスト' }, { key: 'calendar', label: 'カレンダー' }]
  return (
    <div role="tablist" style={{ display: 'inline-flex', padding: '3px', borderRadius: '999px', background: surface, border: `1px solid ${border}`, flexShrink: 0 }}>
      {items.map(item => {
        const active = item.key === value
        return (
          <button key={item.key} type="button" role="tab" aria-selected={active} className="compact"
            onClick={() => !active && onChange(item.key)}
            style={{
              border: 'none', borderRadius: '999px', padding: '6px 12px', cursor: active ? 'default' : 'pointer',
              fontSize: '13px', fontWeight: '700', background: active ? accent : 'transparent', color: active ? '#fff' : muted,
            }}>
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
