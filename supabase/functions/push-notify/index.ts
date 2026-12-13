import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import { addDaysToKey, buildCardReminders, mergeCardSettings } from '../_shared/cardReminders.js'
import {
  BUDGET_ALERT_HOURS, PENDING_EMAIL_HOUR, WEEKLY_REVIEW_HOUR, budgetPeriod, buildBudgetAlerts, buildPendingEmailNotice, buildWeeklyReview,
  categoryLimits, jstDayStartIso, jstParts, spendingByCategory,
} from '../_shared/notifications.js'
import { billingSinceMonth, triageCandidates } from '../_shared/emailTriage.js'
import { createRunLog } from '../_shared/runLog.js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}

type Subscription = { id: string; endpoint: string; p256dh: string; auth: string }
type Payload = { title: string; body: string; url?: string; tag?: string }
type RunLog = ReturnType<typeof createRunLog>

// 実行ごとの運用ログ。admin クライアントはリクエストごとに作るので、それに紐づけて送信数を数える
const runLogs = new WeakMap<object, RunLog>()

// 認証は関数内で行う:
//  - Cron: x-cron-secret ヘッダーが CRON_SECRET と一致（1時間ごと。カードは朝9時、ほかは各自の設定時間）
//  - 利用者: ログインJWT（設定画面の「テスト通知」）
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const run: RunLog & { reason?: string } = createRunLog('push-notify', 'request')
  const response = await handle(req, run)
  const status = response.status
  run.finish({ ok: status < 400, status, reason: status < 400 ? undefined : run.reason })
  return response
})

async function handle(req: Request, run: RunLog & { reason?: string }) {
  const fail = (reason: string, status: number) => {
    run.reason = reason
    return json({ error: reason }, status)
  }
  try {
    const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
    const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
    if (!publicKey || !privateKey) return fail('Server is not configured', 500)
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', publicKey, privateKey)

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )
    runLogs.set(admin, run)

    const cronSecret = Deno.env.get('CRON_SECRET')
    const providedSecret = req.headers.get('x-cron-secret')
    if (cronSecret && providedSecret) {
      run.set('kind', 'scheduled')
      if (!safeEqual(providedSecret, cronSecret)) return fail('Unauthorized', 401)
      return json(await runScheduled(admin))
    }

    run.set('kind', 'test')
    const authorization = req.headers.get('Authorization')
    if (!authorization) return fail('Unauthorized', 401)
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authorization } } },
    )
    const { data: { user }, error: authError } = await userClient.auth.getUser()
    if (authError || !user) return fail('Unauthorized', 401)

    const { mode } = await req.json().catch(() => ({}))
    if (mode !== 'test') return fail('Invalid mode', 400)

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
    return fail('Unexpected server error', 500)
  }
}

async function runScheduled(admin: ReturnType<typeof createClient>) {
  const { dateKey: todayKey, hour, weekday } = jstParts()
  let cardUsers = 0
  let sent = 0

  // カード引き落としのお知らせは毎朝9時だけ
  if (hour === 9) {
    const { data: settings, error } = await admin
      .from('notification_settings')
      .select('user_id, card_reminder_days_before')
      .eq('card_reminder_enabled', true)
    if (error) throw error
    for (const setting of settings ?? []) {
      cardUsers++
      try {
        sent += await remindUser(admin, setting.user_id, setting.card_reminder_days_before, todayKey)
      } catch (userError) {
        runLogs.get(admin)?.count('userErrors')
        console.error('reminder failed', setting.user_id, userError)
      }
    }
  }

  // 記録のリマインド・予算の通知・週1回の振り返り
  const { data: others, error: othersError } = await admin
    .from('notification_settings')
    .select('user_id, record_reminder_enabled, record_reminder_hour, budget_alert_enabled, weekly_review_enabled, pending_email_enabled')
    .or('record_reminder_enabled.eq.true,budget_alert_enabled.eq.true,weekly_review_enabled.eq.true,pending_email_enabled.eq.true')
  if (othersError) throw othersError
  for (const setting of others ?? []) {
    try {
      sent += await notifyHabits(admin, setting, { todayKey, hour, weekday })
    } catch (userError) {
      runLogs.get(admin)?.count('userErrors')
      console.error('habit notification failed', setting.user_id, userError)
    }
  }

  // 古い送信ログを掃除する（60日より前）
  const cutoff = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10)
  await admin.from('notification_log').delete().lt('sent_on', cutoff)
  return { date: todayKey, hour, cardUsers, habitUsers: others?.length ?? 0, sent }
}

type HabitSetting = {
  user_id: string; record_reminder_enabled: boolean; record_reminder_hour: number
  budget_alert_enabled: boolean; weekly_review_enabled: boolean; pending_email_enabled: boolean
}

async function notifyHabits(
  admin: ReturnType<typeof createClient>, setting: HabitSetting,
  { todayKey, hour, weekday }: { todayKey: string; hour: number; weekday: number },
) {
  const userId = setting.user_id
  const wantRecord = setting.record_reminder_enabled && hour === setting.record_reminder_hour
  const wantWeekly = setting.weekly_review_enabled && weekday === 0 && hour === WEEKLY_REVIEW_HOUR
  const wantBudget = setting.budget_alert_enabled && hour >= BUDGET_ALERT_HOURS[0] && hour <= BUDGET_ALERT_HOURS[1]
  const wantPending = setting.pending_email_enabled && hour === PENDING_EMAIL_HOUR
  if (!wantRecord && !wantWeekly && !wantBudget && !wantPending) return 0

  const subscriptions = await loadSubscriptions(admin, userId)
  if (subscriptions.length === 0) return 0
  let sent = 0

  // 記録のリマインド：今日まだ1件も記録していない（自動記録のサブスクは数えない）
  if (wantRecord) {
    const { count, error } = await admin.from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId).gte('created_at', jstDayStartIso(todayKey)).or('is_recurring.is.null,is_recurring.eq.false')
    if (error) throw error
    if (!count) {
      sent += await sendOnce(admin, subscriptions, userId, 'record', todayKey, todayKey, {
        title: '今日の支出を記録しましたか？', body: '1分で記録しておきましょう', url: '/add', tag: `record-${todayKey}`,
      })
    }
  }

  // 確認待ち：アプリの確認待ち画面と同じ仕分けで、確認が必要なもの（定期支出と一致・請求額が一致を除く）がある日だけ
  if (wantPending) {
    const count = await countPendingEmailCandidates(admin, userId, todayKey)
    const notice = buildPendingEmailNotice(count)
    if (notice) {
      sent += await sendOnce(admin, subscriptions, userId, 'pending_email', todayKey, todayKey, {
        title: notice.title, body: notice.body, url: notice.url, tag: `pending-email-${todayKey}`,
      })
    }
  }

  if (!wantWeekly && !wantBudget) return sent

  const [{ data: profile }, { data: budgetRows }, { data: categories }] = await Promise.all([
    admin.from('profiles').select('payday, budget_mode').eq('id', userId).maybeSingle(),
    admin.from('budgets').select('category, amount').eq('user_id', userId),
    admin.from('categories').select('name').eq('user_id', userId).eq('type', 'expense'),
  ])
  const period = budgetPeriod({ todayKey, mode: profile?.budget_mode ?? 'calendar', payday: profile?.payday ?? 25 })
  const since = [period.startKey, addDaysToKey(todayKey, -13)].sort()[0]
  const { data: transactions, error: txError } = await admin.from('transactions')
    .select('type, category, amount, advance_amount, date')
    .eq('user_id', userId).gte('date', since).lte('date', period.endKey > todayKey ? period.endKey : todayKey)
  if (txError) throw txError
  const limits = categoryLimits({ budgetRows: budgetRows ?? [], categoryNames: (categories ?? []).map(c => c.name), period })
  const spending = spendingByCategory(transactions ?? [], period.startKey, period.endKey)

  // 予算の通知：同じ期間・カテゴリ・段階（8割／超えた）は1回だけ
  if (wantBudget) {
    for (const alert of buildBudgetAlerts({ limits, spending, periodId: period.periodId })) {
      const { count } = await admin.from('notification_log')
        .select('ref', { count: 'exact', head: true })
        .eq('user_id', userId).eq('kind', 'budget').eq('ref', alert.ref)
      if (count) continue
      sent += await sendOnce(admin, subscriptions, userId, 'budget', alert.ref, todayKey, {
        title: alert.title, body: alert.body, url: alert.url, tag: `budget-${alert.ref}`,
      })
    }
  }

  if (wantWeekly) {
    const review = buildWeeklyReview({ transactions: transactions ?? [], todayKey, limits, spending })
    sent += await sendOnce(admin, subscriptions, userId, 'weekly', review.ref, todayKey, {
      title: review.title, body: review.body, url: review.url, tag: `weekly-${review.ref}`,
    })
  }
  return sent
}

async function countPendingEmailCandidates(admin: ReturnType<typeof createClient>, userId: string, todayKey: string) {
  const [{ data: candidates, error }, { data: schedules }, { data: merchants }, { data: billing }] = await Promise.all([
    admin.from('email_payment_candidates')
      .select('id, kind, suspected_card_name, suspected_label, suspected_amount, due_date, raw_subject')
      .eq('user_id', userId).eq('status', 'pending'),
    admin.from('recurring_schedules').select('id, name, amount, credit_card, is_active').eq('user_id', userId),
    admin.from('email_recurring_merchants').select('card_name, label_key').eq('user_id', userId),
    admin.from('transactions').select('amount, type, is_credit, billing_month, credit_card')
      .eq('user_id', userId).in('type', ['credit', 'deferred']).gte('billing_month', billingSinceMonth(new Date(todayKey + 'T00:00:00Z'))),
  ])
  if (error) throw error
  return triageCandidates(candidates ?? [], {
    schedules: schedules ?? [], learnedMerchants: merchants ?? [], billingTransactions: billing ?? [],
  }).review.length
}

// 先にログを入れて二重送信を防ぐ。1台にも届かなければログを戻して次回に再送する
async function sendOnce(
  admin: ReturnType<typeof createClient>, subscriptions: Subscription[],
  userId: string, kind: string, ref: string, todayKey: string, payload: Payload,
) {
  const { error } = await admin.from('notification_log').insert({ user_id: userId, kind, ref, sent_on: todayKey })
  if (error) {
    if (error.code !== '23505') console.error('log insert failed', error)
    return 0
  }
  const delivered = await sendToSubscriptions(admin, subscriptions, payload)
  if (delivered === 0) {
    await admin.from('notification_log').delete()
      .eq('user_id', userId).eq('kind', kind).eq('ref', ref).eq('sent_on', todayKey)
    return 0
  }
  return 1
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
  const run = runLogs.get(admin)
  for (const subscription of subscriptions) {
    run?.count('pushAttempted')
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 12 },
      )
      delivered++
      run?.count('pushDelivered')
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) {
        // 端末側で購読が失効・解除された
        run?.count('pushExpired')
        await admin.from('push_subscriptions').delete().eq('id', subscription.id)
      } else {
        run?.count('pushFailed')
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
