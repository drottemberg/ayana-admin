# Ayana Admin

Ayana's admin frontend, built on the existing `gkManager-web` foundation and integrated with the Ayana backend.

## Requirements

- Node.js 22 (Volta is configured in `package.json`)
- npm

## Install and run

```bash
npm ci
npm run dev
```

The development server runs at `http://localhost:5173` by default.

UI implementation conventions are documented in [`docs/UI_STYLE.md`](docs/UI_STYLE.md).

## Scripts

- `npm run dev` — start Vite
- `npm run build` — type-check and build the production bundle
- `npm run preview` — preview the production bundle
- `npm run lint` — run ESLint
- `npm run mock:api` — start the copied gkManager mock API on port 3001

## Production deployment

Pushing to the `production` branch runs `.github/workflows/deploy.yml`. The
workflow builds the Vite app with the production Ayana API and Socket.IO URLs,
then uploads `dist/` to `/data/project/ayana-admin` on the production server.
The repository needs an Actions secret named `SSH_PRIVATE_KEY` containing the
unencrypted private deploy key authorized on the production server (not its
`.pub` file). Raw PEM/OpenSSH text, escaped `\n` line breaks, or Base64-encoded
PEM are accepted. The production web server should serve that directory for
`admin.ayana.club` and route unknown paths to `index.html` for client-side
routing.

## Mobile app (Capacitor)

The separate Ayana One (`club.ayana.one`) iOS and Android app packages this Vite frontend. Its web assets update through the self-hosted OTA server in `scripts/ota-server.mjs`; native plugins, permissions, signing, and `capacitor.config.ts` changes still require a new native build.

### First Ayana One store build

Copy `.env.capacitor.production.example` to the ignored `.env.capacitor.production`, then run `npm run cap:sync:production`. This builds the native bundle with `VITE_APP_ID=club.ayana.one`, the production API from `.env.production`, and the HTTPS OTA endpoint. The command syncs both `ios/` and `android/`; local `.env.capacitor` remains for device development.

For iOS, open `ios/App/App.xcodeproj` in Xcode 26 or newer, select the `App` scheme and the production team, then use **Product → Archive → Distribute App → App Store Connect**. The first release is version `1.0` (build `1`) and uses bundle ID `club.ayana.one`. Distribution signing and Associated Domains must be configured in Apple Developer.

For Android, use Android Studio's **Generate Signed App Bundle** on the `release` variant with the Play upload key. The first release is version `1.0` (code `1`) and uses package `club.ayana.one`. Back up the upload key and its passwords outside this repository. Increment `versionCode` and the iOS build number before each later store upload.

### Partner app links

The native app handles HTTPS links for `app.ayanaone.com`, `partner.ayana.club`, `partner.ayanaone.com`, and `partner.ayana1.com`. All four hosts must resolve to the Ayana One web deployment with valid HTTPS certificates and serve this project's `public/.well-known/apple-app-site-association` and `public/.well-known/assetlinks.json` at the same paths without redirects and with `application/json` content type. Configure the `ANDROID_APP_LINK_SHA256` GitHub Actions variable with the Play App Signing certificate SHA-256 (comma-separated if multiple certificates are needed); deployment adds it to `assetlinks.json`. The checked-in fingerprint is for local Android debug builds only. Enable Associated Domains for `club.ayana.one` in Apple Developer. Links opened while signed out return to their destination after login. A new native store build is required for the iOS entitlement and Android manifest changes.

### Local iPhone or Android test

The Mac and phone must be on the same network. Copy `.env.capacitor.example` to `.env.capacitor` and set the Mac's fixed LAN IP and port there. The admin example uses port `8788`, separate from the client app's `8787`. Capacitor, the OTA server, and the publish script read this file; no OTA address is embedded in application code.

Set `AYANA_OTA_ENABLED=0` in `.env.capacitor` to build Ayana One without automatic OTA checks. In that mode `AYANA_OTA_URL` is optional and the update prompt is hidden. Run `npm run cap:sync` and install the new native build over the existing app. At startup, the native app selects the bundled web build even if a previous OTA bundle is still stored on the device.

Vite reads `.env.production` for the native web bundle. Set its `VITE_API_URL`, `VITE_SOCKET_URL`, and `VITE_APP_ID` for the backend this test should use. For a backend on your Mac, use the Mac's LAN IP, not `localhost`, because the bundle runs on the phone.

For Ayana One, `VITE_APP_ID=club.ayana.one` identifies the app when registering native push tokens with the backend. The native bundle ID and OTA app ID are configured separately in `capacitor.config.ts`. Changing a `VITE_*` value is included in the next OTA publish; changing the native bundle ID requires a new iOS/Android build. Android push also requires a Firebase `google-services.json` registered for `club.ayana.one`.

```sh
cp .env.capacitor.example .env.capacitor
npm ci
npm run ota:serve
```

Keep that terminal running. In another terminal, build and open the native project, then run it on the connected phone:

```sh
npm run cap:ios
# or
npm run cap:android
```

After changing web code or `VITE_*` values, publish a higher version than `.ota/latest.json`:

```sh
npm run ota:publish -- 1.0.1
```

`ota:publish` builds the Vite bundle, packages it, and updates the local release pointer. Reopen the app to fetch it. When the banner appears, tap **Update now** to apply it without waiting for the app to go to the background. **Later** keeps the background update behavior. You can test reachability from the phone by opening the `/health` path at `AYANA_OTA_PUBLIC_URL` in its browser. The server accepts `/updates`, `/stats`, and `/bundles/*`.

`npm run cap:sync` rebuilds web assets and syncs both native projects. Use it after changing native configuration or plugins, then reinstall the app from Xcode or Android Studio. An OTA publish alone cannot change the native update URL in an already installed binary.

### Production OTA setup

The `production` workflow deploys the admin website, runs the OTA server as `ayana-one-ota` under PM2, and checks its local health endpoint on port 8788. The process and persistent bundles live in `/data/project/ayana-admin-ota`. The first deployment publishes the version in [`OTA_VERSION`](OTA_VERSION). To publish another OTA bundle, edit that file to a higher `X.Y.Z` version and push to `production`. A push without a version change deploys only the website. If the previous release was never offered to a device, its unused ZIP is removed when the new version is published. Once a release is offered through `/updates`, its ZIP is kept for existing clients.

The public reverse proxy must route `https://api.ayana.club/ota/ayana-one/health`, `/updates`, `/stats`, and `/bundles/*` to `127.0.0.1:8788`, stripping `/ota/ayana-one`. Build store binaries with `AYANA_OTA_URL=https://api.ayana.club/ota/ayana-one/updates`; an existing binary with another update URL needs a store release. The production workflow does not build or install native binaries.
