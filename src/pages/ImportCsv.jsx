import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getTheme, mixColor } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  CSV_FORMAT_LABELS,
  decodeCsvBuffer,
  parseCsv,
  parseTransactionsCsv,
  splitDuplicates,
  summarizeRecords,
} from '../lib/csvImport'
import { findMatchingRule } from '../lib/categorizationRules'
import ActionNotice from '../components/ActionNotice'

const NEW_CATEGORY = '__new__'
const MAX_FILE_BYTES = 5 * 1024 * 1024
const INSERT_CHUNK = 200
const PAGE_SIZE = 1000

const TYPE_LABEL = { income: '収入', expense: '支出' }

async function fetchExistingTransactions(userId, from, to) {
  const rows = []
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase.from('transactions')
      .select('date, type, amount, category, memo')
      .eq('user_id', userId).in('type', ['income', 'expense'])
      .gte('date', from).lte('date', to)
      .order('date').order('id')
      .range(start, start + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE_SIZE) return rows
  }
}

export default function ImportCsv({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()
  const { dm, accent, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const fileInputRef = useRef(null)

  const [step, setStep] = useState('pick')
  const [parsed, setParsed] = useState(null)
  const [fileName, setFileName] = useState('')
  const [categories, setCategories] = useState([])
  const [existing, setExisting] = useState([])
  const [mapping, setMapping] = useState({})
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [rules, setRules] = useState([])
  const [useRules, setUseRules] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [notice, setNotice] = useState(null)

  const summary = useMemo(() => (parsed ? summarizeRecords(parsed.records) : null), [parsed])

  const mappedRecords = useMemo(() => (parsed
    ? parsed.records.map(record => {
      const target = mapping[`${record.type}:${record.category}`]
      const mapped = target && target !== NEW_CATEGORY ? { ...record, category: target } : record
      if (!useRules) return mapped
      // 自動分類ルールは、CSVのカテゴリより優先する（存在するカテゴリのときだけ）
      const rule = findMatchingRule(rules, record.memo, record.type)
      const exists = rule && categories.some(category => category.type === record.type && category.name === rule.category)
      return exists && rule.category !== mapped.category ? { ...mapped, category: rule.category, byRule: true } : mapped
    })
    : []), [parsed, mapping, useRules, rules, categories])

  const ruleChangedCount = useMemo(() => mappedRecords.filter(record => record.byRule).length, [mappedRecords])

  const { fresh, duplicates } = useMemo(
    () => (skipDuplicates ? splitDuplicates(mappedRecords, existing) : { fresh: mappedRecords, duplicates: [] }),
    [mappedRecords, existing, skipDuplicates],
  )

  const skippedByReason = useMemo(() => {
    const counts = {}
    for (const item of parsed?.skipped || []) counts[item.reason] = (counts[item.reason] || 0) + 1
    return Object.entries(counts)
  }, [parsed])

  function showError(title, error, fallback) {
    setNotice({ type: 'error', title, message: getUserErrorMessage(error, fallback) })
  }

  async function handleFile(file) {
    if (!file) return
    if (file.size > MAX_FILE_BYTES) {
      setNotice({ type: 'error', title: '取り込めません', message: 'ファイルが大きすぎます（5MBまで）。期間を分けて書き出してください。' })
      return
    }
    setBusy(true)
    try {
      const text = decodeCsvBuffer(await file.arrayBuffer())
      const next = parseTransactionsCsv(parseCsv(text))
      if (!next.format) {
        setNotice({ type: 'error', title: '形式を判定できません', message: 'マネーフォワードME・Zaim・このアプリのCSVに対応しています。日付と金額の列があるCSVか確認してください。' })
        return
      }
      if (next.records.length === 0) {
        setNotice({ type: 'error', title: '取り込める明細がありません', message: '収入・支出として読み取れる行がありませんでした。' })
        return
      }

      const { data: categoryData, error: categoryError } = await supabase.from('categories')
        .select('name, type').eq('user_id', session.user.id)
      if (categoryError) throw categoryError

      const { data: ruleData } = await supabase.from('categorization_rules').select('*').eq('user_id', session.user.id)
      setRules(ruleData || [])
      const nextSummary = summarizeRecords(next.records)
      const existingRows = await fetchExistingTransactions(session.user.id, nextSummary.from, nextSummary.to)

      const defaults = {}
      for (const entry of nextSummary.categories) {
        const same = (categoryData || []).some(category => category.type === entry.type && category.name === entry.name)
        defaults[`${entry.type}:${entry.name}`] = same ? entry.name : NEW_CATEGORY
      }
      setCategories(categoryData || [])
      setExisting(existingRows)
      setMapping(defaults)
      setParsed(next)
      setFileName(file.name)
      setStep('preview')
    } catch (error) {
      showError('ファイルを読み込めませんでした', error, 'ファイルの読み込みに失敗しました')
    } finally {
      setBusy(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function runImport() {
    if (!isOnline) {
      setNotice({ type: 'error', title: '取り込めません', message: '通信できる状態でお試しください。' })
      return
    }
    setBusy(true)
    try {
      // 新規カテゴリを先に作る（実際に取り込む明細で使うもののうち、まだ無いものだけ）
      const created = new Map()
      for (const record of fresh) {
        const key = `${record.type}:${record.category}`
        const exists = categories.some(category => category.type === record.type && category.name === record.category)
        if (exists || created.has(key)) continue
        created.set(key, {
          user_id: session.user.id, name: record.category, type: record.type,
          sort_order: categories.filter(category => category.type === record.type).length + created.size + 1,
        })
      }
      if (created.size > 0) {
        const { error } = await supabase.from('categories').insert([...created.values()])
        if (error) throw error
      }

      const rows = fresh.map(record => ({
        user_id: session.user.id,
        type: record.type,
        amount: record.amount,
        category: record.category,
        memo: record.memo || null,
        date: record.date,
      }))
      let inserted = 0
      for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
        const { error } = await supabase.from('transactions').insert(rows.slice(start, start + INSERT_CHUNK))
        if (error) {
          const detail = inserted > 0 ? `${inserted}件までは取り込み済みです。もう一度取り込むと、重複を除いて続きから登録されます。` : ''
          throw new Error(`${getUserErrorMessage(error, '取り込みに失敗しました')}${detail ? ` ${detail}` : ''}`)
        }
        inserted += Math.min(INSERT_CHUNK, rows.length - start)
      }
      setResult({ inserted, categories: created.size, duplicates: duplicates.length })
      setStep('done')
    } catch (error) {
      setNotice({ type: 'error', title: '取り込みを完了できませんでした', message: error.message || getUserErrorMessage(error, '取り込みに失敗しました') })
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setStep('pick'); setParsed(null); setResult(null); setFileName(''); setMapping({}); setExisting([])
  }

  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px' }
  const primaryButton = { width: '100%', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }
  const dangerText = dm ? '#f87171' : '#b42318'

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '90px' }}>
      <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px' }}>
        <div style={{ maxWidth: '700px', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button onClick={() => navigate('/profile')} style={{ border: 'none', background: 'transparent', color: mixColor(accent, ink, 0.35), cursor: 'pointer', fontSize: '15px' }}>← 設定</button>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>CSVインポート</div>
        </div>
      </div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        {step === 'pick' && (
          <>
            <div style={cardStyle}>
              <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '8px' }}>対応している形式</div>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px', color: muted, lineHeight: 1.9 }}>
                <li><b style={{ color: ink }}>マネーフォワードME</b>：家計簿画面の「ダウンロード」から書き出したCSV</li>
                <li><b style={{ color: ink }}>Zaim</b>：データのエクスポートで書き出したCSV</li>
                <li><b style={{ color: ink }}>このアプリ</b>や、日付・金額の列があるCSV</li>
              </ul>
              <div style={{ fontSize: '13px', color: muted, lineHeight: 1.8, marginTop: '10px' }}>
                取り込むのは収入と支出の明細だけです。振替・クレカ引き落とし・計算対象外の行は除きます。
                <b style={{ color: ink }}>資産の残高は変わりません</b>（過去の記録として明細だけ追加します）。
              </div>
            </div>
            <input ref={fileInputRef} type="file" accept=".csv,text/csv" hidden onChange={e => handleFile(e.target.files?.[0])} />
            <button onClick={() => fileInputRef.current?.click()} disabled={busy} style={{ ...primaryButton, opacity: busy ? 0.6 : 1 }}>
              {busy ? '読み込み中...' : 'CSVファイルを選ぶ'}
            </button>
          </>
        )}

        {step === 'preview' && parsed && summary && (
          <>
            <div style={cardStyle}>
              <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>{fileName}</div>
              <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '10px' }}>{CSV_FORMAT_LABELS[parsed.format]}として読み込みました</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13px' }}>
                <div style={{ background: bg, borderRadius: '8px', padding: '8px 10px' }}><div style={{ color: muted }}>期間</div><div style={{ fontWeight: '700', marginTop: '2px' }}>{summary.from} 〜 {summary.to}</div></div>
                <div style={{ background: bg, borderRadius: '8px', padding: '8px 10px' }}><div style={{ color: muted }}>読み取れた明細</div><div style={{ fontWeight: '700', marginTop: '2px' }}>{parsed.records.length}件</div></div>
                <div style={{ background: bg, borderRadius: '8px', padding: '8px 10px' }}><div style={{ color: muted }}>収入の合計</div><div style={{ fontWeight: '700', marginTop: '2px' }}>¥{summary.incomeTotal.toLocaleString()}</div></div>
                <div style={{ background: bg, borderRadius: '8px', padding: '8px 10px' }}><div style={{ color: muted }}>支出の合計</div><div style={{ fontWeight: '700', marginTop: '2px' }}>¥{summary.expenseTotal.toLocaleString()}</div></div>
              </div>
              {skippedByReason.length > 0 && (
                <div style={{ fontSize: '12px', color: muted, marginTop: '10px', lineHeight: 1.7 }}>
                  取り込まない行：{skippedByReason.map(([reason, count]) => `${reason} ${count}件`).join('、')}
                </div>
              )}
            </div>

            <div style={cardStyle}>
              <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '4px' }}>カテゴリの対応</div>
              <div style={{ fontSize: '12px', color: muted, marginBottom: '10px', lineHeight: 1.6 }}>
                CSVのカテゴリを、このアプリのどのカテゴリにするか選びます。同じ名前があれば自動で選ばれます。
              </div>
              {summary.categories.map(entry => {
                const key = `${entry.type}:${entry.name}`
                const options = categories.filter(category => category.type === entry.type)
                const sameNameExists = options.some(category => category.name === entry.name)
                return (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 0', borderTop: `1px solid ${border}` }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.name}</div>
                      <div style={{ fontSize: '12px', color: muted }}>{TYPE_LABEL[entry.type]} · {entry.count}件</div>
                    </div>
                    <select value={mapping[key] || NEW_CATEGORY} onChange={e => setMapping(current => ({ ...current, [key]: e.target.value }))}
                      style={{ maxWidth: '52%', padding: '8px', border: `1px solid ${border}`, borderRadius: '8px', background: inputBg, color: ink, fontSize: '13px' }}>
                      {!sameNameExists && <option value={NEW_CATEGORY}>＋ 「{entry.name}」を新規作成</option>}
                      {options.map(category => <option key={category.name} value={category.name}>{category.name}</option>)}
                    </select>
                  </div>
                )
              })}
            </div>

            <label style={{ ...cardStyle, display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
              <input type="checkbox" checked={skipDuplicates} onChange={e => setSkipDuplicates(e.target.checked)} style={{ marginTop: '3px' }} />
              <div>
                <div style={{ fontSize: '13px', fontWeight: '700' }}>登録済みと同じ明細は取り込まない</div>
                <div style={{ fontSize: '12px', color: muted, marginTop: '2px', lineHeight: 1.6 }}>
                  日付・種別・金額・カテゴリ・メモがすべて同じ明細を重複とみなします（{duplicates.length}件）。
                </div>
              </div>
            </label>

            {rules.length > 0 && (
              <label style={{ ...cardStyle, display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                <input type="checkbox" checked={useRules} onChange={e => setUseRules(e.target.checked)} style={{ marginTop: '3px' }} />
                <div>
                  <div style={{ fontSize: '13px', fontWeight: '700' }}>自動分類ルールを適用する</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '2px', lineHeight: 1.6 }}>
                    メモがルールに合う明細は、CSVのカテゴリではなくルールのカテゴリにします{useRules ? `（${ruleChangedCount}件が変わります）` : ''}。
                  </div>
                </div>
              </label>
            )}

            {!isOnline && <div style={{ fontSize: '13px', color: dangerText, marginBottom: '10px' }}>オフラインのため取り込めません。</div>}
            <button onClick={runImport} disabled={busy || fresh.length === 0 || !isOnline} style={{ ...primaryButton, opacity: busy || fresh.length === 0 || !isOnline ? 0.5 : 1 }}>
              {busy ? '取り込み中...' : fresh.length === 0 ? '取り込む明細がありません' : `${fresh.length}件を取り込む`}
            </button>
            <button onClick={reset} disabled={busy} style={{ width: '100%', marginTop: '8px', padding: '12px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '12px', color: muted, fontSize: '13px', cursor: 'pointer' }}>
              別のファイルを選ぶ
            </button>
          </>
        )}

        {step === 'done' && result && (
          <div style={{ ...cardStyle, textAlign: 'center', padding: '28px 16px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '8px' }}>{result.inserted}件を取り込みました</div>
            <div style={{ fontSize: '13px', color: muted, lineHeight: 1.8, marginBottom: '18px' }}>
              {result.categories > 0 && <>新しいカテゴリを{result.categories}件作成しました。<br /></>}
              {result.duplicates > 0 && <>重複していた{result.duplicates}件は取り込んでいません。<br /></>}
              資産の残高は変わっていません。
            </div>
            <button onClick={() => navigate('/list')} style={primaryButton}>明細を見る</button>
            <button onClick={reset} style={{ width: '100%', marginTop: '8px', padding: '12px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '12px', color: muted, fontSize: '13px', cursor: 'pointer' }}>続けて取り込む</button>
          </div>
        )}
      </div>
    </div>
  )
}
