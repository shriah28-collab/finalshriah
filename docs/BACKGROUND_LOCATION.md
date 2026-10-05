# Background Location Tracking (Salesman APK)

Continuous background GPS tracking is enabled through the native Android APK
using [`@capacitor-community/background-geolocation`](https://github.com/capacitor-community/background-geolocation).
Browsers cannot legally keep a GPS stream alive when the tab is hidden, so
the web build falls back to Web Geolocation while foregrounded and the APK
delivers the real "always-on" behavior.

## What ships in this repo

- **Plugin**: `@capacitor-community/background-geolocation` (foreground service).
- **Android permissions** added to `android/app/src/main/AndroidManifest.xml`:
  - `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`
  - `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`
  - `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `POST_NOTIFICATIONS`,
    `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`
- **Runtime**: `src/lib/location-tracker.ts` auto-detects Capacitor and:
  - starts a foreground service with a persistent notification
    `"Location tracking is active"`,
  - dedupes fixes by 25 m / 20 s,
  - queues fixes in `localStorage` when offline and drains on `online`,
  - persists an autostart marker so tracking resumes on cold-start / reboot,
  - upserts the latest snapshot into `salesman_location_status` and appends
    to `salesman_locations` for route replay / travel reports.
- **Gate**: `SalesmanLocationGate` (already wired) blocks the salesman app
  until location permission is granted.
- **Hook**: `useSalesmanTracker` auto-starts tracking on login and stops on
  logout — no user action required after the one-time permission grant.

## Building the APK

Run these on a machine with Android SDK installed (not required in the
Lovable sandbox):

```bash
bun install
bun run build           # produces the web bundle in www/
npx cap sync android    # copies web assets + merges the plugin manifest
cd android
./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

`npx cap sync android` is what wires the new plugin's Java into the APK; the
web bundle alone is not enough.

## Battery optimization

Ask the salesman (once) to disable battery optimization for the app so
Android does not kill the foreground service:

`Settings → Apps → ShRiAh ERP → Battery → Unrestricted`

You can deep-link to that screen from a button with:

```ts
import { App } from "@capacitor/app";
App.openUrlSettings?.();
// or use @capawesome/capacitor-app-settings for a direct battery deep-link
```

## Reboot resume

The plugin's foreground service is restarted automatically when the app is
next opened (the `AUTOSTART_KEY` marker in `localStorage` re-invokes
`startTracking`). Android does not allow silent auto-launch after boot for
new installs without special exemptions, so opening the app once after
reboot is expected — the salesman doesn't need to grant permission again.

## Stopping tracking

- Salesman logs out → `flushOnLogout()` runs a last sync and stops the watcher.
- Admin disables tracking → set `tracking_enabled=false` on
  `salesman_location_status`; the salesman client polls this and calls
  `stopTracking()` on the next tick (wire this in the admin control panel
  when you're ready to expose the toggle).
