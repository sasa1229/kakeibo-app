import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { format, addMonths, subMonths } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

export default function Home({ session }) {
  const navigate = useNavigate()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [loading, setLoading] = useState(true)

  const monthKey = format(currentDate, 'yyyy-MM')
  const nextMonthKey = format(addMonths(currentDate, 1), 'yyyy-MM')

  useEffect(() => {
    fetchData()
  }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const { data } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', session.user.id)
      .order('date', { ascending: false })
    if (data) {
      setTransactions(data.filter(t =>
        t.date?.startsWith(monthKey) ||
        (t.is_recurring && !t.date?.startsWith(monthKey))
      ).filter(t => t.date?.startsWith(monthKey)))
      setNextMonthCredits(data.filter(t =>
        (t.is_credit || t.type === 'deferred') &&
        t.billing_month === nextMonthKey &&
        !t.is_paid
      ))
    }
    setLoading(false)
  }

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = transactions.filter(t => t.type === 'expense' || t.type === 'credit' || t.type === 'deferred').reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const balance = income - expense - saving
  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0
  const nextTotal = nextMonthCredits.reduce((s, t) => s + t.amount, 0)

  const catMap = {}
  transactions.filter(t => t.type === 'expense' || t.type === 'credit' || t.type === 'deferred')
    .forEach(t => { catMap[t.category] = (catMap[t.category] || 0) + t.amount })
  const cats = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const maxCat = cats[0]?.[1] || 1

  function getAdvice() {
    if (income === 0) return { text: '収入を入力して今月の管理を始めよう！', color: '#9a918a', bg: '#f5f2ee' }
    if (balance < 0) return { text: '⚠️ 支出が収入を超えています。使いすぎに注意！', color: '#c8553d', bg: '#fdf5f3' }
    if (savingRate >= 30) return { text: `✅ 貯金率${savingRate}%！目標30%以上達成中。この調子！`, color: '#2d6a4f', bg: '#f2f9f5' }
    if (expense > income * 0.6) return { text: `💡 支出が多め。残り¥${balance.toLocaleString()}。使いすぎてない？`, color: '#b8860b', bg: '#fdf9ed' }
    return { text: `貯金率${savingRate}%。目標30%まであと¥${Math.max(0, income * 0.3 - saving).toLocaleString()}。`, color: '#1d4e8f', bg: '#f2f6fd' }
  }

  const advice = getAdvice()

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto' }}>

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px', paddingTop: 'max(20px, env(safe-area-inset-top))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>MY KAKEIBO</div>
            <div style={{ fontSize: '18px', fontWeight: '700' }}>
              {format(currentDate, 'yyyy年M月', { locale: ja })}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

        {/* 収支サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginTop: '16px' }}>
          {[
            { label: '収入', val: income, color: '#34d399' },
            { label: '支出', val: expense, color: '#f87171' },
            { label: '貯金', val: saving, color: '#60a5fa' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '6px', padding: '10px 12px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '4px' }}>{item.label}</div>
              <div style={{ fontSize: '15px', fontWeight: '700', color: item.color, ...MONO }}>
                ¥{item.val.toLocaleString()}
              </div>
            </div>
          ))}
        </div>

        {/* 残高・貯金バー */}
        <div style={{ marginTop: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', color: '#888' }}>手元残高</span>
            <span style={{ fontSize: '16px', fontWeight: '700', ...MONO, color: balance >= 0 ? '#34d399' : '#f87171' }}>
              ¥{balance.toLocaleString()}
            </span>
          </div>
          <div style={{ height: '4px', background: '#333', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, savingRate)}%`, background: '#34d399', borderRadius: '2px', transition: 'width 0.6s ease' }} />
          </div>
          <div style={{ fontSize: '10px', color: '#888', marginTop: '4px', textAlign: 'right', ...MONO }}>
            貯金率 {savingRate}%（目標30%）
          </div>
        </div>
      </div>

      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>

        {/* 来月のクレカ・後払い請求 */}
        {nextTotal > 0 && (
          <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '6px', padding: '12px 14px' }}>
            <div style={{ fontSize: '10px', ...MONO, color: '#c8553d', marginBottom: '8px', letterSpacing: '0.1em' }}>
              ⚠️ 来月の請求予定
            </div>
            {nextMonthCredits.map(t => (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
                <span style={{ color: '#4a4540' }}>{t.memo || t.category}
                  <span style={{ fontSize: '10px', color: '#c8553d', marginLeft: '6px' }}>{t.type === 'deferred' ? 'ペイディ等' : 'クレカ'}</span>
                </span>
                <span style={{ ...MONO, color: '#c8553d' }}>-¥{t.amount.toLocaleString()}</span>
              </div>
            ))}
            <div style={{ borderTop: '1px solid #f5c4b3', marginTop: '8px', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: '700' }}>
              <span style={{ fontSize: '12px' }}>合計</span>
              <span style={{ ...MONO, color: '#c8553d' }}>-¥{nextTotal.toLocaleString()}</span>
            </div>
          </div>
        )}

        {/* アドバイス */}
        <div style={{ background: advice.bg, borderLeft: `3px solid ${advice.color}`, borderRadius: '0 4px 4px 0', padding: '10px 14px', fontSize: '13px', color: advice.color, lineHeight: '1.7' }}>
          {advice.text}
        </div>

        {/* カテゴリ別支出 */}
        {cats.length > 0 && (
          <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', overflow: 'hidden' }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid #e8e2da', fontSize: '10px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>
              カテゴリ別支出
            </div>
            <div style={{ padding: '10px 14px' }}>
              {cats.map(([cat, amt]) => (
                <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                  <div style={{ fontSize: '12px', width: '80px', flexShrink: 0 }}>{cat}</div>
                  <div style={{ flex: 1, height: '4px', background: '#f5f2ee', borderRadius: '2px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${Math.round(amt / maxCat * 100)}%`, background: '#c8553d', borderRadius: '2px' }} />
                  </div>
                  <div style={{ fontSize: '12px', ...MONO, minWidth: '70px', textAlign: 'right', color: '#c8553d' }}>¥{amt.toLocaleString()}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 最近の取引 */}
        <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px', borderBottom: '1px solid #e8e2da', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '10px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>最近の取引</span>
            <button onClick={() => navigate('/list')} style={{ fontSize: '10px', color: '#2d6a4f', background: 'none', border: 'none', cursor: 'pointer', ...MONO }}>すべて見る →</button>
          </div>
          {loading ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9a918a', fontSize: '12px' }}>読み込み中...</div>
          ) : transactions.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9a918a', fontSize: '12px' }}>まだ記録がありません</div>
          ) : (
            transactions.slice(0, 5).map(t => {
              const isIncome = t.type === 'income'
              const isSaving = t.type === 'saving'
              const color = isIncome ? '#2d6a4f' : isSaving ? '#1d4e8f' : '#c8553d'
              const sign = isIncome ? '+' : '-'
              return (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderBottom: '1px solid #f5f2ee' }}>
                  <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: color, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '13px' }}>{t.memo || t.category}</div>
                    <div style={{ fontSize: '10px', color: '#9a918a', marginTop: '1px', ...MONO }}>
                      {t.category}
                      {t.is_credit && <span style={{ marginLeft: '6px', color: '#c8553d' }}>クレカ</span>}
                      {t.type === 'deferred' && <span style={{ marginLeft: '6px', color: '#c8553d' }}>後払い</span>}
                      {t.is_recurring && <span style={{ marginLeft: '6px', color: '#b8860b' }}>定期</span>}
                    </div>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '700', ...MONO, color }}>{sign}¥{t.amount.toLocaleString()}</div>
                </div>
              )
            })
          )}
        </div>

        {/* 追加ボタン */}
        <button onClick={() => navigate('/add')} style={{
          width: '100%', padding: '14px', background: '#1c1816', color: '#faf8f5',
          border: 'none', borderRadius: '6px', fontSize: '14px', cursor: 'pointer',
          letterSpacing: '0.05em'
        }}>
          ＋ 収支を追加する
        </button>

      </div>
    </div>
  )
}