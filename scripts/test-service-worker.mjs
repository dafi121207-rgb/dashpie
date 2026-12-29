import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = (await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')).replace(
  'const BUILD_ASSETS = []; // @generated',
  "const BUILD_ASSETS = ['/dashpie/assets/app.js']; // @generated",
);
const listeners = new Map();
const cacheStores = new Map();
const deletedCaches = [];
let networkOffline = false;

function makeResponse(body, status = 200, type = 'basic') {
  return {
    body,
    status,
    ok: status >= 200 && status < 300,
    type,
    clone() {
      return makeResponse(body, status, type);
    },
  };
}

function cacheKey(request) {
  return typeof request === 'string' ? request : request.url;
}

class MockCache {
  constructor() {
    this.entries = new Map();
  }
  async addAll(urls) {
    for (const url of urls) {
      this.entries.set(url, makeResponse(`cached:${url}`));
    }
  }
  async match(request) {
    const found = this.entries.get(cacheKey(request));
    return found?.clone();
  }
  async put(request, response) {
    this.entries.set(cacheKey(request), response.clone());
  }
}

const caches = {
  async open(name) {
    if (!cacheStores.has(name)) cacheStores.set(name, new MockCache());
    return cacheStores.get(name);
  },
  async keys() {
    return [...cacheStores.keys()];
  },
  async delete(name) {
    deletedCaches.push(name);
    return cacheStores.delete(name);
  },
};

cacheStores.set('dashpie-shell-v2', new MockCache());
cacheStores.set('another-app-cache', new MockCache());

const self = {
  location: {
    href: 'https://dashpie.test/dashpie/sw.js',
    origin: 'https://dashpie.test',
  },
  clients: { claim: async () => undefined },
  skipWaiting: async () => undefined,
  addEventListener(type, callback) {
    listeners.set(type, callback);
  },
};

const context = {
  self,
  caches,
  URL,
  Promise,
  Response: { error: () => makeResponse('', 0, 'error') },
  fetch: async (request) => {
    if (networkOffline) throw new Error('offline');
    return makeResponse(`network:${cacheKey(request)}`);
  },
};
vm.runInNewContext(source, context, { filename: 'public/sw.js' });

const runLifecycle = async (name) => {
  const pending = [];
  listeners.get(name)({ waitUntil(promise) { pending.push(promise); } });
  await Promise.all(pending);
};

await runLifecycle('install');
const appCache = await caches.open('dashpie-shell-v3');
const indexUrl = 'https://dashpie.test/dashpie/index.html';
assert.ok(await appCache.match(indexUrl), 'install should cache the app entry document');

await runLifecycle('activate');
assert.deepEqual(deletedCaches, ['dashpie-shell-v2'], 'activation should only delete older Dashpie caches');
assert.ok(cacheStores.has('another-app-cache'), 'activation must preserve caches owned by other apps');

networkOffline = true;
let navigationResponse;
listeners.get('fetch')({
  request: { method: 'GET', mode: 'navigate', url: 'https://dashpie.test/dashpie/notes' },
  respondWith(promise) { navigationResponse = promise; },
  waitUntil() {},
});
const offlinePage = await navigationResponse;
assert.equal(offlinePage.body, `cached:${indexUrl}`, 'offline navigation should fall back to cached index.html');

let cachedAssetResponse;
listeners.get('fetch')({
  request: { method: 'GET', mode: 'cors', url: 'https://dashpie.test/dashpie/assets/app.js' },
  respondWith(promise) { cachedAssetResponse = promise; },
  waitUntil() {},
});
assert.equal((await cachedAssetResponse).body, 'cached:https://dashpie.test/dashpie/assets/app.js');

let missingAssetResponse;
listeners.get('fetch')({
  request: { method: 'GET', mode: 'cors', url: 'https://dashpie.test/dashpie/assets/missing.css' },
  respondWith(promise) { missingAssetResponse = promise; },
  waitUntil() {},
});
assert.equal((await missingAssetResponse).type, 'error', 'missing assets must not receive HTML fallback');

let outsideScopeIntercepted = false;
listeners.get('fetch')({
  request: { method: 'GET', mode: 'cors', url: 'https://dashpie.test/another-app/data.json' },
  respondWith() { outsideScopeIntercepted = true; },
  waitUntil() {},
});
assert.equal(outsideScopeIntercepted, false, 'requests outside the Dashpie path must not be intercepted');

let postIntercepted = false;
listeners.get('fetch')({
  request: { method: 'POST', mode: 'cors', url: 'https://dashpie.test/dashpie/api' },
  respondWith() { postIntercepted = true; },
  waitUntil() {},
});
assert.equal(postIntercepted, false, 'non-GET requests must not be intercepted');

console.log('Service worker tests passed: precache, offline navigation, scoped cache cleanup, and fetch isolation.');
