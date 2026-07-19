import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const allowedMediaTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const authorization = req.headers.get('Authorization')
    if (!authorization) return json({ error: 'Unauthorized' }, 401)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authorization } } },
    )
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return json({ error: 'Unauthorized' }, 401)

    const { imageBase64, mediaType } = await req.json()
    if (typeof imageBase64 !== 'string' || !imageBase64 || imageBase64.length > 14_000_000) {
      return json({ error: 'Invalid image' }, 400)
    }
    if (!allowedMediaTypes.has(mediaType)) return json({ error: 'Unsupported image type' }, 400)

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) return json({ error: 'Server is not configured' }, 500)

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
            { type: 'text', text: 'このレシートから情報を読み取り、JSONだけを返してください。形式: {"amount": 金額の数値, "memo": "店名やメモ", "category": "食費/交通費/日用品/娯楽・趣味/美容・コスメ/医療・薬/交際費/その他支出 のいずれか", "date": "YYYY-MM-DD"}' },
          ],
        }],
      }),
    })

    if (!response.ok) {
      console.error('Anthropic API error', response.status, await response.text())
      return json({ error: 'Receipt recognition failed' }, 502)
    }

    const result = await response.json()
    const text = result?.content?.find((item: { type?: string }) => item.type === 'text')?.text
    const match = typeof text === 'string' ? text.match(/\{[\s\S]*\}/) : null
    if (!match) return json({ error: 'Invalid recognition result' }, 502)

    const receipt = JSON.parse(match[0])
    return json({
      amount: Number(receipt.amount) || null,
      memo: typeof receipt.memo === 'string' ? receipt.memo.slice(0, 200) : '',
      category: typeof receipt.category === 'string' ? receipt.category : '',
      date: /^\d{4}-\d{2}-\d{2}$/.test(receipt.date) ? receipt.date : null,
    })
  } catch (error) {
    console.error(error)
    return json({ error: 'Unexpected server error' }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
