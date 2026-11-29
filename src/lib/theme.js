export const PALETTE = {
  rose:   { a: '#cb6071', al: '#fdf0f2' },
  coral:  { a: '#d26029', al: '#fdf1ea' },
  yellow: { a: '#9d7f25', al: '#faf6e4' },
  green:  { a: '#518b70', al: '#eef7f1' },
  teal:   { a: '#428d90', al: '#eaf7f7' },
  sky:    { a: '#5a83b0', al: '#eef4fa' },
  indigo: { a: '#747bce', al: '#eff0fb' },
  orchid: { a: '#9675b6', al: '#f5f0fa' },
  plum:   { a: '#b46a99', al: '#faf0f6' },
  slate:  { a: '#798199', al: '#f2f3f6' },
}

// 見た目設定・初回案内で出すアクセントカラーの選択肢（なるべく似た色が並ばないように、それぞれ離れた色にしてある）
// ボタンの白文字が読める濃さ（白との差 3.8 以上）を保ったまま、できるだけ明るく・鮮やかにしてある
export const ACCENT_SWATCHES = [
  { key: 'rose',   color: '#cb6071', label: "Mary's Rose" },
  { key: 'coral',  color: '#d26029', label: 'Sunset Coral' },
  { key: 'yellow', color: '#9d7f25', label: 'Pastel Yellow' },
  { key: 'green',  color: '#518b70', label: 'Gossamer Green' },
  { key: 'teal',   color: '#428d90', label: 'Lagoon Teal' },
  { key: 'sky',    color: '#5a83b0', label: 'Endless Sky' },
  { key: 'indigo', color: '#747bce', label: 'Indigo Night' },
  { key: 'orchid', color: '#9675b6', label: 'Orchid Petal' },
  { key: 'plum',   color: '#b46a99', label: 'Plum Blossom' },
  { key: 'slate',  color: '#798199', label: 'Quiet Slate' },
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
  rose: '#c24559', sky: '#4c749f', green: '#487b63', yellow: '#886e20',
  orchid: '#845eaa', coral: '#b45223',
  teal: '#38787b', indigo: '#5d66c6', plum: '#a65488', slate: '#676f87',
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
