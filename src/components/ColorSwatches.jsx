// 色の丸を並べて1つ選ぶ。選んだ色はぽんと大きくなって ✓ が出る（見た目は index.css の .swatch）
export default function ColorSwatches({ colors, value, onChange, size = 30 }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
      {colors.map(color => (
        <button key={color} type="button" className="swatch" aria-label={`色 ${color}`} aria-pressed={value === color}
          onClick={() => onChange(color)}
          style={{ width: `${size}px`, height: `${size}px`, minHeight: `${size}px`, borderRadius: '50%', background: color, border: 'none', padding: 0, cursor: 'pointer', flexShrink: 0 }} />
      ))}
    </div>
  )
}
