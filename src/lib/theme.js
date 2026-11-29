export const PALETTE = {
  rose:   { a: '#d98a97', al: '#fdf0f2' },
  coral:  { a: '#e2916a', al: '#fdf1ea' },
  yellow: { a: '#d4b24a', al: '#faf6e4' },
  green:  { a: '#6fab8f', al: '#eef7f1' },
  teal:   { a: '#4fa8ac', al: '#eaf7f7' },
  sky:    { a: '#6f93ba', al: '#eef4fa' },
  indigo: { a: '#7f86d2', al: '#eff0fb' },
  orchid: { a: '#a88cc2', al: '#f5f0fa' },
  plum:   { a: '#b974a0', al: '#faf0f6' },
  slate:  { a: '#8d94a8', al: '#f2f3f6' },
}

// 見た目設定・初回案内で出すアクセントカラーの選択肢（なるべく似た色が並ばないように、それぞれ離れた色にしてある）
export const ACCENT_SWATCHES = [
  { key: 'rose',   color: '#d98a97', label: "Mary's Rose" },
  { key: 'coral',  color: '#e2916a', label: 'Sunset Coral' },
  { key: 'yellow', color: '#d4b24a', label: 'Pastel Yellow' },
  { key: 'green',  color: '#6fab8f', label: 'Gossamer Green' },
  { key: 'teal',   color: '#4fa8ac', label: 'Lagoon Teal' },
  { key: 'sky',    color: '#6f93ba', label: 'Endless Sky' },
  { key: 'indigo', color: '#7f86d2', label: 'Indigo Night' },
  { key: 'orchid', color: '#a88cc2', label: 'Orchid Petal' },
  { key: 'plum',   color: '#b974a0', label: 'Plum Blossom' },
  { key: 'slate',  color: '#8d94a8', label: 'Quiet Slate' },
]

export function getTheme(darkMode, accentColor = 'rose') {
  const P = PALETTE[accentColor] || PALETTE.rose
  return {
    dm: darkMode,
    accent: P.a,
    accentLight: darkMode ? P.a + '20' : P.al,
    bg: darkMode ? '#0d0f14' : '#faf8f5',
    surface: darkMode ? '#141720' : '#ffffff',
    ink: darkMode ? '#e8eaf0' : '#1c1816',
    muted: darkMode ? '#a8b0c0' : '#6b635c',
    border: darkMode ? '#252a3a' : '#e8e2da',
    inputBg: darkMode ? '#1c2030' : '#faf8f5',
  }
}

// 読みやすさの改善を適用した画面で使う文字色（背景との差 4.5 以上）
const READABLE_ACCENT = {
  rose: '#b35d6e', sky: '#4f6f91', green: '#4a7d64', yellow: '#937f1c',
  orchid: '#7d6098', coral: '#b86a40',
  teal: '#347e82', indigo: '#5a5fa0', plum: '#8c4d72', slate: '#636b80',
}

export function getReadableColors(darkMode, accentColor = 'rose') {
  const theme = getTheme(darkMode, accentColor)
  return {
    accent: darkMode ? theme.accent : (READABLE_ACCENT[accentColor] || theme.accent),
    muted: darkMode ? '#a8b0c0' : '#6b635c',
    danger: darkMode ? '#f87171' : '#b42318',
  }
}

// 2色を混ぜる（t=0でa、1でb）。「← 戻る」などの文字色を背景から少し離して読みやすくする
export function mixColor(a, b, t) {
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const [x, y] = [rgb(a), rgb(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
