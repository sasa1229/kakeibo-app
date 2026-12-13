// スマホ通知（Web Push）の購読管理。
// 通知の送信は Edge Function push-notify が行い、ここでは端末の購読登録と設定保存だけを扱う。
import { supabase } from './supabase'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY
const READY_TIMEOUT_MS = 8000

export const REMINDER_DAY_OPTIONS = [0, 1, 2, 3, 4, 5, 7, 10, 14]

export function reminderDaysLabel(days) {
  if (days === 0) return '当日'
  if (days === 1) return '前日'
  return `${days}日前`
}

export function getPushSupport() {
  const hasApis = typeof window !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (!hasApis) {
    // iPhone/iPadは、ホーム画面に追加したアプリでのみ通知を使える
    const isIos = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
    return { supported: false, reason: isIos ? 'ios-not-installed' : 'unsupported' }
  }
  if (!VAPID_PUBLIC_KEY) return { supported: false, reason: 'not-configured' }
  return { supported: true }
}

function urlBase64ToUint8Array(base64) {
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

async function getRegistration() {
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise(resolve => setTimeout(() => resolve(null), READY_TIMEOUT_MS)),
  ])
  if (!registration) throw new Error('service-worker-unavailable')
  return registration
}

export async function getCurrentSubscription() {
  const registration = await getRegistration()
  return registration.pushManager.getSubscription()
}

// 許可を求めて購読し、DBへ登録する
export async function enablePush() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('permission-denied')

  const registration = await getRegistration()
  const subscription = (await registration.pushManager.getSubscription())
    || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    })

  const json = subscription.toJSON()
  const { error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: navigator.userAgent,
  })
  if (error) throw error
}

export async function disablePush() {
  const subscription = await getCurrentSubscription()
  if (!subscription) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
  await subscription.unsubscribe()
}

export async function sendTestPush() {
  const { data, error } = await supabase.functions.invoke('push-notify', { body: { mode: 'test' } })
  if (error) throw error
  return data
}

// 記録のリマインドで選べる時間
export const RECORD_HOUR_OPTIONS = [18, 19, 20, 21, 22, 23]

export async function loadNotificationSettings(userId) {
  const { data, error } = await supabase.from('notification_settings')
    .select('card_reminder_enabled, card_reminder_days_before, record_reminder_enabled, record_reminder_hour, budget_alert_enabled, weekly_review_enabled, pending_email_enabled')
    .eq('user_id', userId).maybeSingle()
  if (error) throw error
  return {
    enabled: data?.card_reminder_enabled ?? false,
    daysBefore: data?.card_reminder_days_before ?? 3,
    recordEnabled: data?.record_reminder_enabled ?? false,
    recordHour: data?.record_reminder_hour ?? 21,
    budgetEnabled: data?.budget_alert_enabled ?? false,
    weeklyEnabled: data?.weekly_review_enabled ?? false,
    pendingEmailEnabled: data?.pending_email_enabled ?? false,
  }
}

export async function saveNotificationSettings(userId, settings) {
  const { error } = await supabase.from('notification_settings').upsert({
    user_id: userId,
    card_reminder_enabled: settings.enabled,
    card_reminder_days_before: settings.daysBefore,
    record_reminder_enabled: settings.recordEnabled,
    record_reminder_hour: settings.recordHour,
    budget_alert_enabled: settings.budgetEnabled,
    weekly_review_enabled: settings.weeklyEnabled,
    pending_email_enabled: settings.pendingEmailEnabled ?? false,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw error
}
