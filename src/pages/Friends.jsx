import { useEffect, useState, useRef } from 'react'
import { spendAmount } from '../lib/advances'
import { supabase } from '../lib/supabase'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { getTheme } from '../lib/theme'

const STAMPS = ['👍','❤️','🎉','💪','✨','😊','🔥','🌸','💰','🐱']
const MONO = { fontFamily: 'monospace' }

function AvatarImg({ src, size = 48, border = '', bg = '#fff' }) {
  if (src && src.startsWith('data:')) {
    return <img src={src} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', display: 'block', flexShrink: 0 }} />
  }
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: bg, border, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.52, flexShrink: 0 }}>
      {src || '🐱'}
    </div>
  )
}

function FrIcon({ type, size = 14, color = 'currentColor' }) {
  const base = { width: size, height: size, display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
  switch (type) {
    case 'star':
      return <svg {...base} viewBox="0 0 24 24" fill={color} stroke="none"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
    case 'people':
      return <svg {...base} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
    case 'house':
      return <svg {...base} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
    case 'clock':
      return <svg {...base} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
    case 'star-off':
      return <svg {...base} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/><line x1="2" y1="2" x2="22" y2="22"/></svg>
    default: return null
  }
}

export default function Friends({ session, darkMode, accentColor = 'rose' }) {
  const [tab, setTab] = useState('friends')
  const [friends, setFriends] = useState([])
  const [pendingReceived, setPendingReceived] = useState([])
  const [closeRequestsReceived, setCloseRequestsReceived] = useState([])
  const [selectedFriend, setSelectedFriend] = useState(null)
  const [friendDetail, setFriendDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [inviteInput, setInviteInput] = useState('')
  const [inviteInputMsg, setInviteInputMsg] = useState('')
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteCopied, setInviteCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [comments, setComments] = useState([])
  const [newComment, setNewComment] = useState('')
  const [sendingComment, setSendingComment] = useState(false)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showCloseRequest, setShowCloseRequest] = useState(false)
  const commentEndRef = useRef(null)
  const inputRef = useRef(null)
  const [pressedBtn, setPressedBtn] = useState('')
  const [showAllFriendTx, setShowAllFriendTx] = useState(false)
  const [shouldScrollComment, setShouldScrollComment] = useState(false)
  const [householdPartner, setHouseholdPartner] = useState(null)
  const [householdData, setHouseholdData] = useState(null)
  const [householdLoading, setHouseholdLoading] = useState(false)
  const [splitAmount, setSplitAmount] = useState('')
  const [splitRatio, setSplitRatio] = useState(50)

  const btnPress = (key) => { setPressedBtn(key); setTimeout(() => setPressedBtn(''), 150) }
  const btnStyle = (key, base) => ({ ...base, transform: pressedBtn === key ? 'scale(0.94)' : 'scale(1)', transition: 'transform 0.1s, background 0.1s' })

  const { dm, accent, accentLight, bg, surface, ink, muted, border } = getTheme(darkMode, accentColor)
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'
  const userId = session.user.id

  useEffect(() => {
    fetchAll()
  }, [])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])
  useEffect(() => {
    // コメント送信後だけスクロール（フラグで管理）
    if (shouldScrollComment && commentEndRef.current) {
      commentEndRef.current.scrollIntoView({ behavior: 'smooth' })
      setShouldScrollComment(false)
    }
  }, [shouldScrollComment, comments])

  async function fetchAll() {
    setLoading(true)
    // 自分宛メッセージを全件取得して既読マーク（Appのポーリングより確実）
    const { data: receivedMsgs } = await supabase
      .from('friend_comments').select('id').eq('to_user_id', userId).limit(200)
    if (receivedMsgs && receivedMsgs.length > 0) {
      try {
        const existing = JSON.parse(localStorage.getItem('readMessageIds') || '[]')
        const merged = [...new Set([...existing, ...receivedMsgs.map(m => String(m.id))])]
        localStorage.setItem('readMessageIds', JSON.stringify(merged.slice(-200)))
      } catch (error) {
        console.warn('既読メッセージ情報を保存できませんでした', error)
      }
    }
    window.dispatchEvent(new Event('friendsPageVisited'))
    const { data: accepted } = await supabase
      .from('friendships').select('*').eq('status', 'accepted')
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
    const { data: pending } = await supabase
      .from('friendships').select('*').eq('status', 'pending').eq('receiver_id', userId)
    const { data: closeReceived } = await supabase
      .from('friendships').select('*').eq('close_status', 'pending')
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
    const myCloseReceived = (closeReceived || []).filter(f => f.close_request_by !== userId)
    setCloseRequestsReceived(myCloseReceived)

    const allIds = [
      ...(accepted || []).map(f => f.requester_id === userId ? f.receiver_id : f.requester_id),
      ...(pending || []).map(p => p.requester_id),
    ].filter(Boolean)

    const { data: profiles } = allIds.length > 0
      ? await supabase.from('profiles').select('id, display_name, avatar_emoji').in('id', allIds)
      : { data: [] }

    if (accepted) {
      setFriends(accepted.map(f => {
        const fid = f.requester_id === userId ? f.receiver_id : f.requester_id
        const p = profiles?.find(p => p.id === fid) || {}
        return {
          ...f, friendId: fid,
          displayName: p.display_name || 'ユーザー',
          avatar: p.avatar_emoji || '🐱',
          isClose: f.close_status === 'accepted',
          myCloseStatus: f.close_request_by === userId ? f.close_status : (f.close_status === 'accepted' ? 'accepted' : 'none'),
          theyRequestedClose: f.close_request_by !== userId && f.close_status === 'pending',
        }
      }))
    }
    if (pending) {
      setPendingReceived(pending.map(p => {
        const pr = profiles?.find(pr => pr.id === p.requester_id) || {}
        return { ...p, displayName: pr.display_name || 'ユーザー', avatar: pr.avatar_emoji || '🐱' }
      }))
    }
    setLoading(false)
  }

  async function handleAccept(id) {
    await supabase.from('friendships').update({ status: 'accepted' }).eq('id', id)
    await fetchAll()
  }
  async function handleReject(id) {
    await supabase.from('friendships').delete().eq('id', id)
    await fetchAll()
  }
  async function handleDelete() {
    if (!selectedFriend) return
    await supabase.from('friendships').delete().eq('id', selectedFriend.id)
    setSelectedFriend(null)
    setShowDeleteConfirm(false)
    await fetchAll()
  }
  async function requestClose(friend) {
    await supabase.from('friendships')
      .update({ close_status: 'pending', close_request_by: userId })
      .eq('id', friend.id)
    setShowCloseRequest(false)
    setSelectedFriend(null)
    await fetchAll()
  }
  async function acceptClose(id) {
    await supabase.from('friendships').update({ close_status: 'accepted', friend_group: 'close' }).eq('id', id)
    setSelectedFriend(null)
    await fetchAll()
  }
  async function rejectClose(id) {
    await supabase.from('friendships').update({ close_status: 'none', close_request_by: null }).eq('id', id)
    setSelectedFriend(null)
    await fetchAll()
  }
  async function cancelClose(friend) {
    await supabase.from('friendships').update({ close_status: 'none', close_request_by: null, friend_group: 'friends' }).eq('id', friend.id)
    setSelectedFriend(null)
    await fetchAll()
  }

  async function loadHouseholdData(friend) {
    setHouseholdPartner(friend)
    setHouseholdLoading(true)
    setHouseholdData(null)
    const monthKey = format(new Date(), 'yyyy-MM')
    const [{ data: myTx }, { data: myTxAll }, { data: partnerTx }, { data: partnerTxAll }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', userId).gte('date', `${monthKey}-01`),
      supabase.from('transactions').select('*').eq('user_id', userId),
      supabase.from('transactions').select('*').eq('user_id', friend.friendId).gte('date', `${monthKey}-01`),
      supabase.from('transactions').select('*').eq('user_id', friend.friendId),
    ])
    function calcStats(txMonth, txAll) {
      const income = (txMonth || []).filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      const expense = (txMonth || []).filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
      const saving = (txMonth || []).filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
      const cashExp = (txMonth || []).filter(t => t.type === 'expense' && !t.is_credit).reduce((s, t) => s + spendAmount(t), 0)
      const paidCredit = (txAll || []).filter(t => (t.is_credit || t.type === 'deferred' || t.type === 'credit') && t.is_paid && t.billing_month?.trim().startsWith(monthKey)).reduce((s, t) => s + t.amount, 0)
      return { income, expense, saving, balance: income - cashExp - paidCredit - saving }
    }
    const my = calcStats(myTx, myTxAll)
    const partner = calcStats(partnerTx, partnerTxAll)
    setHouseholdData({
      my, partner,
      combined: {
        income: my.income + partner.income,
        expense: my.expense + partner.expense,
        saving: my.saving + partner.saving,
        balance: my.balance + partner.balance,
      }
    })
    setHouseholdLoading(false)
  }

  async function generateInviteLink() {
    setInviteLoading(true)
    await supabase.from('invite_tokens').delete().eq('created_by', userId).is('used_by', null)
    const { data } = await supabase.from('invite_tokens').insert({ created_by: userId }).select().single()
    if (data) setInviteLink(`${window.location.origin}/invite/${data.token}`)
    setInviteLoading(false)
  }

  async function copyLink() {
    await navigator.clipboard.writeText(inviteLink)
    setInviteCopied(true)
    setTimeout(() => setInviteCopied(false), 2000)
  }

  async function handleInviteInput() {
    setInviteInputMsg('')
    const input = inviteInput.trim()
    if (!input) return
    const token = input.includes('/invite/') ? input.split('/invite/')[1] : input
    const { data: tokenData } = await supabase.from('invite_tokens').select('*').eq('token', token).single()
    if (!tokenData) { setInviteInputMsg('❌ リンクが無効か期限切れです'); return }
    if (tokenData.used_by) { setInviteInputMsg('❌ このリンクは使用済みです'); return }
    if (new Date(tokenData.expires_at + 'Z') < new Date()) { setInviteInputMsg('❌ リンクの有効期限が切れています'); return }
    if (tokenData.created_by === userId) { setInviteInputMsg('❌ 自分のリンクは使えません'); return }
    const { data: existing } = await supabase.from('friendships').select('*')
      .or(`and(requester_id.eq.${userId},receiver_id.eq.${tokenData.created_by}),and(requester_id.eq.${tokenData.created_by},receiver_id.eq.${userId})`)
    if (existing && existing.length > 0) { setInviteInputMsg('✅ すでにフレンドです！'); return }
    await supabase.from('friendships').insert({ requester_id: userId, receiver_id: tokenData.created_by, status: 'pending' })
    await supabase.from('invite_tokens').update({ used_by: userId, used_at: new Date().toISOString() }).eq('token', token)
    setInviteInputMsg('🎉 申請を送りました！相手の承認を待ってね')
    setInviteInput('')
    fetchAll()
  }

  async function openFriendDetail(friend) {
    setSelectedFriend(friend)
    setFriendDetail(null)
    setDetailLoading(true)
    const monthKey = format(new Date(), 'yyyy-MM')

    // 相手のhide設定を取得
    const { data: friendProfile } = await supabase.from('profiles').select('hide_amounts').eq('id', friend.friendId).single()
    const friendHides = friendProfile?.hide_amounts || false

    if (friend.isClose) {
      const [{ data: txAll }, { data: txMonth }, { data: goals }, { data: challenges }] = await Promise.all([
        supabase.from('transactions').select('*').eq('user_id', friend.friendId).order('date', { ascending: false }).limit(50),
        supabase.from('transactions').select('*').eq('user_id', friend.friendId).gte('date', `${monthKey}-01`),
        supabase.from('goals').select('*').eq('user_id', friend.friendId),
        supabase.from('challenges').select('*').eq('user_id', friend.friendId),
      ])
      const income = (txMonth || []).filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      const expense = (txMonth || []).filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
      const saving = (txMonth || []).filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
      // 手元残高：現金支出 + 済みクレカのみ（未払いクレカは除外）
      const cashExp = (txMonth || []).filter(t => t.type === 'expense' && !t.is_credit).reduce((s, t) => s + spendAmount(t), 0)
      const paidCredit = (txAll || []).filter(t => (t.is_credit || t.type === 'deferred' || t.type === 'credit') && t.is_paid && t.billing_month?.trim().startsWith(monthKey)).reduce((s, t) => s + t.amount, 0)
      const balance = income - cashExp - paidCredit - saving
      setFriendDetail({ type: 'close', income, expense, saving, balance, txAll: txAll || [], goals: goals || [], challenges: challenges || [], hideAmounts: friendHides })
    } else {
      const { data: txData } = await supabase.from('transactions').select('*').eq('user_id', friend.friendId).order('date', { ascending: false }).limit(5)
      const { data: monthTx } = await supabase.from('transactions').select('*').eq('user_id', friend.friendId).gte('date', `${monthKey}-01`)
      const { data: allTxFriend } = await supabase.from('transactions').select('*').eq('user_id', friend.friendId)
      const income = (monthTx || []).filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      const saving = (monthTx || []).filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
      const cashExp2 = (monthTx || []).filter(t => t.type === 'expense' && !t.is_credit).reduce((s, t) => s + spendAmount(t), 0)
      const paidCredit2 = (allTxFriend || []).filter(t => (t.is_credit || t.type === 'deferred' || t.type === 'credit') && t.is_paid && t.billing_month?.trim().startsWith(monthKey)).reduce((s, t) => s + t.amount, 0)
      const expense = (monthTx || []).filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
      setFriendDetail({ type: 'friends', balance: income - cashExp2 - paidCredit2 - saving, recentTx: txData || [], hideAmounts: friendHides })
    }

    const { data: commentData } = await supabase.from('friend_comments').select('*')
      .or(`and(from_user_id.eq.${userId},to_user_id.eq.${friend.friendId}),and(from_user_id.eq.${friend.friendId},to_user_id.eq.${userId})`)
      .order('created_at', { ascending: true }).limit(100)
    setComments(commentData || [])
    setDetailLoading(false)
    // 開いたとき：コメントリスト内を最新（一番下）までスクロール（画面全体はトップのまま）
    if (commentData && commentData.length > 0) {
      setTimeout(() => {
        const el = document.getElementById('comment-list')
        if (el) el.scrollTop = el.scrollHeight
      }, 100)
    }
    // 相手から来た未読メッセージを既読に更新
    const unreadIds = (commentData || [])
      .filter(c => c.from_user_id === friend.friendId && !c.read_at)
      .map(c => c.id)
    if (unreadIds.length > 0) {
      await supabase.from('friend_comments')
        .update({ read_at: new Date().toISOString() })
        .in('id', unreadIds)
      // stateも更新
      setComments(prev => prev.map(c =>
        unreadIds.includes(c.id) ? { ...c, read_at: new Date().toISOString() } : c
      ))
    }
  }

  async function sendComment(content) {
    if (!content.trim() || !selectedFriend) return
    const friendId = selectedFriend.friendId
    setSendingComment(true)
    await supabase.from('friend_comments').insert({ from_user_id: userId, to_user_id: friendId, content })
    setShouldScrollComment(true)
    setNewComment('')
    const { data } = await supabase.from('friend_comments').select('*')
      .or(`and(from_user_id.eq.${userId},to_user_id.eq.${friendId}),and(from_user_id.eq.${friendId},to_user_id.eq.${userId})`)
      .order('created_at', { ascending: true }).limit(100)
    setComments(data || [])
    setSendingComment(false)
    if (inputRef.current) inputRef.current.focus()
  }

  const sectionStyle = { background: surface, borderRadius: '8px', border: `1px solid ${border}`, marginBottom: '12px', overflow: 'hidden' }
  const sectionHeaderStyle = { fontSize: '10px', color: muted, letterSpacing: '0.1em', padding: '12px 16px 8px' }
  const isSideNav = navStyle === 'side'

  if (selectedFriend) {
    const f = selectedFriend
    return (
      <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>
        <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '14px 20px' }}>
          <button onClick={() => { setSelectedFriend(null); setShowDeleteConfirm(false); setShowCloseRequest(false); setShowAllFriendTx(false) }} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '13px', marginBottom: '10px', padding: 0, display: 'flex', alignItems: 'center', gap: '4px' }}>← 戻る</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div style={{
              width: '52px', height: '52px', borderRadius: '50%',
              overflow: 'hidden', flexShrink: 0,
            }}>
              <AvatarImg src={f.avatar} size={52} bg={surface} border={`2px solid ${border}`} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>{f.displayName}</div>
              <div style={{ fontSize: '11px', color: f.isClose ? accent : muted, marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                {f.isClose ? <><FrIcon type="star" size={12} color={accent} /> 親しい人</> : <><FrIcon type="people" size={12} color={muted} /> 友達</>}
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: '16px' }}>
          {f.myCloseStatus === 'pending' && (
            <div style={{ background: '#2a2725', border: '1px solid #f0c27f', borderRadius: '8px', padding: '12px 16px', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', color: '#f0c27f', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}><FrIcon type="clock" size={13} color="#f0c27f" /> 親しい人の承認待ち</div>
              <div style={{ fontSize: '11px', color: '#888' }}>相手が承認するまで友達として表示されます</div>
              <button onClick={() => cancelClose(f)} style={{ marginTop: '8px', fontSize: '11px', color: '#888', background: 'none', border: '1px solid #444', borderRadius: '4px', padding: '4px 10px', cursor: 'pointer' }}>申請を取り消す</button>
            </div>
          )}
          {f.theyRequestedClose && (
            <div style={{ background: '#2a2725', border: '1px solid #f0c27f', borderRadius: '8px', padding: '12px 16px', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', color: '#f0c27f', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '5px' }}><FrIcon type="star" size={13} color="#f0c27f" /> 「親しい人」の申請が届いてる！</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => { btnPress('acceptclose'+f.id); acceptClose(f.id) }} style={btnStyle('acceptclose'+f.id, { flex: 1, padding: '8px', background: '#f0c27f', color: '#1c1816', border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer', fontWeight: '700' })}>承認する</button>
                <button onClick={() => { btnPress('rejectclose'+f.id); rejectClose(f.id) }} style={btnStyle('rejectclose'+f.id, { flex: 1, padding: '8px', background: 'none', color: '#888', border: '1px solid #444', borderRadius: '4px', fontSize: '13px', cursor: 'pointer' })}>断る</button>
              </div>
            </div>
          )}

          {detailLoading ? (
            <div style={{ textAlign: 'center', padding: '32px', color: muted, fontSize: '13px' }}>読み込み中...</div>
          ) : friendDetail ? (
            <>
              {friendDetail.type === 'close' ? (
                <>
                  {/* 収支サマリー */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
                    {[
                      { label: '収入', val: friendDetail.income, color: dm ? '#4ade80' : '#16a34a' },
                      { label: '支出', val: friendDetail.expense, color: dm ? '#f87171' : '#dc2626' },
                      { label: '貯金', val: friendDetail.saving, color: accent },
                      { label: '手元残高', val: friendDetail.balance, color: friendDetail.balance >= 0 ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626') },
                    ].map(item => (
                      <div key={item.label} style={{ background: surface, borderRadius: '12px', border: `1px solid ${border}`, padding: '12px 14px' }}>
                        <div style={{ fontSize: '10px', color: muted, marginBottom: '6px' }}>{item.label}</div>
                        <div style={{ fontSize: '16px', fontWeight: '700', color: item.color }}>
                          {(friendDetail.hideAmounts && item.label === '手元残高') ? '¥ ****' : `¥${item.val.toLocaleString()}`}
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* 最近の取引（5件＋全件） */}
                  <div style={{ background: surface, borderRadius: '12px', border: `1px solid ${border}`, marginBottom: '12px', overflow: 'hidden' }}>
                    <div style={{ padding: '12px 16px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '12px', color: muted }}>最近の取引</span>
                      {friendDetail.txAll.length > 5 && (
                        <button onClick={() => setShowAllFriendTx(v => !v)} style={{ fontSize: '11px', color: accent, background: 'none', border: 'none', cursor: 'pointer' }}>
                          {showAllFriendTx ? '閉じる' : 'すべて見る →'}
                        </button>
                      )}
                    </div>
                    {(showAllFriendTx ? friendDetail.txAll : friendDetail.txAll.slice(0, 5)).map(t => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: `1px solid ${border}` }}>
                        <div>
                          <div style={{ fontSize: '13px', color: ink }}>{t.memo || t.category}</div>
                          <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>{t.date} · {t.category}</div>
                        </div>
                        <div style={{ fontWeight: '700', color: t.type === 'income' ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626'), fontSize: '14px' }}>
                          {t.type === 'income' ? '+' : '-'}¥{t.amount.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                  {friendDetail.goals.length > 0 && (
                    <div style={sectionStyle}>
                      <div style={sectionHeaderStyle}>貯金目標</div>
                      {friendDetail.goals.map(g => (
                        <div key={g.id} style={{ padding: '10px 16px', borderTop: `1px solid ${border}` }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <div style={{ fontSize: '13px', color: ink }}>{g.label}</div>
                            <div style={{ fontSize: '12px', color: muted }}>¥{(g.current_amount || 0).toLocaleString()} / ¥{g.target_amount.toLocaleString()}</div>
                          </div>
                          <div style={{ background: border, borderRadius: '4px', height: '4px' }}>
                            <div style={{ background: '#60a5fa', borderRadius: '4px', height: '4px', width: `${Math.min(100, ((g.current_amount || 0) / g.target_amount) * 100)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {friendDetail.challenges.length > 0 && (
                    <div style={sectionStyle}>
                      <div style={sectionHeaderStyle}>チャレンジ</div>
                      {friendDetail.challenges.map(c => (
                        <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderTop: `1px solid ${border}` }}>
                          <div style={{ flexShrink: 0 }}>
                            {c.done
                              ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={dm ? '#4ade80' : '#16a34a'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" fill={dm ? 'rgba(74,222,128,0.12)' : '#f0fdf4'} stroke={dm ? '#4ade80' : '#16a34a'}/><polyline points="20 6 9 17 4 12"/></svg>
                              : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={dm ? '#374151' : '#d1d5db'} strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="3"/></svg>}
                          </div>
                          <div style={{ fontSize: '13px', color: c.done ? muted : ink, textDecoration: c.done ? 'line-through' : 'none' }}>{c.label}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ background: surface, borderRadius: '12px', border: `1px solid ${border}`, padding: '18px', marginBottom: '12px', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>手元残高</div>
                    <div style={{ fontSize: '28px', fontWeight: '700', color: friendDetail.balance >= 0 ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626') }}>
                      {friendDetail.hideAmounts ? '¥ ****' : `¥${friendDetail.balance.toLocaleString()}`}
                    </div>
                  </div>
                  <div style={{ background: surface, borderRadius: '12px', border: `1px solid ${border}`, marginBottom: '12px', overflow: 'hidden' }}>
                    <div style={{ padding: '12px 16px', borderBottom: `1px solid ${border}`, fontSize: '12px', color: muted }}>最新5件の取引</div>
                    {friendDetail.recentTx.length === 0 ? (
                      <div style={{ padding: '16px', textAlign: 'center', color: muted, fontSize: '13px' }}>取引なし</div>
                    ) : friendDetail.recentTx.map(t => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: `1px solid ${border}` }}>
                        <div>
                          <div style={{ fontSize: '13px', color: ink }}>{t.memo || t.category}</div>
                          <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>{t.date} · {t.category}</div>
                        </div>
                        <div style={{ fontWeight: '700', color: t.type === 'income' ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626'), fontSize: '14px' }}>
                          {t.type === 'income' ? '+' : '-'}¥{t.amount.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                  {f.myCloseStatus === 'none' && !f.theyRequestedClose && (
                    <button onClick={() => setShowCloseRequest(true)} style={{ width: '100%', padding: '12px', background: 'none', border: '1px solid #f0c27f', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', color: '#f0c27f', marginBottom: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                      <FrIcon type="star" size={14} color="#f0c27f" /> 親しい人として申請する
                    </button>
                  )}
                  {showCloseRequest && (
                    <div style={{ background: surface2, border: `1px solid ${border}`, borderRadius: '8px', padding: '16px', marginBottom: '12px' }}>
                      <div style={{ fontSize: '13px', color: ink, marginBottom: '8px' }}>「親しい人」にすると相手の明細・目標も見れるよ。相手も承認が必要です。</div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => requestClose(f)} style={{ flex: 1, padding: '10px', background: '#f0c27f', color: '#1c1816', border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer', fontWeight: '700' }}>申請する</button>
                        <button onClick={() => setShowCloseRequest(false)} style={{ flex: 1, padding: '10px', background: 'none', color: muted, border: `1px solid ${border}`, borderRadius: '4px', fontSize: '13px', cursor: 'pointer' }}>キャンセル</button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          ) : null}

          <div style={sectionStyle}>
            <div style={sectionHeaderStyle}>コメント</div>
            <div style={{ padding: '8px 16px', display: 'flex', gap: '6px', flexWrap: 'wrap', borderBottom: `1px solid ${border}` }}>
              {STAMPS.map(s => (
                <button key={s} onClick={() => sendComment(s)} style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '20px', padding: '4px 8px', fontSize: '18px', cursor: 'pointer' }}>{s}</button>
              ))}
            </div>
            <div id='comment-list' style={{ maxHeight: '220px', overflowY: 'auto', padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {comments.length === 0 ? (
                <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '12px' }}>まだコメントがないよ！</div>
              ) : comments.map(c => (
                <div key={c.id} style={{ display: 'flex', flexDirection: c.from_user_id === userId ? 'row-reverse' : 'row', gap: '8px', alignItems: 'flex-end' }}>
                  {/* 自分のメッセージの場合：既読表示を左に */}
                  {c.from_user_id === userId && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', flexShrink: 0 }}>
                      <div style={{ fontSize: '10px', color: muted }}>{new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(c.created_at.endsWith('Z') ? c.created_at : c.created_at + 'Z'))}</div>
                      {c.read_at && (
                        <div style={{ fontSize: '10px', color: accent, fontWeight: '500' }}>既読</div>
                      )}
                    </div>
                  )}
                  <div style={{ background: c.from_user_id === userId ? accent : surface2, color: c.from_user_id === userId ? '#fff' : ink, padding: '8px 12px', borderRadius: c.from_user_id === userId ? '16px 4px 16px 16px' : '4px 16px 16px 16px', fontSize: '14px', maxWidth: '70%', lineHeight: '1.5' }}>{c.content}</div>
                  {/* 相手のメッセージの場合：時刻を右に */}
                  {c.from_user_id !== userId && (
                    <div style={{ fontSize: '10px', color: muted, flexShrink: 0 }}>{new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(c.created_at.endsWith('Z') ? c.created_at : c.created_at + 'Z'))}</div>
                  )}
                </div>
              ))}
              <div ref={commentEndRef} />
            </div>
            <div style={{ padding: '8px 16px 12px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input ref={inputRef} value={newComment} onChange={e => setNewComment(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && newComment.trim()) { e.preventDefault(); sendComment(newComment) } }} placeholder="コメントを送る..." style={{ flex: 1, minWidth: 0, padding: '8px 12px', border: `1px solid ${border}`, borderRadius: '20px', fontSize: '13px', background: surface2, outline: 'none', color: ink }} />
              <button onClick={() => { btnPress('send'); sendComment(newComment) }} disabled={sendingComment || !newComment.trim()} style={btnStyle('send', { background: accent, color: '#fff', border: 'none', borderRadius: '20px', padding: '8px 14px', fontSize: '13px', cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' })}>送信</button>
            </div>
          </div>

          {f.isClose && (
            <button onClick={() => { btnPress('cancelclose'); cancelClose(f) }} style={btnStyle('cancelclose', { width: '100%', padding: '12px', background: 'none', border: '1px solid #f0c27f', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', color: '#f0c27f', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' })}><FrIcon type="star-off" size={14} color="#f0c27f" /> 親しい人をやめる</button>
          )}

          {!showDeleteConfirm ? (
            <button onClick={() => { btnPress('delete'); setShowDeleteConfirm(true) }} style={btnStyle('delete', { width: '100%', padding: '12px', background: 'none', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px', cursor: 'pointer', color: muted })}>フレンドを削除する</button>
          ) : (
            <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '8px', padding: '16px' }}>
              <div style={{ fontSize: '14px', color: '#c8553d', marginBottom: '12px', textAlign: 'center', fontWeight: '700' }}>本当に削除しますか？</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleDelete} style={{ flex: 1, padding: '10px', background: '#c8553d', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer' }}>削除する</button>
                <button onClick={() => setShowDeleteConfirm(false)} style={{ flex: 1, padding: '10px', background: '#f5f2ee', color: '#888', border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  const closeFriends = friends.filter(f => f.isClose)
  const normalFriends = friends.filter(f => !f.isClose)

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>フレンド</div>
      </div>

      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {[{ key: 'friends', label: 'フレンド一覧' }, { key: 'household', label: <><FrIcon type="house" size={13} color="currentColor" /> 世帯</> }, { key: 'invite', label: '招待する' }].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ flex: 1, padding: '12px', border: 'none', cursor: 'pointer', background: 'none', fontSize: '12px', fontWeight: tab === t.key ? '700' : '400', color: tab === t.key ? accent : muted, borderBottom: tab === t.key ? `2px solid ${ink}` : '2px solid transparent' }}>{t.label}</button>
        ))}
      </div>

      <div style={{ padding: '16px' }}>
        {tab === 'friends' && (
          <>
            {pendingReceived.length > 0 && (
              <div style={sectionStyle}>
                <div style={{ ...sectionHeaderStyle, color: '#f87171' }}>フレンド申請 ({pendingReceived.length})</div>
                {pendingReceived.map(p => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderTop: `1px solid ${border}` }}>
                    <AvatarImg src={p.avatar} size={44} bg={surface} border={`2px solid ${border}`} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{p.displayName}</div>
                      <div style={{ fontSize: '11px', color: muted }}>フレンド申請が届いてるよ</div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button onClick={() => { btnPress('accept'+p.id); handleAccept(p.id) }} style={btnStyle('accept'+p.id, { background: '#1c1816', color: '#fff', border: 'none', borderRadius: '4px', padding: '6px 12px', fontSize: '12px', cursor: 'pointer' })}>承認</button>
                      <button onClick={() => { btnPress('reject'+p.id); handleReject(p.id) }} style={btnStyle('reject'+p.id, { background: 'none', border: `1px solid ${border}`, color: muted, borderRadius: '4px', padding: '6px 12px', fontSize: '12px', cursor: 'pointer' })}>拒否</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {closeFriends.length > 0 && (
              <div style={sectionStyle}>
                <div style={{ ...sectionHeaderStyle, color: '#f0c27f', display: 'flex', alignItems: 'center', gap: '5px' }}><FrIcon type="star" size={11} color="#f0c27f" /> 親しい人 ({closeFriends.length})</div>
                {closeFriends.map(f => (
                  <button key={f.id} onClick={() => openFriendDetail(f)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', background: 'none', border: 'none', borderTop: `1px solid ${border}`, cursor: 'pointer', textAlign: 'left' }}>
                    <AvatarImg src={f.avatar} size={44} bg={surface} border={`2px solid ${border}`} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{f.displayName}</div>
                      <div style={{ fontSize: '11px', color: muted }}>収支・明細・目標を見れる →</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div style={sectionStyle}>
              <div style={{ ...sectionHeaderStyle, display: 'flex', alignItems: 'center', gap: '5px' }}><FrIcon type="people" size={11} color={muted} /> 友達 ({normalFriends.length})</div>
              {loading ? (
                <div style={{ padding: '20px', textAlign: 'center', color: muted, fontSize: '13px' }}>読み込み中...</div>
              ) : normalFriends.length === 0 && closeFriends.length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center' }}>
                  <div style={{ marginBottom: '8px' }}><FrIcon type="people" size={40} color={muted} /></div>
                  <div style={{ fontSize: '13px', color: muted }}>まだフレンドがいないよ！</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '4px' }}>「招待する」タブから友達を招待しよう</div>
                </div>
              ) : normalFriends.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', color: muted, fontSize: '13px' }}>友達カテゴリのフレンドはいないよ</div>
              ) : normalFriends.map(f => (
                <button key={f.id} onClick={() => openFriendDetail(f)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', background: 'none', border: 'none', borderTop: `1px solid ${border}`, cursor: 'pointer', textAlign: 'left' }}>
                  <AvatarImg src={f.avatar} size={44} bg={surface} border={`2px solid ${border}`} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{f.displayName}</div>
                    <div style={{ fontSize: '11px', color: f.myCloseStatus === 'pending' ? '#f0c27f' : muted }}>
                      {f.myCloseStatus === 'pending' ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><FrIcon type="clock" size={11} color="#f0c27f" /> 親しい人の承認待ち</span> : '残高・最新5件を見れる →'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === 'household' && (
          <>
            {closeFriends.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 16px' }}>
                <div style={{ marginBottom: '12px' }}><FrIcon type="house" size={44} color={muted} /></div>
                <div style={{ fontSize: '14px', fontWeight: '600', color: ink, marginBottom: '6px' }}>パートナーがまだいません</div>
                <div style={{ fontSize: '12px', color: muted, lineHeight: '1.7' }}>フレンド一覧から「親しい人」に申請すると世帯の収支をまとめて確認できます</div>
              </div>
            ) : (
              <>
                <div style={sectionStyle}>
                  <div style={sectionHeaderStyle}>パートナーを選択</div>
                  {closeFriends.map(f => (
                    <button key={f.id} onClick={() => loadHouseholdData(f)}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', background: householdPartner?.id === f.id ? accentLight : 'none', border: 'none', borderTop: `1px solid ${border}`, cursor: 'pointer', textAlign: 'left' }}>
                      <AvatarImg src={f.avatar} size={42} bg={surface} border={`2px solid ${border}`} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{f.displayName}</div>
                        <div style={{ fontSize: '11px', color: muted, display: 'flex', alignItems: 'center', gap: '3px' }}><FrIcon type="star" size={11} color={accent} /> 親しい人</div>
                      </div>
                      {householdPartner?.id === f.id && <div style={{ fontSize: '11px', color: accent, fontWeight: '700' }}>選択中 ✓</div>}
                    </button>
                  ))}
                </div>

                {householdLoading && (
                  <div style={{ textAlign: 'center', padding: '32px', color: muted, fontSize: '13px' }}>読み込み中...</div>
                )}

                {!householdLoading && householdData && householdPartner && (
                  <>
                    <div style={sectionStyle}>
                      <div style={{ ...sectionHeaderStyle, display: 'flex', alignItems: 'center', gap: '5px' }}><FrIcon type="house" size={11} color={muted} /> 世帯合計（今月）</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '12px' }}>
                        {[
                          { label: '合計収入', val: householdData.combined.income, color: dm ? '#4ade80' : '#16a34a' },
                          { label: '合計支出', val: householdData.combined.expense, color: dm ? '#f87171' : '#dc2626' },
                          { label: '合計貯金', val: householdData.combined.saving, color: accent },
                          { label: '合計残高', val: householdData.combined.balance, color: householdData.combined.balance >= 0 ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626') },
                        ].map(item => (
                          <div key={item.label} style={{ background: surface2, borderRadius: '10px', padding: '12px 14px' }}>
                            <div style={{ fontSize: '10px', color: muted, marginBottom: '4px' }}>{item.label}</div>
                            <div style={{ fontSize: '15px', fontWeight: '700', color: item.color }}>¥{item.val.toLocaleString()}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={sectionStyle}>
                      <div style={sectionHeaderStyle}>個別内訳</div>
                      <div style={{ padding: '12px' }}>
                        {[
                          { label: 'あなた', stats: householdData.my, avatar: null },
                          { label: householdPartner.displayName, stats: householdData.partner, avatar: householdPartner.avatar },
                        ].map(({ label, stats, avatar }) => (
                          <div key={label} style={{ background: surface2, borderRadius: '10px', padding: '12px 14px', marginBottom: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                              {avatar && <span style={{ fontSize: '18px' }}>{avatar}</span>}
                              <span style={{ fontSize: '13px', fontWeight: '700', color: ink }}>{label}</span>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', marginBottom: '8px' }}>
                              {[
                                { label: '収入', val: stats.income, color: dm ? '#4ade80' : '#16a34a' },
                                { label: '支出', val: stats.expense, color: dm ? '#f87171' : '#dc2626' },
                                { label: '貯金', val: stats.saving, color: accent },
                              ].map(item => (
                                <div key={item.label} style={{ textAlign: 'center' }}>
                                  <div style={{ fontSize: '11px', color: muted }}>{item.label}</div>
                                  <div style={{ fontSize: '12px', fontWeight: '600', color: item.color }}>¥{item.val.toLocaleString()}</div>
                                </div>
                              ))}
                            </div>
                            {householdData.combined.expense > 0 && (
                              <div>
                                <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>支出割合 {Math.round(stats.expense / householdData.combined.expense * 100)}%</div>
                                <div style={{ height: '5px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                                  <div style={{ height: '100%', width: `${Math.min(100, Math.round(stats.expense / householdData.combined.expense * 100))}%`, background: accent, borderRadius: '3px' }} />
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={sectionStyle}>
                      <div style={sectionHeaderStyle}>割り勘計算機</div>
                      <div style={{ padding: '12px 16px 16px' }}>
                        <div style={{ fontSize: '12px', color: muted, marginBottom: '10px' }}>金額を入力して按分を計算</div>
                        <input
                          type='number' value={splitAmount} onChange={e => setSplitAmount(e.target.value)}
                          placeholder='金額を入力 (例: 10000)'
                          style={{ width: '100%', padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '14px', background: surface2, color: ink, outline: 'none', marginBottom: '12px', boxSizing: 'border-box' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                          <span style={{ fontSize: '11px', color: muted, flexShrink: 0, minWidth: '60px' }}>あなた {splitRatio}%</span>
                          <input type='range' min='0' max='100' value={splitRatio} onChange={e => setSplitRatio(Number(e.target.value))}
                            style={{ flex: 1, accentColor: accent }} />
                          <span style={{ fontSize: '11px', color: muted, flexShrink: 0, minWidth: '80px', textAlign: 'right' }}>{householdPartner.displayName} {100 - splitRatio}%</span>
                        </div>
                        {Number(splitAmount) > 0 && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <div style={{ background: accentLight, borderRadius: '10px', padding: '12px', textAlign: 'center', border: `1px solid ${accent}40` }}>
                              <div style={{ fontSize: '10px', color: muted, marginBottom: '4px' }}>あなた</div>
                              <div style={{ fontSize: '20px', fontWeight: '700', color: accent }}>¥{Math.round(Number(splitAmount) * splitRatio / 100).toLocaleString()}</div>
                            </div>
                            <div style={{ background: surface2, borderRadius: '10px', padding: '12px', textAlign: 'center', border: `1px solid ${border}` }}>
                              <div style={{ fontSize: '10px', color: muted, marginBottom: '4px' }}>{householdPartner.displayName}</div>
                              <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>¥{Math.round(Number(splitAmount) * (100 - splitRatio) / 100).toLocaleString()}</div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}

        {tab === 'invite' && (
          <>
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}>招待リンクを入力して申請</div>
              <div style={{ padding: '0 16px 16px' }}>
                <div style={{ fontSize: '12px', color: muted, marginBottom: '10px' }}>友達から受け取ったリンクを貼り付けてね</div>
                <input value={inviteInput} onChange={e => setInviteInput(e.target.value)} placeholder="https://... または トークンを貼り付け"
                  style={{ width: '100%', padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '6px', fontSize: '13px', background: surface2, outline: 'none', color: ink, marginBottom: '8px', boxSizing: 'border-box' }} />
                {inviteInputMsg && (
                  <div style={{ fontSize: '12px', padding: '6px 10px', borderRadius: '4px', marginBottom: '8px', background: inviteInputMsg.includes('🎉') ? '#f2f9f5' : '#fdf5f3', color: inviteInputMsg.includes('🎉') ? '#2d6a4f' : '#c8553d' }}>{inviteInputMsg}</div>
                )}
                <button onClick={handleInviteInput} style={{ width: '100%', padding: '10px', background: '#1c1816', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '14px', cursor: 'pointer' }}>申請する</button>
              </div>
            </div>

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}>自分の招待リンクを発行</div>
              <div style={{ padding: '0 16px 16px' }}>
                <div style={{ fontSize: '12px', color: muted, marginBottom: '12px' }}>リンクは1回使い切り・24時間有効。LINEなどで直接送ってね</div>
                {!inviteLink ? (
                  <button onClick={generateInviteLink} disabled={inviteLoading} style={{ width: '100%', padding: '12px', background: '#1c1816', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' }}>
                    {inviteLoading ? '発行中...' : '招待リンクを発行する'}
                  </button>
                ) : (
                  <>
                    <div style={{ background: surface2, border: `1px solid ${border}`, borderRadius: '6px', padding: '12px', fontSize: '11px', color: muted, wordBreak: 'break-all', marginBottom: '10px', ...MONO }}>{inviteLink}</div>
                    <button onClick={copyLink} style={{ width: '100%', padding: '12px', background: inviteCopied ? '#2d6a4f' : '#1c1816', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', marginBottom: '8px' }}>
                      {inviteCopied ? 'コピーしました！' : 'リンクをコピーする'}
                    </button>
                    <button onClick={() => setInviteLink('')} style={{ width: '100%', padding: '10px', background: 'none', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px', cursor: 'pointer', color: muted }}>新しいリンクを発行し直す</button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
