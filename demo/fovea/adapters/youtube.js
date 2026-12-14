/*
 * Fovea caption-source adapter: YouTube (desktop watch pages).
 *
 * Every YouTube-specific selector and DOM assumption lives here, so the
 * reading engine and overlay never touch YouTube markup directly. YouTube's
 * DOM is undocumented and can change at any time: treat these selectors as
 * implementation details. A future adapter (for example Twitch) implements the
 * same shape and registers itself on globalThis.FoveaAdapters.
 *
 * Adapter shape:
 *   id, label
 *   findPlayer(doc)                -> player element or null
 *   findVideo(player)              -> HTMLVideoElement or null
 *   findCaptionContainer(player)   -> element to observe, or null
 *   readCaptionText(container)     -> visible caption text ('' if none)
 *   captionRects(container)        -> DOMRect[] of visible caption lines
 *   controlsHovered(player)        -> true while the pointer is on player controls
 *   captionsState(player)          -> 'on' | 'off' | 'unavailable' | 'unknown'
 *   setCaptions(player, on)        -> clicks the player's own CC button; true if clicked
 *   controlBar(player)             -> { container, before, reference } for an inline button, or null
 *   hideCaptionsCss(playerClass)   -> CSS that hides native captions while Fovea reads
 *   navigationEvent                -> event name fired on in-app navigation, or null
 *   isReadingPage(location)        -> true only where the reader should appear (v1.2)
 *   pageKind(location)             -> 'watch' | 'live' | 'shorts' | null (v1.3)
 *   isShortsPlayer(player)         -> true for the Shorts player (v1.3)
 *   videoId(location)              -> the video's id, or '' (v1.8)
 *   adShowing(player)              -> true while an ad plays in the player (v1.8)
 */
(function (root) {
  'use strict';

  const PLAYER = '#movie_player';
  // v1.3: Shorts use their own player element. Several reels stay in the page
  // at once; the one being watched carries the is-active attribute.
  const SHORTS_PLAYER = '#shorts-player';
  const ACTIVE_SHORTS_PLAYER = 'ytd-reel-video-renderer[is-active] #shorts-player';
  const CAPTION_CONTAINER = '.ytp-caption-window-container';
  const CAPTION_SEGMENT = '.ytp-caption-segment';
  const CC_BUTTON = '.ytp-subtitles-button';
  const RIGHT_CONTROLS = '.ytp-right-controls';
  const CONTROL_HOVER = '.ytp-chrome-bottom:hover, .ytp-chrome-controls:hover, .ytp-progress-bar-container:hover, .ytp-progress-bar:hover, .ytp-scrubber-container:hover';

  function isHidden(element) {
    if (!element) return true;
    if (element.hidden) return true;
    const style = element.ownerDocument?.defaultView?.getComputedStyle?.(element);
    return Boolean(style && (style.display === 'none' || style.visibility === 'hidden'));
  }

  // v1.13: when captions come on, YouTube's player shows a short notice in
  // the caption area ("English (auto-generated)" / "Click [gear] for
  // settings") using the same caption segments as real captions. Fovea read
  // it as words, so a new video could start by showing "settings". A caption
  // window is the notice if a segment holds the gear icon, or if its text is
  // the "click ... settings" hint (English and the interface languages
  // YouTube uses most). The whole window (with the track name line) is skipped.
  const CAPTION_WINDOW = '.caption-window';
  // Tight patterns, so speech such as "click the settings icon" is still read:
  // the hint is short, and only a gap for the icon sits between its parts.
  const NOTICE_TEXT = new RegExp([
    '\\b(click|tap)\\s.{0,4}\\s?for settings\\b',
    '\\b(haz clic|toca)( en)?\\s.{0,4}\\s?para (ver la |abrir la )?configuración\\b',
    '\\b(cliquez|appuyez)( sur)?\\s.{0,4}\\s?pour (afficher les |accéder aux )?paramètres\\b',
    '\\b(klicke|tippe)( auf)?\\s.{0,4}\\s?für einstellungen\\b',
    '\\b(clique|toque)( em)?\\s.{0,4}\\s?para (ver as )?configurações\\b'
  ].join('|'), 'iu');

  /** True for YouTube's own "Click [gear] for settings" hint (short text only). */
  function isPlayerNotice(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length <= 90 && NOTICE_TEXT.test(clean);
  }

  function noticeWindow(win) {
    if (win.querySelector(`${CAPTION_SEGMENT} svg, ${CAPTION_SEGMENT} img, ${CAPTION_SEGMENT} [class*="icon"]`)) return true;
    return isPlayerNotice(win.textContent);
  }

  /** The caption segments Fovea should read: every window except the player's own notice. */
  function captionSegments(container) {
    if (!container) return [];
    const windows = Array.from(container.querySelectorAll(CAPTION_WINDOW));
    if (!windows.length) {
      const all = Array.from(container.querySelectorAll(CAPTION_SEGMENT));
      return isPlayerNotice(all.map((s) => s.textContent || '').join(' ')) ? [] : all;
    }
    return windows.filter((win) => !noticeWindow(win))
      .flatMap((win) => Array.from(win.querySelectorAll(CAPTION_SEGMENT)));
  }

  const youtube = {
    id: 'youtube',
    label: 'YouTube',
    navigationEvent: 'yt-navigate-finish',

    /**
     * v1.2: Fovea appears only on pages whose main content is one video.
     * YouTube keeps a single #movie_player alive across its single-page app
     * and moves it into the hover previews on Home, Subscriptions and Search,
     * so "a player exists" is not enough. Watch pages are /watch?v=… and live
     * pages are /live/<id>. v1.3 adds Shorts pages, /shorts/<id>. The
     * miniplayer and inline previews stay excluded.
     */
    isReadingPage(location) {
      return youtube.pageKind(location) !== null;
    },

    pageKind(location) {
      if (!location) return null;
      const path = String(location.pathname || '');
      if (path === '/watch') return /(?:^|[?&])v=[^&]+/.test(String(location.search || '')) ? 'watch' : null;
      if (/^\/live\/[^/]+\/?$/.test(path)) return 'live';
      if (/^\/shorts\/[^/]+\/?$/.test(path)) return 'shorts';
      return null;
    },

    /**
     * The player for the current page. On Shorts pages the watch player
     * (#movie_player) can still be in the page, hidden, so the page kind
     * decides which player is used.
     */
    findPlayer(doc, kind) {
      if (kind === 'shorts') return doc.querySelector(ACTIVE_SHORTS_PLAYER) || doc.querySelector(SHORTS_PLAYER);
      return doc.querySelector(PLAYER);
    },

    videoId(location) {
      if (!location) return '';
      const kind = youtube.pageKind(location);
      if (kind === 'watch') return new URLSearchParams(String(location.search || '')).get('v') || '';
      const match = String(location.pathname || '').match(/^\/(?:shorts|live)\/([^/?#]+)/);
      return match ? match[1] : '';
    },

    adShowing(player) {
      return Boolean(player?.classList?.contains('ad-showing'));
    },

    isShortsPlayer(player) {
      return Boolean(player && player.id === 'shorts-player');
    },

    findVideo(player) {
      return player?.querySelector('video') || null;
    },

    findCaptionContainer(player) {
      return player?.querySelector(CAPTION_CONTAINER) || null;
    },

    readCaptionText(container) {
      if (!container) return '';
      return captionSegments(container)
        .map((segment) => segment.textContent || '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    },

    hasCaptionSegments(container) {
      return captionSegments(container).length > 0;
    },

    isPlayerNotice,

    captionRects(container) {
      if (!container) return [];
      return captionSegments(container)
        .map((segment) => segment.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
    },

    controlsHovered(player) {
      return Boolean(player?.querySelector(CONTROL_HOVER));
    },

    captionsState(player) {
      const button = player?.querySelector(CC_BUTTON);
      if (!button) return 'unknown';
      if (button.getAttribute('aria-disabled') === 'true' || button.disabled) return 'unavailable';
      if (youtube.isShortsPlayer(player)) {
        // Shorts hide the whole control bar, so the CC button is never
        // visible there. Only the button's own display rule (YouTube sets
        // display:none on it when a video has no captions) means "none".
        // Unverified on live Shorts: treat anything else as unknown-or-pressed.
        const own = button.ownerDocument?.defaultView?.getComputedStyle?.(button);
        if (button.style.display === 'none' || (own && own.display === 'none')) return 'unavailable';
      } else if (isHidden(button)) {
        return 'unavailable';
      }
      const pressed = button.getAttribute('aria-pressed');
      if (pressed === 'true') return 'on';
      if (pressed === 'false') return 'off';
      return 'unknown';
    },

    setCaptions(player, on) {
      const state = youtube.captionsState(player);
      if (state === 'unavailable' || state === 'unknown') return false;
      if ((state === 'on') === Boolean(on)) return false;
      player.querySelector(CC_BUTTON).click();
      return true;
    },

    controlBar(player) {
      // Shorts have no visible control bar: the floating Fovea button is used.
      if (youtube.isShortsPlayer(player)) return null;
      const container = player?.querySelector(RIGHT_CONTROLS);
      if (!container) return null;
      // Place the button next to the CC button, wherever YouTube nests it.
      const cc = container.querySelector(CC_BUTTON);
      // reference: a native button whose size the Fovea button copies (v1.2).
      if (cc?.parentElement) return { container: cc.parentElement, before: cc, reference: cc };
      const first = container.firstElementChild;
      return { container, before: first, reference: first?.matches?.('button') ? first : null };
    },

    hideCaptionsCss(playerClass) {
      return `${PLAYER}.${playerClass} ${CAPTION_CONTAINER}, ${SHORTS_PLAYER}.${playerClass} ${CAPTION_CONTAINER} { opacity: 0 !important; }`;
    }
  };

  root.FoveaAdapters = root.FoveaAdapters || {};
  root.FoveaAdapters.youtube = youtube;
  if (typeof module === 'object' && module && module.exports) module.exports = youtube;
})(typeof globalThis !== 'undefined' ? globalThis : this);
