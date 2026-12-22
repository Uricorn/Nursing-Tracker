# Notes for working in this repository

## Running it here

- The app is a Vite + TypeScript SPA with no backend and no network calls. All data lives in
  `localStorage` under `nursing-tracker:v1`.
- The sandbox has no Node runtime on the host. Run npm scripts inside the app container:
  `docker compose -f docker-compose.base44.yml exec -T web npm test` (same for `npm run lint`,
  `npm run format:check`, `npm run build`).
- `docker-compose.base44.yml` installs dependencies into the bind-mounted `node_modules` on
  startup and then runs `npm run dev`, so edits hot-reload. The dev server binds 0.0.0.0:3000 and
  Vite's allowed hosts come from `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`.

## Things that are easy to get wrong

- English text is the i18n key. If you change or add visible text in `index.html` (or a `t("…")`
  call in `src/main.ts` / `src/i18n.ts`), `src/i18n.test.ts` fails until every file in
  `src/locales/` has that exact key with the same `{placeholders}`.
- `public/icon-192.png` and `icon-512.png` are generated: edit `scripts/generate-icons.mjs` and run
  `npm run icons`. `public/icon.svg` is hand-written and must keep the same shapes. The artwork
  itself lives in `scripts/icon-art.mjs`, which the Android launcher icons also render from:
  `npm run android:add` runs `scripts/generate-android-icons.mjs` right after `cap add android`,
  because the generated Android project otherwise carries Capacitor's default logo.
- `public/sw.js` is a template: `__BUILD__` and `__ASSETS__` are replaced by the Vite build. It is
  registered only in production builds, so the dev server never serves stale modules.
- There is no `android/` project committed. `capacitor.config.ts` plus `npm run android:add`
  generates it when packaging the Android app (`npm run android:sync` after that).

## Verifying

`npm test` covers the timing logic (`src/logic.ts`) and the translations. For a UI change, load the
app in the preview and drive the feed timer: start, switch sides, finish, then check the Log tab.
