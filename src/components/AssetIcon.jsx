export default function AssetIcon({ type, size = 14, color = 'currentColor' }) {
  const p = { width: size, height: size, fill: 'none', stroke: color, strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
  switch (type) {
    case 'cash':
      return <svg {...p}><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><line x1="6" y1="12" x2="6.01" y2="12" strokeWidth="3"/><line x1="18" y1="12" x2="18.01" y2="12" strokeWidth="3"/></svg>
    case 'bank':
      return <svg {...p}><line x1="3" y1="21" x2="21" y2="21"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="5" y1="10" x2="5" y2="21"/><line x1="8" y1="10" x2="8" y2="21"/><line x1="11" y1="10" x2="11" y2="21"/><line x1="13" y1="10" x2="13" y2="21"/><line x1="16" y1="10" x2="16" y2="21"/><line x1="19" y1="10" x2="19" y2="21"/><polygon points="12,3 3,10 21,10"/></svg>
    case 'ewallet':
      return <svg {...p}><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18" strokeWidth="3"/></svg>
    case 'savings':
      return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><circle cx="16" cy="15" r="1" fill={color}/><line x1="6" y1="15" x2="10" y2="15"/></svg>
    case 'credit':
    case 'debit':
      return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="9" y2="15"/></svg>
    default:
      return <svg {...p}><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M16 6V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v1"/><circle cx="12" cy="13" r="2"/></svg>
  }
}
