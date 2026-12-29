# PWA Offline Hardening

This change makes the production service worker precache the complete Vite asset output before activating. That includes bundled JavaScript, CSS, locally hosted fonts, and any imported static assets under `dist/assets/`.

## Behavior

- The build injects the actual asset paths into `dist/sw.js`; the GitHub Pages build uses the `/dashpie/` base path.
- The service worker keeps its cache within the Dashpie application path and only removes older caches whose names use the `dashpie-shell-` prefix.
- Offline navigation falls back to the cached `index.html`.
- An unavailable script, stylesheet, or font returns a failed response instead of incorrectly receiving HTML.
- The service worker only handles same-origin GET requests within its own application path.

## Verification

The build fails if no Vite assets are found, the generated precache exceeds 30 MiB, or the service worker injection marker is missing. `npm test` also runs a Node-based service worker lifecycle test covering cache installation, offline navigation, cache cleanup isolation, and request scope.

After deployment, an existing browser may need one online reload for the new service worker version (`dashpie-shell-v3`) to install and take control. Local IndexedDB data is not cleared or migrated by this change.
