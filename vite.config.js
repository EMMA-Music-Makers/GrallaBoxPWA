import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/GrallaBoxPWA/',
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      scope: '/GrallaBoxPWA/',
      manifest: {
        name: 'GrallaBox Control',
        short_name: 'GrallaBox',
        description: 'Gestió per BLE de la Gralla i del Mòdul de So',
        start_url: '/GrallaBoxPWA/',
        scope: '/GrallaBoxPWA/',
        theme_color: '#111827',
        background_color: '#111827',
        display: 'standalone',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ]
})