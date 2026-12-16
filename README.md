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

## Android Compatibility
- Full JSON backups (`barya-backup` format v2) and CSV exports/imports are compatible with the Android version of Barya.
