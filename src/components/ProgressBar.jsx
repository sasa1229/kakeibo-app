export default function ProgressBar({ pct, color, bg: bgColor }) {
  return (
    <div style={{ height: '6px', background: bgColor, borderRadius: '3px', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${Math.min(100, Math.max(0, pct))}%`, background: color, borderRadius: '3px', transition: 'width 0.5s ease' }} />
    </div>
  )
}
