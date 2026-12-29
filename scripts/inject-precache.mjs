import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const distDirectory = resolve(projectRoot, 'dist');
const assetsDirectory = resolve(distDirectory, 'assets');
const serviceWorkerPath = resolve(distDirectory, 'sw.js');
const basePath = process.env.GITHUB_PAGES === 'true' ? '/dashpie/' : '/';

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(fullPath)));
    else if (entry.isFile() && !entry.name.endsWith('.map')) files.push(fullPath);
  }
  return files;
}

const files = (await walk(assetsDirectory)).sort();
if (files.length === 0) {
  throw new Error('No production assets found; refusing to build an offline-incomplete service worker.');
}

const assetPaths = files.map((file) => {
  const relativePath = relative(distDirectory, file).split(sep).join('/');
  return `${basePath}${relativePath.split('/').map(encodeURIComponent).join('/')}`;
});
const totalBytes = (await Promise.all(files.map(async (file) => (await stat(file)).size)))
  .reduce((sum, size) => sum + size, 0);

if (totalBytes > 30 * 1024 * 1024) {
  throw new Error(`PWA precache is too large (${(totalBytes / 1024 / 1024).toFixed(1)} MiB); review the asset list before shipping.`);
}

const serviceWorker = await readFile(serviceWorkerPath, 'utf8');
const marker = 'const BUILD_ASSETS = []; // @generated';
if (!serviceWorker.includes(marker)) {
  throw new Error('Service worker asset marker is missing or already generated.');
}

const updatedServiceWorker = serviceWorker.replace(
  marker,
  `const BUILD_ASSETS = ${JSON.stringify(assetPaths)}; // @generated`,
);
await writeFile(serviceWorkerPath, updatedServiceWorker);
console.log(`Injected ${assetPaths.length} offline assets (${(totalBytes / 1024 / 1024).toFixed(2)} MiB) for base path ${basePath}`);
