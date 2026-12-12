// Fovea live demo shim. Loaded before Fovea's own scripts on the product page.
// Gives the reader the few Chrome extension APIs it uses, kept in this page only:
// settings live in memory (and in this browser's localStorage when allowed),
// fonts load from the page's own demo/fovea/fonts folder. Nothing is sent anywhere.
(function () {
  'use strict';
  function area(name) {
    const key = 'fovea-demo-' + name;
    let data = {};
    try { data = JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) { data = {}; }
    return {
      async get(k) {
        if (k == null) return { ...data };
        const keys = Array.isArray(k) ? k : typeof k === 'string' ? [k] : Object.keys(k);
        const out = {};
        for (const x of keys) if (x in data) out[x] = data[x];
        return out;
      },
      async set(obj) {
        Object.assign(data, obj);
        try { localStorage.setItem(key, JSON.stringify(data)); } catch (_) { /* storage unavailable */ }
      },
      async remove(k) {
        for (const x of [].concat(k)) delete data[x];
        try { localStorage.setItem(key, JSON.stringify(data)); } catch (_) { /* storage unavailable */ }
      }
    };
  }
  const base = new URL('demo/fovea/', document.baseURI).href;
  const api = {
    storage: { sync: area('sync'), local: area('local') },
    runtime: {
      getURL: (file) => base + file,
      getManifest: () => ({ version: '1.11.0 (web demo)' }),
      onMessage: { addListener() {} }
    }
  };
  const existing = globalThis.chrome;
  if (existing && typeof existing === 'object') {
    try { existing.storage = api.storage; existing.runtime = api.runtime; } catch (_) { /* read-only */ }
    if (existing.storage === api.storage && existing.runtime === api.runtime) return;
  }
  try { globalThis.chrome = api; } catch (_) { /* fall through */ }
  if (globalThis.chrome !== api) Object.defineProperty(globalThis, 'chrome', { value: api, configurable: true, writable: true });

  // The extension shows its reader only on YouTube video pages. Here, this page is the "video page".
  globalThis.__foveaDemo = true;
})();
