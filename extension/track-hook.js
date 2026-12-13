/*
 * Fovea v1.8 (v1.12: one copy per language): caption-track hook. Runs in the YouTube page itself (Manifest V3
 * "world": "MAIN"), before the page's own scripts.
 *
 * When captions are on, YouTube's player downloads the whole caption track
 * for the video in one /api/timedtext request. YouTube refuses that request
 * from anyone but its own player, so Fovea never makes it: this script keeps
 * a copy of the response the player already received and hands it to Fovea's
 * content script with window.postMessage. Nothing is sent anywhere else.
 */
(function () {
  'use strict';
  if (window.__foveaTrackHook) return;
  window.__foveaTrackHook = true;

  const SOURCE = 'fovea-track-hook';
  const MAX_BYTES = 8 * 1024 * 1024;
  const cache = []; // newest last, at most 6 tracks

  function isCaptionUrl(url) {
    return typeof url === 'string' && url.indexOf('/api/timedtext') !== -1;
  }

  function post(entry) {
    try { window.postMessage({ source: SOURCE, type: 'track', track: entry }, location.origin); } catch (_) { /* ignore */ }
  }

  function keep(url, body) {
    if (typeof body !== 'string' || !body || body.length > MAX_BYTES) return;
    let json;
    try { json = JSON.parse(body); } catch (_) { return; } // not json3
    if (!json || !Array.isArray(json.events)) return;
    let params;
    try { params = new URL(url, location.href).searchParams; } catch (_) { return; }
    const entry = {
      videoId: params.get('v') || '',
      // v1.12: a translated track (Auto-translate) is in its target language.
      lang: params.get('tlang') || params.get('lang') || '',
      kind: params.get('kind') || '',
      translated: params.has('tlang'),
      receivedAt: Date.now(),
      json
    };
    if (!entry.videoId) return;
    // v1.12: one copy per video and language (dual-language mode needs two).
    const same = cache.findIndex((item) => item.videoId === entry.videoId && item.lang === entry.lang);
    if (same !== -1) cache.splice(same, 1);
    cache.push(entry);
    while (cache.length > 8) cache.shift();
    post(entry);
  }

  // Fovea's content script loads later than this hook and asks for what it missed.
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'fovea-content' || event.data.type !== 'track-request') return;
    cache.forEach(post);
  });

  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = function (input) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const result = originalFetch.apply(this, arguments);
      if (isCaptionUrl(url)) {
        result.then((response) => response.clone().text()).then((text) => keep(url, text)).catch(() => {});
      }
      return result;
    };
  }

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    const target = String(url || '');
    if (isCaptionUrl(target)) {
      this.addEventListener('load', function () {
        try {
          const type = this.responseType;
          if (type === '' || type === 'text') keep(target, this.responseText);
          else if (type === 'json' && this.response) keep(target, JSON.stringify(this.response));
        } catch (_) { /* ignore */ }
      });
    }
    return originalOpen.apply(this, arguments);
  };
})();
