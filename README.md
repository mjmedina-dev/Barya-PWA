# Barya PWA (Offline-First for iOS & Web)

A 100% offline Progressive Web App companion to **Barya** for Android — installable on iPhones without the App Store.

## Install on iPhone (No App Store)
1. Host the `dist/` folder on any static HTTPS host (GitHub Pages, Cloudflare Pages, Netlify, or Vercel).
2. Open the URL in **Safari** on iPhone.
3. Tap **Share → Add to Home Screen**.
4. Launch **Barya** from your Home Screen — it runs fullscreen and works 100% offline with local IndexedDB storage.

## Development & Build
```bash
npm install
npm run dev      # local dev server
npm run build    # production build + Service Worker precache in dist/
npm run preview  # preview production build locally
```

## Matches Barya for Android 25.21.11.13
Every screen, flow and calculation follows the Android app: accounts (personal and managed), budgets, debts, goals, insights, the Light, OLED Dark, Pink and Coastal themes, PIN lock with Face ID / fingerprint unlock, and daily, bill, debt, budget and backup reminders.

Web limits: reminders fire while Barya is open or brought back on screen (on iPhone, only after it's added to the Home Screen, iOS 16.4+), and there are no home-screen widgets.

## Android Compatibility
- Full JSON backups (`barya-backup` format v3) and CSV exports/imports are compatible with the Android version of Barya.
