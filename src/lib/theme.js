export const PALETTE = {
  rose:   { a: '#c47880', al: '#fdf0f2' },
  coral:  { a: '#c97a56', al: '#fdf1ea' },
  yellow: { a: '#a89a30', al: '#faf8e8' },
  green:  { a: '#5a8a78', al: '#eef6f2' },
  teal:   { a: '#3f8f95', al: '#eaf6f6' },
  sky:    { a: '#5a7898', al: '#eef4fa' },
  indigo: { a: '#6a6bc0', al: '#eef0fa' },
  orchid: { a: '#8878a8', al: '#f4f0f8' },
  plum:   { a: '#a0577c', al: '#faf0f5' },
  slate:  { a: '#707888', al: '#f1f2f4' },
}

// 見た目設定・初回案内で出すアクセントカラーの選択肢（なるべく似た色が並ばないように、それぞれ離れた色にしてある）
export const ACCENT_SWATCHES = [
  { key: 'rose',   color: '#c47880', label: "Mary's Rose" },
  { key: 'coral',  color: '#c97a56', label: 'Sunset Coral' },
  { key: 'yellow', color: '#a89a30', label: 'Pastel Yellow' },
  { key: 'green',  color: '#5a8a78', label: 'Gossamer Green' },
  { key: 'teal',   color: '#3f8f95', label: 'Lagoon Teal' },
  { key: 'sky',    color: '#5a7898', label: 'Endless Sky' },
  { key: 'indigo', color: '#6a6bc0', label: 'Indigo Night' },
  { key: 'orchid', color: '#8878a8', label: 'Orchid Petal' },
  { key: 'plum',   color: '#a0577c', label: 'Plum Blossom' },
  { key: 'slate',  color: '#707888', label: 'Quiet Slate' },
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
  rose: '#a8545e', sky: '#4f6d8c', green: '#44705f', yellow: '#756a18',
  orchid: '#6f5f92', coral: '#a35e3d',
  teal: '#2d6e73', indigo: '#4f4f96', plum: '#7e3f60', slate: '#555c68',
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
