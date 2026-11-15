export const PALETTE = {
  rose:   { a: '#c47880', al: '#fdf0f2' },
  sky:    { a: '#5a7898', al: '#eef4fa' },
  green:  { a: '#5a8a78', al: '#eef6f2' },
  yellow: { a: '#a89a30', al: '#faf8e8' },
  orchid: { a: '#8878a8', al: '#f4f0f8' },
  blue:   { a: '#6888a8', al: '#eef4fa' },
  violet: { a: '#987878', al: '#f8f0f0' },
}

export function getTheme(darkMode, accentColor = 'rose') {
  const P = PALETTE[accentColor] || PALETTE.rose
  return {
    dm: darkMode,
    accent: P.a,
    accentLight: darkMode ? P.a + '20' : P.al,
    bg: darkMode ? '#0d0f14' : '#faf8f5',
    surface: darkMode ? '#141720' : '#ffffff',
    ink: darkMode ? '#e8eaf0' : '#1c1816',
    muted: darkMode ? '#8892a4' : '#9a918a',
    border: darkMode ? '#252a3a' : '#e8e2da',
    inputBg: darkMode ? '#1c2030' : '#faf8f5',
  }
}

// 読みやすさの改善を適用した画面で使う文字色（背景との差 4.5 以上）
const READABLE_ACCENT = {
  rose: '#a8545e', sky: '#4f6d8c', green: '#44705f', yellow: '#756a18',
  orchid: '#6f5f92', blue: '#4f6d8c', violet: '#7f6060',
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
