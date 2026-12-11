import { createClient } from 'npm:@supabase/supabase-js@2'
import { createRunLog } from '../_shared/runLog.js'
import { guessAmount, guessCardName, guessDate, pickText, stripHtml, toAmount } from '../_shared/emailParsing.js'

// カード会社からのメールを、外部の受信サービス（Parseurなど）経由で受け取るWebhook。
// URLの ?token= で利用者を見分ける（設定画面で発行する email_import_token と照合）。
// 残高・明細には一切触れず、email_payment_candidates に「確認待ち」として保存するだけ。
//
// Parseur側で金額・カード名などを個別の項目として抽出して送ってくる場合はそれを使い（amount/card/date）、
// 件名・本文をそのまま送ってくる単純な転送サービスの場合はこちらで正規表現により best-effort で読み取る。

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const run = createRunLog('email-webhook', 'inbound')
  const response = await handle(req, run)
  const status = response.status
  run.finish({ ok: status < 400, status, reason: status < 400 ? undefined : run.reason })
  return response
})

async function handle(req: Request, run: ReturnType<typeof createRunLog> & { reason?: string }) {
  const fail = (reason: string, status: number) => {
    run.reason = reason
    return json({ error: reason }, status)
  }
  try {
    const token = new URL(req.url).searchParams.get('token')
    if (!token) return fail('Missing token', 401)

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const { data: profile, error: profileError } = await admin
      .from('profiles').select('id').eq('email_import_token', token).maybeSingle()
    if (profileError) throw profileError
    if (!profile) return fail('Unknown token', 401)
    const userId = profile.id

    const payload = await readPayload(req)
    if (!payload) return fail('Empty body', 400)

    const subject = pickText(payload, ['subject', 'Subject'])
    const from = pickText(payload, ['from', 'From', 'sender'])
    const bodyText = pickText(payload, ['body', 'text', 'body_plain', 'plain', 'stripped-text'])
      || stripHtml(pickText(payload, ['html', 'body_html', 'stripped-html']))

    const { data: services } = await admin
      .from('payment_services').select('name').eq('user_id', userId)
    const cardNames = (services ?? []).map(s => s.name)

    const candidate = {
      user_id: userId,
      status: 'pending',
      raw_from: from || null,
      raw_subject: subject || null,
      raw_body: bodyText || null,
      suspected_card_name: pickText(payload, ['card', 'card_name', 'service'])
        || guessCardName(`${subject} ${from} ${bodyText}`, cardNames),
      suspected_amount: toAmount(pickText(payload, ['amount', 'price', 'total']))
        || guessAmount(`${subject}\n${bodyText}`),
      suspected_date: pickText(payload, ['date', 'used_on']) || guessDate(`${subject}\n${bodyText}`),
    }

    const { error: insertError } = await admin.from('email_payment_candidates').insert(candidate)
    if (insertError) throw insertError
    run.count('inserted')

    return json({ ok: true })
  } catch (error) {
    console.error(error)
    return fail('Unexpected server error', 500)
  }
}

async function readPayload(req: Request): Promise<Record<string, string> | null> {
  const contentType = req.headers.get('content-type') || ''
  try {
    if (contentType.includes('application/json')) {
      const body = await req.json()
      return typeof body === 'object' && body ? body : null
    }
    const form = await req.formData()
    const out: Record<string, string> = {}
    for (const [key, value] of form.entries()) out[key] = String(value)
    return out
  } catch {
    return null
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
