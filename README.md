# Nursing Tracker

[![CI](https://github.com/Uricorn/Nursing-Tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Uricorn/Nursing-Tracker/actions/workflows/ci.yml)
[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)

**One tap per feed, and the day takes care of itself.**
A calm nursing tracker for the first months. No account, no ads, no tracking, no internet needed.
Everything you log stays on your phone.

## Why you'll like it

- **Built for one hand and tired eyes.** One big button starts a feed on the breast that is due
  next. Switch sides mid-feed, tap once to finish. The background colour tells you nursing or
  resting at a glance.
- **Answers the real questions.** How long since the last feed, how long each side took, how many
  feeds and diapers in the last 24 hours, and the longest stretch your baby slept between feeds.
- **Mixed feeding is normal.** Log a bottle of formula or expressed milk, and pump with a timer
  that keeps the side and the amount. Bottles count as feeds, so the "resting" clock stays honest.
- **Private by design.** Fully offline, no account, no analytics. Nothing is uploaded, ever.
- **A log you can fix.** Every feed can be edited or deleted, a missed feed added, and the whole
  log exported as CSV or backed up as JSON.
- **Speaks your language.** English, עברית, العربية, Русский, Español and Français, with
  right-to-left layout for Hebrew and Arabic. It follows your device language.
- **Tiny and fast.** No UI framework, no runtime dependencies, a few kB of JavaScript.

## Everything it does

- Live nursing timer with the time spent on each side kept separately
- Suggests the next side by alternating breasts, and remembers a feed across closing the app
- Bottle feeds: formula or expressed milk, with the amount, logged in one tap
- Pumping: a timer with the side (left, right or both), then the amount it produced
- One-tap diaper log (wet, dirty, both) that can be removed from the log
- Last 24 hours: feeds, nursing time, bottles and their amount, pumped amount, longest gap, diapers
- A timeline of the last 24 hours and a full log grouped by day; every entry can be fixed or deleted
- Settings: millilitres or fluid ounces, light/dark/system theme, screen-awake toggle, language,
  and the data actions (export CSV, back up and restore JSON, clear everything)
- Works offline (service worker on the web), light and dark modes, screen stays awake while nursing

> **Not medical advice.** Always follow guidance from your midwife, health visitor or doctor.

## Development

Requires Node 22+.

```sh
npm ci
npm run dev        # http://localhost:3000
npm test           # unit tests (Vitest)
npm run lint       # ESLint
npm run build      # type-check + production build into dist/
```

Stack: TypeScript, Vite, Vitest, Capacitor. The timing and statistics logic lives in
[`src/logic.ts`](src/logic.ts) and is unit tested; the UI is wired in [`src/main.ts`](src/main.ts).
Translations live in `src/locales/` (the English text is the key) and `src/i18n.test.ts` fails if a
string is missing or a `{placeholder}` does not match.

### Android

The Capacitor config is committed; the native project is generated on demand. Requires JDK 21 and
the Android SDK.

```sh
npm run android:add                       # once: creates android/
npm run android:sync                      # build the web app and copy it into android/
cd android && ./gradlew assembleDebug     # APK in android/app/build/outputs/apk/debug
```

The app id is `io.github.uricorn.nursingtracker`.

### CI/CD

| Workflow                                   | When         | What                                |
| ------------------------------------------ | ------------ | ----------------------------------- |
| [`ci.yml`](.github/workflows/ci.yml)       | push / PR    | lint, format check, tests, build    |
| [`pages.yml`](.github/workflows/pages.yml) | push to main | deploys the web app to GitHub Pages |

## License

[AGPL-3.0-only](LICENSE)
