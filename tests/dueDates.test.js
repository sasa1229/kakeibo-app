import test from 'node:test'
import assert from 'node:assert/strict'
import { daysUntilNearest, isDueToday, nextDate, normalizeExtraPaydays, periodProgress } from '../src/lib/dueDates.js'

const d = (y, m, day) => new Date(y, m - 1, day)

test('次の日付：今日なら今日、過ぎていれば翌月', () => {
  assert.deepEqual(nextDate(15, d(2026, 11, 15)), d(2026, 11, 15))
  assert.deepEqual(nextDate(15, d(2026, 11, 16)), d(2026, 12, 15))
})

test('月にない日は末日として扱う', () => {
  assert.deepEqual(nextDate(31, d(2026, 11, 8)), d(2026, 11, 30))
  assert.deepEqual(nextDate(31, d(2027, 2, 1)), d(2027, 2, 28))
  assert.equal(isDueToday(31, d(2027, 2, 28)), true)
  assert.equal(isDueToday(31, d(2027, 2, 27)), false)
})

test('複数の日のうち、一番近い日までの日数', () => {
  assert.equal(daysUntilNearest([25, 10], d(2026, 11, 8)), 2)
  assert.equal(daysUntilNearest([25, 10], d(2026, 11, 11)), 14)
  assert.equal(daysUntilNearest([10], d(2026, 11, 10)), 0)
  assert.equal(daysUntilNearest([25], d(2026, 12, 26)), 30)
})

test('日がなければ null', () => {
  assert.equal(daysUntilNearest([], d(2026, 11, 8)), null)
  assert.equal(daysUntilNearest([null, 0, 99], d(2026, 11, 8)), null)
})

test('未設定の日は支払い日にならない', () => {
  assert.equal(isDueToday(null, d(2026, 11, 8)), false)
})

test('進み具合は、直前の日と次の日の間で計算する', () => {
  assert.equal(periodProgress([10, 20], d(2026, 11, 15)), 50)
  assert.equal(periodProgress([10, 20], d(2026, 11, 10)), 0)
  assert.equal(periodProgress([15], d(2026, 11, 15)), 0)
  assert.equal(periodProgress([], d(2026, 11, 15)), 0)
})

test('追加の給料日は、正しい日だけ残して整える', () => {
  assert.deepEqual(normalizeExtraPaydays([{ name: ' バイト ', day: '25' }, { name: 'x', day: 0 }, { name: 'y', day: '' }]), [{ name: 'バイト', day: 25 }])
  assert.deepEqual(normalizeExtraPaydays(null), [])
})
