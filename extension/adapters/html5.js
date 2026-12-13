/*
 * Fovea caption-source adapter: any web page's own HTML5 video (v1.12, test
 * build only).
 *
 * Many course, school, news and conference sites play an ordinary <video>
 * with standard subtitle tracks (<track kind="subtitles|captions"> WebVTT,
 * or tracks a player adds with addTextTrack). The browser itself knows which
 * cues are on screen, so Fovea can read them without knowing anything about
 * the site: it listens for the track's cuechange events and copies the
 * active cues' text into a small caption container of its own, which the
 * reader watches exactly as it watches YouTube's caption window.
 *
 * Limits: players that draw captions from their own data without a browser
 * text track (and DRM services) are not readable. Nothing is downloaded or
 * sent anywhere; Fovea reads what the page has already loaded.
 *
 * Implements the same shape as adapters/youtube.js (see there).
 */
(function (root) {
  'use strict';

  const MIN_WIDTH = 200;
  const MIN_HEIGHT = 112;
  const PLAYER_CLASS_ATTR = 'data-fovea-html5-player';
  const videoOf = new WeakMap();      // player element -> its <video>
  const bindings = new WeakMap();     // <video> -> { container, track, changed, ... }
  let lastScan = { at: 0, player: null };

  function isCaptionTrack(track) {
    return Boolean(track) && (track.kind === 'subtitles' || track.kind === 'captions');
  }

  function captionTracks(video) {
    return video?.textTracks ? Array.from(video.textTracks).filter(isCaptionTrack) : [];
  }

  function visibleArea(video) {
    const rect = video.getBoundingClientRect();
    if (rect.width < MIN_WIDTH || rect.height < MIN_HEIGHT) return 0;
    const style = video.ownerDocument?.defaultView?.getComputedStyle?.(video);
    if (style && (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)) return 0;
    return rect.width * rect.height;
  }

  /** The largest visible video on the page that has subtitle or caption tracks. */
  function mainVideo(doc) {
    let best = null;
    let bestArea = 0;
    for (const video of doc.querySelectorAll('video')) {
      if (!captionTracks(video).length && !(video.querySelector && video.querySelector('track'))) continue;
      const area = visibleArea(video);
      if (area > bestArea) { best = video; bestArea = area; }
    }
    return best;
  }

  /** WebVTT cue text without markup. A voice span (<v Mary>) becomes a speaker mark ">> MARY:". */
  function cueText(cue, lastVoice) {
    const raw = String(cue?.text || '');
    let voice = '';
    const voiceMatch = /<v(?:\.[^\s>]*)?\s+([^>]+)>/i.exec(raw);
    if (voiceMatch) voice = voiceMatch[1].trim();
    let text = raw
      .replace(/<\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?>/g, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (voice && voice !== lastVoice) text = `>> ${voice.toLocaleUpperCase()}: ${text}`;
    return { text, voice };
  }

  /** The track to read: one already showing, else the page language's, else the first. */
  function chooseTrack(video) {
    const tracks = captionTracks(video);
    if (!tracks.length) return null;
    const showing = tracks.find((track) => track.mode === 'showing');
    if (showing) return showing;
    const held = tracks.find((track) => track.mode === 'hidden');
    if (held) return held;
    const lang = String(video.ownerDocument?.documentElement?.lang || navigator.language || '').toLowerCase().split('-')[0];
    return tracks.find((track) => String(track.language || '').toLowerCase().split('-')[0] === lang) || tracks[0];
  }

  function bind(video) {
    let binding = bindings.get(video);
    if (!binding) {
      const container = video.ownerDocument.createElement('div');
      container.className = 'fovea-html5-captions';
      binding = { container, track: null, onCue: null, changed: new Map(), lastVoice: '' };
      const update = () => {
        const track = binding.track;
        const cues = track && track.activeCues ? Array.from(track.activeCues) : [];
        const parts = [];
        cues.forEach((cue) => {
          const { text, voice } = cueText(cue, binding.lastVoice);
          if (voice) binding.lastVoice = voice;
          if (text) parts.push(text);
        });
        const next = parts.join(' ');
        if (container.textContent !== next) container.textContent = next;
      };
      binding.update = update;
      binding.attach = () => {
        const track = chooseTrack(video);
        if (track === binding.track) return;
        if (binding.track && binding.onCue) binding.track.removeEventListener('cuechange', binding.onCue);
        binding.track = track;
        binding.lastVoice = '';
        binding.onCue = update;
        if (track) track.addEventListener('cuechange', update);
        update();
      };
      if (video.textTracks?.addEventListener) {
        video.textTracks.addEventListener('change', () => { binding.attach(); update(); });
        video.textTracks.addEventListener('addtrack', () => binding.attach());
      }
      bindings.set(video, binding);
    }
    binding.attach();
    return binding;
  }

  const html5 = {
    id: 'html5',
    label: 'Web video',
    navigationEvent: null,
    autoStart: false,
    messages: {
      off: 'Captions are off. Turn on the video’s subtitles (CC) to read along.',
      unavailable: 'This video has no subtitle track that Fovea can read.'
    },

    matches(location) {
      return /^https?:$/.test(String(location?.protocol || ''));
    },

    isReadingPage() {
      return Boolean(html5.findPlayer(document));
    },

    pageKind() {
      return html5.findPlayer(document) ? 'video' : null;
    },

    /** The video's parent element (the reader sits over the video inside it). */
    findPlayer(doc) {
      const now = Date.now();
      if (now - lastScan.at < 500 && (!lastScan.player || lastScan.player.isConnected)) return lastScan.player;
      const video = mainVideo(doc);
      const player = video ? (video.parentElement || video) : null;
      if (player && video) {
        videoOf.set(player, video);
        player.setAttribute(PLAYER_CLASS_ATTR, '');
      }
      lastScan = { at: now, player };
      return player;
    },

    findVideo(player) {
      const video = videoOf.get(player);
      if (video?.isConnected) return video;
      return player?.querySelector?.('video') || null;
    },

    findCaptionContainer(player) {
      const video = html5.findVideo(player);
      return video ? bind(video).container : null;
    },

    readCaptionText(container) {
      return String(container?.textContent || '').replace(/\s+/g, ' ').trim();
    },

    hasCaptionSegments(container) {
      return Boolean(container?.textContent);
    },

    /** The page draws its own captions; Fovea cannot measure them, so the reader starts low in the video. */
    captionRects() {
      return [];
    },

    controlsHovered() {
      return false;
    },

    captionsState(player) {
      const video = html5.findVideo(player);
      const tracks = captionTracks(video);
      if (!tracks.length) return video?.querySelector?.('track') ? 'unknown' : 'unavailable';
      return tracks.some((track) => track.mode === 'showing' || track.mode === 'hidden') ? 'on' : 'off';
    },

    /**
     * On: a disabled track becomes "hidden" (its cues fire, the page draws
     * nothing new). Off: only tracks Fovea changed go back to disabled.
     */
    setCaptions(player, on) {
      const video = html5.findVideo(player);
      if (!video) return false;
      const binding = bind(video);
      if (on) {
        const track = chooseTrack(video);
        if (!track || track.mode !== 'disabled') return false;
        binding.changed.set(track, track.mode);
        track.mode = 'hidden';
        binding.attach();
        return true;
      }
      let changed = false;
      for (const [track, mode] of binding.changed) {
        if (track.mode === 'hidden') { track.mode = mode; changed = true; }
      }
      binding.changed.clear();
      return changed;
    },

    /** No control bar to join: the floating Fovea button is used. */
    controlBar() {
      return null;
    },

    /** Hide the browser's own caption drawing on the video while Fovea reads. */
    hideCaptionsCss(playerClass) {
      return `[${PLAYER_CLASS_ATTR}].${playerClass} video::cue { color: transparent !important; background: transparent !important; text-shadow: none !important; }`;
    },

    videoId() {
      return '';
    },

    adShowing() {
      return false;
    },

    isShortsPlayer() {
      return false;
    }
  };

  root.FoveaAdapters = root.FoveaAdapters || {};
  root.FoveaAdapters.html5 = html5;
  if (typeof module === 'object' && module && module.exports) module.exports = html5;
})(typeof globalThis !== 'undefined' ? globalThis : this);
