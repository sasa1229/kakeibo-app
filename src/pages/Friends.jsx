import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

const STAMPS = ['👍','❤️','🎉','💪','✨','😊','🔥','🌸','💰','🐱']

export default function Friends({ session, darkMode }) {
  const [tab, setTab] = useState('friends') // friends / invite
  const [friends, setFriends] = useState([])
  const [pendingReceived, setPendingReceived] = useState([])
  const [selectedFriend, setSelectedFriend] = useState(null)
  const [friendStats, setFriendStats] = useState(null)
  const [comments, setComments] = useState([])
  const [newComment, setNewComment] = useState('')
  const [inviteLink, setInviteLink] = useState('')
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteCopied, setInviteCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sendingComment, setSendingComment] = useState(false)

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

  const userId = session.user.id

  useEffect(() => { fetchFriends() }, [])

  async function fetchFriends() {
    setLoading(true)
    // 承認済みフレンド
    const { data: accepted } = await supabase
      .from('friendships')
      .select('*')
      .eq('status', 'accepted')
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)

    // 受け取った申請（pending）
    const { data: pending } = await supabase
      .from('friendships')
      .select('*')
      .eq('status', 'pending')
      .eq('receiver_id', userId)

    if (accepted) {
      // 相手のuser_idを取得
      const friendIds = accepted.map(f =>
        f.requester_id === userId ? f.receiver_id : f.requester_id
      )
      // プロフィール取得
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, display_name, avatar')
        .in('id', friendIds)
      setFriends(accepted.map(f => {
        const fid = f.requester_id === userId ? f.receiver_id : f.requester_id
        const profile = profiles?.find(p => p.id === fid) || {}
        return { ...f, friendId: fid, displayName: profile.display_name || 'ユーザー', avatar: profile.avatar || '🐱' }
      }))
    }

    if (pending) {
      const requesterIds = pending.map(p => p.requester_id)
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, display_name, avatar')
        .in('id', requesterIds)
      setPendingReceived(pending.map(p => {
        const profile = profiles?.find(pr => pr.id === p.requester_id) || {}
        return { ...p, displayName: profile.display_name || 'ユーザー', avatar: profile.avatar || '🐱' }
      }))
    }
    setLoading(false)
  }

  async function handleAccept(friendshipId) {
    await supabase.from('friendships').update({ status: 'accepted' }).eq('id', friendshipId)
    fetchFriends()
  }

  async function handleReject(friendshipId) {
    await supabase.from('friendships').delete().eq('id', friendshipId)
    fetchFriends()
  }

  async function handleRemoveFriend(friendshipId) {
    if (!confirm('フレンドを解除しますか？')) return
    await supabase.from('friendships').delete().eq('id', friendshipId)
    setSelectedFriend(null)
    fetchFriends()
  }

  async function generateInviteLink() {
    setInviteLoading(true)
    // 既存の未使用トークンを削除
    await supabase.from('invite_tokens')
      .delete()
      .eq('created_by', userId)
      .is('used_by', null)

    // 新しいトークン発行
    const { data } = await supabase.from('invite_tokens')
      .insert({ created_by: userId })
      .select()
      .single()

    if (data) {
      const link = `${window.location.origin}/invite/${data.token}`
      setInviteLink(link)
    }
    setInviteLoading(false)
  }

  async function copyLink() {
    await navigator.clipboard.writeText(inviteLink)
    setInviteCopied(true)
    setTimeout(() => setInviteCopied(false), 2000)
  }

  async function openFriendDetail(friend) {
    setSelectedFriend(friend)
    // 今月の収支取得
    const monthKey = format(new Date(), 'yyyy-MM')
    const { data: txData } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', friend.friendId)
      .gte('date', `${monthKey}-01`)
    if (txData) {
      const income = txData.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      const expense = txData.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
      const saving = txData.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
      setFriendStats({ income, expense, saving, balance: income - expense - saving })
    }
    // コメント取得
    const { data: commentData } = await supabase
      .from('friend_comments')
      .select('*')
      .or(`and(from_user_id.eq.${userId},to_user_id.eq.${friend.friendId}),and(from_user_id.eq.${friend.friendId},to_user_id.eq.${userId})`)
      .order('created_at', { ascending: false })
      .limit(20)
    if (commentData) setComments(commentData)
  }

  async function sendComment(content) {
    if (!content.trim() || !selectedFriend) return
    setSendingComment(true)
    await supabase.from('friend_comments').insert({
      from_user_id: userId,
      to_user_id: selectedFriend.friendId,
      content,
    })
    setNewComment('')
    // コメント再取得
    const { data } = await supabase
      .from('friend_comments')
      .select('*')
      .or(`and(from_user_id.eq.${userId},to_user_id.eq.${selectedFriend.friendId}),and(from_user_id.eq.${selectedFriend.friendId},to_user_id.eq.${userId})`)
      .order('created_at', { ascending: false })
      .limit(20)
    if (data) setComments(data)
    setSendingComment(false)
  }

  async function sendStamp(stamp) {
    await sendComment(stamp)
  }

  const sectionStyle = {
    background: surface, borderRadius: '8px', border: `1px solid ${border}`,
    marginBottom: '12px', overflow: 'hidden',
  }

  // フレンド詳細画面
  if (selectedFriend) {
    return (
      <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto', background: bg, minHeight: '100vh' }}>
        {/* ヘッダー */}
        <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
          <button onClick={() => setSelectedFriend(null)} style={{
            background: 'none', border: 'none', color: '#888', cursor: 'pointer',
            fontSize: '14px', marginBottom: '8px', padding: 0,
          }}>← 戻る</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ fontSize: '36px' }}>{selectedFriend.avatar}</div>
            <div>
              <div style={{ fontSize: '18px', fontWeight: '700' }}>{selectedFriend.displayName}</div>
              <div style={{ fontSize: '11px', color: '#888', ...MONO }}>FRIEND</div>
            </div>
          </div>
        </div>

        <div style={{ padding: '16px' }}>
          {/* 今月の収支 */}
          <div style={sectionStyle}>
            <div style={{ padding: '12px 16px 8px', fontSize: '10px', ...MONO, color: muted, letterSpacing: '0.1em' }}>
              {format(new Date(), 'yyyy年M月', { locale: ja })}の収支
            </div>
            {friendStats ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1px', background: border }}>
                {[
                  { label: '収入', val: friendStats.income, color: '#34d399' },
                  { label: '支出', val: friendStats.expense, color: '#f87171' },
                  { label: '貯金', val: friendStats.saving, color: '#60a5fa' },
                  { label: '手元残高', val: friendStats.balance, color: friendStats.balance >= 0 ? '#34d399' : '#f87171' },
                ].map(item => (
                  <div key={item.label} style={{ background: surface, padding: '14px 16px' }}>
                    <div style={{ fontSize: '10px', color: muted, marginBottom: '4px' }}>{item.label}</div>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: item.color, ...MONO }}>
                      ¥{item.val.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: '20px', textAlign: 'center', color: muted, fontSize: '13px' }}>読み込み中...</div>
            )}
          </div>

          {/* コメント */}
          <div style={sectionStyle}>
            <div style={{ padding: '12px 16px 8px', fontSize: '10px', ...MONO, color: muted, letterSpacing: '0.1em' }}>
              コメント
            </div>
            {/* スタンプ */}
            <div style={{ padding: '8px 16px', display: 'flex', gap: '6px', flexWrap: 'wrap', borderBottom: `1px solid ${border}` }}>
              {STAMPS.map(s => (
                <button key={s} onClick={() => sendStamp(s)} style={{
                  background: 'none', border: `1px solid ${border}`, borderRadius: '20px',
                  padding: '4px 8px', fontSize: '18px', cursor: 'pointer',
                }}>{s}</button>
              ))}
            </div>
            {/* コメント一覧 */}
            <div style={{ maxHeight: '200px', overflowY: 'auto', padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {comments.length === 0 ? (
                <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '12px' }}>まだコメントがないよ！</div>
              ) : comments.map(c => (
                <div key={c.id} style={{
                  display: 'flex', flexDirection: c.from_user_id === userId ? 'row-reverse' : 'row',
                  gap: '8px', alignItems: 'flex-end',
                }}>
                  <div style={{
                    background: c.from_user_id === userId ? '#1c1816' : surface2,
                    color: c.from_user_id === userId ? '#faf8f5' : ink,
                    padding: '8px 12px', borderRadius: '16px',
                    fontSize: '14px', maxWidth: '70%',
                  }}>{c.content}</div>
                  <div style={{ fontSize: '10px', color: muted }}>
                    {format(new Date(c.created_at), 'M/d HH:mm')}
                  </div>
                </div>
              ))}
            </div>
            {/* コメント入力 */}
            <div style={{ padding: '8px 16px 12px', display: 'flex', gap: '8px' }}>
              <input
                value={newComment}
                onChange={e => setNewComment(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendComment(newComment)}
                placeholder="コメントを送る..."
                style={{
                  flex: 1, padding: '8px 12px', border: `1px solid ${border}`,
                  borderRadius: '20px', fontSize: '13px', background: surface2,
                  outline: 'none', color: ink,
                }}
              />
              <button onClick={() => sendComment(newComment)} disabled={sendingComment || !newComment.trim()} style={{
                background: '#1c1816', color: '#fff', border: 'none',
                borderRadius: '20px', padding: '8px 16px', fontSize: '13px', cursor: 'pointer',
              }}>送信</button>
            </div>
          </div>

          {/* フレンド解除 */}
          <button onClick={() => handleRemoveFriend(selectedFriend.id)} style={{
            width: '100%', padding: '12px', background: 'none',
            border: `1px solid ${border}`, borderRadius: '8px',
            fontSize: '13px', cursor: 'pointer', color: muted,
          }}>
            フレンドを解除する
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto', background: bg, minHeight: '100vh' }}>
      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>FRIENDS</div>
        <div style={{ fontSize: '18px', fontWeight: '700' }}>フレンド</div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {[{ key: 'friends', label: 'フレンド一覧' }, { key: 'invite', label: '招待する' }].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            flex: 1, padding: '12px', border: 'none', cursor: 'pointer',
            background: 'none', fontSize: '13px', fontWeight: tab === t.key ? '700' : '400',
            color: tab === t.key ? ink : muted,
            borderBottom: tab === t.key ? `2px solid ${ink}` : '2px solid transparent',
          }}>{t.label}</button>
        ))}
      </div>

      <div style={{ padding: '16px' }}>
        {tab === 'friends' && (
          <>
            {/* 承認待ち */}
            {pendingReceived.length > 0 && (
              <div style={sectionStyle}>
                <div style={{ padding: '12px 16px 8px', fontSize: '10px', ...MONO, color: '#f87171', letterSpacing: '0.1em' }}>
                  フレンド申請 ({pendingReceived.length})
                </div>
                {pendingReceived.map(p => (
                  <div key={p.id} style={{
                    display: 'flex', alignItems: 'center', gap: '12px',
                    padding: '12px 16px', borderTop: `1px solid ${border}`,
                  }}>
                    <div style={{ fontSize: '28px' }}>{p.avatar}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{p.displayName}</div>
                      <div style={{ fontSize: '11px', color: muted }}>フレンド申請が届いています</div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button onClick={() => handleAccept(p.id)} style={{
                        background: '#1c1816', color: '#fff', border: 'none',
                        borderRadius: '4px', padding: '6px 12px', fontSize: '12px', cursor: 'pointer',
                      }}>承認</button>
                      <button onClick={() => handleReject(p.id)} style={{
                        background: 'none', border: `1px solid ${border}`, color: muted,
                        borderRadius: '4px', padding: '6px 12px', fontSize: '12px', cursor: 'pointer',
                      }}>拒否</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* フレンド一覧 */}
            <div style={sectionStyle}>
              <div style={{ padding: '12px 16px 8px', fontSize: '10px', ...MONO, color: muted, letterSpacing: '0.1em' }}>
                フレンド ({friends.length})
              </div>
              {loading ? (
                <div style={{ padding: '20px', textAlign: 'center', color: muted, fontSize: '13px' }}>読み込み中...</div>
              ) : friends.length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>👥</div>
                  <div style={{ fontSize: '13px', color: muted }}>まだフレンドがいないよ！</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '4px' }}>「招待する」タブから友達を招待しよう</div>
                </div>
              ) : friends.map(f => (
                <button key={f.id} onClick={() => openFriendDetail(f)} style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '12px 16px', borderTop: `1px solid ${border}`,
                  background: 'none', border: 'none', borderTop: `1px solid ${border}`,
                  cursor: 'pointer', textAlign: 'left',
                }}>
                  <div style={{ fontSize: '28px' }}>{f.avatar}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{f.displayName}</div>
                    <div style={{ fontSize: '11px', color: muted }}>タップして収支を見る →</div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === 'invite' && (
          <div style={sectionStyle}>
            <div style={{ padding: '20px 16px' }}>
              <div style={{ fontSize: '32px', textAlign: 'center', marginBottom: '12px' }}>🔗</div>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink, textAlign: 'center', marginBottom: '6px' }}>
                招待リンクを発行する
              </div>
              <div style={{ fontSize: '12px', color: muted, textAlign: 'center', marginBottom: '20px', lineHeight: '1.6' }}>
                リンクは1回使い切り・24時間で期限切れ{'\n'}
                LINEなどで直接友達に送ってね
              </div>

              {!inviteLink ? (
                <button onClick={generateInviteLink} disabled={inviteLoading} style={{
                  width: '100%', padding: '13px', background: '#1c1816', color: '#fff',
                  border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer',
                }}>
                  {inviteLoading ? '発行中...' : '招待リンクを発行する'}
                </button>
              ) : (
                <div>
                  <div style={{
                    background: surface2, border: `1px solid ${border}`, borderRadius: '6px',
                    padding: '12px', fontSize: '11px', color: muted, wordBreak: 'break-all',
                    marginBottom: '10px', ...MONO,
                  }}>{inviteLink}</div>
                  <button onClick={copyLink} style={{
                    width: '100%', padding: '13px',
                    background: inviteCopied ? '#2d6a4f' : '#1c1816',
                    color: '#fff', border: 'none', borderRadius: '8px',
                    fontSize: '14px', cursor: 'pointer', marginBottom: '8px',
                  }}>
                    {inviteCopied ? '✅ コピーしました！' : 'リンクをコピーする'}
                  </button>
                  <button onClick={() => setInviteLink('')} style={{
                    width: '100%', padding: '10px', background: 'none',
                    border: `1px solid ${border}`, borderRadius: '8px',
                    fontSize: '13px', cursor: 'pointer', color: muted,
                  }}>
                    新しいリンクを発行し直す
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
