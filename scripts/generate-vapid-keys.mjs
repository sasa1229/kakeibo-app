// Web Push 用の VAPID 鍵ペアを作る。依存パッケージは不要。
//   node scripts/generate-vapid-keys.mjs
// 公開鍵は .env.local / Vercel の VITE_VAPID_PUBLIC_KEY へ、
// 秘密鍵は Supabase Secrets の VAPID_PRIVATE_KEY にだけ保存する（Gitへ入れない）。

function toBase64Url(bytes) {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publicKey = toBase64Url(await crypto.subtle.exportKey('raw', pair.publicKey))
const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d

console.log('VAPID_PUBLIC_KEY  (= VITE_VAPID_PUBLIC_KEY):')
console.log(publicKey)
console.log('')
console.log('VAPID_PRIVATE_KEY (Supabase Secrets のみ。他人に見せない):')
console.log(privateKey)
