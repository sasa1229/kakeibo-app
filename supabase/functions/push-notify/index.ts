import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import { buildCardReminders, jstDateKey, mergeCardSettings } from '../_shared/cardReminders.js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}

type Subscription = { id: string; endpoint: string; p256dh: string; auth: string }
type Payload = { title: string; body: string; url?: string; tag?: string }

// 認証は関数内で行う:
//  - Cron: x-cron-secret ヘッダーが CRON_SECRET と一致（毎朝のカード引き落としリマインド）
//  - 利用者: ログインJWT（設定画面の「テスト通知」）
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
    const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
    if (!publicKey || !privateKey) return json({ error: 'Server is not configured' }, 500)
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', publicKey, privateKey)

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const cronSecret = Deno.env.get('CRON_SECRET')
    const providedSecret = req.headers.get('x-cron-secret')
    if (cronSecret && providedSecret) {
      if (!safeEqual(providedSecret, cronSecret)) return json({ error: 'Unauthorized' }, 401)
      return json(await runDailyReminders(admin))
    }

    const authorization = req.headers.get('Authorization')
    if (!authorization) return json({ error: 'Unauthorized' }, 401)
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authorization } } },
    )
    const { data: { user }, error: authError } = await userClient.auth.getUser()
    if (authError || !user) return json({ error: 'Unauthorized' }, 401)

    const { mode } = await req.json().catch(() => ({}))
    if (mode !== 'test') return json({ error: 'Invalid mode' }, 400)

    const subscriptions = await loadSubscriptions(admin, user.id)
    const delivered = await sendToSubscriptions(admin, subscriptions, {
      title: '通知テスト',
      body: '家計簿アプリからの通知が届いています',
      url: '/profile',
      tag: 'test',
    })
    return json({ subscriptions: subscriptions.length, delivered })
  } catch (error) {
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
})

async function runDailyReminders(admin: ReturnType<typeof createClient>) {
  const todayKey = jstDateKey()
  const { data: settings, error } = await admin
    .from('notification_settings')
    .select('user_id, card_reminder_days_before')
    .eq('card_reminder_enabled', true)
  if (error) throw error

  let users = 0
  let sent = 0
  for (const setting of settings ?? []) {
    users++
    try {
      sent += await remindUser(admin, setting.user_id, setting.card_reminder_days_before, todayKey)
    } catch (userError) {
      console.error('reminder failed', setting.user_id, userError)
    }
  }

  // 古い送信ログを掃除する（60日より前）
  const cutoff = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10)
  await admin.from('notification_log').delete().lt('sent_on', cutoff)
  return { date: todayKey, users, sent }
}

async function remindUser(
  admin: ReturnType<typeof createClient>, userId: string, daysBefore: number, todayKey: string,
) {
  const subscriptions = await loadSubscriptions(admin, userId)
  if (subscriptions.length === 0) return 0

  const [{ data: services }, { data: legacyCards }, { data: assets }, { data: profile }, { data: unpaid }] = await Promise.all([
    admin.from('payment_services').select('name, billing_day, billing_asset_id').eq('user_id', userId),
    admin.from('credit_cards').select('name, billing_day, billing_asset_id').eq('user_id', userId),
    admin.from('assets').select('id, name, balance').eq('user_id', userId),
    admin.from('profiles').select('credit_payday').eq('id', userId).maybeSingle(),
    admin.from('transactions').select('type, credit_card, billing_month, amount, asset_id')
      .eq('user_id', userId).eq('is_paid', false).in('type', ['credit', 'deferred', 'card_credit'])
      .gte('billing_month', todayKey.slice(0, 7)),
  ])

  const reminders = buildCardReminders({
    todayKey,
    daysBefore,
    cards: mergeCardSettings(services ?? [], legacyCards ?? []),
    unpaid: unpaid ?? [],
    assets: assets ?? [],
    fallbackBillingDay: profile?.credit_payday ?? 25,
  })

  let sent = 0
  for (const reminder of reminders) {
    // 先にログを入れて二重送信を防ぐ。同じ日に再実行されても送らない
    const { error } = await admin.from('notification_log')
      .insert({ user_id: userId, kind: 'card', ref: reminder.key, sent_on: todayKey })
    if (error) {
      if (error.code !== '23505') console.error('log insert failed', error)
      continue
    }
    const delivered = await sendToSubscriptions(admin, subscriptions, {
      title: reminder.title, body: reminder.body, url: reminder.url, tag: reminder.key,
    })
    if (delivered === 0) {
      // 1台にも届かなかったときは、次回の実行で再送できるようログを戻す
      await admin.from('notification_log').delete()
        .eq('user_id', userId).eq('kind', 'card').eq('ref', reminder.key).eq('sent_on', todayKey)
    } else {
      sent++
    }
  }
  return sent
}

async function loadSubscriptions(admin: ReturnType<typeof createClient>, userId: string): Promise<Subscription[]> {
  const { data, error } = await admin
    .from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId)
  if (error) throw error
  return data ?? []
}

async function sendToSubscriptions(
  admin: ReturnType<typeof createClient>, subscriptions: Subscription[], payload: Payload,
) {
  let delivered = 0
  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 12 },
      )
      delivered++
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) {
        // 端末側で購読が失効・解除された
        await admin.from('push_subscriptions').delete().eq('id', subscription.id)
      } else {
        console.error('push failed', status, (error as Error).message)
      }
    }
  }
  return delivered
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return diff === 0
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
