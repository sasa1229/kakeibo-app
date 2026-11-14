// ポートフォリオ用のデモアカウント。メールとパスワードはサーバー（Edge Function の秘密）にだけ置き、
// ブラウザにはログインした状態だけを受け取る。デモかどうかは、サーバーだけが書ける app_metadata.demo で見分ける

export function isDemoUser(user) {
  return user?.app_metadata?.demo === true
}

export async function signInAsDemo(supabase) {
  const { data, error } = await supabase.functions.invoke('demo-login', { body: {} })
  if (error || !data?.access_token) return { error: error || new Error('demo-login failed') }
  return supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
}
