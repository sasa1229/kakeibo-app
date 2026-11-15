import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getReadableColors, getTheme, mixColor } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { RULE_TYPES, isDuplicateRule, planBulkApply, sortRules, suggestRules } from '../lib/categorizationRules'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import SortableList from '../components/SortableList'

const PAGE_SIZE = 1000
const UPDATE_CHUNK = 100

async function fetchAllTransactions(userId) {
  const rows = []
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase.from('transactions')
      .select('id, type, amount, category, memo')
      .eq('user_id', userId).not('memo', 'is', null)
      .order('id').range(start, start + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE_SIZE) return rows
  }
}

export default function Rules({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const userId = session.user.id

  const [rules, setRules] = useState([])
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ keyword: '', type: 'expense', category: '' })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)

  useEffect(() => { load() }, [])

  async function load() {
    try {
      const [{ data: ruleData, error: ruleError }, { data: categoryData, error: categoryError }, txData] = await Promise.all([
        supabase.from('categorization_rules').select('*').eq('user_id', userId).order('sort_order').order('created_at'),
        supabase.from('categories').select('name, type, color').eq('user_id', userId).in('type', ['expense', 'income']).order('sort_order').order('created_at'),
        fetchAllTransactions(userId),
      ])
      if (ruleError) throw ruleError
      if (categoryError) throw categoryError
      setRules(ruleData || [])
      setCategories(categoryData || [])
      setTransactions(txData)
    } catch (error) {
      setNotice({ type: 'error', title: '読み込めませんでした', message: getUserErrorMessage(error, 'ルールの読み込みに失敗しました') })
    } finally {
      setLoading(false)
    }
  }

  const formCategories = categories.filter(category => category.type === form.type)
  const suggestions = useMemo(() => suggestRules(transactions, rules, categories), [transactions, rules, categories])
  const plan = useMemo(() => planBulkApply(transactions, rules, categories), [transactions, rules, categories])
  const categoryColor = (type, name) => categories.find(category => category.type === type && category.name === name)?.color

  function showError(title, error, fallback) {
    setNotice({ type: 'error', title, message: getUserErrorMessage(error, fallback) })
  }

  async function insertRule(rule) {
    if (!isOnline) return setNotice({ type: 'error', title: '保存できません', message: '通信できる状態でお試しください。' })
    const keyword = rule.keyword.trim()
    if (!keyword) return setNotice({ type: 'error', title: '入力を確認してください', message: 'キーワードを入力してください。' })
    if (!rule.category) return setNotice({ type: 'error', title: '入力を確認してください', message: 'カテゴリを選んでください。' })
    if (isDuplicateRule(rules, keyword, rule.type)) {
      return setNotice({ type: 'error', title: '入力を確認してください', message: '同じキーワードのルールがすでにあります。' })
    }
    setBusy(true)
    const sortOrder = rules.reduce((max, item) => Math.max(max, item.sort_order ?? 0), 0) + 1
    const { error } = await supabase.from('categorization_rules')
      .insert({ user_id: userId, keyword, type: rule.type, category: rule.category, sort_order: sortOrder })
    setBusy(false)
    if (error) return showError('保存できませんでした', error, 'ルールの保存に失敗しました')
    await load()
    return true
  }

  async function addFromForm() {
    if (await insertRule(form)) setForm(current => ({ ...current, keyword: '' }))
  }

  async function removeRule(rule) {
    const { error } = await supabase.from('categorization_rules').delete().eq('id', rule.id).eq('user_id', userId)
    if (error) return showError('削除できませんでした', error, 'ルールの削除に失敗しました')
    load()
  }

  // 長押しドラッグで並べ替えたら、すぐ保存する（上のルールほど優先）
  async function reorderRules(ordered) {
    setRules(ordered.map((item, position) => ({ ...item, sort_order: position + 1 })))
    // 並べ替え後の位置を sort_order に振り直す（変わったものだけ更新）
    const updates = ordered
      .map((item, position) => ({ item, position: position + 1 }))
      .filter(({ item, position }) => item.sort_order !== position)
    const results = await Promise.all(updates.map(({ item, position }) =>
      supabase.from('categorization_rules').update({ sort_order: position }).eq('id', item.id).eq('user_id', userId)))
    const failed = results.find(result => result.error)
    if (failed) showError('並べ替えできませんでした', failed.error, '並べ替えに失敗しました')
    load()
  }

  function confirmBulkApply() {
    if (!isOnline) return setNotice({ type: 'error', title: '実行できません', message: '通信できる状態でお試しください。' })
    const samples = plan.slice(0, 3).map(change => `「${change.memo}」 ${change.from} → ${change.to}`).join('\n')
    setDialog({
      title: `${plan.length}件の明細のカテゴリを変更しますか？`,
      message: `${samples}${plan.length > 3 ? '\nほか' : ''}\n\n金額や資産の残高は変わりません。`,
      confirmLabel: '変更する',
      onConfirm: runBulkApply,
    })
  }

  async function runBulkApply() {
    setBusy(true)
    try {
      // 変更先のカテゴリごとにまとめて更新する
      const byCategory = new Map()
      for (const change of plan) byCategory.set(change.to, [...(byCategory.get(change.to) || []), change.id])
      for (const [category, ids] of byCategory) {
        for (let start = 0; start < ids.length; start += UPDATE_CHUNK) {
          const { error } = await supabase.from('transactions')
            .update({ category }).eq('user_id', userId).in('id', ids.slice(start, start + UPDATE_CHUNK))
          if (error) throw error
        }
      }
      setNotice({ type: 'success', title: `${plan.length}件のカテゴリを変更しました` })
      await load()
    } catch (error) {
      showError('一部の明細を変更できませんでした', error, '一括適用に失敗しました。もう一度実行すると、残りだけが変更されます')
      load()
    } finally {
      setBusy(false)
    }
  }

  const inputStyle = { width: '100%', padding: '11px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, fontSize: '15px', boxSizing: 'border-box' }
  const cardStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px' }
  const smallButton = { border: `1px solid ${border}`, background: surface, color: ink, borderRadius: '8px', padding: '4px 9px', fontSize: '15px', cursor: 'pointer' }
  const ordered = sortRules(rules)

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '90px' }}>
      <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px' }}>
        <div style={{ maxWidth: '700px', margin: '0 auto', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button onClick={() => navigate('/profile')} style={{ border: 'none', background: 'transparent', color: mixColor(accent, ink, 0.35), cursor: 'pointer', fontSize: '15px' }}>← 設定</button>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>自動分類ルール</div>
        </div>
      </div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        {/* しくみ：メモに言葉を打つと、カテゴリが自動で選ばれる（文章ではなく動きで見せる） */}
        <div aria-hidden="true" style={{ ...cardStyle, padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 10px', borderRadius: '10px', background: bg, marginBottom: '6px' }}>
            <span style={{ fontSize: '13px', color: muted, width: '4.5em', flexShrink: 0 }}>メモ</span>
            <span style={{ fontSize: '15px', fontWeight: '700' }}><span className="demo-typing">セブン</span><span className="demo-caret" style={{ background: accent }} /></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 10px', borderRadius: '10px', background: bg }}>
            <span style={{ fontSize: '13px', color: muted, width: '4.5em', flexShrink: 0 }}>カテゴリ</span>
            <span className="demo-pick" style={{ fontSize: '13px', fontWeight: '700', color: '#fff', background: '#f59e0b', borderRadius: '999px', padding: '3px 12px' }}>食費 ✓</span>
          </div>
        </div>
        <div style={{ fontSize: '13px', color: muted, textAlign: 'center', margin: '-4px 0 14px' }}>メモの言葉でカテゴリを自動で選ぶ</div>

        <div style={cardStyle}>
          <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '10px' }}>ルールを追加</div>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
            {Object.entries(RULE_TYPES).map(([type, label]) => (
              <button key={type} onClick={() => setForm({ keyword: form.keyword, type, category: '' })}
                style={{ flex: 1, padding: '9px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${form.type === type ? accent : border}`, background: form.type === type ? accent : surface, color: form.type === type ? '#fff' : ink, fontWeight: form.type === type ? '700' : '400' }}>
                {label}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px', marginBottom: '10px' }}>
            <input value={form.keyword} onChange={e => setForm({ ...form, keyword: e.target.value })} maxLength={50}
              placeholder="メモに含む言葉（例：セブン）" style={inputStyle} />
            <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} style={inputStyle}>
              <option value="">カテゴリを選ぶ</option>
              {formCategories.map(category => <option key={category.name} value={category.name}>{category.name}</option>)}
            </select>
          </div>
          <button onClick={addFromForm} disabled={busy}
            style={{ width: '100%', padding: '11px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontWeight: '700', fontSize: '15px', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
            追加する
          </button>
        </div>

        {suggestions.length > 0 && (
          <div style={{ ...cardStyle, background: accentLight, borderColor: `${accent}44` }}>
            <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '6px' }}>おすすめ</div>
            {suggestions.map(suggestion => (
              <div key={`${suggestion.type}:${suggestion.keyword}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 0', borderTop: `1px solid ${border}` }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: '15px' }}>
                  <b>「{suggestion.keyword}」</b> → {suggestion.category}
                  <span style={{ color: muted, fontSize: '13px', marginLeft: '6px' }}>{suggestion.count}回</span>
                </div>
                <button onClick={() => insertRule(suggestion)} disabled={busy} style={{ ...smallButton, color: accent, borderColor: accent }}>追加</button>
              </div>
            ))}
          </div>
        )}

        <div style={{ fontSize: '15px', fontWeight: '700', margin: '18px 0 9px' }}>登録済み（上が優先・長押しで並べ替え）</div>
        {loading ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px' }}>読み込み中...</div>
        ) : ordered.length === 0 ? (
          <div style={{ ...cardStyle, textAlign: 'center', color: muted, fontSize: '15px', padding: '26px 14px' }}>まだルールがありません</div>
        ) : <SortableList items={ordered} onReorder={reorderRules} hintKey="sortHintRules" renderItem={rule => {
          const color = categoryColor(rule.type, rule.category)
          return (
            <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', marginBottom: '8px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '15px', fontWeight: '700', overflowWrap: 'anywhere' }}>「{rule.keyword}」を含む</div>
                <div style={{ fontSize: '15px', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ color: muted }}>{RULE_TYPES[rule.type]} →</span>
                  {color ? (
                    <span style={{ background: `${color}2e`, border: `1px solid ${color}`, color: ink, borderRadius: '999px', padding: '1px 9px' }}>{rule.category}</span>
                  ) : (
                    <span style={{ color: danger }}>{rule.category}（カテゴリが見つかりません）</span>
                  )}
                </div>
              </div>
              <button onClick={() => removeRule(rule)} aria-label="削除" style={{ ...smallButton, color: danger, borderColor: '#f5c4b3' }}>削除</button>
            </div>
          )
        }} />}

        {ordered.length > 0 && !loading && (
          <div style={{ ...cardStyle, marginTop: '18px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '10px' }}>過去の明細にも当てはめる</div>
            <button onClick={confirmBulkApply} disabled={busy || plan.length === 0}
              style={{ width: '100%', padding: '11px', border: `1px solid ${accent}`, borderRadius: '12px', background: 'transparent', color: accent, fontWeight: '700', fontSize: '15px', cursor: busy || plan.length === 0 ? 'default' : 'pointer', opacity: busy || plan.length === 0 ? 0.5 : 1 }}>
              {busy ? '変更中...' : plan.length === 0 ? '変わる明細はありません' : `${plan.length}件に当てはめる`}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
