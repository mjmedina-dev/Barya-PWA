# Barya PWA: guide for AI agents

Read this first. It explains what the app does, where everything is, and what must not break. It is written for any AI agent. If the code and this file disagree, the code is right: fix this file in the same change.

## In short

- **What:** Barya for iPhone, as a web app that is added to the Home Screen and works offline. On an Android phone, the website offers the APK instead.
- **Stack:** React 19, TypeScript, Vite, `vite-plugin-pwa`. Plain CSS. No router, no state library, no UI library.
- **No server.** Everything is saved in the browser.
- **Sister project:** `../barya-main` is the Android app and **the one to follow**. This app copies its screens, words and money rules.
- **How far it follows:** `APP_VERSION` in `src/labels.ts` says which Android version this matches. Compare it with `versionName` in `../barya-main/app/build.gradle.kts` before starting work. On 2026-12-26 this app matched 25.21.11.14.

## Find code fast

This project is mapped by CodeGraph (`.codegraph/`). Use it before searching or reading whole files:

- As a tool: `codegraph_explore` with a symbol or a question.
- In a shell: `~/.local/bin/codegraph explore "useBarya"`.

If neither works, use the tables below and normal search.

## Commands

```bash
npm install
npm run dev        # add ?seed to the address to fill the app with sample data (development only)
npm run build      # type check, then the finished site in dist/
npm run preview    # the built site: use this to test offline and installing
```

There are no automated tests. `npm run build` is the type check, so run it after every change.

## How it fits together

```
screens/ and components/  ->  useBarya()  ->  store.tsx  ->  db.ts  ->  IndexedDB + a localStorage copy
                                                 |
                                  analytics.ts, debtLedger.ts (pure rules)
```

- `store.tsx` holds the whole app state in one object (`PersistedState`) and every action that changes it.
- After each change, the whole state is saved to IndexedDB, plus a copy in localStorage. On opening, the newer one wins, because closing the app can cut off the database write.
- `App.tsx` decides what to show, in this order: loading, install page, PIN lock, then the tabs.

## Where things are

Paths are under `src/`.

| To work on | Open |
| --- | --- |
| Tabs, lock timing, opening from a notification or shortcut (`?open=...`) | `App.tsx` |
| Any action (save, delete, move money, back up) | `store.tsx` |
| Data types, currencies, default settings and categories | `types.ts` |
| Dates, money text, budgets, insights, repeating entries, quick-add suggestions, CSV | `analytics.ts` |
| Repeating series editing and handoff (`SeriesScope`, root handoff) | `series.ts` |
| Debts, repeating debts, and the entries linked to them | `debtLedger.ts` |
| Saving and loading | `db.ts` |
| Backup file | `backup.ts` |
| Reminders | `reminders.ts`, `../public/notification-click.js` |
| Face ID or fingerprint | `biometric.ts` |
| Words shared by screens, app version | `labels.ts` |
| Icons | `icons.tsx` |
| Colours, themes, all styles | `styles.css` (colours are `--variables`, one set per theme) |
| Sheets, menus, number pad, calendar, form rows | `components/DimePrimitives.tsx` |
| Service worker, app name, home-screen shortcuts | `../vite.config.ts` |
| Switching to a new version safely | `main.tsx` |

## Screens and features

| Screen | File | Purpose |
| --- | --- | --- |
| Log | `screens/LogScreen.tsx` | Entries by day, totals, search, coming entries |
| Add / edit entry | `components/AddTransactionSheet.tsx` | Amount pad with calculator, category, date, account, repeating |
| Insights | `screens/InsightsScreen.tsx`, `components/Charts.tsx` | Charts and category shares |
| Plan | `screens/PlanScreen.tsx` | Holds budgets, debts and goals |
| Budgets, debts, goals | `components/Budgets.tsx`, `Debts.tsx`, `Goals.tsx` | Each part and its editor |
| Accounts | `components/Accounts.tsx` | Accounts, managed money, transfers |
| Settings | `screens/SettingsScreen.tsx` | Theme, currency, lock, reminders, backup, CSV, erase |
| Welcome | `components/WelcomeScreen.tsx`, `WelcomePictures.tsx`, `ThemePicker.tsx` | First launch: four pictures, theme, accounts, categories, reminders and lock |
| Empty pages | `EmptyPage` in `components/Cards.tsx` | The message in the exact middle of the screen |
| "Buy Me a Coffee" pop-up | `coffee.ts`, `components/CoffeeDialogs.tsx` | When it shows, what it says. Kept on the device, never in a backup |
| PIN lock | `components/PasscodeLock.tsx` | Locks the app |
| Install page | `components/InstallGuide.tsx` | iPhone steps, or the APK for Android |

## Money rules that must stay true

The same as on Android. `../barya-main/AGENTS.md` explains them.

- Round with `roundToCents`. Dates are epoch days, not timestamps.
- An account's saved balance is its **starting** balance. The store adds what has moved since.
- Decide what counts as the user's own spending with `isOwnEntry` only.
- A debt and its entries change together, through `debtLedger.ts` (including repeating debts and repeating managed-account charges via `repeatsDue`).
- Repeating entries and series handoff go through `series.ts` (`SeriesScope`: `'THIS' | 'LATER'`).
- Backups must open in both apps (`barya-backup`, format 3 or 4: writes format 4 only when a debt repeats or a budget/entry is `TWICE_MONTHLY`, else format 3; reads 1..4).

## Recipes

**Copy a feature from Android:** read the Kotlin first → copy the rule into `analytics.ts` or `debtLedger.ts` under the same name → add the action to `store.tsx` → build the screen from `DimePrimitives.tsx` → use the same words → raise `APP_VERSION` only when everything in that version matches.

**Add saved data:** add it to `PersistedState` in `db.ts` → give it a default in `createInitialState` (older saves get it from there) → add it to `backup.ts` in the same shape Android uses.

**Add a setting:** `AppSettings` and `DEFAULT_SETTINGS` in `types.ts` → `SettingsScreen.tsx` → `backup.ts` if it should be backed up.

**Change the app icon:** `components/BaryaIcon.tsx` draws it in the theme's `--icon-…` colours. `public/icon.svg` and the PNGs beside it are the dark one, for the Home Screen.

**Change colours:** change the variables in `styles.css` for every theme. Don't write a colour into a component.

## Traps

- An iPhone web app can't wake itself. Reminders appear only when Barya is open or brought back.
- The installed iPhone app and the Safari tab do not share data. That is why the install page comes first.
- Don't reload the page when an update arrives while someone is typing. `main.tsx` handles this.
- Never rename the database, store or keys in `db.ts`. Everyone would lose their data.
- `base` is `./`, so keep asset paths relative.
- `analytics.ts` keeps `hiddenAccountIds` as a shared value that the store sets. Use the store, or totals can be wrong.

## Before saying it's done

1. `npm run build` passes.
2. The change was tried in the browser at phone width (375 px), in light and dark.
3. A money rule or backup change matches Android, or the user was told it doesn't yet.
4. This file still matches the code.
5. Commit, push or publish only when the user asks.
