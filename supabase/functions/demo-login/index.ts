import { createClient } from 'npm:@supabase/supabase-js@2'
import { createRunLog } from '../_shared/runLog.js'

// ポートフォリオ用の「デモで試す」。デモアカウントのメールとパスワードはサーバーの秘密（DEMO_EMAIL / DEMO_PASSWORD）
// にだけ置き、ログインした状態（トークン）だけをブラウザに返す。見る人にはメールもパスワードも見えない

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const run = createRunLog('demo-login', 'login')
  const response = await handle()
  const status = response.status
  run.finish({ ok: status < 400, status, reason: status < 400 ? undefined : (await response.clone().json()).error })
  return response
})

async function handle() {
  const email = Deno.env.get('DEMO_EMAIL')
  const password = Deno.env.get('DEMO_PASSWORD')
  if (!email || !password) return json({ error: 'Demo is not configured' }, 503)

  try {
    const client = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await client.auth.signInWithPassword({ email, password })
    if (error || !data.session) {
      console.error('demo sign-in failed', error?.message)
      return json({ error: 'Demo sign-in failed' }, 502)
    }
    return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
  } catch (error) {
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}
