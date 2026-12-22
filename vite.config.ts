import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'fonts/*.ttf', 'notification-click.js'],
      manifest: {
        name: 'Barya',
        short_name: 'Barya',
        description: 'Know your money, down to the last coin. Fast, minimalist, 100% offline tracker.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'any',
        scope: './',
        start_url: './',
        // Long-press launcher shortcuts, as in the Android app's shortcuts.xml.
        shortcuts: [
          { name: 'Add expense', short_name: 'Add expense', description: 'Log a new expense', url: './?open=add-expense', icons: [{ src: 'shortcuts/expense.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Add income', short_name: 'Add income', description: 'Log a new income', url: './?open=add-income', icons: [{ src: 'shortcuts/income.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Insights', short_name: 'Insights', description: 'Open spending insights', url: './?open=insights', icons: [{ src: 'shortcuts/insights.png', sizes: '192x192', type: 'image/png' }] }
        ],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,ttf,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [],
        importScripts: ['notification-click.js']
      }
    })
  ]
});
