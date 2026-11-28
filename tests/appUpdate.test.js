import test from 'node:test'
import assert from 'node:assert/strict'
import { formatBuildTime, mainScriptName } from '../src/lib/appUpdate.js'

test('公開した日時を日本時間で出す', () => {
  assert.equal(formatBuildTime('2026-11-28T05:32:00Z'), '2026年11月28日 14:32')
  assert.equal(formatBuildTime(''), '')
  assert.equal(formatBuildTime('おかしな値'), '')
})

test('サイトのHTMLからメインのファイル名を取り出す', () => {
  assert.equal(mainScriptName('<script type="module" crossorigin src="/assets/index-AbC_12-x.js"></script>'), 'assets/index-AbC_12-x.js')
  assert.equal(mainScriptName('<html></html>'), '')
})
