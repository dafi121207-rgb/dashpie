# Phase 1.1 Preview Deployment

## Target

- Hosting: GitHub Pages (free for this public repository)
- Expected URL after the first successful deployment: https://dafi121207-rgb.github.io/dashpie/
- Build command: `GITHUB_PAGES=true npm run build`
- Output directory: `dist`
- Deployment workflow: `.github/workflows/pages.yml`

The application remains a local-first PWA. This preview is a static frontend deployment; it does not add cloud authentication, remote sync, or any Phase 2 capability.

## One-time repository setup

Before the first publish, enable GitHub Pages in the repository settings:

1. Open **Settings → Pages** for `dafi121207-rgb/dashpie`.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Save the setting.
4. Open **Actions → Deploy preview (GitHub Pages)** and run the workflow, or push a new commit to `main`.

GitHub does not allow the workflow's default `GITHUB_TOKEN` to create the repository's first Pages site. The one-time setting must be enabled by a repository administrator in the GitHub UI.

## Base-path handling

The Pages build sets `GITHUB_PAGES=true`, which makes Vite emit assets for `/dashpie/`. The HTML metadata, web app manifest, service-worker registration, and service-worker cache URLs are base-aware. Normal local development and the CI production build retain the root base `/`.

## Status

Prepared, but not published until the deployment job completes successfully and the URL above returns the built Dashpie application.
