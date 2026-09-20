import { readFileSync, writeFileSync } from 'node:fs'
const path = new URL('../src/pages/ImportCsv.jsx', import.meta.url)
let text = readFileSync(path, 'utf8')
const eol = text.includes('\r\n') ? '\r\n' : '\n'
text = text.replace(/\r\n/g, '\n')
function rep(from, to) { if (!text.includes(from)) throw new Error('not found: ' + from.slice(0, 80)); text = text.replace(from, () => to) }
rep("      return exists ? { ...mapped, category: rule.category } : mapped\n", "      return exists && rule.category !== mapped.category ? { ...mapped, category: rule.category, byRule: true } : mapped\n")
rep(`  const ruleChangedCount = useMemo(
    () => (useRules ? mappedRecords.filter((record, index) => record.category !== parsed.records[index].category
      && mapping[\`\${parsed.records[index].type}:\${parsed.records[index].category}\`] === undefined).length : 0),
    [useRules, mappedRecords, parsed, mapping],
  )
`, `  const ruleChangedCount = useMemo(() => mappedRecords.filter(record => record.byRule).length, [mappedRecords])
`)
writeFileSync(path, text.replace(/\n/g, eol))
console.log('ok')
