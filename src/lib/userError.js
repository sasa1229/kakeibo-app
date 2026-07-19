export function getUserErrorMessage(error, fallback = '処理に失敗しました') {
  const raw = String(error?.message || error || '').trim()
  const lower = raw.toLowerCase()

  if (!raw) return `${fallback}。もう一度お試しください。`
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('fetch')) {
    return '通信できませんでした。インターネット接続を確認して、もう一度お試しください。'
  }
  if (lower.includes('jwt') || lower.includes('session') || lower.includes('認証')) {
    return 'ログインの有効期限が切れた可能性があります。再読み込みして、もう一度お試しください。'
  }
  if (lower.includes('timeout') || lower.includes('timed out')) {
    return '処理に時間がかかっています。少し待ってから、もう一度お試しください。'
  }
  if (lower.includes('duplicate') || lower.includes('unique')) {
    return '同じ内容がすでに登録されています。入力内容を確認してください。'
  }
  if (lower.includes('permission') || lower.includes('policy') || lower.includes('row-level security')) {
    return 'この操作を行う権限がありません。ログイン状態を確認してください。'
  }
  if (/[\u3040-\u30ff\u3400-\u9fff]/.test(raw)) return raw
  return `${fallback}。入力内容と通信状態を確認して、もう一度お試しください。`
}
