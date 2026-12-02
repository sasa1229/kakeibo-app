// Edge Function の運用ログ。1回の実行ごとに、結果をまとめた JSON を1行だけ出す。
// Supabase の Logs Explorer で `run_summary` を検索すれば、失敗率や Web Push の送信数を集計できる
// （集計用の SQL は docs/OPERATIONS_LOGS.md）。利用者の ID やメールアドレスは入れない。

export function createRunLog(fn, kind, now = () => Date.now()) {
  const startedAt = now()
  const counts = {}
  return {
    count(key, amount = 1) {
      counts[key] = (counts[key] ?? 0) + amount
    },
    // 呼ばれ方（scheduled / test など）のように、あとから分かる項目を入れる
    set(key, value) {
      counts[key] = value
    },
    // ok: 成功したか / status: 返した HTTP ステータス / reason: 失敗の短い理由（英語の固定文言）
    finish({ ok, status, reason } = {}) {
      const entry = {
        log: 'run_summary',
        fn,
        kind,
        ok: Boolean(ok),
        status: status ?? (ok ? 200 : 500),
        ms: now() - startedAt,
        ...counts,
      }
      if (reason) entry.reason = reason
      const line = JSON.stringify(entry)
      if (entry.ok) console.log(line)
      else console.error(line)
      return entry
    },
  }
}
