import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const app = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

function appMetadata() {
  return {
    name: 'app-metadata',
    transformIndexHtml(html) {
      return html
        .replaceAll('%APP_NAME%', app.displayName)
        .replaceAll('%APP_DESCRIPTION%', app.description)
    },
  }
}

export default defineConfig({
  // 設定画面に「最終アップデート」として出す、この版を組み立てた日時
  define: {
    'import.meta.env.VITE_BUILD_TIME': JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    appMetadata(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
        name: app.displayName,
        short_name: app.shortName,
        description: app.description,
        theme_color: '#1c1816',
        background_color: '#faf8f5',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'ja',
        orientation: 'portrait',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Web Push の受信・通知タップ処理（public/push-sw.js）
        importScripts: ['push-sw.js'],
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
})
