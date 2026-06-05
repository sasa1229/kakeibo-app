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
