export default function EmptyState({ icon = '📭', title, subtitle, darkMode }) {
  const ink = darkMode ? '#e8eaf0' : '#1c1816'
  const muted = darkMode ? '#8892a4' : '#9a918a'
  return (
    <div style={{ textAlign: 'center', padding: '52px 20px', color: muted }}>
      <div style={{ fontSize: '52px', marginBottom: '14px', lineHeight: 1 }}>{icon}</div>
      {title && <div style={{ fontSize: '15px', color: ink, fontWeight: '600', marginBottom: '6px' }}>{title}</div>}
      {subtitle && <div style={{ fontSize: '13px', lineHeight: '1.7' }}>{subtitle}</div>}
    </div>
  )
}
