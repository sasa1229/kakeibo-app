import { readFileSync, writeFileSync } from 'node:fs'
function edit(rel, fn) {
  const path = new URL(`../${rel}`, import.meta.url)
  let text = readFileSync(path, 'utf8')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  text = fn(text.replace(/\r\n/g, '\n'))
  writeFileSync(path, text.replace(/\n/g, eol))
}
function rep(text, from, to, all = false) {
  if (!text.includes(from)) throw new Error('not found: ' + from.slice(0, 80))
  return all ? text.split(from).join(to) : text.replace(from, () => to)
}

edit('src/App.jsx', t => {
  t = rep(t, "const ImportCsv = lazy(() => import('./pages/ImportCsv'))", "const ImportCsv = lazy(() => import('./pages/ImportCsv'))\nconst Rules = lazy(() => import('./pages/Rules'))")
  t = rep(t, '<Route path="/import" element={<ImportCsv {...commonProps} />} />', '<Route path="/import" element={<ImportCsv {...commonProps} />} />\n              <Route path="/rules" element={<Rules {...commonProps} />} />')
  return t
})

edit('src/pages/Profile.jsx', t => rep(t,
`              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderTop: \`1px solid \${border}\` }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>CSVインポート</div>`,
`              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderTop: \`1px solid \${border}\` }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>自動分類ルール</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>メモの言葉から、カテゴリを自動で決める</div>
                </div>
                <button onClick={() => navigate('/rules')} style={{ background: accent, border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '12px', cursor: 'pointer', color: '#fff' }}>設定する</button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderTop: \`1px solid \${border}\` }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>CSVインポート</div>`))

edit('src/pages/Add.jsx', t => {
  t = rep(t, "import { offlineWriteError } from '../lib/offlinePolicy'\n",
    "import { offlineWriteError } from '../lib/offlinePolicy'\nimport { supabase as rawSupabase } from '../lib/supabase'\nimport { findMatchingRule } from '../lib/categorizationRules'\n")
  t = rep(t, "  const [notice, setNotice] = useState(null)\n  const [dialog, setDialog] = useState(null)\n",
    "  const [notice, setNotice] = useState(null)\n  const [dialog, setDialog] = useState(null)\n  const [rules, setRules] = useState([])\n  const [appliedRule, setAppliedRule] = useState(null)\n  // カテゴリを自分で選んだあとは、メモからの自動選択で上書きしない\n  const categoryLockedRef = useRef(false)\n")
  t = rep(t, "  useEffect(() => { fetchCategories(); fetchAssets(); fetchGoals() }, [])\n",
    "  useEffect(() => { fetchCategories(); fetchAssets(); fetchGoals(); fetchRules() }, [])\n")
  t = rep(t, "  function getCats(t) {\n",
`  async function fetchRules() {
    const { data } = await rawSupabase.from('categorization_rules').select('*').eq('user_id', session.user.id).order('sort_order')
    if (data) setRules(data)
  }

  // メモに合うルールがあれば、カテゴリを自動で選ぶ（貯金・ポイント利用は対象外）
  function ruleTargetType() {
    if (tab === 'normal') return type === 'income' || type === 'expense' ? type : null
    if (tab === 'deferred') return isPointDiscount ? null : 'expense'
    return null
  }

  function applyRuleFor(memoText, { force = false } = {}) {
    const ruleType = ruleTargetType()
    if (!ruleType || (categoryLockedRef.current && !force)) return null
    const rule = findMatchingRule(rules, memoText, ruleType)
    if (!rule || !categories.some(c => c.type === ruleType && c.name === rule.category)) {
      setAppliedRule(null)
      return null
    }
    setCategory(rule.category)
    setAppliedRule(rule)
    return rule
  }

  function handleMemoChange(value) {
    setMemo(value)
    applyRuleFor(value)
  }

  function chooseCategory(name) {
    categoryLockedRef.current = true
    setAppliedRule(null)
    setCategory(name)
  }

  function getCats(t) {
`)
  // カテゴリボタン
  t = rep(t, "<button key={c.id} onClick={() => setCategory(c.name)} style={{\n          padding: '11px 14px'", "<button key={c.id} onClick={() => chooseCategory(c.name)} style={{\n          padding: '11px 14px'")
  // メモ入力（収支タブ・クレカタブ）
  t = rep(t, "<input type=\"text\" value={memo} onChange={e => setMemo(e.target.value)}\n                placeholder={type === 'saving'",
    "<input type=\"text\" value={memo} onChange={e => handleMemoChange(e.target.value)}\n                placeholder={type === 'saving'")
  t = rep(t, "<input type=\"text\" value={memo} onChange={e => setMemo(e.target.value)}\n                placeholder={isPointDiscount",
    "<input type=\"text\" value={memo} onChange={e => handleMemoChange(e.target.value)}\n                placeholder={isPointDiscount")
  // 適用中の表示（メモ入力の直後）
  const chip = `              {appliedRule && (
                <div style={{ marginTop: '6px', fontSize: '12px', color: accent }}>
                  ルール「{appliedRule.keyword}」で「{appliedRule.category}」を選びました
                  <button onClick={() => navigate('/rules')} style={{ marginLeft: '8px', border: 'none', background: 'none', color: muted, fontSize: '12px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>ルール設定</button>
                </div>
              )}
`
  t = rep(t, "placeholder={type === 'saving' ? '例：今月の先取り貯金' : '例：ランチ、ユニクロ...'} style={inputStyle} />\n", "placeholder={type === 'saving' ? '例：今月の先取り貯金' : '例：ランチ、ユニクロ...'} style={inputStyle} />\n" + chip)
  t = rep(t, "placeholder={isPointDiscount ? '例：誕生日ポイント利用' : '例：ユニクロ、SHEIN注文...'} style={inputStyle} />\n", "placeholder={isPointDiscount ? '例：誕生日ポイント利用' : '例：ユニクロ、SHEIN注文...'} style={inputStyle} />\n" + chip)
  // レシート読み取り：ルールがあればAIのカテゴリより優先
  t = rep(t, "        if (parsed.memo) setMemo(parsed.memo)\n        if (parsed.category) setCategory(parsed.category)\n",
    "        if (parsed.memo) setMemo(parsed.memo)\n        if (parsed.category) setCategory(parsed.category)\n        // 自動分類ルールに合う店名なら、AIの推測よりルールを優先する\n        if (parsed.memo) applyRuleFor(parsed.memo, { force: true })\n")
  return t
})
console.log('ok')
