// 「① → ② → ③」の進み具合。進むと線の色がすっと伸びる
export default function StepBar({ steps, current, accent, border, muted, ink }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '14px' }}>
      {steps.map((label, index) => {
        const done = index < current
        const active = index === current
        return (
          <div key={label} style={{ display: 'contents' }}>
            {index > 0 && (
              <div style={{ flex: 1, height: '3px', borderRadius: '2px', background: border, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: index <= current ? '100%' : '0%', background: accent, transition: 'width 0.45s ease' }} />
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
              <span style={{
                width: '22px', height: '22px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '12px', fontWeight: '700', transition: 'background 0.3s, color 0.3s, transform 0.3s',
                background: done || active ? accent : 'transparent', color: done || active ? '#fff' : muted,
                border: `1.5px solid ${done || active ? accent : border}`, transform: active ? 'scale(1.1)' : 'none',
              }}>{done ? '✓' : index + 1}</span>
              <span style={{ fontSize: '13px', fontWeight: active ? '700' : '400', color: active ? ink : muted }}>{label}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
