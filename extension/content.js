(() => {
  'use strict';

  // Avoid duplicate injection during YouTube's client-side navigation.
  if (window.__foveaCaptionsLoaded) return;
  window.__foveaCaptionsLoaded = true;

  // Pure caption/timing/focus functions live in engine.js (loaded first).
  const E = globalThis.FoveaEngine;
  // Caption-source adapter (adapters/youtube.js). All host-page selectors live there.
  // v1.12: the web-video test build also loads adapters/html5.js on other
  // sites; YouTube always uses its own adapter.
  const ADAPTERS = globalThis.FoveaAdapters || {};
  const SOURCE = ADAPTERS.youtube || (ADAPTERS.html5?.matches?.(location) ? ADAPTERS.html5 : null);
  if (!E || !SOURCE) return;

  const HOST_ID = 'fovea-captions-host';
  const NATIVE_STYLE_ID = 'fovea-captions-native-style';

  const LATIN_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
  const LATIN_EXT_RANGE = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

  // Each colour theme sets a matching highlight colour (v1.1 fix).
  const THEME_HIGHLIGHTS = {
    warm: '#ff665d',
    'blue-yellow': '#ffe45c',
    cyan: '#36e5ff',
    mono: '#ffffff',
    'cvd-orange': '#e69f00',
    'cvd-blue': '#56b4e9'
  };

  const DEFAULTS = {
    wordsPerMinute: 300,
    timingMode: 'auto',                // saved choice: auto | cadence | manual | block (v1.4 default auto)
    contextMode: 'off',                // off | past | both | minus-one
    contextWords: 2,
    contextOpacity: 60,
    wordOpacity: 100,
    shadowStrength: 78,
    wordSizePct: 6,                    // v1.10: % of the video box (v1.9: wordSize 42 px)
    boxSize: 'auto',                   // v1.11: reader box: auto (fit the words) | custom
    boxWidthPct: 40,                   // v1.11: custom reader box width, % of the video's width
    captionBufferMs: 0,                // v1.8: 0 ms (v1.7 50, v1.6 150), the owner's choice
    blockDelayMs: 0,                   // v1.8: 0 ms (v1.7 50)
    wordHoldMs: 50,                    // v1.7: each word stays at least this long before the next replaces it
    blockBaselineWpm: 180,
    blockMaxGapSeconds: 4.5,
    blockAdaptation: 20,
    pauseMarker: true,
    pauseAfterSeconds: 3,
    announceWords: false,
    autoCaptions: true,
    blockLearn: true,                  // v1.4: learn the speaker's pace (adaptation on/off)
    blockFitLong: true,                // v1.5: speed up phrases too long for the caption rhythm
    pauseMarkerStyle: 'dots',          // v1.4: dots | brackets
    readerOn: false,
    theme: 'warm',
    fontFamily: 'montserrat',          // v1.2 default (was monospace 'default')
    captionStyle: 'pop',               // v1.2: pop | box | classic
    highlightColor: '#ff665d',
    highlightStyle: 'underline',
    focusMarker: 'underscore',         // v1.13: underscore | spaced | overscore | caret | arrow-down | dot | none
    textCase: 'as-is',                 // v1.13: as-is | lower | upper | small-caps
    customFont: '',                    // v1.13: an installed font's name, used when fontFamily is 'custom'
    // v1.6 karaoke mode (v1.7: a normal setting, and the ♪ button in the
    // reader's control bar).
    karaokeOn: false,
    karaokeStyle: 'stage',             // stage | singalong | singalong-sides | scroll
    karaokeColor: 'pink',              // pink | gold | cyan | focus
    karaokeBall: true,
    // v1.8 read-ahead lyrics: use the full caption track the player downloads.
    useCaptionTrack: true,
    readAheadMs: 0,                    // show each word this much before it is spoken (track only)
    // v1.9 conversation mode: a second focus colour after each speaker change (">>").
    conversationMode: false,
    speakerTwoColor: '#36e5ff',
    suggestModes: true,                // v1.9: offer Conversation mode / karaoke when the captions fit
    // v1.12
    expressive: true,                  // sound cues as icons, shouted words bigger
    speakerCount: 2,                   // conversation colours: 2 (v1.9), 3 or 4
    speakerThreeColor: '#f0e442',
    speakerFourColor: '#cc79a7',
    speakerNames: true,                // show "JOHN:"-style names above the reader
    secondLanguage: false,             // dual-language line under the reader
    uiLanguage: 'auto',                // interface language: auto follows the browser
    reduceMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  };

  const state = {
    player: null,
    host: null,
    negativeOverlay: null,
    shadow: null,
    captionContainer: null,
    playerObserver: null,
    captionObserver: null,
    video: null,
    enabled: false,
    paused: false,
    queue: [],
    manualHistory: [],
    focusSource: null,
    lastDelta: null,
    lastBlockDecision: null,
    lastCaptionVideoTime: null,
    diagnostics: { enabled: false, includeText: false },
    savedAnchor: null,
    prefsLoaded: false,
    ccTurnedOnByFovea: false,
    playerButton: null,
    playerButtonReference: null,
    captionStreamSeq: 0,
    pageKind: null,                    // v1.3: 'watch' | 'live' | 'shorts'
    // v1.4: timingChoice is the viewer's setting (auto | cadence | manual |
    // block); timingMode is the engine actually running (cadence | manual |
    // block). In Automatic, each video starts in cadence and may switch to
    // block once.
    timingChoice: 'auto',
    autoRun: { switched: false, overridden: false },
    paceLocked: false,                 // v1.4: the viewer set the pace by hand on this video
    toastTimer: null,
    settingsFloat: null,               // v1.3: dragged settings position (this tab only)
    settingsDrag: null,
    readerVisible: false,
    currentWord: '',
    wordShownAt: 0,                    // v1.7: performance.now() when the current word appeared
    lastCueText: '',
    lastCueTokens: [],
    captionStreamWords: [],
    hints: { videoId: '', conversation: false, karaoke: false, lyricCues: 0, lastLyricText: '' }, // v1.9
    captionStreamSpeakers: [],         // v1.9: speaker (1 or 2) of each stream word
    queueSpeakers: [],                 // v1.9: parallel to queue (Fixed WPM)
    manualHistorySpeakers: [],         // v1.9: parallel to manualHistory
    currentPeripheralContext: null,
    timer: null,
    pendingCadence: [],
    cadenceTimer: null,
    pauseTimer: null,
    lastCaptionChangeAt: 0,
    hasCaptionActivity: false,
    pauseDisplayed: false,
    manuallyPositioned: false,
    autoReaderAnchor: null,
    readerAnchor: null,
    autoAnchorFromCaptions: false,
    drag: null,
    boxResizing: false,                // v1.11: the resize-box mode is on
    boxResize: null,                   // v1.11: a resize handle being dragged
    boxFit: { em: 0, at: 0 },          // v1.11: widest recent word (em), for "Fit the words"
    playerResizeObserver: null,
    wordSize: 42,                      // v1.10: the pixel size in use now, worked out from wordSizePct
    sizeApplied: false,
    experimental: {
      timedEnabled: false,
      timedFocus: 'current',
      delayMs: 150,
      textTrackList: null,
      trackBindings: [],
      trackListBindings: [],
      processedCueKeys: new Set(),
      timedWords: [],
      timedPrecision: 'Waiting for browser caption tracks',
      timedTrackCount: 0,
      timedCueCount: 0,
      timedInlineMarkers: 0,
      lastTrackScanAt: 0,
      blockDisplayedKey: '',
      rafId: null,
      lastTimedRenderKey: '',
    },
    // v1.6 karaoke runtime state (never saved).
    karaoke: {
      rafId: null,
      renderKey: '',
      renderedLine: null,
      lastWordIndex: null,
      lastProgress: -1,
      lastDots: -1,
      lastBlockId: 0,
      blockSeq: 0,
      wordSeq: 0,
      view: null,
      needsFit: false,
      belowKey: ''
    },
    // v1.8 read-ahead lyrics runtime state (never saved).
    trackRaf: null,
    trackDisplayedKey: '',
    trackGapIndex: -1,
    ui: null,
    ...DEFAULTS
  };

  // ---------------------------------------------------------------------------
  // v1.12 interface language (i18n.js and its language files). t() turns the
  // English interface text into the chosen language; text without a
  // translation stays in English.
  // ---------------------------------------------------------------------------
  const I18N = globalThis.FoveaI18n || null;
  let activeLocale = 'en';

  function browserLanguage() {
    try {
      return chrome?.i18n?.getUILanguage?.() || navigator.language || 'en';
    } catch (_) {
      return navigator.language || 'en';
    }
  }

  function resolveLocale(preference) {
    return I18N ? I18N.resolve(preference, browserLanguage()) : 'en';
  }

  function t(text, vars) {
    if (I18N) return I18N.translate(activeLocale, text, vars);
    return vars ? String(text).replace(/\{([a-zA-Z]+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole)) : String(text);
  }

  /** Switch the interface language: the reader is rebuilt in the new language. */
  function setUiLanguage(value) {
    const next = ['auto', 'en', 'es', 'fr'].includes(value) ? value : 'auto';
    if (next === state.uiLanguage) return;
    applySettingsSnapshot({ ...preferenceSnapshot(), uiLanguage: next });
  }

  /** v1.4: split the saved timing choice into the choice and the engine mode. */
  function adoptTimingChoiceForNewVideo() {
    state.timingMode = state.timingChoice === 'auto' ? 'cadence' : state.timingChoice;
    state.autoRun = { switched: false, overridden: false };
    state.paceLocked = false;
  }

  function adoptTimingChoice() {
    const choice = ['auto', 'cadence', 'manual', 'block'].includes(state.timingMode) ? state.timingMode : 'auto';
    state.timingChoice = choice;
    state.timingMode = choice === 'auto' ? 'cadence' : choice;
  }
  adoptTimingChoice();

  // Local, bounded, opt-in diagnostics log (engine.js).
  const diagLog = E.createDiagnosticsLog(() => state.diagnostics, 1000);

  function videoTimeNow() {
    const t = Number(state.video?.currentTime);
    return Number.isFinite(t) ? Math.round(t * 1000) / 1000 : null;
  }

  function diag(type, data) {
    if (!state.diagnostics.enabled) return;
    diagLog.record(type, { videoTime: videoTimeNow(), mode: state.timingMode, ...data });
    if (state.ui?.diagCount) state.ui.diagCount.textContent = t('{n} events', { n: diagLog.size() });
  }

  function diagnosticsExport() {
    return diagLog.exportJSON({
      product: 'Fovea Captions',
      version: (typeof chrome !== 'undefined' && chrome.runtime?.getManifest?.().version) || 'unknown',
      exportedAt: new Date().toISOString(),
      note: 'Local diagnostic log. Contains no URL or account data. Caption text included only if opted in.',
      includesCaptionText: state.diagnostics.includeText,
      settings: {
        timingChoice: state.timingChoice,
        timingMode: state.timingMode,
        blockLearn: state.blockLearn,
        blockFitLong: state.blockFitLong,
        contextMode: state.contextMode,
        contextWords: state.contextWords,
        captionBufferMs: state.captionBufferMs,
        wordsPerMinute: state.wordsPerMinute,
        blockBaselineWpm: state.blockBaselineWpm,
        blockDelayMs: state.blockDelayMs,
        blockMaxGapSeconds: state.blockMaxGapSeconds,
        blockAdaptation: state.blockAdaptation
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Saved preferences (v1.1). Preferences sync with the user's Chrome profile
  // (chrome.storage.sync, like other extensions' options); the reader position
  // is per-device (chrome.storage.local). Stored values are validated by
  // E.sanitizeSettings; anything missing or corrupt falls back to defaults.
  // No caption text, URLs or viewing history are ever stored.
  // ---------------------------------------------------------------------------
  const PREFS_KEY = 'foveaSettings';
  const POSITION_KEY = 'foveaPosition';
  let prefsTimer = null;
  let positionTimer = null;

  function storageArea(name) {
    try {
      return chrome?.storage?.[name] || null;
    } catch (_) {
      return null; // extension context invalidated (extension reloaded)
    }
  }

  async function storageGet(area, key) {
    const store = storageArea(area);
    if (!store) return undefined;
    try {
      const result = await store.get(key);
      return result?.[key];
    } catch (_) {
      return undefined;
    }
  }

  async function storageSet(area, value) {
    const store = storageArea(area);
    if (!store) return false;
    try {
      await store.set(value);
      return true;
    } catch (_) {
      return false;
    }
  }

  function preferenceSnapshot() {
    const snapshot = {};
    for (const key of Object.keys(E.SETTINGS_SCHEMA)) {
      if (key in DEFAULTS) snapshot[key] = state[key];
    }
    // v1.4: save the viewer's timing choice, never the engine mode in use.
    snapshot.timingMode = state.timingChoice;
    return snapshot;
  }

  async function loadPreferences() {
    let stored = await storageGet('sync', PREFS_KEY);
    if (stored === undefined) stored = await storageGet('local', PREFS_KEY);
    Object.assign(state, E.sanitizeSettings(E.migrateSettings(stored), DEFAULTS));
    adoptTimingChoice();
    activeLocale = resolveLocale(state.uiLanguage);
    state.savedAnchor = E.sanitizePosition(await storageGet('local', POSITION_KEY));
    // v1.10: settings from v1.9 or older start again from the default size
    // and the default place (centred, low in the video, where captions sit).
    if (E.isPreTextSizeSettings(stored)) {
      state.savedAnchor = null;
      storageSet('local', { [POSITION_KEY]: null });
      savePreferencesSoon();
    }
  }

  function savePreferencesSoon() {
    if (prefsTimer) clearTimeout(prefsTimer);
    prefsTimer = window.setTimeout(async () => {
      prefsTimer = null;
      const value = { [PREFS_KEY]: preferenceSnapshot() };
      if (!(await storageSet('sync', value))) await storageSet('local', value);
    }, 400);
  }

  function savePositionSoon() {
    if (positionTimer) clearTimeout(positionTimer);
    positionTimer = window.setTimeout(() => {
      positionTimer = null;
      storageSet('local', { [POSITION_KEY]: state.savedAnchor || null });
    }, 400);
  }

  function resetAllSettings() {
    const wasOn = state.enabled;
    const player = state.player;
    Object.assign(state, E.sanitizeSettings({}, DEFAULTS));
    adoptTimingChoice();
    activeLocale = resolveLocale(state.uiLanguage);
    speakerTracker.count = state.speakerCount;
    state.autoRun = { switched: false, overridden: false };
    state.paceLocked = false;
    state.settingsFloat = null;
    state.readerOn = wasOn;
    state.savedAnchor = null;
    savePreferencesSoon();
    savePositionSoon();
    // Rebuild the interface from the default state.
    teardown();
    if (player) mount(player);
    setStatus('All settings reset to their defaults');
  }

  // ---------------------------------------------------------------------------
  // v1.12 one-tap profiles and settings files. Both replace the saved
  // settings and rebuild the reader (as Reset all settings does), keep the
  // reader on or off as it was, reopen Settings, and offer Undo.
  // ---------------------------------------------------------------------------
  function applySettingsSnapshot(settings, { message = '', undo = null } = {}) {
    const wasOn = state.enabled;
    const player = state.player;
    const settingsWereOpen = Boolean(state.ui && !state.ui.settings.hidden);
    Object.assign(state, E.sanitizeSettings(settings, DEFAULTS));
    adoptTimingChoice();
    state.autoRun = { switched: false, overridden: false };
    state.paceLocked = false;
    state.readerOn = wasOn;
    speakerTracker.count = state.speakerCount;
    activeLocale = resolveLocale(state.uiLanguage);
    savePreferencesSoon();
    teardown();
    if (player) mount(player);
    if (settingsWereOpen && state.ui) setSettingsOpen(true);
    if (message) showToast(message, undo || false);
  }

  function applyProfileByName(name) {
    const before = preferenceSnapshot();
    const next = E.applyProfile(before, name, DEFAULTS);
    if (!next) return;
    const label = state.ui?.profileButtons.find((button) => button.dataset.profile === name)?.firstChild?.textContent?.trim() || name;
    diag('setting', { profile: name });
    applySettingsSnapshot(next, {
      message: t('{profile} profile on', { profile: label }),
      undo: () => applySettingsSnapshot(before, { message: t('Settings put back') })
    });
  }

  function exportSettingsFile() {
    const version = (typeof chrome !== 'undefined' && chrome.runtime?.getManifest?.().version) || '';
    saveTextFile(E.settingsFileText(preferenceSnapshot(), version), `fovea-settings-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    setStatus(t('Settings saved to a file'));
  }

  function importSettingsFile(event) {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 256 * 1024) {
      setStatus(t('That file is not a Fovea settings file.'));
      return;
    }
    file.text().then((text) => {
      const result = E.readSettingsFile(text, DEFAULTS);
      if (!result.ok) {
        setStatus(t('That file is not a Fovea settings file.'));
        return;
      }
      const before = preferenceSnapshot();
      applySettingsSnapshot(result.settings, {
        message: t('Settings loaded from the file'),
        undo: () => applySettingsSnapshot(before, { message: t('Settings put back') })
      });
    }, () => setStatus(t('That file could not be read.')));
  }

  // ---------------------------------------------------------------------------
  // Inline player button (v1.1): a small eye icon beside YouTube's CC button,
  // styled by YouTube's own .ytp-button rules. Falls back to the floating
  // pill when the control bar cannot be found.
  // ---------------------------------------------------------------------------
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function buildEyeIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 36 36');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    // Almond eye with the iris cut out (negative space); a small dot is the focus point.
    const eye = document.createElementNS(SVG_NS, 'path');
    eye.setAttribute('fill-rule', 'evenodd');
    eye.setAttribute('d', 'M6 18 C10.5 11 25.5 11 30 18 C25.5 25 10.5 25 6 18 Z M18 12.6 A5.4 5.4 0 1 0 18 23.4 A5.4 5.4 0 1 0 18 12.6 Z');
    eye.setAttribute('fill', '#fff');
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', '18');
    dot.setAttribute('cy', '18');
    dot.setAttribute('r', '1.9');
    dot.setAttribute('class', 'fovea-eye-dot');
    svg.append(eye, dot);
    return svg;
  }

  function ensurePlayerButton() {
    if (!state.player || !state.ui) return;
    if (state.playerButton?.isConnected) return;
    const slot = SOURCE.controlBar(state.player);
    if (!slot) {
      state.ui.toggle.hidden = false;
      return;
    }
    const button = state.playerButton || document.createElement('button');
    if (!state.playerButton) {
      button.type = 'button';
      button.className = 'ytp-button fovea-player-button';
      button.appendChild(buildEyeIcon());
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleReader();
      });
      state.playerButton = button;
    }
    slot.container.insertBefore(button, slot.before || null);
    state.playerButtonReference = slot.reference || null;
    syncPlayerButtonSize();
    state.ui.toggle.hidden = true;
    syncToggleControls();
  }

  /**
   * v1.2 centring fix. v1.1 relied on YouTube's .ytp-button rules plus its own
   * flex rules; in some YouTube layouts that put the eye low and to the right
   * (baseline alignment of an inline-flex button and an extra 6px padding).
   * Now the button copies the native CC button's box and icon size, and the
   * icon is centred with inline styles that YouTube's stylesheet cannot
   * override by accident.
   */
  function syncPlayerButtonSize() {
    const button = state.playerButton;
    if (!button?.isConnected) return;
    const svg = button.querySelector('svg');
    const reference = state.playerButtonReference?.isConnected ? state.playerButtonReference : null;
    const refStyle = reference ? getComputedStyle(reference) : null;
    const refIcon = reference?.querySelector('svg');
    const iconRect = refIcon?.getBoundingClientRect();
    if (refStyle && refStyle.width && refStyle.width !== 'auto' && parseFloat(refStyle.width) > 0) {
      button.style.width = refStyle.width;
      button.style.height = refStyle.height;
    }
    button.style.display = 'inline-flex';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.padding = '0';
    button.style.verticalAlign = 'top';
    button.style.boxSizing = refStyle?.boxSizing || 'border-box';
    if (iconRect && iconRect.width > 0 && iconRect.height > 0) {
      const size = Math.round(Math.min(iconRect.width, iconRect.height));
      svg.style.width = `${size}px`;
      svg.style.height = `${size}px`;
      // YouTube's newer 24-unit icons fill more of their box than the classic
      // 36-unit ones; crop the eye's viewBox to match their visual weight.
      const vb = refIcon.getAttribute('viewBox') || '';
      svg.setAttribute('viewBox', /^0 0 24 24$/.test(vb.trim()) ? '3 3 30 30' : '0 0 36 36');
    } else {
      svg.style.width = '36px';
      svg.style.height = '36px';
      svg.setAttribute('viewBox', '0 0 36 36');
    }
    svg.style.display = 'block';
    svg.style.flex = '0 0 auto';
    svg.style.margin = '0';
  }


  // v1.3: word-by-word versus phrase caption delivery, per video (engine.js).
  const deliveryDetector = E.createDeliveryDetector();

  // Block interpolation timeline (engine.js). Reads the live settings.
  const blockTimeline = E.createBlockTimeline(() => ({
    baselineWpm: state.blockBaselineWpm,
    maxGapSeconds: state.blockMaxGapSeconds,
    // v1.4: learning pauses while the viewer has set the pace by hand.
    adaptationPercent: state.blockLearn && !state.paceLocked ? state.blockAdaptation : 0,
    fitLongBlocks: state.blockFitLong
  }));

  function addNativeCaptionStyle() {
    if (document.getElementById(NATIVE_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = NATIVE_STYLE_ID;
    style.textContent = `${SOURCE.hideCaptionsCss('fovea-hide-native-captions')}
      .fovea-player-button { display:inline-flex; align-items:center; justify-content:center; padding:0; vertical-align:top; }
      .fovea-player-button svg { display:block; flex:0 0 auto; }
      .fovea-player-button .fovea-eye-dot { fill:#fff; }
      .fovea-player-button[aria-pressed="true"] .fovea-eye-dot { fill:#ff665d; }
      .fovea-player-button:focus-visible { outline:2px solid #fff; outline-offset:-4px; }`;
    document.head.appendChild(style);
  }

  function buildInterface(player) {
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483646;pointer-events:none;';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          color:#fff; pointer-events:none;
          font-family:"YouTube Sans","Roboto",system-ui,-apple-system,"Segoe UI",Arial,sans-serif;
          --ui-surface:rgba(20,20,24,.86); --ui-surface-strong:rgb(24,24,29);
          --ui-line:rgba(255,255,255,.14); --ui-hover:rgba(255,255,255,.12);
          --ui-text:#f1f1f1; --ui-muted:rgba(241,241,241,.72); --ui-radius:16px;
        }
        * { box-sizing:border-box; }
        button,input,select { font:inherit; }
        /* Fallback on/off pill, used only when YouTube's control bar cannot be found. */
        .toggle {
          position:absolute; top:12px; left:12px; right:auto; display:inline-flex; align-items:center; gap:6px;
          border:1px solid var(--ui-line); border-radius:999px; padding:6px 12px 6px 10px;
          background:var(--ui-surface); color:var(--ui-text); font-size:12px; font-weight:600;
          cursor:pointer; pointer-events:auto; box-shadow:0 4px 16px rgba(0,0,0,.35);
          -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px);
        }
        .toggle::before { content:""; width:8px; height:8px; border-radius:50%; background:rgba(255,255,255,.45); }
        .toggle[aria-pressed="true"]::before { background:var(--orp-color,#ff665d); }
        .toggle[hidden] { display:none; }
        .panel {
          --ghost-opacity:.6; --word-opacity:1; --shadow-strength:.78; --word-size:42px; --orp-color:#ff665d;
          --foreground:#fff; --muted:rgba(255,255,255,.82);
          position:absolute; left:0; top:0; bottom:auto; transform:none; width:min(96vw,940px);
          min-height:0; padding:0 4px; border:0; border-radius:0; background:transparent;
          color:var(--foreground); box-shadow:none; text-align:center;
          pointer-events:none; user-select:none;
        }
        .panel[hidden] { display:none; }
        .panel[data-theme="blue-yellow"] { --muted:#e3edff; }
        .panel[data-theme="cyan"] { --muted:#d4fbff; }
        .panel[data-theme="mono"] { --muted:#fff; }
        .panel[data-theme="cvd-orange"] { --muted:#fff0d6; }
        .panel[data-theme="cvd-blue"] { --muted:#e1f3ff; }
        .sr-only { position:absolute!important; width:1px!important; height:1px!important; padding:0!important; margin:-1px!important; overflow:hidden!important; clip:rect(0,0,0,0)!important; white-space:nowrap!important; border:0!important; }

        /* v1.3 toast: a short, dismissible message (for example after an
           automatic timing switch). Positioned above the reader so it never
           moves the reading line. */
        .toast {
          position:absolute; bottom:calc(100% + 6px); left:50%; transform:translateX(-50%); translate:var(--shift,0px) 0; z-index:2;
          display:flex; align-items:center; gap:10px; width:max-content; max-width:min(92vw,560px,var(--video-width,100vw));
          padding:5px 5px 5px 14px; border-radius:999px; border:1px solid var(--ui-line);
          background:var(--ui-surface); color:var(--ui-text); font-size:13px; font-weight:600; line-height:18px;
          text-align:left; pointer-events:auto; box-shadow:0 6px 20px rgba(0,0,0,.35);
          -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px);
        }
        .toast[hidden] { display:none; }
        /* v1.9 suggestion: same chip as the toast, with Turn on / Not now. */
        .suggest { z-index:3; }
        .suggest .suggest-on { background:var(--orp-color); border-color:var(--orp-color); color:var(--orp-contrast,#111); }
        .suggest[data-kind="conversation"] .suggest-on { background:var(--speaker-two-color,#36e5ff); border-color:var(--speaker-two-color,#36e5ff); color:var(--speaker-two-contrast,#111); }
        .suggest[data-kind="karaoke"] .suggest-on { background:#ff4fb8; border-color:#ff4fb8; color:#fff; }
        /* v1.9 the mode button (karaoke button) also offers Conversation mode;
           its icon and colour follow the mode in use. */
        .karaoke-toggle .icon-conversation { display:none; }
        .karaoke-toggle[data-mode="conversation"] .icon-music { display:none; }
        .karaoke-toggle[data-mode="conversation"] .icon-conversation { display:block; }
        .karaoke-toggle[data-mode="conversation"] { color:var(--speaker-two-color,#36e5ff); background:rgba(54,229,255,.18); }
        .karaoke-menu-title.sub { margin-top:4px; }
        .toast .text-button { min-height:28px; padding:4px 12px; }
        /* Status: hidden until hover; notices appear as a small glass chip. */
        .status {
          pointer-events:none; width:max-content; max-width:min(92vw,560px,var(--video-width,100vw)); min-height:20px; margin:0 0 6px; padding:2px 10px;
          position:relative; left:50%; translate:calc(-50% + var(--shift,0px)) 0;
          border-radius:999px; color:var(--ui-muted); font-size:11px; line-height:16px; letter-spacing:.01em;
          opacity:0; transition:opacity .16s ease; text-shadow:0 1px 3px rgba(0,0,0,.9);
        }
        .panel:hover .status, .panel:focus-within .status { opacity:1; }
        .status.notice {
          opacity:1; color:var(--ui-text); font-size:13px; font-weight:600; line-height:18px; padding:5px 14px;
          background:var(--ui-surface); border:1px solid var(--ui-line); text-shadow:none;
          -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px);
        }

        /* Reading line */
        .ghost-window {
          display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(9ch,2.7fr) minmax(0,1fr) minmax(0,1fr);
          align-items:center; gap:clamp(3px,calc(var(--word-size) * .2),24px); width:100%; min-height:max(36px,calc(var(--word-size) * 1.48)); margin:0 auto 6px;
          position:relative; overflow:visible; cursor:grab; touch-action:none; user-select:none; pointer-events:auto;
          border-radius:14px; transition:background-color .16s ease;
        }
        .panel:hover .ghost-window { background:rgba(0,0,0,.08); }
        .ghost-window::after { content:""; position:absolute; top:100%; left:0; width:100%; height:18px; }
        .panel.dragging .ghost-window { cursor:grabbing; }
        /* v1.11 resize-box mode: a dashed frame with handles on the sides
           (width) and corners (width and text size), and a bar under it. */
        .box-frame { display:none; position:absolute; inset:-5px; border:2px dashed rgba(255,255,255,.9); border-radius:16px; pointer-events:none; box-shadow:0 0 0 1px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.55); }
        .panel.box-resizing .box-frame { display:block; }
        .panel.box-resizing .ghost-window { background:rgba(0,0,0,.28); }
        .panel.box-resizing .control-dock, .panel.box-resizing .status { display:none; }
        .box-handle { position:absolute; width:16px; height:16px; margin:0; padding:0; border:2px solid #111; border-radius:50%; background:#fff; pointer-events:auto; touch-action:none; box-shadow:0 0 0 2px var(--orp-color); }
        .box-handle[data-edge="w"], .box-handle[data-edge="e"] { top:50%; width:12px; height:34px; margin-top:-17px; border-radius:6px; cursor:ew-resize; }
        .box-handle[data-edge="w"] { left:-8px; }
        .box-handle[data-edge="e"] { right:-8px; }
        .box-handle[data-edge="nw"] { left:-9px; top:-9px; cursor:nwse-resize; }
        .box-handle[data-edge="ne"] { right:-9px; top:-9px; cursor:nesw-resize; }
        .box-handle[data-edge="sw"] { left:-9px; bottom:-9px; cursor:nesw-resize; }
        .box-handle[data-edge="se"] { right:-9px; bottom:-9px; cursor:nwse-resize; }
        .resize-bar {
          position:absolute; top:calc(100% + 16px); left:50%; transform:translateX(-50%); translate:var(--shift,0px) 0; z-index:3;
          display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:8px; width:max-content; max-width:min(92vw,560px,var(--video-width,100vw));
          padding:6px 6px 6px 14px; border-radius:18px; border:1px solid var(--ui-line);
          background:var(--ui-surface); color:var(--ui-text); font-size:12px; font-weight:600; line-height:17px;
          text-align:left; pointer-events:auto; box-shadow:0 6px 20px rgba(0,0,0,.35);
          -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px);
        }
        .resize-bar[hidden] { display:none; }
        .resize-bar .text-button { min-height:28px; padding:4px 12px; }
        .resize-bar .resize-done { background:var(--orp-color); border-color:var(--orp-color); color:var(--orp-contrast,#111); }
        .resize-bar .resize-fit[aria-pressed="true"] { box-shadow:inset 0 0 0 1px var(--orp-color); }
        .resize-size { color:var(--ui-muted); font-variant-numeric:tabular-nums; }
        .ghost-word {
          min-width:0; overflow:hidden; color:var(--foreground); font-size:max(11px,calc(var(--word-size) * .45)); font-weight:600;
          line-height:1.25; white-space:nowrap; text-overflow:ellipsis; text-shadow:0 2px 5px rgba(0,0,0,.92);
          padding:.12em .1em;
        }
        .ghost-word.left { text-align:right; }
        .ghost-word.right { text-align:left; }
        .ghost-word.near { opacity:var(--ghost-opacity); }
        .ghost-word.far { opacity:calc(var(--ghost-opacity)*.72); }
        .ghost-word:empty { visibility:hidden; }
        .current-word {
          display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); align-items:center;
          min-width:0; color:var(--foreground); opacity:var(--word-opacity);
          font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
          font-size:var(--word-size); font-weight:760; line-height:1.12; white-space:nowrap; font-variant-ligatures:none;
          text-shadow:0 2px 6px rgba(0,0,0,var(--shadow-strength));
          transform-origin:50% 60%;
        }
        .panel[data-font="montserrat"] .current-word, .panel[data-font="montserrat"] .ghost-word, .panel[data-font="montserrat"] .karaoke {
          font-family:"Fovea Montserrat","Arial Black",Arial,Helvetica,sans-serif;
        }
        .panel[data-font="lexend"] .current-word, .panel[data-font="lexend"] .ghost-word, .panel[data-font="lexend"] .karaoke {
          font-family:"Fovea Lexend",Arial,Helvetica,sans-serif; letter-spacing:.01em;
        }
        .panel[data-font="atkinson"] .current-word, .panel[data-font="atkinson"] .ghost-word, .panel[data-font="atkinson"] .karaoke {
          font-family:"Fovea Atkinson Hyperlegible",Arial,Helvetica,sans-serif;
        }
        .panel[data-font="andika"] .current-word, .panel[data-font="andika"] .ghost-word, .panel[data-font="andika"] .karaoke {
          font-family:"Fovea Andika",Arial,Helvetica,sans-serif;
        }
        .panel[data-font="opendyslexic"] .current-word, .panel[data-font="opendyslexic"] .ghost-word, .panel[data-font="opendyslexic"] .karaoke {
          font-family:"Fovea OpenDyslexic",Arial,Helvetica,sans-serif;
        }
        /* v1.3: the text before the focus letter always grows leftwards, even
           when it is wider than its column (narrow players such as Shorts).
           Plain right-aligned text overflows to the right instead and would
           run under the focus letter. */
        .before { text-align:right; display:flex; justify-content:flex-end; white-space:pre; }
        /* v1.3: with side words off, the word gets the reader's full width. */
        .panel[data-context="off"] .ghost-window { grid-template-columns:minmax(0,1fr); }
        .panel[data-context="off"] .ghost-word { display:none; }
        .after { text-align:left; }
        /* v1.9 conversation mode: the second speaker's words use the second colour. */
        .panel[data-speaker="2"] .current-word { --orp-color:var(--speaker-two-color,#36e5ff); --orp-contrast:var(--speaker-two-contrast,#111); }
        /* v1.12: third and fourth speakers, and the speaker's name above the word. */
        .panel[data-speaker="3"] .current-word { --orp-color:var(--speaker-three-color,#f0e442); --orp-contrast:var(--speaker-three-contrast,#111); }
        .panel[data-speaker="4"] .current-word { --orp-color:var(--speaker-four-color,#cc79a7); --orp-contrast:var(--speaker-four-contrast,#111); }
        .speaker-name {
          position:absolute; bottom:calc(100% - .1em); left:50%; translate:-50% 0; z-index:1; pointer-events:none;
          padding:.05em .6em .1em; border-radius:999px; background:rgba(0,0,0,.62); color:var(--orp-color);
          font-family:Arial,Helvetica,sans-serif; font-size:max(11px,calc(var(--word-size) * .3)); font-weight:700; line-height:1.3; white-space:nowrap;
          text-shadow:none; -webkit-text-stroke:0;
        }
        .speaker-name:empty, .speaker-name[hidden] { display:none; }
        .panel[data-speaker="2"] .speaker-name { color:var(--speaker-two-color,#36e5ff); }
        .panel[data-speaker="3"] .speaker-name { color:var(--speaker-three-color,#f0e442); }
        .panel[data-speaker="4"] .speaker-name { color:var(--speaker-four-color,#cc79a7); }
        /* v1.12 expressive captions: a shouted word lands bigger; a sound cue
           shows its icon in the focus spot with its words small beside it. */
        .current-word[data-emphasis="loud"] { font-size:calc(var(--word-size) * 1.2); letter-spacing:.01em; }
        .current-word[data-cue] .orp { color:inherit; background:transparent!important; text-decoration:none; -webkit-text-stroke:0; padding:0 .08em; }
        .current-word[data-cue] .after { font-size:.55em; font-weight:700; font-style:italic; opacity:.9; padding-inline-start:.3em; align-self:center; }
        /* v1.12 right-to-left captions: the grid and side words mirror. */
        .ghost-window[dir="rtl"] .ghost-word.left { text-align:left; }
        .ghost-window[dir="rtl"] .ghost-word.right { text-align:right; }
        .ghost-window[dir="rtl"] .after { text-align:right; }
        .panel[data-style="box"] .ghost-window[dir="rtl"] .before { padding-left:0!important; padding-right:.34em!important; border-radius:0 .3em .3em 0; }
        .panel[data-style="box"] .ghost-window[dir="rtl"] .after { padding-right:0!important; padding-left:.34em!important; border-radius:.3em 0 0 .3em; }
        /* v1.12 dual language: the second language's line under the reader. */
        .second-line {
          pointer-events:none; width:max-content; max-width:min(92vw,var(--video-width,100vw)); margin:2px 0 4px; padding:.15em .7em .2em;
          position:relative; left:50%; translate:calc(-50% + var(--shift,0px)) 0;
          border-radius:.4em; background:rgba(0,0,0,.6); color:#fff; text-align:center; white-space:normal;
          font-family:Arial,Helvetica,sans-serif; font-size:max(12px,calc(var(--word-size) * .38)); font-weight:600; line-height:1.3;
          text-shadow:0 1px 2px rgba(0,0,0,.8);
        }
        .second-line[hidden], .panel[data-karaoke] .second-line { display:none; }
        .orp { color:var(--orp-color); text-align:center; text-decoration:none; background:transparent; border-radius:0; text-shadow:0 1px 5px rgba(0,0,0,.95); }

        /* v1.13 focus marker. One element for every caption style, placed from
           the reader's text size and the font's own measurements (set by
           updateMarkerMetrics), not from the focus letter's glyph, so it stays
           on one fixed line from word to word: it does not take part in the
           landing "pop", in a shouted word's bigger size, or in a long word
           shrinking to fit. It sits below the font's lowest descender (g, j,
           p, q, y) with a small gap, and its thickness matches the letters'
           strokes, with the same dark edge as the Bold outline. The gap is
           measured between the letters' outline and the marker's edge.
           --fm-desc / --fm-asc: centre of the word to the bottom of the
           descenders / top of the ascenders, as a share of the text size. */
        .current-word { position:relative; }
        .panel {
          --fm-desc:.5; --fm-asc:.5; --mark-gap:.075; --mark-t:.13; --mark-w:.62;
          --mark-edge:calc(var(--word-size) * .075 * var(--shadow-strength));
        }
        .panel[data-marker="spaced"] { --mark-gap:.2; }
        .panel[data-style="box"] { --mark-edge:0px; }
        .panel[data-style="classic"] { --mark-edge:calc(var(--word-size) * .025); }
        .focus-mark {
          display:none; position:absolute; left:50%; translate:-50% 0; pointer-events:none; z-index:1;
          width:calc(var(--word-size) * var(--mark-w)); height:calc(var(--word-size) * var(--mark-t));
          top:calc(50% + (var(--fm-desc) + var(--mark-gap)) * var(--word-size) + 2 * var(--mark-edge));
          border-radius:calc(var(--word-size) * .03); background:var(--orp-color);
          box-shadow:0 0 0 var(--mark-edge) rgba(0,0,0,.9);
        }
        .panel[data-marker="underscore"] .focus-mark, .panel[data-marker="spaced"] .focus-mark,
        .panel[data-marker="overscore"] .focus-mark, .panel[data-marker="caret"] .focus-mark,
        .panel[data-marker="arrow-down"] .focus-mark, .panel[data-marker="dot"] .focus-mark { display:block; }
        .panel[data-marker="overscore"] .focus-mark, .panel[data-marker="arrow-down"] .focus-mark {
          top:auto; bottom:calc(50% + (var(--fm-asc) + var(--mark-gap)) * var(--word-size) + 2 * var(--mark-edge));
        }
        /* Arrows are a chevron drawn in the focus colour (the same shape in
           every font), ^ under the letter or v above it; the edge is a drop shadow. */
        .panel[data-marker="caret"] .focus-mark, .panel[data-marker="arrow-down"] .focus-mark {
          width:calc(var(--word-size) * .5); height:calc(var(--word-size) * .3); border-radius:0;
          background:transparent; box-shadow:none;
          filter:drop-shadow(0 0 calc(var(--mark-edge) * .8) rgba(0,0,0,.95)) drop-shadow(0 0 calc(var(--mark-edge) * .4) rgba(0,0,0,.95));
        }
        .panel[data-marker="caret"] .focus-mark::after, .panel[data-marker="arrow-down"] .focus-mark::after {
          content:""; position:absolute; inset:0; background:var(--orp-color);
          clip-path:polygon(50% 0, 100% 64%, 80% 100%, 50% 54%, 20% 100%, 0 64%);
        }
        .panel[data-marker="arrow-down"] .focus-mark::after { clip-path:polygon(0 36%, 20% 0, 50% 46%, 80% 0, 100% 36%, 50% 100%); }
        .panel[data-marker="dot"] .focus-mark {
          width:calc(var(--word-size) * .2); height:calc(var(--word-size) * .2); border-radius:50%;
        }
        /* Room for a marker further from the word. */
        .panel[data-marker="spaced"] .ghost-window, .panel[data-marker="dot"] .ghost-window,
        .panel[data-marker="arrow-down"] .ghost-window, .panel[data-marker="caret"] .ghost-window { min-height:max(36px,calc(var(--word-size) * 1.75)); }
        /* No marker for a sound cue, music, an empty reader, or the block and
           negative-letter styles (the block already marks the letter). */
        .current-word[data-cue] .focus-mark, .current-word[data-empty] .focus-mark,
        .panel[data-highlight-style="inverted"] .focus-mark, .panel[data-highlight-style="negative-character"] .focus-mark,
        .panel[data-highlight-style="negative-block"] .focus-mark { display:none!important; }
        /* A shouted word grows away from the marker, so the marker never moves
           and the bigger letters never reach it. */
        .current-word[data-emphasis="loud"] { top:calc(-.2 * var(--fm-desc) * var(--word-size)); }
        .current-word[data-emphasis="loud"] .focus-mark { margin-top:calc(.2 * var(--fm-desc) * var(--word-size)); }
        .panel[data-marker="overscore"] .current-word[data-emphasis="loud"], .panel[data-marker="arrow-down"] .current-word[data-emphasis="loud"] { top:calc(.2 * var(--fm-asc) * var(--word-size)); }
        .panel[data-marker="overscore"] .current-word[data-emphasis="loud"] .focus-mark, .panel[data-marker="arrow-down"] .current-word[data-emphasis="loud"] .focus-mark { margin-top:0; margin-bottom:calc(.2 * var(--fm-asc) * var(--word-size)); }
        /* v1.13 letter case for the reader's words (the focus letter is chosen from the words as written). */
        .panel[data-case="lower"] .current-word, .panel[data-case="lower"] .ghost-word { text-transform:lowercase; }
        .panel[data-case="upper"] .current-word, .panel[data-case="upper"] .ghost-word { text-transform:uppercase; }
        .panel[data-case="small-caps"] .current-word, .panel[data-case="small-caps"] .ghost-word { font-variant-caps:small-caps; }
        .panel[data-font="custom"] .current-word, .panel[data-font="custom"] .ghost-word, .panel[data-font="custom"] .karaoke {
          font-family:var(--custom-font,"Fovea Montserrat"),"Fovea Montserrat",Arial,Helvetica,sans-serif;
        }

        /* v1.2 caption styles. "Bold outline" follows short-form video captions
           (TikTok, Reels, Shorts): heavy sans, white fill, thick black outline,
           soft drop shadow, coloured focus letter. "Caption box" follows those
           apps' auto-caption look: the word on a dark rounded box. "Classic"
           is the v1.1 look. Outline/box strength follows the strength slider. */
        .panel[data-style="pop"] .current-word {
          font-weight:800; line-height:1.18; letter-spacing:.005em;
          -webkit-text-stroke:calc(.15em * var(--shadow-strength)) #000; paint-order:stroke fill;
          text-shadow:0 .05em .12em rgba(0,0,0,calc(.9 * var(--shadow-strength))), 0 0 .45em rgba(0,0,0,calc(.35 * var(--shadow-strength)));
        }
        .panel[data-style="pop"] .ghost-word {
          font-weight:800; -webkit-text-stroke:calc(.16em * var(--shadow-strength)) #000; paint-order:stroke fill;
          text-shadow:0 .05em .12em rgba(0,0,0,calc(.8 * var(--shadow-strength)));
        }
        .panel[data-style="pop"] .orp { text-shadow:inherit; }
        .panel[data-style="box"] .current-word { font-weight:800; line-height:1.2; text-shadow:none; -webkit-text-stroke:0; }
        .panel[data-style="box"] .current-word > span {
          background:rgba(0,0,0,calc(.55 + .4 * var(--shadow-strength))); padding:.04em 0 .1em;
          -webkit-box-decoration-break:clone; box-decoration-break:clone;
        }
        .panel[data-style="box"] .before { justify-self:end; padding-left:.34em!important; border-radius:.3em 0 0 .3em; }
        .panel[data-style="box"] .after { justify-self:start; padding-right:.34em!important; border-radius:0 .3em .3em 0; }
        .panel[data-style="box"] .orp { text-shadow:none; }
        .panel[data-style="box"] .current-word[data-empty] > span { background:transparent; }
        .panel[data-style="box"] .ghost-word { font-weight:700; text-shadow:0 1px 3px rgba(0,0,0,.95), 0 0 8px rgba(0,0,0,.6); }

        .panel[data-highlight-style="inverted"] .orp {
          color:var(--orp-contrast,#111); background:var(--orp-color)!important; text-decoration:none; -webkit-text-stroke:0;
          text-shadow:none; border-radius:.12em; padding:0 .08em; line-height:1.02;
        }
        /* Negative styles are drawn by a light-DOM overlay so blend modes can
           sample the actual video/page backdrop outside this shadow root. */
        .panel[data-highlight-style="negative-character"] .orp,
        .panel[data-highlight-style="negative-block"] .orp {
          color:transparent; background:transparent; text-decoration:none; -webkit-text-stroke:0;
          text-shadow:none; border-radius:0; padding:0; line-height:1.02;
        }
        /* v1.3 whole-word negatives: the overlay draws every letter; the panel
           keeps only the focus marker (v1.13) so the focus point stays marked. */
        .panel[data-highlight-style="negative-word"] .current-word,
        .panel[data-highlight-style="negative-word-block"] .current-word { text-shadow:none; -webkit-text-stroke:0; }
        .panel[data-highlight-style="negative-word"] .current-word > span,
        .panel[data-highlight-style="negative-word-block"] .current-word > span {
          color:transparent; -webkit-text-stroke:0; text-shadow:none; background:transparent!important;
        }


        /* v1.6 karaoke mode (hidden extra). Drawn inside the reading row, so
           it uses the reader's position, dragging and controls. The reader's
           own word is hidden while karaoke is on. */
        .karaoke {
          display:none; position:relative; width:100%; text-align:center; white-space:nowrap; pointer-events:none;
          --k-sung:#ff4fb8; --k-ball:#7fe8ff; --p:0;
          font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-weight:800; line-height:1.2;
          color:#fff; font-variant-ligatures:none;
        }
        .panel[data-karaoke] .ghost-window { display:block; min-height:0; }
        .panel[data-karaoke] .ghost-word, .panel[data-karaoke] .current-word, .panel[data-karaoke] .gap-marker { display:none!important; }
        .panel[data-karaoke] .karaoke { display:block; }
        .panel[data-karaoke-color="gold"] .karaoke { --k-sung:#ffd84d; --k-ball:#ff4fb8; }
        .panel[data-karaoke-color="cyan"] .karaoke { --k-sung:#7fe8ff; --k-ball:#ff4fb8; }
        .panel[data-karaoke-color="focus"] .karaoke { --k-sung:var(--orp-color); }
        .karaoke[data-empty] .k-above, .karaoke[data-empty] .k-main, .karaoke[data-empty] .k-below { visibility:hidden; }
        .panel[data-karaoke="stage"] .karaoke[data-empty] { background:transparent; }
        .k-above, .k-main, .k-below { position:relative; }
        .k-line { position:relative; display:inline-block; }
        .k-small { display:block; overflow:hidden; text-overflow:ellipsis; }
        .kw { position:relative; display:inline-block; white-space:pre; }
        .kw-base, .kw-fill, .k-small, .k-side {
          -webkit-text-stroke:calc(.13em * var(--shadow-strength)) #000; paint-order:stroke fill;
        }
        .kw-base, .k-small, .k-side { text-shadow:0 .05em .12em rgba(0,0,0,calc(.85 * var(--shadow-strength))); }
        .kw-fill {
          position:absolute; left:0; top:0; color:var(--k-sung); text-shadow:none;
          clip-path:polygon(-20% -40%, calc(var(--p) * 100%) -40%, calc(var(--p) * 100%) 140%, -20% 140%);
        }
        .kw[data-s="sung"] .kw-fill { clip-path:none; }
        .kw[data-s="todo"] .kw-fill { visibility:hidden; }
        /* Stage: the whole line in a dark box, a colour sweep and a bouncing ball. */
        .panel[data-karaoke="stage"] .karaoke {
          width:fit-content; max-width:100%; margin:0 auto; padding:.62em .85em .4em;
          border-radius:.4em; background:rgba(10,4,20,calc(.4 + .4 * var(--shadow-strength)));
          font-size:calc(var(--word-size) * .9);
        }
        .panel[data-karaoke="stage"] .kw[data-s="sung"] .kw-fill, .panel[data-karaoke="stage"] .kw[data-s="active"] .kw-fill {
          filter:drop-shadow(0 0 .14em color-mix(in srgb, var(--k-sung) 65%, transparent));
        }
        .panel[data-karaoke="stage"] .k-below { font-size:.6em; color:rgba(255,255,255,.62); margin-top:.3em; min-height:1.2em; }
        .k-ball {
          position:absolute; left:0; top:-.36em; width:.28em; height:.28em; margin-left:-.14em; border-radius:50%;
          background:var(--k-ball); box-shadow:0 0 .3em var(--k-ball), 0 0 0 .035em rgba(0,0,0,.7);
          transform:translate(var(--bx,0px), var(--by,0px)); will-change:transform;
        }
        .panel[data-karaoke-ball="off"] .k-ball, .panel.reduce-motion .k-ball { display:none; }
        /* Sing-along word: one big word filling as it is sung, with its
           syllables as dots. Either the line above, or the words either side. */
        .panel[data-karaoke^="singalong"] .karaoke { font-size:var(--word-size); }
        .panel[data-karaoke="singalong"] .k-above {
          position:absolute; bottom:100%; left:0; right:0; margin-bottom:.15em; font-size:max(12px,.42em);
        }
        .k-strip .kw-base { color:rgba(255,255,255,.72); }
        .k-strip .kw[data-s="sung"] .kw-base, .k-strip .kw[data-s="active"] .kw-base { color:var(--k-sung); }
        .k-strip .kw[data-s="active"] { text-decoration:underline; text-decoration-color:var(--k-sung); text-decoration-thickness:.12em; text-underline-offset:.2em; }
        .k-strip .kw-fill { display:none; }
        .k-row { display:flex; align-items:baseline; justify-content:center; gap:.45em; }
        .k-side { flex:1 1 0; min-width:0; overflow:hidden; text-overflow:ellipsis; font-size:.6em; opacity:var(--ghost-opacity); }
        .k-side.left { text-align:right; }
        .k-side.right { text-align:left; }
        .k-big { flex:0 0 auto; }
        .k-orp { position:relative; }
        .kw-base .k-orp::after {
          content:""; position:absolute; left:0; right:0; bottom:.02em; height:.08em; border-radius:.04em;
          background:var(--orp-color); box-shadow:0 0 0 calc(.025em * var(--shadow-strength)) rgba(0,0,0,.9);
        }
        .k-dots { display:flex; justify-content:center; gap:.2em; min-height:.3em; margin-top:.1em; }
        .k-dots i { display:block; width:.16em; height:.16em; border-radius:50%; background:rgba(255,255,255,.4); box-shadow:0 0 0 .025em rgba(0,0,0,.7); }
        .k-dots i.on { background:var(--k-sung); }
        /* Lyric scroll: lines roll upwards; sung words take the colour and the
           word being sung glows. Earlier lines sit above the reading line. */
        .panel[data-karaoke="scroll"] .karaoke { font-size:calc(var(--word-size) * .9); }
        .panel[data-karaoke="scroll"] .k-above {
          position:absolute; bottom:100%; left:0; right:0; margin-bottom:.1em; font-size:.56em; color:rgba(255,255,255,.5);
        }
        .panel[data-karaoke="scroll"] .k-above .k-small:first-child { opacity:.55; }
        .panel[data-karaoke="scroll"] .k-below { font-size:.56em; color:rgba(255,255,255,.58); min-height:1.2em; margin-top:.12em; }
        .panel[data-karaoke="scroll"] .kw-fill { display:none; }
        .panel[data-karaoke="scroll"] .kw { margin:0 .06em; transition:transform .18s ease; }
        .panel[data-karaoke="scroll"] .kw[data-s="todo"] .kw-base { color:rgba(255,255,255,.62); }
        .panel[data-karaoke="scroll"] .kw[data-s="sung"] .kw-base { color:var(--k-sung); }
        .panel[data-karaoke="scroll"] .kw[data-s="active"] { transform:scale(1.1); }
        .panel[data-karaoke="scroll"] .kw[data-s="active"] .kw-base { color:#fff; text-shadow:0 0 .3em var(--k-sung), 0 .05em .12em rgba(0,0,0,.9); }
        .panel.reduce-motion[data-karaoke="scroll"] .kw[data-s="active"] { transform:none; }
        /* Instrumental break (a caption gap): three notes in place of the line. */
        .k-rest { display:none; position:absolute; inset:0; align-items:center; justify-content:center; gap:.6em; color:var(--k-sung); font-size:.8em; -webkit-text-stroke:calc(.1em * var(--shadow-strength)) #000; paint-order:stroke fill; }
        .panel[data-karaoke-rest] .k-rest { display:flex; }
        .panel[data-karaoke-rest] .k-above, .panel[data-karaoke-rest] .k-main, .panel[data-karaoke-rest] .k-below { visibility:hidden; }
        .k-rest span { animation:fovea-breathe 2.4s ease-in-out infinite alternate; }
        .k-rest span:nth-child(2) { animation-delay:.4s; }
        .k-rest span:nth-child(3) { animation-delay:.8s; }
        .group[hidden] { display:none!important; }
        /* v1.7 karaoke button (♪) beside Settings, with a style menu. */
        .karaoke-menu-wrap { position:relative; display:inline-flex; }
        .karaoke-toggle[data-on="true"] { color:#ff7ccc; background:rgba(255,79,184,.24); }
        .karaoke-menu {
          position:absolute; bottom:calc(100% + 10px); right:-44px; z-index:4; display:flex; flex-direction:column; gap:1px;
          min-width:268px; padding:6px; border:1px solid var(--ui-line); border-radius:14px; background:var(--ui-surface-strong);
          box-shadow:0 12px 32px rgba(0,0,0,.5); text-align:left;
        }
        .karaoke-menu[hidden] { display:none; }
        .karaoke-menu-title { margin:2px 10px 4px; color:var(--ui-muted); font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
        .karaoke-menu button {
          position:relative; min-height:32px; padding:6px 12px 6px 32px; border:0; border-radius:9px; background:transparent;
          color:var(--ui-text); font-size:13px; text-align:left; cursor:pointer; white-space:nowrap;
        }
        .karaoke-menu button:hover, .karaoke-menu button:focus-visible { background:var(--ui-hover); }
        .karaoke-menu button[aria-checked="true"] { font-weight:700; }
        .karaoke-menu button[aria-checked="true"]::before { content:"✓"; position:absolute; left:12px; color:#ff7ccc; }
        .panel.karaoke-menu-open .control-dock { opacity:1; visibility:visible; transform:translateY(0); pointer-events:auto; }
        /* v1.7: music cues ([Music]) and ♪ marks show three notes, not text. */
        .panel[data-gap="notes"] .gap-marker { display:flex; gap:.35em; }
        .panel[data-gap="notes"] .gap-marker i {
          width:auto; height:auto; background:none; box-shadow:none; font-style:normal; font-size:.62em; line-height:1;
          color:var(--foreground); opacity:.85; -webkit-text-stroke:calc(.1em * var(--shadow-strength)) #000; paint-order:stroke fill;
        }
        .panel[data-gap="notes"] .gap-marker i::before { content:"♪"; }
        .k-small.k-rest-line { letter-spacing:.3em; }
        .toast-undo[hidden] { display:none; }

        .experiment-preview {
          display:flex; flex-direction:column; gap:5px; width:min(94%,860px); margin:4px auto 7px;
          padding:0; pointer-events:none; text-shadow:0 1px 4px rgba(0,0,0,.9);
        }
        .experiment-preview[hidden] { display:none; }
        .experiment-lane { display:grid; grid-template-columns:118px minmax(0,1fr); align-items:center; gap:9px; min-height:24px; }
        .experiment-lane[hidden] { display:none; }
        .experiment-label { color:rgba(255,255,255,.78); font-size:9px; line-height:1.2; text-align:right; letter-spacing:.02em; }
        .experiment-meta { display:block; margin-top:2px; color:rgba(255,255,255,.58); font-size:8px; font-weight:400; }
        .experiment-words { display:flex; align-items:baseline; justify-content:center; gap:clamp(5px,.8vw,11px); min-width:0; overflow:hidden; white-space:nowrap; }
        .experiment-word { max-width:22%; overflow:hidden; text-overflow:ellipsis; color:rgba(255,255,255,.72); font-size:clamp(10px,1.25vw,14px); line-height:1.35; }
        .experiment-word.focus { max-width:32%; color:#fff; opacity:1; font-weight:750; font-size:clamp(12px,1.45vw,16px); text-decoration:underline; text-decoration-color:var(--orp-color); text-decoration-thickness:2px; text-underline-offset:3px; }
        .experiment-word:empty { display:none; }

        /* Control dock: one glass pill of icon buttons, shown on hover/focus. */
        .control-dock {
          position:relative; left:50%; translate:calc(-50% + var(--shift,0px)) 0;
          display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:2px;
          width:max-content; max-width:var(--video-width,100%); margin:4px 0 0; padding:4px;
          border:1px solid var(--ui-line); border-radius:999px; background:var(--ui-surface);
          -webkit-backdrop-filter:blur(14px); backdrop-filter:blur(14px);
          box-shadow:0 6px 20px rgba(0,0,0,.35); color:var(--ui-text); font-size:12px;
          opacity:0; visibility:hidden; transform:translateY(4px); pointer-events:none;
          transition:opacity .16s ease, transform .16s ease, visibility .16s ease;
        }
        .control-dock::after { content:""; position:absolute; top:100%; left:0; width:100%; height:10px; }
        .panel:hover .control-dock, .panel:focus-within .control-dock, .panel.settings-open .control-dock {
          opacity:1; visibility:visible; transform:translateY(0); pointer-events:auto;
        }
        .icon-button {
          display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; padding:0;
          border:0; border-radius:50%; background:transparent; color:var(--ui-text); cursor:pointer;
          transition:background-color .12s ease;
        }
        .icon-button:hover { background:var(--ui-hover); }
        .icon-button svg { width:22px; height:22px; fill:currentColor; display:block; }
        .icon-button[aria-expanded="true"] { background:rgba(255,255,255,.18); }
        .play-toggle .icon-play, .play-toggle[data-state="paused"] .icon-pause { display:none; }
        .play-toggle[data-state="paused"] .icon-play { display:block; }
        .mute-toggle .icon-muted, .mute-toggle[data-state="muted"] .icon-volume { display:none; }
        .mute-toggle[data-state="muted"] .icon-muted { display:block; }
        .dock-divider { width:1px; height:20px; margin:0 4px; background:var(--ui-line); }
        /* v1.4 quick pace control (phrase reading only). */
        .pace-control { display:flex; align-items:center; gap:6px; color:var(--ui-muted); font-size:11px; font-variant-numeric:tabular-nums; white-space:nowrap; }
        .pace-control[hidden] { display:none; }
        .pace-icon { width:18px; height:18px; fill:currentColor; flex:0 0 auto; }
        .pace-control input[type="range"] { width:84px; }
        .pace-value { min-width:4.6em; text-align:left; }
        .pace-auto {
          min-height:26px; padding:2px 10px; border:1px solid var(--ui-line); border-radius:999px;
          background:transparent; color:var(--ui-muted); font-size:11px; font-weight:700; cursor:pointer;
        }
        .pace-auto[aria-pressed="true"] { background:var(--orp-color); border-color:var(--orp-color); color:var(--orp-contrast,#111); }
        /* v1.4 caption-gap marker: three soft dots instead of [ … ]. */
        .gap-marker { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); display:none; gap:.3em; font-size:var(--word-size); pointer-events:none; }
        .panel[data-gap="dots"] .gap-marker { display:flex; }
        .gap-marker i { display:block; width:.18em; height:.18em; border-radius:50%; background:var(--foreground); opacity:.65; box-shadow:0 0 0 .025em rgba(0,0,0,.55); animation:fovea-breathe 2.4s ease-in-out infinite alternate; }
        .gap-marker i:nth-child(2) { animation-delay:.4s; }
        .gap-marker i:nth-child(3) { animation-delay:.8s; }
        @keyframes fovea-breathe { from { opacity:.4; } to { opacity:.85; } }
        .volume-control { display:flex; align-items:center; gap:6px; padding-right:6px; color:var(--ui-muted); white-space:nowrap; font-size:11px; font-variant-numeric:tabular-nums; }
        .volume-control input[type="range"] { width:72px; }
        .volume-value { min-width:3.2em; text-align:left; }

        /* Settings sheet: opens above (or below) the reading line, so the
           reader itself never moves when settings open. */
        .settings {
          position:absolute; left:50%; transform:translateX(-50%); translate:var(--shift,0px) 0; width:min(600px,96vw);
          max-height:min(70vh,600px); overflow:auto; overscroll-behavior:contain; pointer-events:auto;
          display:flex; flex-direction:column; gap:10px; padding:14px 16px 12px;
          border:1px solid var(--ui-line); border-radius:var(--ui-radius); background:var(--ui-surface-strong);
          box-shadow:0 18px 48px rgba(0,0,0,.5); color:var(--ui-text); text-align:left; font-size:13px;
          scrollbar-width:thin; scrollbar-color:rgba(255,255,255,.3) transparent; z-index:3;
        }
        .settings[data-placement="above"] { bottom:calc(100% + 8px); top:auto; }
        .settings[data-placement="below"] { top:calc(100% + 8px); bottom:auto; }
        .settings[hidden] { display:none; }
        /* v1.3: dragged settings float in the window, independent of the
           reader, so they stay usable while scrolled down to the comments. */
        .settings[data-placement="floating"] { position:fixed; transform:none; translate:none; bottom:auto; }
        .settings-head { display:flex; align-items:center; justify-content:space-between; gap:12px; cursor:grab; touch-action:none; user-select:none; }
        .settings.dragging .settings-head { cursor:grabbing; }
        .settings-head-actions { display:flex; align-items:center; gap:2px; }
        .settings-move svg { width:20px; height:20px; }
        .settings-title { margin:0; font-size:16px; font-weight:700; letter-spacing:.01em; display:flex; align-items:center; gap:8px; }
        .settings-title svg { width:22px; height:22px; }
        .settings-close svg { width:20px; height:20px; }
        .group { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px 14px; padding:12px; border-radius:12px; background:rgba(255,255,255,.05); }
        .group-title { grid-column:1/-1; margin:0 0 -2px; color:var(--ui-muted); font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
        .group .wide { grid-column:1/-1; }
        details.group { display:block; }
        details.group > summary { cursor:pointer; color:var(--ui-muted); font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; list-style-position:inside; }
        details.group[open] > summary { margin-bottom:10px; }
        details.group > .group-body { display:grid; gap:10px; }
        .setting { display:flex; min-width:0; flex-direction:column; gap:6px; color:var(--ui-muted); font-size:12px; }
        .setting > span:first-child { color:var(--ui-text); font-weight:500; }
        .setting input[type="range"] { width:100%; }
        .setting select { width:100%; }
        .setting-row { display:flex; align-items:center; gap:10px; }
        .size-presets { gap:6px; flex-wrap:wrap; }
        .size-presets .text-button[aria-pressed="true"] { background:rgba(255,255,255,.22); box-shadow:inset 0 0 0 1px var(--orp-color); }
        .setting-row input[type="range"] { flex:1; min-width:0; }
        input[type="range"] { accent-color:var(--orp-color); cursor:pointer; height:18px; }
        input[type="range"]:disabled { opacity:.4; cursor:not-allowed; }
        select {
          max-width:100%; min-height:34px; padding:6px 10px; border:1px solid var(--ui-line); border-radius:10px;
          background:#2a2a30; color:var(--ui-text); cursor:pointer;
        }
        /* v1.13: the installed-font name field matches the drop-downs. */
        .setting input[type="text"] {
          width:100%; box-sizing:border-box; min-height:34px; padding:6px 10px; border:1px solid var(--ui-line); border-radius:10px;
          background:#2a2a30; color:var(--ui-text);
        }
        .setting input[type="text"]::placeholder { color:var(--ui-muted); }
        .setting select:disabled { opacity:.5; cursor:not-allowed; }
        .custom-font-setting[hidden] { display:none; }
        .value { min-width:58px; color:var(--ui-text); font-variant-numeric:tabular-nums; text-align:right; font-size:12px; }
        .check-setting { display:flex; align-items:center; gap:9px; color:var(--ui-text); font-size:13px; min-height:28px; cursor:pointer; }
        .check-setting input { accent-color:var(--orp-color); width:16px; height:16px; margin:0; cursor:pointer; }
        .font-help, .accessibility-note, .settings-saved-note { grid-column:1/-1; margin:0; color:var(--ui-muted); font-size:11px; line-height:1.45; }
        .setting input[type="color"] { width:100%; height:34px; padding:2px; border:1px solid var(--ui-line); border-radius:10px; background:#2a2a30; cursor:pointer; }
        .text-button {
          min-height:32px; padding:6px 14px; border:1px solid var(--ui-line); border-radius:999px;
          background:rgba(255,255,255,.08); color:var(--ui-text); font-size:12px; font-weight:600; cursor:pointer;
        }
        .text-button:hover { background:rgba(255,255,255,.16); }
        .mode-settings { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px 14px; padding:10px 12px; border-left:3px solid var(--orp-color); border-radius:0 10px 10px 0; background:rgba(255,255,255,.04); }
        .mode-settings[hidden] { display:none; }
        .mode-settings .wide, .mode-settings .block-intro { grid-column:1/-1; }
        .mode-heading { grid-column:1/-1; margin:0; color:var(--ui-text); font-size:12px; font-weight:700; }
        .timing-help, .size-help { margin:6px 0 0; color:var(--ui-muted); font-size:11px; line-height:1.45; }
        details.fine-tune > summary { cursor:pointer; color:var(--ui-muted); font-size:12px; font-weight:600; }
        details.fine-tune[open] > summary { margin-bottom:8px; }
        .fine-tune-body { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px 14px; }
        .experiment-settings { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px 14px; padding:10px; border:1px solid var(--ui-line); border-radius:10px; }
        .experiment-heading, .block-heading { grid-column:1/-1; margin:0; color:var(--ui-text); font-size:12px; font-weight:700; }
        .experiment-intro, .block-intro { grid-column:1/-1; margin:0; color:var(--ui-muted); font-size:11px; line-height:1.45; }
        .experiment-settings .check-setting { justify-self:start; align-self:center; }
        .experiment-settings .setting, .block-settings .setting { min-width:0; }
        .experiment-settings[hidden], .block-settings[hidden] { display:none; }
        .settings-footer { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding-top:2px; }
        .profile-buttons, .file-actions { grid-column:1/-1; display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; }
        .profile-buttons .text-button { display:inline-flex; flex-direction:column; align-items:flex-start; gap:1px; border-radius:12px; text-align:left; line-height:1.25; }
        .profile-buttons .text-button small { color:var(--ui-muted); font-size:10.5px; font-weight:500; }
        .file-actions input[type="file"] { display:none; }
        .second-language-status { grid-column:1/-1; margin:0; color:var(--ui-text); font-size:11px; line-height:1.45; }
        .settings-footer .settings-saved-note { flex:1; }
        .diag-actions { grid-column:1/-1; display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; }
        .diag-count { color:var(--ui-muted); font-size:11px; font-variant-numeric:tabular-nums; }

        button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible { outline:2px solid #fff; outline-offset:2px; box-shadow:0 0 0 4px rgba(0,0,0,.6); }
        .ghost-window:focus-visible { outline:2px solid #fff; outline-offset:4px; box-shadow:0 0 0 6px rgba(0,0,0,.5); }
        .reduce-motion *, .reduce-motion *::before, .reduce-motion *::after { transition:none!important; animation:none!important; scroll-behavior:auto!important; }
        @media (prefers-reduced-motion:reduce) { .panel *, .panel *::before, .panel *::after { transition:none!important; animation:none!important; } }
        @media (forced-colors:active) {
          .control-dock, .settings, .status.notice, .toggle { border:1px solid CanvasText; background:Canvas; color:CanvasText; }
          .orp { color:Highlight; }
          .focus-mark, .focus-mark::after { background:Highlight!important; box-shadow:none!important; forced-color-adjust:none; }
          .panel[data-marker="caret"] .focus-mark, .panel[data-marker="arrow-down"] .focus-mark { background:transparent!important; }
        }
        @media (max-width:650px) {
          .panel { width:98vw; padding:0 3px; }
          .ghost-window { grid-template-columns:minmax(0,.8fr) minmax(0,1fr) minmax(7ch,2.5fr) minmax(0,1fr) minmax(0,.8fr); gap:3px; }
          .group, .experiment-settings, .mode-settings, .fine-tune-body { grid-template-columns:minmax(0,1fr); }
          .volume-control input[type="range"] { width:56px; }
        }
        @media (max-width:380px) {
          .ghost-word.far { display:none; }
          .ghost-window { grid-template-columns:minmax(0,1fr) minmax(7ch,2.5fr) minmax(0,1fr); }
          .ghost-word.near.left { grid-column:1; }
          .current-word { grid-column:2; }
          .ghost-word.near.right { grid-column:3; }
        }
      </style>
      <button class="toggle" type="button" aria-pressed="false">Fovea OFF</button>
      <section class="panel reduce-motion" aria-label="Fovea caption reader" data-theme="warm" data-style="pop" hidden>
        <div class="toast" role="status" aria-live="polite" hidden><span class="toast-text"></span><button class="text-button toast-undo" type="button">Undo</button></div>
        <div class="toast suggest" role="status" aria-live="polite" hidden><span class="suggest-text"></span><button class="text-button suggest-on" type="button">Turn on</button><button class="text-button suggest-later" type="button">Not now</button></div>
        <div class="status">Turn on YouTube captions (CC) to begin.</div>
        <div class="ghost-window" tabindex="0" role="group" aria-label="Reading display. Drag to move the reader. Use arrow keys to reposition, Shift plus arrow for larger moves, or Home to reset. Hover or focus to reveal controls.">
          <span class="speaker-name" aria-hidden="true" hidden></span>
          <span class="ghost-word far left" data-slot="0"></span>
          <span class="ghost-word near left" data-slot="1"></span>
          <div class="current-word" data-empty="true"><span class="before"></span><span class="orp">•</span><span class="after"></span><i class="focus-mark" aria-hidden="true"></i></div>
          <span class="gap-marker" aria-hidden="true"><i></i><i></i><i></i></span>
          <div class="karaoke" aria-hidden="true" data-empty="true">
            <div class="k-above"></div>
            <div class="k-main"></div>
            <div class="k-below"></div>
            <div class="k-rest"><span>♪</span><span>♪</span><span>♪</span></div>
          </div>
          <span class="ghost-word near right" data-slot="3"></span>
          <span class="ghost-word far right" data-slot="4"></span>
          <div class="box-frame" aria-hidden="true">
            <span class="box-handle" data-edge="w"></span><span class="box-handle" data-edge="e"></span>
            <span class="box-handle" data-edge="nw"></span><span class="box-handle" data-edge="ne"></span>
            <span class="box-handle" data-edge="sw"></span><span class="box-handle" data-edge="se"></span>
          </div>
        </div>
        <div class="second-line" dir="auto" hidden></div>
        <div class="experiment-preview" hidden aria-label="Optional native timed-cue diagnostic">
          <div class="experiment-lane" data-experiment-lane="timed" hidden>
            <div class="experiment-label">Native timed-cue diagnostic<span class="experiment-meta"></span></div>
            <div class="experiment-words" aria-live="off"></div>
          </div>
        </div>
        <span class="sr-only" aria-live="polite" aria-atomic="true"></span>
        <div class="control-dock" role="group" aria-label="Fovea and video controls">
          <button class="icon-button play-toggle" type="button" aria-label="Pause video" title="Pause video" data-state="playing">
            <svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>
            <svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l10.5-6.5z"/></svg>
          </button>
          <button class="icon-button mute-toggle" type="button" aria-label="Mute video" title="Mute video" data-state="sound">
            <svg class="icon-volume" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM14.5 8.2a5.2 5.2 0 0 1 0 7.6l-1.1-1.1a3.7 3.7 0 0 0 0-5.4zM16.7 6a8.3 8.3 0 0 1 0 12l-1.1-1.1a6.8 6.8 0 0 0 0-9.8z"/></svg>
            <svg class="icon-muted" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.2 9.3l1.1-1.1 2.2 2.2 2.2-2.2 1.1 1.1-2.2 2.2 2.2 2.2-1.1 1.1-2.2-2.2-2.2 2.2-1.1-1.1 2.2-2.2z"/></svg>
          </button>
          <label class="volume-control" for="fovea-volume">
            <span class="sr-only">Volume</span>
            <input id="fovea-volume" type="range" min="0" max="100" step="1" value="100" aria-label="Video volume">
            <span class="volume-value">100%</span>
          </label>
          <span class="pace-control" hidden>
            <span class="dock-divider" aria-hidden="true"></span>
            <svg class="pace-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4a9 9 0 0 0-7.8 13.5l1.4-.8A7.4 7.4 0 0 1 12 5.6a7.4 7.4 0 0 1 6.4 11.1l1.4.8A9 9 0 0 0 12 4zm4.6 4.1-5.4 4.3a1.6 1.6 0 1 0 1.9 2.3z"/></svg>
            <input id="fovea-dock-pace" type="range" min="120" max="360" step="10" value="180" aria-label="Speaking pace (words per minute)">
            <span class="pace-value">180 wpm</span>
            <button class="pace-auto" type="button" aria-pressed="true" title="Learn the speaker's pace (on). Dragging the pace sets it yourself.">Auto</button>
          </span>
          <span class="dock-divider" aria-hidden="true"></span>
          <button class="icon-button position-reset" type="button" aria-label="Reset reader position" title="Return the reader to its automatic position">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 2h2v3.1A7 7 0 0 1 18.9 11H22v2h-3.1A7 7 0 0 1 13 18.9V22h-2v-3.1A7 7 0 0 1 5.1 13H2v-2h3.1A7 7 0 0 1 11 5.1zm1 4.6a5.4 5.4 0 1 0 0 10.8 5.4 5.4 0 0 0 0-10.8zm0 3.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z"/></svg>
          </button>
          <button class="icon-button settings-toggle" type="button" aria-expanded="false" aria-label="Fovea settings" title="Fovea settings">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6.2h9.2a2.6 2.6 0 0 1 5 0H21v1.6h-3.8a2.6 2.6 0 0 1-5 0H3zm11.7-.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zM3 16.2h3.8a2.6 2.6 0 0 1 5 0H21v1.6h-9.2a2.6 2.6 0 0 1-5 0H3zm6.3-.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z"/></svg>
          </button>
          <span class="karaoke-menu-wrap">
            <button class="icon-button karaoke-toggle" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Mode: normal reader" title="Mode: karaoke or conversation" data-on="false" data-mode="off">
              <svg class="icon-music" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 3.5 20 1.6v13.2a3.1 3.1 0 1 1-1.7-2.75V6.2l-7.6 1.35v9.25A3.1 3.1 0 1 1 9 14.05z"/></svg>
              <svg class="icon-conversation" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 4h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8l-4 3.2V14H3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm15 4h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1v3.2L16 18h-5a2 2 0 0 1-2-2v-.4h5.6A3.4 3.4 0 0 0 18 12.2z"/></svg>
            </button>
            <div class="karaoke-menu" role="menu" aria-label="Mode" hidden>
              <div class="karaoke-menu-title" aria-hidden="true">Mode</div>
              <button type="button" role="menuitemradio" aria-checked="true" data-karaoke-choice="off" tabindex="-1">Off (normal reader)</button>
              <button type="button" role="menuitemradio" aria-checked="false" data-karaoke-choice="conversation" tabindex="-1">Conversation: a colour per speaker</button>
              <div class="karaoke-menu-title sub" aria-hidden="true">Karaoke</div>
              <button type="button" role="menuitemradio" aria-checked="false" data-karaoke-choice="stage" tabindex="-1">Stage: line and bouncing ball</button>
              <button type="button" role="menuitemradio" aria-checked="false" data-karaoke-choice="singalong" tabindex="-1">Sing-along word, line above</button>
              <button type="button" role="menuitemradio" aria-checked="false" data-karaoke-choice="singalong-sides" tabindex="-1">Sing-along word, words either side</button>
              <button type="button" role="menuitemradio" aria-checked="false" data-karaoke-choice="scroll" tabindex="-1">Lyric scroll</button>
            </div>
          </span>
        </div>
        <div class="resize-bar" role="group" aria-label="Resize the reader box" hidden>
          <span class="resize-text">Drag the sides to resize. Corners also change the text size.</span>
          <span class="resize-size" aria-live="polite"></span>
          <button class="text-button resize-fit" type="button" aria-pressed="false" title="Keep the box just wide enough for the words (default)">Fit the words</button>
          <button class="text-button resize-done" type="button">Done</button>
        </div>
        <div class="settings" hidden role="region" aria-label="Fovea settings" data-placement="above">
          <div class="settings-head">
            <h2 class="settings-title">
              <svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><path fill="#fff" fill-rule="evenodd" d="M6 18 C10.5 11 25.5 11 30 18 C25.5 25 10.5 25 6 18 Z M18 12.6 A5.4 5.4 0 1 0 18 23.4 A5.4 5.4 0 1 0 18 12.6 Z"/><circle cx="18" cy="18" r="1.9" fill="var(--orp-color)"/></svg>
              Fovea
            </h2>
            <span class="settings-head-actions">
            <button class="icon-button settings-move" type="button" aria-label="Move settings. Drag the header, or use the arrow keys here. Home puts it back." title="Drag to move (double-click the header to put it back)">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.5l3 3h-2.2v5.7h5.7V9l3 3-3 3v-2.2h-5.7v5.7H15l-3 3-3-3h2.2v-5.7H5.5V15l-3-3 3-3v2.2h5.7V5.5H9z"/></svg>
            </button>
            <button class="icon-button settings-close" type="button" aria-label="Close settings" title="Close settings">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.4 5.3 12 10.9l5.6-5.6 1.1 1.1-5.6 5.6 5.6 5.6-1.1 1.1-5.6-5.6-5.6 5.6-1.1-1.1 5.6-5.6-5.6-5.6z"/></svg>
            </button>
            </span>
          </div>

          <section class="group" aria-labelledby="fovea-group-quick">
            <h3 class="group-title" id="fovea-group-quick">Quick setup</h3>
            <div class="profile-buttons" role="group" aria-label="One-tap profiles">
              <button class="text-button profile" type="button" data-profile="dyslexia">Dyslexia friendly<small>OpenDyslexic, caption box, calmer pace</small></button>
              <button class="text-button profile" type="button" data-profile="low-vision">Low vision<small>Large print, high contrast</small></button>
              <button class="text-button profile" type="button" data-profile="fast">Fast reader<small>Word by word, no hold</small></button>
              <button class="text-button profile" type="button" data-profile="calm">Calm<small>No motion, softer look</small></button>
            </div>
            <p class="font-help">A profile changes a few settings at once and keeps the rest. Press Undo on the note that appears to go back. They are starting points, not treatments: change anything afterwards.</p>
          </section>

          <section class="group" aria-labelledby="fovea-group-look">
            <h3 class="group-title" id="fovea-group-look">Look</h3>
            <label class="setting" for="fovea-caption-style">
              <span>Caption style</span>
              <select id="fovea-caption-style">
                <option value="pop" selected>Bold outline (short-form video)</option>
                <option value="box">Caption box</option>
                <option value="classic">Classic (Fovea 1.1)</option>
              </select>
            </label>
            <label class="setting" for="fovea-font-family">
              <span>Reading font</span>
              <select id="fovea-font-family">
                <option value="montserrat" selected>Montserrat ExtraBold (default)</option>
                <option value="default">Monospace</option>
                <option value="lexend">Lexend</option>
                <option value="atkinson">Atkinson Hyperlegible</option>
                <option value="andika">Andika</option>
                <option value="opendyslexic">OpenDyslexic</option>
                <option value="custom">A font on your computer…</option>
              </select>
            </label>
            <label class="setting custom-font-setting" for="fovea-custom-font" hidden>
              <span>Font name</span>
              <input id="fovea-custom-font" type="text" maxlength="64" spellcheck="false" autocomplete="off" placeholder="For example: Comic Neue" aria-describedby="fovea-custom-font-help">
              <span class="size-help" id="fovea-custom-font-help">Type the name of a font installed on this computer, such as one you downloaded from Google Fonts. Fovea never downloads fonts.</span>
              <span class="size-help custom-font-status" role="status" aria-live="polite"></span>
            </label>
            <label class="setting" for="fovea-text-case">
              <span>Letter case</span>
              <select id="fovea-text-case">
                <option value="as-is" selected>As written (default)</option>
                <option value="lower">all lowercase</option>
                <option value="upper">ALL CAPITALS</option>
                <option value="small-caps">Small capitals</option>
              </select>
            </label>
            <label class="setting" for="fovea-word-size">
              <span>Text size (% of video)</span>
              <span class="setting-row"><input id="fovea-word-size" type="range" min="2" max="15" step="0.5" value="6" aria-describedby="fovea-word-size-help"><span class="value word-size-value">6%</span></span>
              <span class="setting-row size-presets"><button class="text-button size-default" type="button">Default (6%)</button><button class="text-button size-large" type="button" aria-pressed="false">Large print (10%)</button></span>
              <span class="size-help" id="fovea-word-size-help">Grows and shrinks with the video, in a window, theatre mode or full screen. Or hold Ctrl and scroll over the captions.</span>
            </label>
            <details class="fine-tune wide box-settings">
              <summary>Reader box size</summary>
              <div class="fine-tune-body">
                <label class="setting" for="fovea-box-size">
                  <span>Box width</span>
                  <select id="fovea-box-size">
                    <option value="auto" selected>Fit the words (default)</option>
                    <option value="custom">Custom width</option>
                  </select>
                </label>
                <label class="setting" for="fovea-box-width">
                  <span>Custom width (% of video)</span>
                  <span class="setting-row"><input id="fovea-box-width" type="range" min="10" max="100" step="1" value="40"><span class="value box-width-value">40%</span></span>
                </label>
                <span class="setting-row wide"><button class="text-button box-resize" type="button">Resize the box on the video</button></span>
                <p class="font-help">Fit the words keeps the box just wide enough for the words, and wider for a long word, so you can drag the captions left or right as well as up and down (karaoke keeps the full width for its lyric lines). A custom width is a share of the video's width, so it grows and shrinks with the player. The box always stays inside the video.</p>
              </div>
            </details>
            <label class="setting" for="fovea-shadow-strength">
              <span>Outline and shadow</span>
              <span class="setting-row"><input id="fovea-shadow-strength" type="range" min="0" max="100" step="5" value="78"><span class="value shadow-strength-value">78%</span></span>
            </label>
            <label class="setting" for="fovea-theme">
              <span>Colour theme</span>
              <select id="fovea-theme">
                <option value="warm">Warm red</option><option value="blue-yellow">Blue / yellow</option><option value="cyan">Cyan</option><option value="mono">High-contrast monochrome</option>
                <option value="cvd-orange">Colour-blind safe: orange</option><option value="cvd-blue">Colour-blind safe: sky blue</option>
              </select>
            </label>
            <label class="setting" for="fovea-highlight-preset">
              <span>Focus letter colour</span>
              <select id="fovea-highlight-preset">
                <option value="#ff665d" selected>Coral red (default)</option>
                <option value="#ef4444">Red</option>
                <option value="#f97316">Orange</option>
                <option value="#facc15">Yellow</option>
                <option value="#84cc16">Lime</option>
                <option value="#22c55e">Green</option>
                <option value="#06b6d4">Cyan</option>
                <option value="#3b82f6">Blue</option>
                <option value="#6366f1">Indigo</option>
                <option value="#a855f7">Violet</option>
                <option value="#ec4899">Pink</option>
                <option value="#ffffff">White</option>
                <optgroup label="Colour-blind safe (Okabe–Ito)">
                  <option value="#e69f00">Orange (CVD safe)</option>
                  <option value="#56b4e9">Sky blue (CVD safe)</option>
                  <option value="#f0e442">Yellow (CVD safe)</option>
                  <option value="#009e73">Bluish green (CVD safe)</option>
                  <option value="#cc79a7">Reddish purple (CVD safe)</option>
                </optgroup>
                <optgroup label="High contrast">
                  <option value="#ffff00">Pure yellow (high contrast)</option>
                  <option value="#00ffff">Pure cyan (high contrast)</option>
                </optgroup>
                <option value="custom">Custom RGB…</option>
              </select>
            </label>
            <label class="setting" for="fovea-highlight-style">
              <span>Focus effect (incl. photo negative)</span>
              <select id="fovea-highlight-style">
                <option value="underline" selected>Coloured letter</option>
                <option value="inverted">Letter on a solid colour block</option>
                <optgroup label="Photo negative (inverts the video behind it)">
                  <option value="negative-character">Negative focus letter</option>
                  <option value="negative-block">Focus letter on a negative box</option>
                  <option value="negative-word">Negative whole word</option>
                  <option value="negative-word-block">Whole word on a negative box</option>
                </optgroup>
              </select>
            </label>
            <label class="setting" for="fovea-focus-marker">
              <span>Focus marker</span>
              <select id="fovea-focus-marker" aria-describedby="fovea-focus-marker-help">
                <option value="underscore" selected>Underscore (default)</option>
                <option value="spaced">Underscore, set lower</option>
                <option value="overscore">Line above the letter</option>
                <option value="caret">Up arrow ^ under the letter</option>
                <option value="arrow-down">Down arrow above the letter</option>
                <option value="dot">Dot under the letter</option>
                <option value="none">None (colour only)</option>
              </select>
              <span class="size-help" id="fovea-focus-marker-help">The marker stays on one line from word to word. With None, only the colour marks the letter. The solid block and negative letter styles mark the letter themselves, so they show no marker.</span>
            </label>
            <label class="setting" for="fovea-highlight-color">
              <span>Custom colour</span>
              <input id="fovea-highlight-color" type="color" value="#ff665d" aria-label="Choose custom focus letter colour">
            </label>
            <label class="check-setting wide" for="fovea-conversation-mode"><input id="fovea-conversation-mode" type="checkbox"> Conversation mode: change the focus colour when a new person speaks</label>
            <label class="setting" for="fovea-speaker-two-color">
              <span>Second speaker colour</span>
              <input id="fovea-speaker-two-color" type="color" value="#36e5ff" aria-label="Choose the focus letter colour for the second speaker">
            </label>
            <label class="setting" for="fovea-speaker-count">
              <span>Speaker colours</span>
              <select id="fovea-speaker-count">
                <option value="2" selected>2 colours</option>
                <option value="3">3 colours</option>
                <option value="4">4 colours</option>
              </select>
            </label>
            <label class="setting speaker-extra" for="fovea-speaker-three-color">
              <span>Third speaker colour</span>
              <input id="fovea-speaker-three-color" type="color" value="#f0e442" aria-label="Choose the focus letter colour for the third speaker">
            </label>
            <label class="setting speaker-extra" for="fovea-speaker-four-color">
              <span>Fourth speaker colour</span>
              <input id="fovea-speaker-four-color" type="color" value="#cc79a7" aria-label="Choose the focus letter colour for the fourth speaker">
            </label>
            <label class="check-setting wide" for="fovea-speaker-names"><input id="fovea-speaker-names" type="checkbox" checked> Show the speaker's name above the word when captions name them (like "JOHN:")</label>
            <label class="check-setting wide" for="fovea-suggest-modes"><input id="fovea-suggest-modes" type="checkbox" checked> Suggest Conversation mode or karaoke when the captions look like a conversation or a song</label>
            <p class="font-help">Conversation mode follows the ">>" mark that captions use when the speaker changes (and dialogue dashes in uploaded subtitles). YouTube does not say who is speaking, so the colour moves on to the next speaker colour at each change. When captions name the speaker (like "JOHN:"), that person keeps the same colour every time. Captions without these marks stay in one colour.</p>
            <label class="check-setting wide" for="fovea-expressive"><input id="fovea-expressive" type="checkbox" checked> Expressive captions: shouted words and words with "!" show bigger, and sound cues like [Applause] show an icon</label>
            <label class="setting" for="fovea-word-opacity">
              <span>Main word opacity</span>
              <span class="setting-row"><input id="fovea-word-opacity" type="range" min="50" max="100" step="5" value="100"><span class="value word-opacity-value">100%</span></span>
            </label>
            <label class="setting" for="fovea-context-opacity">
              <span>Side word opacity</span>
              <span class="setting-row"><input id="fovea-context-opacity" type="range" min="20" max="100" step="5" value="60"><span class="value context-opacity-value">60%</span></span>
            </label>
            <p class="font-help">All fonts are built into the extension (no download, open font licence). Montserrat ExtraBold is the heavy rounded style used by short-form video captions. Monospace keeps every word's focus letter in exactly the same place. Some readers find Lexend, Atkinson Hyperlegible, Andika or OpenDyslexic easier; none is a guaranteed treatment for dyslexia.</p>
          </section>

          <section class="group" aria-labelledby="fovea-group-reading">
            <h3 class="group-title" id="fovea-group-reading">Reading</h3>
            <div class="primary-controls wide">
              <label class="setting" for="fovea-timing">
                <span>Timing</span>
                <select id="fovea-timing">
                  <option value="auto" selected>Automatic (recommended)</option>
                  <option value="cadence">Follow YouTube word by word</option>
                  <option value="block">Spread phrases over time (block interpolation)</option>
                  <option value="manual">Fixed reading speed</option>
                </select>
              </label>
              <p class="timing-help">Automatic follows captions that appear word by word, and spreads captions that arrive as whole phrases over time to match the speech. A short note appears if it changes, with Undo.</p>
            </div>
            <div class="mode-settings cadence-settings wide">
              <h4 class="mode-heading cadence-heading">Word-by-word captions</h4>
              <label class="setting" for="fovea-buffer">
                <span>Delay after each caption update</span>
                <span class="setting-row"><input id="fovea-buffer" type="range" min="0" max="600" step="25" value="0"><span class="value buffer-value">0 ms</span></span>
              </label>
            </div>
            <div class="mode-settings block-settings wide">
              <h4 class="mode-heading block-heading">Phrase captions</h4>
              <label class="setting wide" for="fovea-block-baseline">
                <span>Speaking pace</span>
                <span class="setting-row"><input id="fovea-block-baseline" type="range" min="120" max="360" step="10" value="180"><span class="value block-baseline-value">180 WPM</span></span>
              </label>
              <label class="check-setting wide" for="fovea-block-learn"><input id="fovea-block-learn" type="checkbox" checked> Learn the speaker's pace as captions arrive</label>
              <p class="block-intro">The pace is where each phrase starts; with learning on, Fovea then follows the speaker. Moving the pace yourself (here or in the player bar) holds it for this video; press Auto in the player bar to follow the speaker again.</p>
              <details class="fine-tune wide">
                <summary>Fine-tune</summary>
                <div class="fine-tune-body">
                  <label class="setting" for="fovea-block-adaptation"><span>How quickly it learns</span><span class="setting-row"><input id="fovea-block-adaptation" type="range" min="0" max="50" step="5" value="20"><span class="value block-adaptation-value">20%</span></span></label>
                  <label class="setting" for="fovea-block-delay"><span>Display delay</span><span class="setting-row"><input id="fovea-block-delay" type="range" min="0" max="600" step="25" value="0"><span class="value block-delay-value">0 ms</span></span></label>
                  <label class="check-setting wide" for="fovea-block-fit"><input id="fovea-block-fit" type="checkbox" checked> Speed up long phrases so they finish before the next caption</label>
                  <label class="setting" for="fovea-block-max-gap"><span>Ignore caption gaps longer than</span><span class="setting-row"><input id="fovea-block-max-gap" type="range" min="2" max="10" step="0.5" value="4.5"><span class="value block-max-gap-value">4.5 seconds</span></span></label>
                </div>
              </details>
            </div>
            <div class="mode-settings manual-settings wide" hidden>
              <h4 class="mode-heading">Fixed reading speed</h4>
              <label class="setting" for="fovea-speed">
                <span>Reading speed</span>
                <span class="setting-row"><input id="fovea-speed" type="range" min="80" max="600" step="10" value="300"><span class="value speed-value">300 WPM</span></span>
              </label>
            </div>
            <div class="track-settings wide">
              <h4 class="mode-heading">Read ahead</h4>
              <label class="check-setting wide" for="fovea-use-track"><input id="fovea-use-track" type="checkbox" checked> Use the whole caption track when YouTube provides one, so words and lyric lines are known before they are spoken (not on live streams)</label>
              <label class="setting" for="fovea-read-ahead">
                <span>Show each word early</span>
                <span class="setting-row"><input id="fovea-read-ahead" type="range" min="0" max="1000" step="50" value="0"><span class="value read-ahead-value">Off</span></span>
              </label>
              <p class="timing-help">With the whole track, Automatic timing uses YouTube's own word times. Showing words early helps you sing or say the next word on time; it applies to the reader and the Sing-along word.</p>
            </div>
            <div class="track-settings wide second-language-settings">
              <h4 class="mode-heading">Second language</h4>
              <label class="check-setting wide" for="fovea-second-language"><input id="fovea-second-language" type="checkbox"> Show a second caption language as a line under the reader (for language learners)</label>
              <p class="second-language-status" aria-live="polite"></p>
              <p class="timing-help">In YouTube's subtitles menu, pick one language, then the other (or Auto-translate). YouTube's player downloads each one; Fovea keeps both in this tab and shows the one you are not reading as a line underneath. Fovea never requests captions itself.</p>
            </div>
            <div class="track-settings wide transcript-settings">
              <h4 class="mode-heading">Transcript</h4>
              <span class="setting-row wide"><button class="text-button transcript-download" type="button">Download transcript (.txt)</button></span>
              <p class="timing-help">Saves this video's captions as a text file with times, on your computer only. With a second language on, its lines are included too. Needs captions on (not live streams).</p>
            </div>
            <label class="setting" for="fovea-context-mode">
              <span>Side words (peripheral context)</span>
              <select id="fovea-context-mode">
                <option value="off" selected>Off (focus only)</option>
                <option value="past">Previous words only</option>
                <option value="both">Previous + upcoming (Fixed reading speed only)</option>
                <option value="minus-one">Fovea −1 context (previous word centred)</option>
              </select>
            </label>
            <label class="setting" for="fovea-context">
              <span>Side words each side</span>
              <select id="fovea-context"><option value="1">1 word</option><option value="2" selected>2 words</option></select>
            </label>
            <label class="setting" for="fovea-word-hold">
              <span>Keep each word on screen at least</span>
              <span class="setting-row"><input id="fovea-word-hold" type="range" min="0" max="300" step="25" value="50"><span class="value word-hold-value">50 ms</span></span>
            </label>
            <label class="setting" for="fovea-pause-after">
              <span>Gap marker after</span>
              <select id="fovea-pause-after"><option value="2">2 seconds</option><option value="3" selected>3 seconds</option><option value="4">4 seconds</option><option value="5">5 seconds</option></select>
            </label>
            <label class="check-setting" for="fovea-pause-marker"><input id="fovea-pause-marker" type="checkbox" checked> Show a marker during caption gaps</label>
            <label class="setting" for="fovea-pause-style">
              <span>Gap marker</span>
              <select id="fovea-pause-style"><option value="dots" selected>Three soft dots</option><option value="brackets">Brackets [ … ]</option></select>
            </label>
          </section>

          <section class="group karaoke-group" aria-labelledby="fovea-group-karaoke">
            <h3 class="group-title" id="fovea-group-karaoke">Karaoke</h3>
            <label class="check-setting wide" for="fovea-karaoke-on"><input id="fovea-karaoke-on" type="checkbox"> Karaoke mode: sing along with the captions</label>
            <label class="setting" for="fovea-karaoke-style">
              <span>Karaoke style</span>
              <select id="fovea-karaoke-style">
                <option value="stage" selected>Stage: whole line and bouncing ball</option>
                <option value="singalong">Sing-along word, line above</option>
                <option value="singalong-sides">Sing-along word, words either side</option>
                <option value="scroll">Lyric scroll</option>
              </select>
            </label>
            <label class="setting" for="fovea-karaoke-color">
              <span>Karaoke colour</span>
              <select id="fovea-karaoke-color">
                <option value="pink" selected>Neon pink</option>
                <option value="gold">Gold</option>
                <option value="cyan">Cyan</option>
                <option value="focus">Same as the focus letter</option>
              </select>
            </label>
            <label class="check-setting wide" for="fovea-karaoke-ball"><input id="fovea-karaoke-ball" type="checkbox" checked> Bouncing ball (Stage style; hidden when Reduce motion is on)</label>
            <p class="font-help">Also on the ♪ button beside Settings in the reader's control bar. Karaoke works on any video with captions. Captions carry no singing times, so the colour sweep is timed the same way as the reader and can run a little ahead of or behind the singer. Fovea never listens to the audio.</p>
          </section>

          <section class="group" aria-labelledby="fovea-group-access">
            <h3 class="group-title" id="fovea-group-access">Accessibility</h3>
            <label class="check-setting wide" for="fovea-reduced-motion"><input id="fovea-reduced-motion" type="checkbox" checked> Reduce motion (no word pop or fades)</label>
            <label class="check-setting wide" for="fovea-announce-words"><input id="fovea-announce-words" type="checkbox"> Announce each word to screen readers</label>
            <label class="check-setting wide" for="fovea-auto-captions"><input id="fovea-auto-captions" type="checkbox" checked> Turn on captions (CC) with Fovea</label>
            <label class="setting" for="fovea-ui-language">
              <span>Interface language</span>
              <select id="fovea-ui-language">
                <option value="auto" selected>Same as the browser</option>
                <option value="en" lang="en">English</option>
                <option value="es" lang="es">Español</option>
                <option value="fr" lang="fr">Français</option>
              </select>
            </label>
            <p class="accessibility-note">Reduce motion turns off the word pop and interface fades; it does not change caption timing or reading speed. It follows your system setting by default. The caption-gap marker shows a gap in caption updates, not verified silence; the dots breathe slowly unless Reduce motion is on. No flashing or blinking effects are used.</p>
          </section>

          <details class="group">
            <summary>Advanced and diagnostics</summary>
            <div class="group-body">
              <div class="experiment-settings">
                <h4 class="experiment-heading">Native timed-cue diagnostic</h4>
                <p class="experiment-intro">Shows browser TextTrack/WebVTT cue timing below the reader when YouTube exposes readable caption tracks. It does not change the main reader. Many YouTube videos expose no usable track.</p>
                <label class="check-setting" for="fovea-exp-timed-enabled"><input id="fovea-exp-timed-enabled" type="checkbox"> Show diagnostic lane</label>
                <label class="setting" for="fovea-exp-timed-focus"><span>Diagnostic focus</span><select id="fovea-exp-timed-focus"><option value="current">Current word</option><option value="minus-one">Previous word</option></select></label>
                <label class="setting" for="fovea-exp-delay"><span>Diagnostic display delay</span><span class="setting-row"><input id="fovea-exp-delay" type="range" min="0" max="600" step="25" value="150"><span class="value exp-delay-value">150 ms</span></span></label>
              </div>
              <div class="experiment-settings diagnostics-settings">
                <h4 class="experiment-heading">Caption diagnostics</h4>
                <p class="experiment-intro">Records what the caption engine observed (video time, new-word counts, diff decisions, pace learning, displayed words, pause/seek/speed changes) so timing problems can be investigated. Off by default. Kept only in this tab's memory (last 1,000 events); nothing is saved or sent anywhere. Caption words are left out unless you tick “Include caption text”.</p>
                <label class="check-setting" for="fovea-diag-enabled"><input id="fovea-diag-enabled" type="checkbox"> Record diagnostics</label>
                <label class="check-setting" for="fovea-diag-text"><input id="fovea-diag-text" type="checkbox"> Include caption text</label>
                <div class="diag-actions">
                  <button class="text-button diag-copy" type="button">Copy log</button>
                  <button class="text-button diag-download" type="button">Download log</button>
                  <button class="text-button diag-clear" type="button">Clear log</button>
                  <span class="diag-count" aria-live="polite">0 events</span>
                </div>
              </div>
            </div>
          </details>

          <div class="settings-footer">
            <span class="settings-saved-note">Saved to your browser profile.</span>
            <span class="file-actions">
              <button class="text-button settings-export" type="button">Save settings to a file</button>
              <button class="text-button settings-import" type="button">Load settings from a file</button>
              <input class="settings-import-file" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true">
            </span>
            <button class="text-button settings-reset" type="button">Reset all settings</button>
          </div>
        </div>
      </section>
    `;
    // v1.12: the interface in the chosen language.
    if (I18N) I18N.localizeTree(shadow, activeLocale);
    shadow.querySelector('.panel')?.setAttribute('lang', activeLocale);
    shadow.querySelector('.toggle')?.setAttribute('lang', activeLocale);

    const overlayLayer = document.fullscreenElement || document.body || document.documentElement;
    overlayLayer.appendChild(host);
    if (document.fullscreenElement) host.style.position = 'absolute';
    // Blend-mode effects must live in the page's light DOM. A blend element
    // inside the reader's shadow tree cannot reliably sample the video backdrop.
    const negativeOverlay = document.createElement('div');
    negativeOverlay.id = 'fovea-negative-highlight-overlay';
    negativeOverlay.setAttribute('aria-hidden', 'true');
    negativeOverlay.style.cssText = 'position:fixed;display:none;pointer-events:none;z-index:2147483647;mix-blend-mode:difference;-webkit-mix-blend-mode:difference;margin:0;padding:0;border:0;white-space:pre;';
    overlayLayer.appendChild(negativeOverlay);
    if (document.fullscreenElement) negativeOverlay.style.position = 'absolute';
    state.negativeOverlay = negativeOverlay;
    state.host = host;
    state.shadow = shadow;
    state.ui = {
      toggle: shadow.querySelector('.toggle'),
      panel: shadow.querySelector('.panel'),
      status: shadow.querySelector('.status'),
      srCurrent: shadow.querySelector('.sr-only'),
      before: shadow.querySelector('.before'),
      orp: shadow.querySelector('.orp'),
      currentWord: shadow.querySelector('.current-word'),
      after: shadow.querySelector('.after'),
      ghosts: [0, 1, 3, 4].map((slot) => shadow.querySelector(`[data-slot="${slot}"]`)),
      ghostWindow: shadow.querySelector('.ghost-window'),
      speed: shadow.querySelector('#fovea-speed'),
      playToggle: shadow.querySelector('.play-toggle'),
      muteToggle: shadow.querySelector('.mute-toggle'),
      volume: shadow.querySelector('#fovea-volume'),
      volumeValue: shadow.querySelector('.volume-value'),
      speedValue: shadow.querySelector('.speed-value'),
      timing: shadow.querySelector('#fovea-timing'),
      settingsToggle: shadow.querySelector('.settings-toggle'),
      positionReset: shadow.querySelector('.position-reset'),
      settings: shadow.querySelector('.settings'),
      contextMode: shadow.querySelector('#fovea-context-mode'),
      context: shadow.querySelector('#fovea-context'),
      buffer: shadow.querySelector('#fovea-buffer'),
      bufferValue: shadow.querySelector('.buffer-value'),
      pauseAfter: shadow.querySelector('#fovea-pause-after'),
      pauseMarker: shadow.querySelector('#fovea-pause-marker'),
      contextOpacity: shadow.querySelector('#fovea-context-opacity'),
      contextOpacityValue: shadow.querySelector('.context-opacity-value'),
      wordOpacity: shadow.querySelector('#fovea-word-opacity'),
      wordOpacityValue: shadow.querySelector('.word-opacity-value'),
      shadowStrength: shadow.querySelector('#fovea-shadow-strength'),
      shadowStrengthValue: shadow.querySelector('.shadow-strength-value'),
      wordSize: shadow.querySelector('#fovea-word-size'),
      wordSizeValue: shadow.querySelector('.word-size-value'),
      theme: shadow.querySelector('#fovea-theme'),
      highlightPreset: shadow.querySelector('#fovea-highlight-preset'),
      highlightColor: shadow.querySelector('#fovea-highlight-color'),
      conversationMode: shadow.querySelector('#fovea-conversation-mode'),
      speakerTwoColor: shadow.querySelector('#fovea-speaker-two-color'),
      highlightStyle: shadow.querySelector('#fovea-highlight-style'),
      focusMarker: shadow.querySelector('#fovea-focus-marker'),
      textCase: shadow.querySelector('#fovea-text-case'),
      customFont: shadow.querySelector('#fovea-custom-font'),
      customFontSetting: shadow.querySelector('.custom-font-setting'),
      customFontStatus: shadow.querySelector('.custom-font-status'),
      fontFamily: shadow.querySelector('#fovea-font-family'),
      captionStyle: shadow.querySelector('#fovea-caption-style'),
      timingHelp: shadow.querySelector('.timing-help'),
      cadenceSettings: shadow.querySelector('.cadence-settings'),
      manualSettings: shadow.querySelector('.manual-settings'),
      cadenceHeading: shadow.querySelector('.cadence-heading'),
      blockHeading: shadow.querySelector('.block-heading'),
      blockLearn: shadow.querySelector('#fovea-block-learn'),
      blockFitLong: shadow.querySelector('#fovea-block-fit'),
      paceControl: shadow.querySelector('.pace-control'),
      dockPace: shadow.querySelector('#fovea-dock-pace'),
      paceValue: shadow.querySelector('.pace-value'),
      paceAuto: shadow.querySelector('.pace-auto'),
      pauseStyle: shadow.querySelector('#fovea-pause-style'),
      toast: shadow.querySelector('.toast:not(.suggest)'),
      suggest: shadow.querySelector('.suggest'),
      suggestText: shadow.querySelector('.suggest-text'),
      suggestOn: shadow.querySelector('.suggest-on'),
      suggestLater: shadow.querySelector('.suggest-later'),
      suggestModes: shadow.querySelector('#fovea-suggest-modes'),
      toastText: shadow.querySelector('.toast-text'),
      toastUndo: shadow.querySelector('.toast-undo'),
      karaoke: shadow.querySelector('.karaoke'),
      karaokeAbove: shadow.querySelector('.k-above'),
      karaokeMain: shadow.querySelector('.k-main'),
      karaokeBelow: shadow.querySelector('.k-below'),
      karaokeToggle: shadow.querySelector('.karaoke-toggle'),
      karaokeMenu: shadow.querySelector('.karaoke-menu'),
      karaokeMenuWrap: shadow.querySelector('.karaoke-menu-wrap'),
      karaokeChoices: Array.from(shadow.querySelectorAll('[data-karaoke-choice]')),
      wordHold: shadow.querySelector('#fovea-word-hold'),
      useTrack: shadow.querySelector('#fovea-use-track'),
      readAhead: shadow.querySelector('#fovea-read-ahead'),
      readAheadValue: shadow.querySelector('.read-ahead-value'),
      wordHoldValue: shadow.querySelector('.word-hold-value'),
      karaokeGroup: shadow.querySelector('.karaoke-group'),
      karaokeOn: shadow.querySelector('#fovea-karaoke-on'),
      karaokeStyle: shadow.querySelector('#fovea-karaoke-style'),
      karaokeColor: shadow.querySelector('#fovea-karaoke-color'),
      karaokeBall: shadow.querySelector('#fovea-karaoke-ball'),

      settingsHead: shadow.querySelector('.settings-head'),
      settingsMove: shadow.querySelector('.settings-move'),
      settingsClose: shadow.querySelector('.settings-close'),
      reduceMotion: shadow.querySelector('#fovea-reduced-motion'),
      announceWords: shadow.querySelector('#fovea-announce-words'),
      autoCaptions: shadow.querySelector('#fovea-auto-captions'),
      resetSettings: shadow.querySelector('.settings-reset'),
      sizeDefault: shadow.querySelector('.size-default'),
      sizeLarge: shadow.querySelector('.size-large'),
      boxSize: shadow.querySelector('#fovea-box-size'),
      boxWidth: shadow.querySelector('#fovea-box-width'),
      boxWidthValue: shadow.querySelector('.box-width-value'),
      boxResize: shadow.querySelector('.box-resize'),
      boxHandles: Array.from(shadow.querySelectorAll('.box-handle')),
      resizeBar: shadow.querySelector('.resize-bar'),
      resizeSize: shadow.querySelector('.resize-size'),
      resizeFit: shadow.querySelector('.resize-fit'),
      resizeDone: shadow.querySelector('.resize-done'),
      controlDock: shadow.querySelector('.control-dock'),
      expPreview: shadow.querySelector('.experiment-preview'),
      expTimedLane: shadow.querySelector('[data-experiment-lane="timed"]'),
      expTimedWords: shadow.querySelector('[data-experiment-lane="timed"] .experiment-words'),
      expTimedMeta: shadow.querySelector('[data-experiment-lane="timed"] .experiment-meta'),
      expTimedEnabled: shadow.querySelector('#fovea-exp-timed-enabled'),
      expTimedFocus: shadow.querySelector('#fovea-exp-timed-focus'),
      expDelay: shadow.querySelector('#fovea-exp-delay'),
      expDelayValue: shadow.querySelector('.exp-delay-value'),
      blockSettings: shadow.querySelector('.block-settings'),
      blockBaseline: shadow.querySelector('#fovea-block-baseline'),
      blockBaselineValue: shadow.querySelector('.block-baseline-value'),
      blockDelay: shadow.querySelector('#fovea-block-delay'),
      blockDelayValue: shadow.querySelector('.block-delay-value'),
      blockMaxGap: shadow.querySelector('#fovea-block-max-gap'),
      blockMaxGapValue: shadow.querySelector('.block-max-gap-value'),
      blockAdaptation: shadow.querySelector('#fovea-block-adaptation'),
      blockAdaptationValue: shadow.querySelector('.block-adaptation-value'),
      diagEnabled: shadow.querySelector('#fovea-diag-enabled'),
      diagText: shadow.querySelector('#fovea-diag-text'),
      diagCopy: shadow.querySelector('.diag-copy'),
      diagDownload: shadow.querySelector('.diag-download'),
      diagClear: shadow.querySelector('.diag-clear'),
      diagCount: shadow.querySelector('.diag-count'),
      // v1.12
      speakerName: shadow.querySelector('.speaker-name'),
      secondLine: shadow.querySelector('.second-line'),
      speakerCount: shadow.querySelector('#fovea-speaker-count'),
      speakerThreeColor: shadow.querySelector('#fovea-speaker-three-color'),
      speakerFourColor: shadow.querySelector('#fovea-speaker-four-color'),
      speakerExtras: Array.from(shadow.querySelectorAll('.speaker-extra')),
      speakerNames: shadow.querySelector('#fovea-speaker-names'),
      expressive: shadow.querySelector('#fovea-expressive'),
      secondLanguage: shadow.querySelector('#fovea-second-language'),
      secondLanguageStatus: shadow.querySelector('.second-language-status'),
      transcriptDownload: shadow.querySelector('.transcript-download'),
      uiLanguage: shadow.querySelector('#fovea-ui-language'),
      profileButtons: Array.from(shadow.querySelectorAll('[data-profile]')),
      settingsExport: shadow.querySelector('.settings-export'),
      settingsImport: shadow.querySelector('.settings-import'),
      settingsImportFile: shadow.querySelector('.settings-import-file')
    };

    state.ui.toggle.addEventListener('click', toggleReader);
    state.ui.positionReset.addEventListener('click', resetReaderPosition);
    state.ui.ghostWindow.addEventListener('pointerdown', beginPanelDrag);
    // v1.10: hold Ctrl and scroll over the captions to resize them.
    state.ui.panel.addEventListener('wheel', resizeWithWheel, { passive:false });
    state.ui.sizeDefault.addEventListener('click', () => setWordSizePct(DEFAULTS.wordSizePct));
    state.ui.sizeLarge.addEventListener('click', () => setWordSizePct(LARGE_PRINT_PCT));
    // v1.11: reader box size (Settings > Look > Reader box size).
    state.ui.boxSize.addEventListener('change', (event) => setBoxSize(event.currentTarget.value === 'custom' ? 'custom' : 'auto'));
    state.ui.boxWidth.addEventListener('input', (event) => setBoxWidthPct(Number(event.currentTarget.value)));
    state.ui.boxResize.addEventListener('click', () => {
      setSettingsOpen(false);
      enterBoxResize();
    });
    state.ui.resizeFit.addEventListener('click', () => setBoxSize('auto'));
    state.ui.resizeDone.addEventListener('click', () => exitBoxResize(true));
    state.ui.resizeBar.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); exitBoxResize(true); }
    });
    for (const handle of state.ui.boxHandles) {
      handle.addEventListener('pointerdown', beginBoxResize);
      handle.addEventListener('pointermove', moveBoxResize);
      handle.addEventListener('pointerup', endBoxResize);
      handle.addEventListener('pointercancel', endBoxResize);
    }
    state.ui.ghostWindow.addEventListener('pointermove', movePanelDrag);
    state.ui.ghostWindow.addEventListener('pointerup', endPanelDrag);
    state.ui.ghostWindow.addEventListener('pointercancel', endPanelDrag);
    state.ui.ghostWindow.addEventListener('keydown', movePanelWithKeyboard);
    state.ui.playToggle.addEventListener('click', toggleVideoPlayback);
    state.ui.muteToggle.addEventListener('click', toggleVideoMute);
    state.ui.volume.addEventListener('input', (event) => setVideoVolume(Number(event.currentTarget.value) / 100));
    state.ui.speed.addEventListener('input', (event) => {
      state.wordsPerMinute = Number(event.currentTarget.value);
      state.ui.speedValue.textContent = `${state.wordsPerMinute} WPM`;
      if (state.timingMode === 'manual') {
        if (state.timer) clearTimeout(state.timer);
        state.timer = null;
        runReaderStep();
      }
    });
    state.ui.timing.addEventListener('change', (event) => {
      // v1.4: the viewer's timing choice. Automatic starts again from the
      // word-by-word reader and watches how this video's captions arrive.
      const choice = ['auto', 'cadence', 'manual', 'block'].includes(event.currentTarget.value) ? event.currentTarget.value : 'auto';
      state.timingChoice = choice;
      state.autoRun = { switched: false, overridden: false };
      deliveryDetector.reset();
      hideToast();
      diag('setting', { timingChoice: choice });
      switchTimingMode(choice === 'auto' ? 'cadence' : choice);
      syncTimingPanels();
    });
    state.ui.blockLearn.addEventListener('change', (event) => {
      state.blockLearn = event.currentTarget.checked;
      if (state.blockLearn) state.paceLocked = false;
      diag('setting', { blockLearn: state.blockLearn });
      syncPaceControls();
    });
    state.ui.blockFitLong.addEventListener('change', (event) => {
      state.blockFitLong = event.currentTarget.checked;
      diag('setting', { blockFitLong: state.blockFitLong });
    });
    state.ui.dockPace.addEventListener('input', (event) => setUserPace(Number(event.currentTarget.value)));
    state.ui.paceAuto.addEventListener('click', togglePaceLearning);
    state.ui.pauseStyle.addEventListener('change', (event) => {
      state.pauseMarkerStyle = event.currentTarget.value === 'brackets' ? 'brackets' : 'dots';
      if (state.pauseDisplayed) {
        state.pauseDisplayed = false;
        renderPauseMarker();
      }
    });
    // v1.12: Undo runs the action the note was shown with (a profile, a
    // loaded settings file), or undoes Automatic timing as before.
    state.ui.toastUndo.addEventListener('click', () => {
      const action = state.toastUndoAction;
      state.toastUndoAction = null;
      if (typeof action === 'function') action();
      else undoAutoTiming();
    });
    // v1.6 karaoke controls.
    state.ui.karaokeToggle.addEventListener('click', () => setKaraokeMenuOpen(state.ui.karaokeMenu.hidden));
    state.ui.karaokeToggle.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setKaraokeMenuOpen(true);
      }
    });
    state.ui.karaokeChoices.forEach((item) => item.addEventListener('click', () => chooseKaraoke(item.dataset.karaokeChoice)));
    state.ui.karaokeMenu.addEventListener('keydown', onKaraokeMenuKey);
    state.ui.wordHold.addEventListener('input', (event) => {
      state.wordHoldMs = Number(event.currentTarget.value);
      state.ui.wordHoldValue.textContent = `${state.wordHoldMs} ms`;
    });
    state.ui.useTrack.addEventListener('change', (event) => {
      state.useCaptionTrack = event.currentTarget.checked;
      diag('setting', { useCaptionTrack: state.useCaptionTrack });
      savePreferencesSoon();
      onTrackChanged();
    });
    state.ui.readAhead.addEventListener('input', (event) => {
      state.readAheadMs = Number(event.currentTarget.value);
      state.ui.readAheadValue.textContent = readAheadLabel();
      state.trackDisplayedKey = '';
      savePreferencesSoon();
    });
    state.ui.karaokeOn.addEventListener('change', (event) => setKaraoke(event.currentTarget.checked));
    state.ui.karaokeStyle.addEventListener('change', (event) => {
      const value = event.currentTarget.value;
      state.karaokeStyle = ['stage', 'singalong', 'singalong-sides', 'scroll'].includes(value) ? value : 'stage';
      diag('setting', { karaokeStyle: state.karaokeStyle });
      syncKaraokeUi();
    });
    state.ui.karaokeColor.addEventListener('change', (event) => {
      const value = event.currentTarget.value;
      state.karaokeColor = ['pink', 'gold', 'cyan', 'focus'].includes(value) ? value : 'pink';
      syncKaraokeUi();
    });
    state.ui.karaokeBall.addEventListener('change', (event) => {
      state.karaokeBall = event.currentTarget.checked;
      syncKaraokeUi();
    });

    state.ui.settingsHead.addEventListener('pointerdown', beginSettingsDrag);
    state.ui.settingsHead.addEventListener('pointermove', moveSettingsDrag);
    state.ui.settingsHead.addEventListener('pointerup', endSettingsDrag);
    state.ui.settingsHead.addEventListener('pointercancel', endSettingsDrag);
    state.ui.settingsHead.addEventListener('dblclick', (event) => {
      if (event.target.closest('button')) return;
      dockSettings();
    });
    state.ui.settingsMove.addEventListener('keydown', moveSettingsWithKeyboard);
    state.ui.settingsToggle.addEventListener('click', () => setSettingsOpen(state.ui.settings.hidden));
    state.ui.settingsClose.addEventListener('click', () => {
      setSettingsOpen(false);
      state.ui.settingsToggle.focus();
    });
    state.ui.settings.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setSettingsOpen(false);
        state.ui.settingsToggle.focus();
      }
    });
    state.ui.captionStyle.addEventListener('change', (event) => {
      state.captionStyle = ['pop', 'box', 'classic'].includes(event.currentTarget.value) ? event.currentTarget.value : 'pop';
      state.ui.panel.dataset.style = state.captionStyle;
      window.requestAnimationFrame(() => { applyReaderAnchor(); syncNegativeHighlight(); });
    });
    state.ui.contextMode.addEventListener('change', (event) => {
      const requestedMode = event.currentTarget.value;
      state.contextMode = ['off', 'past', 'both', 'minus-one'].includes(requestedMode) ? requestedMode : 'off';
      state.ui.panel.dataset.context = state.contextMode;
      diag('setting', { contextMode: state.contextMode, focusOffset: focusPolicy().offset });
      if (state.contextMode === 'minus-one' && state.timingMode === 'cadence' && !state.captionStreamWords.length) {
        // Seed from the current visible cue so the next update can select the
        // previous word without replaying existing caption text.
        state.captionStreamWords = E.createSpeakerTracker().assign(state.lastCueTokens).words.slice(-80);
        state.captionStreamSpeakers = state.captionStreamWords.map(() => state.currentSpeaker || 1);
      }
      // Re-select the focus from the same word source with the new rule (one
      // shared selector for every timing mode).
      rerenderFocus();
      updateStatusForMode();
    });
    state.ui.context.addEventListener('change', (event) => {
      state.contextWords = Number(event.currentTarget.value) === 1 ? 1 : 2;
      rerenderFocus();
    });
    state.ui.buffer.addEventListener('input', (event) => {
      state.captionBufferMs = Number(event.currentTarget.value);
      state.ui.bufferValue.textContent = `${state.captionBufferMs} ms`;
    });
    state.ui.pauseAfter.addEventListener('change', (event) => {
      state.pauseAfterSeconds = Number(event.currentTarget.value);
      schedulePauseMarker();
    });
    state.ui.pauseMarker.addEventListener('change', (event) => {
      state.pauseMarker = event.currentTarget.checked;
      if (!state.pauseMarker) {
        clearPauseTimer();
        if (state.pauseDisplayed) restoreCurrentWord();
      } else schedulePauseMarker();
    });
    state.ui.contextOpacity.addEventListener('input', (event) => {
      state.contextOpacity = Number(event.currentTarget.value);
      state.ui.panel.style.setProperty('--ghost-opacity', String(state.contextOpacity / 100));
      state.ui.contextOpacityValue.textContent = `${state.contextOpacity}%`;
    });
    state.ui.wordOpacity.addEventListener('input', (event) => {
      state.wordOpacity = Number(event.currentTarget.value);
      state.ui.panel.style.setProperty('--word-opacity', String(state.wordOpacity / 100));
      state.ui.wordOpacityValue.textContent = `${state.wordOpacity}%`;
    });
    state.ui.shadowStrength.addEventListener('input', (event) => {
      state.shadowStrength = Number(event.currentTarget.value);
      state.ui.panel.style.setProperty('--shadow-strength', String(state.shadowStrength / 100));
      state.ui.shadowStrengthValue.textContent = `${state.shadowStrength}%`;
    });
    state.ui.wordSize.addEventListener('input', (event) => {
      setWordSizePct(Number(event.currentTarget.value), false);
    });
    state.ui.theme.addEventListener('change', (event) => {
      state.theme = THEME_HIGHLIGHTS[event.currentTarget.value] ? event.currentTarget.value : 'warm';
      state.ui.panel.dataset.theme = state.theme;
      // v1.1 fix: a theme now sets its matching highlight colour (v1.0's
      // inline colour silently overrode the theme). The colour can still be
      // changed afterwards with the highlight presets or picker.
      setHighlightColor(THEME_HIGHLIGHTS[state.theme]);
      syncHighlightPresetSelect();
    });
    state.ui.highlightPreset.addEventListener('change', (event) => {
      if (event.currentTarget.value !== 'custom') setHighlightColor(event.currentTarget.value);
    });
    state.ui.highlightColor.addEventListener('input', (event) => {
      setHighlightColor(event.currentTarget.value);
      syncHighlightPresetSelect();
    });
    state.ui.conversationMode.addEventListener('change', (event) => setConversationMode(event.currentTarget.checked));
    state.ui.suggestModes.addEventListener('change', (event) => {
      state.suggestModes = event.currentTarget.checked;
      if (!state.suggestModes) hideSuggestion();
      savePreferencesSoon();
    });
    state.ui.suggestOn.addEventListener('click', acceptSuggestion);
    state.ui.suggestLater.addEventListener('click', () => hideSuggestion());
    state.ui.speakerTwoColor.addEventListener('input', (event) => {
      setSpeakerTwoColor(event.currentTarget.value);
      savePreferencesSoon();
    });
    // v1.12 speaker colours, names, expressive captions, second language,
    // transcript, profiles, settings files and interface language.
    state.ui.speakerCount.addEventListener('change', (event) => setSpeakerCount(Number(event.currentTarget.value)));
    state.ui.speakerThreeColor.addEventListener('input', (event) => setSpeakerColor(3, event.currentTarget.value));
    state.ui.speakerFourColor.addEventListener('input', (event) => setSpeakerColor(4, event.currentTarget.value));
    state.ui.speakerNames.addEventListener('change', (event) => {
      state.speakerNames = event.currentTarget.checked;
      syncSpeakerName();
    });
    state.ui.expressive.addEventListener('change', (event) => {
      state.expressive = event.currentTarget.checked;
      if (state.currentWord && !state.pauseDisplayed) renderWord(state.currentWord);
    });
    state.ui.secondLanguage.addEventListener('change', (event) => {
      state.secondLanguage = event.currentTarget.checked;
      syncSecondLanguage();
    });
    state.ui.transcriptDownload.addEventListener('click', downloadTranscript);
    state.ui.profileButtons.forEach((button) => button.addEventListener('click', () => applyProfileByName(button.dataset.profile)));
    state.ui.settingsExport.addEventListener('click', exportSettingsFile);
    state.ui.settingsImport.addEventListener('click', () => state.ui.settingsImportFile.click());
    state.ui.settingsImportFile.addEventListener('change', importSettingsFile);
    state.ui.uiLanguage.addEventListener('change', (event) => setUiLanguage(event.currentTarget.value));
    state.ui.highlightStyle.addEventListener('change', (event) => {
      const supportedStyles = ['underline', 'inverted', ...NEGATIVE_STYLES];
      state.highlightStyle = supportedStyles.includes(event.currentTarget.value)
        ? event.currentTarget.value
        : 'underline';
      state.ui.panel.dataset.highlightStyle = effectiveHighlightStyle();
      syncMarkerControls();
      if (state.highlightStyle !== effectiveHighlightStyle()) {
        setStatus('Photo negative is not available in this display mode; showing a solid colour block instead.');
      }
      syncNegativeHighlight();
    });
    state.ui.fontFamily.addEventListener('change', (event) => {
      const value = event.currentTarget.value;
      state.fontFamily = value === 'custom' || BUNDLED_FONTS[value] !== undefined ? value : 'default';
      applyFontChoice(true);
    });
    state.ui.focusMarker.addEventListener('change', (event) => {
      state.focusMarker = E.sanitizeSettings({ focusMarker: event.currentTarget.value }, DEFAULTS).focusMarker;
      applyMarkerChoice();
    });
    state.ui.textCase.addEventListener('change', (event) => {
      state.textCase = E.sanitizeSettings({ textCase: event.currentTarget.value }, DEFAULTS).textCase;
      applyMarkerChoice();
    });
    state.ui.customFont.addEventListener('change', (event) => {
      const name = E.cleanFontName(event.currentTarget.value);
      if (name === null) {
        state.ui.customFontStatus.textContent = t('Use letters, numbers, spaces and hyphens only.');
        return;
      }
      state.customFont = name;
      event.currentTarget.value = name;
      applyFontChoice(true);
    });
    state.ui.autoCaptions.addEventListener('change', (event) => {
      state.autoCaptions = event.currentTarget.checked;
      if (state.autoCaptions && state.enabled) ensureCaptionsOn();
    });
    state.ui.resetSettings.addEventListener('click', resetAllSettings);
    // Persist any settings change (specific handlers above run first).
    state.ui.settings.addEventListener('change', savePreferencesSoon);
    state.ui.settings.addEventListener('input', savePreferencesSoon);
    state.ui.announceWords.addEventListener('change', (event) => {
      state.announceWords = event.currentTarget.checked;
      if (!state.announceWords) state.ui.srCurrent.textContent = '';
    });
    state.ui.reduceMotion.addEventListener('change', (event) => {
      state.reduceMotion = event.currentTarget.checked;
      state.ui.panel.classList.toggle('reduce-motion', state.reduceMotion);
    });
    state.ui.expTimedEnabled.addEventListener('change', (event) => {
      state.experimental.timedEnabled = event.currentTarget.checked;
      refreshExperimentalVisibility();
      if (state.experimental.timedEnabled && state.enabled) {
        attachExperimentalTextTracks();
        startExperimentalLoop();
        scanExperimentalTextTracks();
      }
      renderExperimentalLanes(true);
    });
    state.ui.expTimedFocus.addEventListener('change', (event) => {
      state.experimental.timedFocus = event.currentTarget.value === 'minus-one' ? 'minus-one' : 'current';
      renderExperimentalLanes(true);
    });
    state.ui.diagEnabled.addEventListener('change', (event) => {
      state.diagnostics.enabled = event.currentTarget.checked;
      if (state.diagnostics.enabled) diag('diagnostics', { event: 'started', includeText: state.diagnostics.includeText });
      setStatus(state.diagnostics.enabled ? 'Caption diagnostics recording (local only)' : 'Caption diagnostics stopped');
    });
    state.ui.diagText.addEventListener('change', (event) => {
      state.diagnostics.includeText = event.currentTarget.checked;
      diag('diagnostics', { event: 'text-logging', includeText: state.diagnostics.includeText });
    });
    state.ui.diagCopy.addEventListener('click', () => {
      const text = diagnosticsExport();
      const done = () => setStatus(`Copied ${diagLog.size()} diagnostic events`);
      try {
        navigator.clipboard.writeText(text).then(done, () => setStatus('Copy was blocked; use Download log instead'));
      } catch (_) {
        setStatus('Copy is unavailable here; use Download log instead');
      }
    });
    state.ui.diagDownload.addEventListener('click', () => {
      const blob = new Blob([diagnosticsExport()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fovea-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus(`Downloaded ${diagLog.size()} diagnostic events`);
    });
    state.ui.diagClear.addEventListener('click', () => {
      diagLog.clear();
      state.ui.diagCount.textContent = t('{n} events', { n: 0 });
      setStatus('Diagnostic log cleared');
    });
    state.ui.expDelay.addEventListener('input', (event) => {
      state.experimental.delayMs = Number(event.currentTarget.value);
      state.ui.expDelayValue.textContent = `${state.experimental.delayMs} ms`;
      renderExperimentalLanes(true);
    });
    state.ui.blockBaseline.addEventListener('input', (event) => setUserPace(Number(event.currentTarget.value)));
    state.ui.blockDelay.addEventListener('input', (event) => {
      state.blockDelayMs = Number(event.currentTarget.value);
      state.ui.blockDelayValue.textContent = `${state.blockDelayMs} ms`;
      renderBlockMainReader();
    });
    state.ui.blockMaxGap.addEventListener('input', (event) => {
      state.blockMaxGapSeconds = Number(event.currentTarget.value);
      state.ui.blockMaxGapValue.textContent = t('{n} seconds', { n: state.blockMaxGapSeconds.toFixed(1) });
    });
    state.ui.blockAdaptation.addEventListener('input', (event) => {
      state.blockAdaptation = Number(event.currentTarget.value);
      state.ui.blockAdaptationValue.textContent = `${state.blockAdaptation}%`;
      syncPaceControls();
      if (state.timingMode === 'block') updateStatusForMode();
    });

    state.ui.timing.value = state.timingChoice;
    syncFoveaContextAvailability();
    state.ui.speed.value = String(state.wordsPerMinute);
    state.ui.speedValue.textContent = `${state.wordsPerMinute} WPM`;
    // v1.1: these two controls were never synced from state in v1.0 (harmless
    // until settings were saved).
    state.ui.wordSize.value = String(state.wordSizePct);
    syncBoxControls();
    state.ui.blockLearn.checked = state.blockLearn;
    state.ui.blockFitLong.checked = state.blockFitLong;
    state.ui.pauseStyle.value = state.pauseMarkerStyle;
    syncTimingPanels();
    state.ui.contextMode.value = state.contextMode;
    state.ui.panel.dataset.context = state.contextMode;
    state.ui.context.value = String(state.contextWords);
    state.ui.contextOpacity.value = String(state.contextOpacity);
    state.ui.contextOpacityValue.textContent = `${state.contextOpacity}%`;
    state.ui.buffer.value = String(state.captionBufferMs);
    state.ui.bufferValue.textContent = `${state.captionBufferMs} ms`;
    state.ui.pauseAfter.value = String(state.pauseAfterSeconds);
    state.ui.pauseMarker.checked = state.pauseMarker;
    state.ui.reduceMotion.checked = state.reduceMotion;
    state.ui.announceWords.checked = state.announceWords;
    state.ui.autoCaptions.checked = state.autoCaptions;
    state.ui.fontFamily.value = state.fontFamily;
    state.ui.captionStyle.value = state.captionStyle;
    state.ui.panel.dataset.style = state.captionStyle;
    state.ui.theme.value = state.theme;
    applyFontChoice(false);
    syncHighlightPresetSelect();
    state.ui.highlightColor.value = state.highlightColor;
    state.ui.highlightStyle.value = state.highlightStyle;
    state.ui.panel.dataset.highlightStyle = effectiveHighlightStyle();
    state.ui.focusMarker.value = state.focusMarker;
    state.ui.textCase.value = state.textCase;
    state.ui.customFont.value = state.customFont;
    applyMarkerChoice();
    state.ui.panel.style.setProperty('--ghost-opacity', String(state.contextOpacity / 100));
    state.ui.panel.style.setProperty('--orp-color', state.highlightColor);
    updateHighlightContrast();
    setSpeakerTwoColor(state.speakerTwoColor);
    setSpeakerColor(3, state.speakerThreeColor, false);
    setSpeakerColor(4, state.speakerFourColor, false);
    state.ui.speakerCount.value = String(state.speakerCount);
    speakerTracker.count = state.speakerCount;
    state.ui.speakerNames.checked = state.speakerNames;
    state.ui.expressive.checked = state.expressive;
    state.ui.secondLanguage.checked = state.secondLanguage;
    state.ui.uiLanguage.value = state.uiLanguage;
    syncConversationUi();
    state.ui.wordOpacity.value = String(state.wordOpacity);
    state.ui.wordOpacityValue.textContent = `${state.wordOpacity}%`;
    state.ui.shadowStrength.value = String(state.shadowStrength);
    state.ui.shadowStrengthValue.textContent = `${state.shadowStrength}%`;
    state.ui.panel.style.setProperty('--word-opacity', String(state.wordOpacity / 100));
    state.ui.panel.style.setProperty('--shadow-strength', String(state.shadowStrength / 100));
    applyWordSize(true);
    updatePlayerControls();
    state.ui.panel.dataset.theme = state.theme;
    state.ui.panel.classList.toggle('reduce-motion', state.reduceMotion);
    state.ui.expTimedEnabled.checked = state.experimental.timedEnabled;
    state.ui.expTimedFocus.value = state.experimental.timedFocus;
    state.ui.expDelay.value = String(state.experimental.delayMs);
    state.ui.expDelayValue.textContent = `${state.experimental.delayMs} ms`;
    state.ui.blockBaseline.value = String(state.blockBaselineWpm);
    state.ui.blockBaselineValue.textContent = `${state.blockBaselineWpm} WPM`;
    state.ui.blockDelay.value = String(state.blockDelayMs);
    state.ui.blockDelayValue.textContent = `${state.blockDelayMs} ms`;
    state.ui.blockMaxGap.value = String(state.blockMaxGapSeconds);
    state.ui.blockMaxGapValue.textContent = t('{n} seconds', { n: state.blockMaxGapSeconds.toFixed(1) });
    state.ui.blockAdaptation.value = String(state.blockAdaptation);
    state.ui.blockAdaptationValue.textContent = `${state.blockAdaptation}%`;
    state.ui.diagEnabled.checked = state.diagnostics.enabled;
    state.ui.diagText.checked = state.diagnostics.includeText;
    state.ui.diagCount.textContent = t('{n} events', { n: diagLog.size() });
    refreshExperimentalVisibility();
    state.ui.wordHold.value = String(state.wordHoldMs);
    state.ui.wordHoldValue.textContent = `${state.wordHoldMs} ms`;
    state.ui.useTrack.checked = state.useCaptionTrack;
    state.ui.readAhead.value = String(state.readAheadMs);
    state.ui.readAheadValue.textContent = readAheadLabel();
    syncKaraokeUi();
    addNativeCaptionStyle();
  }

  function setHighlightColor(value) {
    if (!/^#[0-9a-f]{6}$/i.test(String(value))) return;
    state.highlightColor = String(value).toLowerCase();
    if (state.ui) {
      state.ui.panel.style.setProperty('--orp-color', state.highlightColor);
      state.ui.highlightColor.value = state.highlightColor;
      updateHighlightContrast();
    }
  }

  // v1.9 conversation mode ---------------------------------------------------
  const speakerTracker = E.createSpeakerTracker();

  function setSpeakerTwoColor(value) {
    if (!/^#[0-9a-f]{6}$/i.test(String(value))) return;
    state.speakerTwoColor = String(value).toLowerCase();
    if (!state.ui) return;
    state.ui.panel.style.setProperty('--speaker-two-color', state.speakerTwoColor);
    state.ui.panel.style.setProperty('--speaker-two-contrast', E.readableForeground(state.speakerTwoColor));
    state.ui.speakerTwoColor.value = state.speakerTwoColor;
  }

  function setConversationMode(on) {
    state.conversationMode = Boolean(on);
    // v1.9: the mode button picks one mode; karaoke hides the reader's word.
    if (state.conversationMode && state.karaokeOn) setKaraoke(false);
    diag('setting', { conversationMode: state.conversationMode });
    if (state.conversationMode) hideSuggestion('conversation');
    syncConversationUi();
    savePreferencesSoon();
  }

  function syncConversationUi() {
    if (!state.ui) return;
    state.ui.conversationMode.checked = state.conversationMode;
    state.ui.suggestModes.checked = state.suggestModes;
    syncKaraokeUi();
    state.ui.speakerTwoColor.disabled = !state.conversationMode;
    // v1.12: the third and fourth colours show only when they are in use.
    state.ui.speakerCount.disabled = !state.conversationMode;
    state.ui.speakerThreeColor.disabled = !state.conversationMode || state.speakerCount < 3;
    state.ui.speakerFourColor.disabled = !state.conversationMode || state.speakerCount < 4;
    state.ui.speakerExtras.forEach((el, i) => { el.hidden = state.speakerCount < i + 3; });
    state.ui.speakerNames.disabled = !state.conversationMode;
    applySpeaker(state.currentSpeaker || 1, state.currentSpeakerName || '');
  }

  /**
   * Colour the focus word for its speaker (1: focus colour, 2-4: speaker
   * colours). v1.12: name is the speaker's name when captions give one.
   */
  function applySpeaker(speaker, name = '') {
    const n = Math.round(Number(speaker));
    state.currentSpeaker = n >= 2 && n <= state.speakerCount ? n : 1;
    state.currentSpeakerName = String(name || '');
    if (!state.ui) return;
    if (state.conversationMode && state.currentSpeaker > 1) state.ui.panel.dataset.speaker = String(state.currentSpeaker);
    else delete state.ui.panel.dataset.speaker;
    syncSpeakerName();
  }

  /** v1.12: the speaker's name above the word (conversation mode, names on). */
  function syncSpeakerName() {
    const label = state.ui?.speakerName;
    if (!label) return;
    const name = state.conversationMode && state.speakerNames && !karaokeActive() ? state.currentSpeakerName : '';
    if (label.textContent !== name) label.textContent = name;
    label.hidden = !name;
  }

  /** v1.12: speaker colours 3 and 4. */
  function setSpeakerColor(slot, value, save = true) {
    if (!/^#[0-9a-f]{6}$/i.test(String(value))) return;
    const key = slot === 3 ? 'speakerThreeColor' : 'speakerFourColor';
    const word = slot === 3 ? 'three' : 'four';
    state[key] = String(value).toLowerCase();
    if (!state.ui) return;
    state.ui.panel.style.setProperty(`--speaker-${word}-color`, state[key]);
    state.ui.panel.style.setProperty(`--speaker-${word}-contrast`, E.readableForeground(state[key]));
    const input = slot === 3 ? state.ui.speakerThreeColor : state.ui.speakerFourColor;
    if (input.value !== state[key]) input.value = state[key];
    if (save) savePreferencesSoon();
  }

  /** v1.12: how many speaker colours conversation mode cycles through (2-4). */
  function setSpeakerCount(count) {
    state.speakerCount = [2, 3, 4].includes(count) ? count : 2;
    speakerTracker.count = state.speakerCount;
    diag('setting', { speakerCount: state.speakerCount });
    reparseTracks();
    syncConversationUi();
    savePreferencesSoon();
  }

  // v1.9 suggestions: offer Conversation mode when captions mark speaker
  // changes, and karaoke when they look like sung lyrics. Each is offered at
  // most once per video, and never when it is already on.
  const SUGGEST_SPEAKER_CHANGES = 2;
  const SUGGEST_LYRIC_LINES = 2;

  function hintsForThisVideo() {
    const id = currentVideoId() || location.pathname;
    if (state.hints.videoId !== id) state.hints = { videoId: id, conversation: false, karaoke: false, lyricCues: 0, lastLyricText: '' };
    return state.hints;
  }

  function considerSuggestions({ speakerChanges = 0, lyricLines = 0 } = {}) {
    if (!state.ui || !state.enabled || !state.suggestModes) return;
    if (!state.ui.suggest.hidden) return;
    const hints = hintsForThisVideo();
    if (!hints.karaoke && !state.karaokeOn && lyricLines >= SUGGEST_LYRIC_LINES) {
      hints.karaoke = true;
      showSuggestion('karaoke', 'This looks like a song. Turn on karaoke?');
    } else if (!hints.conversation && !state.conversationMode && speakerChanges >= SUGGEST_SPEAKER_CHANGES) {
      hints.conversation = true;
      showSuggestion('conversation', 'Different people are talking. Colour each speaker?');
    }
  }

  function showSuggestion(kind, message) {
    if (!state.ui) return;
    hideToast();
    state.ui.suggest.dataset.kind = kind;
    state.ui.suggestText.textContent = t(message);
    state.ui.suggest.hidden = false;
    keepSatellitesInVideo();
    diag('suggest', { kind });
    if (state.suggestTimer) clearTimeout(state.suggestTimer);
    state.suggestTimer = window.setTimeout(() => hideSuggestion(), 12000);
  }

  function hideSuggestion(kind) {
    if (!state.ui || (kind && state.ui.suggest.dataset.kind !== kind)) return;
    if (state.suggestTimer) clearTimeout(state.suggestTimer);
    state.suggestTimer = null;
    state.ui.suggest.hidden = true;
  }

  function acceptSuggestion() {
    const kind = state.ui?.suggest.dataset.kind;
    hideSuggestion();
    if (kind === 'conversation') setConversationMode(true);
    else if (kind === 'karaoke') setKaraoke(true);
  }

  /** Lyric lines seen in live captions this video (distinct caption texts). */
  function noteLiveLyrics(rawText) {
    const hints = hintsForThisVideo();
    if (!E.isLyricLine(rawText) || rawText === hints.lastLyricText) return hints.lyricCues;
    // A rolling caption repeats its first line; count a cue only when its
    // lyric part changed.
    hints.lastLyricText = rawText;
    hints.lyricCues += 1;
    return hints.lyricCues;
  }

  /** Forget speaker changes (new video, seek, reader restart). */
  function resetSpeakers() {
    speakerTracker.reset();
    state.captionStreamSpeakers = [];
    state.queueSpeakers = [];
    state.manualHistorySpeakers = [];
    applySpeaker(1, '');
  }

  // v1.3: four photo-negative effects. All are drawn by one light-DOM overlay
  // with mix-blend-mode: difference, which inverts whatever is behind it.
  const NEGATIVE_STYLES = ['negative-character', 'negative-block', 'negative-word', 'negative-word-block'];

  /** Blend modes need real colours: fall back to the solid block when they cannot work. */
  function negativeSupported() {
    try {
      if (window.matchMedia?.('(forced-colors: active)').matches) return false;
      return typeof globalThis.CSS?.supports !== 'function' || globalThis.CSS.supports('mix-blend-mode', 'difference');
    } catch (_) {
      return true;
    }
  }

  function effectiveHighlightStyle() {
    if (NEGATIVE_STYLES.includes(state.highlightStyle) && !negativeSupported()) return 'inverted';
    return state.highlightStyle;
  }

  function resetOverlayBox(overlay, fullscreenRoot) {
    overlay.style.position = fullscreenRoot ? 'absolute' : 'fixed';
    overlay.style.boxSizing = 'border-box';
    overlay.style.textShadow = 'none';
    overlay.style.outline = 'none';
    overlay.style.padding = '0';
    overlay.style.mixBlendMode = 'difference';
    overlay.style.webkitMixBlendMode = 'difference';
    overlay.style.pointerEvents = 'none';
    overlay.style.zIndex = '2147483647';
  }

  function copyTextStyle(target, sourceStyle) {
    target.style.fontFamily = sourceStyle.fontFamily;
    target.style.fontSize = sourceStyle.fontSize;
    target.style.fontWeight = sourceStyle.fontWeight;
    target.style.fontStyle = sourceStyle.fontStyle;
    target.style.letterSpacing = sourceStyle.letterSpacing;
    target.style.fontVariantLigatures = 'none';
    target.style.fontKerning = sourceStyle.fontKerning;
    target.style.textTransform = sourceStyle.textTransform;
    target.style.fontVariantCaps = sourceStyle.fontVariantCaps;
  }

  function syncNegativeHighlight() {
    const overlay = state.negativeOverlay;
    const ui = state.ui;
    if (!overlay || !ui?.panel || ui.panel.hidden || !state.currentWord || karaokeActive() || ui.panel.dataset.gap) {
      if (overlay) overlay.style.display = 'none';
      return;
    }

    const style = effectiveHighlightStyle();
    if (!NEGATIVE_STYLES.includes(style)) {
      overlay.style.display = 'none';
      return;
    }

    const fullscreenRoot = document.fullscreenElement;
    const layerRect = fullscreenRoot
      ? fullscreenRoot.getBoundingClientRect()
      : { left: 0, top: 0 };
    const wordStyle = getComputedStyle(ui.currentWord);

    if (style === 'negative-word' || style === 'negative-word-block') {
      // Copy each part's box and text exactly, so the overlay's glyphs land on
      // the reader's (invisible) glyphs.
      const parts = [ui.before, ui.orp, ui.after]
        .map((element) => ({ element, rect: element.getBoundingClientRect(), text: element.textContent }))
        .filter((part) => part.text && part.rect.width > 0 && part.rect.height > 0);
      if (!parts.length) {
        overlay.style.display = 'none';
        return;
      }
      const fontSize = parseFloat(wordStyle.fontSize) || 40;
      // Hug the letters: use the text extent, not the full grid cells.
      const textExtent = (part) => {
        const range = document.createRange();
        range.selectNodeContents(part.element);
        const r = range.getBoundingClientRect();
        return r.width > 0 ? r : part.rect;
      };
      const extents = parts.map(textExtent);
      const block = style === 'negative-word-block';
      const padX = block ? fontSize * 0.16 : 0;
      const padY = block ? fontSize * 0.05 : 0;
      const left = Math.min(...extents.map((r) => r.left)) - padX;
      const right = Math.max(...extents.map((r) => r.right)) + padX;
      const top = Math.min(...parts.map((p) => p.rect.top)) - padY;
      const bottom = Math.max(...parts.map((p) => p.rect.bottom)) + padY;

      resetOverlayBox(overlay, fullscreenRoot);
      overlay.replaceChildren();
      overlay.style.display = 'block';
      overlay.style.left = `${left - layerRect.left}px`;
      overlay.style.top = `${top - layerRect.top}px`;
      overlay.style.width = `${right - left}px`;
      overlay.style.height = `${bottom - top}px`;
      overlay.style.opacity = wordStyle.opacity;
      overlay.style.borderRadius = block ? `${fontSize * 0.2}px` : '0';
      overlay.style.background = block ? '#fff' : 'transparent';
      overlay.style.color = block ? '#111' : '#fff';
      overlay.style.lineHeight = 'normal';
      parts.forEach((part, index) => {
        const partStyle = getComputedStyle(part.element);
        const span = document.createElement('span');
        span.textContent = part.text;
        copyTextStyle(span, partStyle);
        // Horizontal position from the text itself (whatever the column's
        // alignment or overflow); vertical position from the part's box.
        const textRect = extents[index];
        span.style.position = 'absolute';
        span.style.boxSizing = 'border-box';
        span.style.left = `${textRect.left - left}px`;
        span.style.top = `${part.rect.top - top}px`;
        span.style.width = 'auto';
        span.style.height = `${part.rect.height}px`;
        span.style.lineHeight = partStyle.lineHeight;
        span.style.textAlign = 'left';
        span.style.padding = `${partStyle.paddingTop} 0 ${partStyle.paddingBottom} 0`;
        span.style.whiteSpace = 'pre';
        span.style.color = 'inherit';
        span.style.margin = '0';
        overlay.appendChild(span);
      });
      return;
    }

    const rect = ui.orp.getBoundingClientRect();
    if (!rect.width || !rect.height || !ui.orp.textContent) {
      overlay.style.display = 'none';
      return;
    }

    const orpStyle = getComputedStyle(ui.orp);
    resetOverlayBox(overlay, fullscreenRoot);
    overlay.textContent = ui.orp.textContent;
    overlay.style.left = `${rect.left - layerRect.left}px`;
    overlay.style.top = `${rect.top - layerRect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.fontFamily = wordStyle.fontFamily;
    overlay.style.fontSize = orpStyle.fontSize;
    overlay.style.fontWeight = orpStyle.fontWeight;
    overlay.style.fontStyle = orpStyle.fontStyle;
    overlay.style.lineHeight = '1';
    overlay.style.letterSpacing = orpStyle.letterSpacing;
    overlay.style.textTransform = orpStyle.textTransform;
    overlay.style.fontVariantCaps = orpStyle.fontVariantCaps;
    overlay.style.fontVariantLigatures = 'none';
    overlay.style.opacity = wordStyle.opacity;
    overlay.style.borderRadius = style === 'negative-block' ? '3px' : '0';
    overlay.style.color = style === 'negative-character' ? '#fff' : '#111';
    overlay.style.background = style === 'negative-character' ? 'transparent' : '#fff';
  }

  function updateHighlightContrast() {
    if (!state.ui || !state.highlightColor) return;
    // v1.1: choose whichever text colour has the higher WCAG contrast ratio.
    // (v1.0 used a 0.42 luminance cut-off, which put white text on the default
    // coral at 2.9:1.)
    state.ui.panel.style.setProperty('--orp-contrast', E.readableForeground(state.highlightColor));
  }

  // Readability fonts bundled with the extension (SIL Open Font License; see
  // fonts/LICENSE-*.txt). Loaded on request with the FontFace API from the
  // extension's own files: no network request to any font service.
  const BUNDLED_FONTS = {
    default: null,
    montserrat: { family: 'Fovea Montserrat', label: 'Montserrat ExtraBold', files: [
      { file: 'fonts/montserrat-latin-800-normal.woff2', range: LATIN_RANGE },
      { file: 'fonts/montserrat-latin-ext-800-normal.woff2', range: LATIN_EXT_RANGE }] },
    lexend: { family: 'Fovea Lexend', label: 'Lexend', files: [
      { file: 'fonts/lexend-latin-700-normal.woff2', range: LATIN_RANGE },
      { file: 'fonts/lexend-latin-ext-700-normal.woff2', range: LATIN_EXT_RANGE }] },
    atkinson: { family: 'Fovea Atkinson Hyperlegible', label: 'Atkinson Hyperlegible', files: [
      { file: 'fonts/atkinson-hyperlegible-latin-700-normal.woff2', range: LATIN_RANGE },
      { file: 'fonts/atkinson-hyperlegible-latin-ext-700-normal.woff2', range: LATIN_EXT_RANGE }] },
    andika: { family: 'Fovea Andika', label: 'Andika', files: [
      { file: 'fonts/andika-latin-700-normal.woff2', range: LATIN_RANGE }] },
    opendyslexic: { family: 'Fovea OpenDyslexic', label: 'OpenDyslexic', files: [
      { file: 'fonts/opendyslexic-latin-700-normal.woff2', range: null }] }
  };
  const fontLoads = new Map();

  function loadBundledFont(key) {
    const spec = BUNDLED_FONTS[key];
    if (!spec) return Promise.resolve(true);
    if (fontLoads.has(key)) return fontLoads.get(key);
    const load = Promise.all(spec.files.map(async ({ file, range }) => {
      const url = chrome.runtime.getURL(file);
      const descriptors = { weight: '100 900', style: 'normal', display: 'swap' };
      if (range) descriptors.unicodeRange = range;
      // Prefer bytes (no page-level font request, unaffected by the page's
      // font-src policy); fall back to the URL form if fetch fails.
      let source;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(String(response.status));
        source = await response.arrayBuffer();
      } catch (_) {
        source = `url(${JSON.stringify(url)}) format("woff2")`;
      }
      const face = new FontFace(spec.family, source, descriptors);
      await face.load();
      document.fonts.add(face);
    })).then(() => true, () => {
      fontLoads.delete(key);
      return false;
    });
    fontLoads.set(key, load);
    return load;
  }

  function applyFontChoice(announce) {
    if (!state.ui) return;
    const key = state.fontFamily;
    state.ui.customFontSetting.hidden = key !== 'custom';
    if (key === 'custom') {
      applyCustomFont(announce);
      return;
    }
    state.ui.panel.dataset.font = key;
    if (key === 'default' || !BUNDLED_FONTS[key]) {
      if (announce) setStatus('Monospace reading font');
      window.requestAnimationFrame(() => { updateMarkerMetrics(); applyReaderAnchor(); });
      return;
    }
    loadBundledFont(key).then((ok) => {
      if (!state.ui || state.fontFamily !== key) return;
      if (announce) setStatus(ok ? `${BUNDLED_FONTS[key].label} font in use` : `${BUNDLED_FONTS[key].label} could not load; using the default font`);
      if (!ok) state.ui.panel.dataset.font = 'default';
      window.requestAnimationFrame(() => { updateMarkerMetrics(); applyReaderAnchor(); syncNegativeHighlight(); });
    });
  }

  // v1.13: a font installed on the viewer's computer, by name. Fovea never
  // downloads it: the browser uses the installed copy, or Montserrat if there
  // is none. (Loading fonts from Google Fonts would send every viewer's
  // address to Google and break Fovea's no-network promise; installing a
  // Google font on the computer and naming it here gives the same choice.)
  function applyCustomFont(announce) {
    const name = state.customFont;
    const panel = state.ui.panel;
    if (!name) {
      panel.dataset.font = 'montserrat';
      panel.style.removeProperty('--custom-font');
      state.ui.customFontStatus.textContent = t('Type a font name, then press Enter.');
      loadBundledFont('montserrat').then(() => window.requestAnimationFrame(() => { updateMarkerMetrics(); applyReaderAnchor(); }));
      return;
    }
    panel.style.setProperty('--custom-font', JSON.stringify(name));
    panel.dataset.font = 'custom';
    const installed = localFontInstalled(name);
    const message = installed
      ? t('{font} is in use.', { font: name })
      : t('{font} was not found on this computer, so Montserrat is shown. Check the spelling, or install the font and reload the page.', { font: name });
    state.ui.customFontStatus.textContent = message;
    if (announce) setStatus(message);
    // Montserrat is the fallback, so make sure it is loaded too.
    loadBundledFont('montserrat').then(() => window.requestAnimationFrame(() => { updateMarkerMetrics(); applyReaderAnchor(); syncNegativeHighlight(); }));
  }

  /** True if the browser draws this family differently from both generic fallbacks. */
  function localFontInstalled(name) {
    try {
      const ctx = (localFontInstalled.canvas ||= document.createElement('canvas')).getContext('2d');
      const sample = 'mmmmmmmmmlli WQgy 0123';
      return ['monospace', 'serif'].some((generic) => {
        ctx.font = `72px ${generic}`;
        const base = ctx.measureText(sample).width;
        ctx.font = `72px ${JSON.stringify(name)}, ${generic}`;
        return Math.abs(ctx.measureText(sample).width - base) > 0.5;
      });
    } catch (_) {
      return true;
    }
  }

  // ---------------------------------------------------------------------------
  // v1.13 focus marker and letter case
  // ---------------------------------------------------------------------------

  function applyMarkerChoice() {
    if (!state.ui) return;
    state.ui.panel.dataset.marker = state.focusMarker;
    state.ui.panel.dataset.case = state.textCase;
    syncMarkerControls();
    window.requestAnimationFrame(() => { updateMarkerMetrics(); fitCurrentWord(); applyReaderAnchor(); syncNegativeHighlight(); });
  }

  /** The marker setting does nothing for the block and negative-letter styles, so say so. */
  function syncMarkerControls() {
    if (!state.ui?.focusMarker) return;
    const style = effectiveHighlightStyle();
    state.ui.focusMarker.disabled = style === 'inverted' || style === 'negative-character' || style === 'negative-block';
  }

  /**
   * Measure the reading font once (on font or letter case change) so the
   * marker sits just clear of the lowest descender or the highest ascender.
   * The word's line box is centred in the reader, and the baseline sits
   * (ascent - descent) / 2 below that centre (CSS half-leading). Values are
   * shares of the text size, so they hold at any size; they are not
   * re-measured per word, which keeps the marker on one line.
   */
  function updateMarkerMetrics() {
    const word = state.ui?.currentWord;
    if (!word) return;
    try {
      const style = getComputedStyle(word);
      const ctx = (updateMarkerMetrics.canvas ||= document.createElement('canvas')).getContext('2d');
      const size = 200;
      ctx.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
      const caps = state.textCase === 'upper' || state.textCase === 'small-caps';
      const low = ctx.measureText(caps ? 'HQJ' : 'gjpqyQJ');
      const high = ctx.measureText(caps && state.textCase === 'upper' ? 'HTIJ' : 'bdfhklHT');
      const ascent = low.fontBoundingBoxAscent;
      const descent = low.fontBoundingBoxDescent;
      if (!(ascent > 0) || !(descent >= 0)) return;
      const baseline = (ascent - descent) / 2;
      const clamp = (value) => Math.min(0.9, Math.max(0.2, value));
      const desc = clamp((baseline + Math.max(0, low.actualBoundingBoxDescent)) / size);
      const asc = clamp((high.actualBoundingBoxAscent - baseline) / size);
      state.ui.panel.style.setProperty('--fm-desc', desc.toFixed(3));
      state.ui.panel.style.setProperty('--fm-asc', asc.toFixed(3));
    } catch (_) { /* the CSS defaults stay */ }
  }

  function syncHighlightPresetSelect() {
    if (!state.ui) return;
    const exists = Array.from(state.ui.highlightPreset.options).some((option) => option.value === state.highlightColor);
    state.ui.highlightPreset.value = exists ? state.highlightColor : 'custom';
  }


  function isCadenceMode(mode = state.timingMode) {
    return mode === 'cadence';
  }

  function syncFoveaContextAvailability() {
    // v1.1: Fovea −1 is a focus rule shared by every timing mode (including
    // Fixed WPM), so no option needs disabling. Kept as a hook for the UI.
    if (!state.ui?.contextMode) return;
    const option = state.ui.contextMode.querySelector('option[value="minus-one"]');
    if (option) option.disabled = false;
  }

  function setStatus(message) {
    if (!state.ui) return;
    message = t(message);
    if (state.ui.status.textContent === message) return;
    state.ui.status.textContent = message;
    keepSatellitesInVideo(['status']);
  }

  function autoLabel() {
    return state.timingChoice === 'auto' ? 'Automatic · ' : '';
  }

  function updateStatusForMode() {
    if (!state.enabled) return;
    if (isCadenceMode()) {
      const contextLabel = state.contextMode === 'minus-one' ? ' · Fovea −1 peripheral context' : '';
      setStatus(`${autoLabel()}Following YouTube word by word${contextLabel} · ${state.captionBufferMs} ms delay`);
    } else if (state.timingMode === 'block') {
      const estimatedWpm = blockTimeline.estimatedWpm();
      const contextLabel = state.contextMode === 'minus-one' ? ' · Fovea −1 peripheral context' : '';
      setStatus(`${autoLabel()}Spreading phrases${contextLabel} · ~${estimatedWpm} wpm · ${state.blockDelayMs} ms delay`);
    } else {
      const contextLabel = state.contextMode === 'minus-one' ? ' · Fovea −1 peripheral context' : '';
      setStatus(`Fixed reading speed${contextLabel} · ${state.wordsPerMinute} WPM`);
    }
  }

  function switchTimingMode(mode) {
    if (!['cadence', 'manual', 'block'].includes(mode)) return;
    if (mode === state.timingMode) return;
    state.timingMode = mode;
    diag('setting', { timingMode: mode });
    state.queue = [];
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
    if (state.cadenceTimer) clearTimeout(state.cadenceTimer);
    state.cadenceTimer = null;
    state.pendingCadence = [];
    state.lastCueTokens = [];
    state.lastCueText = '';
    state.captionStreamWords = [];
    state.captionStreamSpeakers = [];
    state.queueSpeakers = [];
    state.manualHistorySpeakers = [];
    state.currentPeripheralContext = null;
    state.manualHistory = [];
    state.focusSource = null;
    // Keep the learned block pace across mode switches; clear only the words.
    blockTimeline.clearWords();
    clearKaraokeTrack();
    state.experimental.blockDisplayedKey = '';
    clearWord();
    if (state.ui) {
      syncTimingPanels();
    }
    syncFoveaContextAvailability();
    updateStatusForMode();

    // Snapshot the visible caption without replaying it through the previous
    // timing engine. In block mode, seed the main interpolation timeline once.
    const currentText = E.replaceSoundCues(E.replaceMusicCues(getCaptionText())); // v1.12: same cleaning as addCaptionCue
    const currentTokens = E.glueSpeakerMarks(E.tokenize(currentText));
    state.lastCueTokens = currentTokens;
    state.lastCueText = currentText;
    if (mode === 'cadence' && state.contextMode === 'minus-one') {
      state.captionStreamWords = E.createSpeakerTracker().assign(currentTokens).words.slice(-80);
      state.captionStreamSpeakers = state.captionStreamWords.map(() => state.currentSpeaker || 1);
    }
    if (mode === 'block' && currentTokens.length) {
      noteCaptionActivity();
      ingestBlockInterpolation(currentTokens, Number(state.video?.currentTime) || 0);
      startExperimentalLoop();
      renderBlockMainReader();
    }
    if (state.experimental.timedEnabled && state.enabled) startExperimentalLoop();
  }

  /**
   * v1.2: open or close the settings sheet. It opens above the reading line
   * when there is room (the reader sits in the lower third), otherwise below,
   * and never moves the reader itself.
   */
  function setSettingsOpen(open) {
    if (!state.ui) return;
    const ui = state.ui;
    ui.settings.hidden = !open;
    ui.settingsToggle.setAttribute('aria-expanded', String(open));
    ui.panel.classList.toggle('settings-open', open);
    if (open) placeSettings();
  }

  function placeSettings() {
    const ui = state.ui;
    if (!ui || ui.settings.hidden) return;
    if (state.settingsFloat) {
      floatSettingsAt(state.settingsFloat.left, state.settingsFloat.top);
      return;
    }
    const hostRect = getOverlayRect();
    const panelRect = ui.panel.getBoundingClientRect();
    const above = panelRect.top - hostRect.top - 16;
    const below = hostRect.bottom - panelRect.bottom - 16;
    const placement = above >= Math.min(420, below) ? 'above' : 'below';
    ui.settings.dataset.placement = placement;
    const room = Math.max(180, placement === 'above' ? above : below);
    ui.settings.style.maxHeight = `${Math.round(Math.min(room, 600))}px`;
    // v1.11: the reader can sit to one side now, so keep the sheet in the tab.
    const width = ui.settings.offsetWidth;
    const centre = panelRect.left - hostRect.left + panelRect.width / 2;
    ui.settings.style.setProperty('--shift', `${Math.round(shiftToFit(centre, width, 8, hostRect.width - 8))}px`);
  }

  // ---------------------------------------------------------------------------
  // v1.3: movable settings. Dragging the header (or the move button with the
  // arrow keys) detaches the sheet from the reader and pins it in the window,
  // so it stays usable while the page is scrolled to the comments. Home or a
  // double-click on the header puts it back above the reader. The position is
  // kept for this tab only.
  // ---------------------------------------------------------------------------
  function floatSettingsAt(left, top) {
    const settings = state.ui?.settings;
    if (!settings) return;
    settings.dataset.placement = 'floating';
    const width = settings.offsetWidth || 400;
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    const x = Math.round(Math.max(8, Math.min(viewW - width - 8, left)));
    const y = Math.round(Math.max(8, Math.min(viewH - 208, top)));
    settings.style.left = `${x}px`;
    settings.style.top = `${y}px`;
    settings.style.maxHeight = `${Math.max(200, Math.min(600, viewH - y - 8))}px`;
    state.settingsFloat = { left: x, top: y };
  }

  function dockSettings() {
    const settings = state.ui?.settings;
    if (!settings) return;
    state.settingsFloat = null;
    settings.style.left = '';
    settings.style.top = '';
    settings.dataset.placement = 'above';
    placeSettings();
  }

  function beginSettingsDrag(event) {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = state.ui.settings.getBoundingClientRect();
    state.settingsDrag = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    try { state.ui.settingsHead.setPointerCapture(event.pointerId); } catch (_) { /* synthetic events */ }
    state.ui.settings.classList.add('dragging');
    floatSettingsAt(rect.left, rect.top);
    event.preventDefault();
  }

  function moveSettingsDrag(event) {
    const drag = state.settingsDrag;
    if (!drag || drag.id !== event.pointerId) return;
    floatSettingsAt(event.clientX - drag.dx, event.clientY - drag.dy);
  }

  function endSettingsDrag(event) {
    const drag = state.settingsDrag;
    if (!drag || drag.id !== event.pointerId) return;
    state.settingsDrag = null;
    try { state.ui.settingsHead.releasePointerCapture(event.pointerId); } catch (_) { /* already released */ }
    state.ui.settings.classList.remove('dragging');
  }

  function moveSettingsWithKeyboard(event) {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (event.key === 'Home') {
      event.preventDefault();
      dockSettings();
      setStatus('Settings returned above the reader.');
      return;
    }
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const size = event.shiftKey ? 80 : 20;
    const rect = state.ui.settings.getBoundingClientRect();
    floatSettingsAt(rect.left + step[0] * size, rect.top + step[1] * size);
  }

  // ---------------------------------------------------------------------------
  // v1.3: toast and automatic timing.
  // ---------------------------------------------------------------------------
  function showToast(message, withUndo) {
    if (!state.ui) return;
    state.ui.toastText.textContent = t(message);
    state.ui.toastUndo.hidden = !withUndo;
    state.toastUndoAction = typeof withUndo === 'function' ? withUndo : null;
    state.ui.toast.hidden = false;
    keepSatellitesInVideo();
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(hideToast, 8000);
  }

  function hideToast() {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = null;
    if (state.ui) state.ui.toast.hidden = true;
  }

  /**
   * v1.4: show only the settings that apply to the chosen timing, directly
   * under the Timing choice (v1.3 greyed them out further down), and the
   * quick pace control in the player bar only while phrases are being spread.
   */
  const TIMING_HELP = {
    auto: 'Automatic follows captions that appear word by word, and spreads captions that arrive as whole phrases over time to match the speech. A short note appears if it changes, with Undo.',
    cadence: 'Shows each new word as YouTube adds it. Best for captions that appear word by word.',
    block: 'Spreads each caption phrase over time at the speaking pace. Best for uploaded captions and live streams, which arrive a phrase at a time.',
    manual: 'Shows every caption word at a steady speed you choose. It can fall behind fast speech.'
  };

  function syncTimingPanels() {
    const ui = state.ui;
    if (!ui) return;
    const choice = state.timingChoice;
    ui.cadenceSettings.hidden = !(choice === 'auto' || choice === 'cadence');
    ui.blockSettings.hidden = !(choice === 'auto' || choice === 'block');
    ui.manualSettings.hidden = choice !== 'manual';
    ui.timingHelp.textContent = t(TIMING_HELP[choice] || TIMING_HELP.auto);
    ui.cadenceHeading.textContent = choice === 'auto' ? 'When captions appear word by word' : 'Word-by-word captions';
    ui.blockHeading.textContent = choice === 'auto' ? 'When captions arrive as whole phrases' : 'Phrase captions (block interpolation)';
    ui.speed.disabled = false;
    ui.buffer.disabled = false;
    ui.paceControl.hidden = state.timingMode !== 'block';
    syncPaceControls();
  }

  function paceLearningActive() {
    return state.blockLearn && !state.paceLocked && state.blockAdaptation > 0;
  }

  /** Show the pace in use (learned or set) on both pace sliders. */
  function syncPaceControls() {
    const ui = state.ui;
    if (!ui) return;
    const wpm = state.timingMode === 'block' ? blockTimeline.estimatedWpm() : state.blockBaselineWpm;
    const sliderValue = String(Math.max(120, Math.min(360, Math.round(wpm / 10) * 10)));
    if (state.shadow?.activeElement !== ui.dockPace) ui.dockPace.value = sliderValue;
    if (state.shadow?.activeElement !== ui.blockBaseline) ui.blockBaseline.value = String(state.blockBaselineWpm);
    ui.paceValue.textContent = `${wpm} wpm`;
    ui.dockPace.setAttribute('aria-valuetext', t('{wpm} words per minute', { wpm }));
    ui.blockBaselineValue.textContent = `${state.blockBaselineWpm} WPM`;
    const learning = paceLearningActive();
    ui.paceAuto.setAttribute('aria-pressed', String(learning));
    ui.paceAuto.title = t(learning
      ? "Following the speaker's pace. Drag the pace to set it yourself."
      : "Pace held where you set it. Press to follow the speaker's pace again.");
  }

  /**
   * v1.4 coupled pace: moving the pace (player bar or settings) sets it now,
   * becomes the starting pace for new videos, and holds learning for this
   * video so the speaker's pace does not immediately pull it away again.
   */
  function setUserPace(wpm) {
    const value = Math.max(120, Math.min(360, Math.round(Number(wpm) / 10) * 10));
    if (!Number.isFinite(value)) return;
    state.blockBaselineWpm = value;
    state.paceLocked = true;
    blockTimeline.setPace(value, Number(state.video?.currentTime));
    diag('pace-set', { wpm: value });
    syncPaceControls();
    savePreferencesSoon();
    if (state.timingMode === 'block') {
      state.experimental.blockDisplayedKey = '';
      renderBlockMainReader();
    }
  }

  function togglePaceLearning() {
    if (paceLearningActive()) {
      state.paceLocked = true;
    } else {
      state.paceLocked = false;
      state.blockLearn = true;
      if (state.blockAdaptation <= 0) state.blockAdaptation = 20;
      if (state.ui) {
        state.ui.blockLearn.checked = true;
        state.ui.blockAdaptation.value = String(state.blockAdaptation);
        state.ui.blockAdaptationValue.textContent = `${state.blockAdaptation}%`;
      }
      savePreferencesSoon();
    }
    diag('pace-learning', { active: paceLearningActive() });
    syncPaceControls();
  }

  /** A new video: Automatic starts word by word again, with a fresh detector. */
  function beginAutoTimingForVideo() {
    deliveryDetector.reset();
    hideToast();
    state.autoRun = { switched: false, overridden: false };
    state.paceLocked = false;
    if (state.timingChoice === 'auto' && state.timingMode !== 'cadence') switchTimingMode('cadence');
    syncTimingPanels();
    diag('auto-timing', { event: 'new-video', choice: state.timingChoice, engine: state.timingMode });
  }

  function considerAutoTiming(addedCount) {
    if (state.timingChoice !== 'auto' || state.autoRun.overridden || state.autoRun.switched) return false;
    if (state.timingMode !== 'cadence') return false;
    const before = deliveryDetector.decision;
    const decision = deliveryDetector.observe(addedCount);
    if (decision !== before) diag('auto-timing', { decision, samples: deliveryDetector.samples });
    if (decision !== 'block') return false;
    state.autoRun = { switched: true, overridden: false };
    switchTimingMode('block');
    showToast('These captions arrive as whole phrases, so Fovea is now spacing the words out to match the speech.', true);
    return true;
  }

  function undoAutoTiming() {
    state.autoRun = { switched: false, overridden: true };
    hideToast();
    switchTimingMode('cadence');
    diag('auto-timing', { decision: 'undone' });
    setStatus('Following YouTube word by word for this video.');
  }

  function toggleReader() {
    if (!state.ui) return;
    if (state.enabled) stopReader();
    else startReader();
    state.readerOn = state.enabled;
    savePreferencesSoon();
  }

  function syncToggleControls() {
    if (!state.ui) return;
    state.ui.toggle.textContent = t(state.enabled ? 'Fovea ON' : 'Fovea OFF');
    state.ui.toggle.setAttribute('aria-pressed', String(state.enabled));
    if (state.playerButton) {
      state.playerButton.setAttribute('aria-pressed', String(state.enabled));
      const label = t(state.enabled ? 'Turn off Fovea caption reader' : 'Turn on Fovea caption reader');
      state.playerButton.setAttribute('aria-label', label);
      state.playerButton.setAttribute('title', `${label} (Alt+Shift+F)`);
    }
  }

  // ---------------------------------------------------------------------------
  // Captions on/off (v1.1). Turning Fovea on also turns on the player's own
  // CC when it is off (setting "Turn on captions with Fovea"), and turning
  // Fovea off restores CC only if Fovea switched it on. A visible notice
  // explains what is happening instead of an unexplained placeholder.
  // ---------------------------------------------------------------------------
  function setNotice(message) {
    if (!state.ui) return;
    message = t(message);
    state.ui.status.textContent = message;
    state.ui.status.classList.add('notice');
    keepSatellitesInVideo(['status']);
  }

  function clearNotice() {
    state.ui?.status.classList.remove('notice');
    keepSatellitesInVideo(['status']);
  }

  function explainCaptionState() {
    if (!state.enabled || !state.player) return false;
    const cc = SOURCE.captionsState(state.player);
    const shorts = state.pageKind === 'shorts';
    if (cc === 'unavailable') {
      if (SOURCE.messages?.unavailable) { setNotice(SOURCE.messages.unavailable); return true; }
      setNotice(shorts
        ? 'This Short has no captions, so there is nothing to read.'
        : 'This video has no captions, so there is nothing to read.');
      return true;
    }
    if (cc === 'off') {
      if (SOURCE.messages?.off) { setNotice(SOURCE.messages.off); return true; }
      setNotice(shorts
        ? 'Captions are off. Turn them on from the ⋮ menu → Captions.'
        : 'Captions are off. Turn on CC (press C) to read along.');
      return true;
    }
    return false;
  }

  function ensureCaptionsOn() {
    if (!state.autoCaptions || !state.player) return false;
    if (SOURCE.captionsState(state.player) === 'off' && SOURCE.setCaptions(state.player, true)) {
      state.ccTurnedOnByFovea = true;
      diag('captions', { event: 'cc-turned-on-by-fovea' });
      return true;
    }
    return false;
  }

  function restoreCaptionsIfWeChangedThem() {
    if (!state.ccTurnedOnByFovea || !state.player) return;
    state.ccTurnedOnByFovea = false;
    if (SOURCE.captionsState(state.player) === 'on') {
      SOURCE.setCaptions(state.player, false);
      diag('captions', { event: 'cc-restored-off' });
    }
  }

  function startReader() {
    state.enabled = true;
    state.queue = [];
    state.manualHistory = [];
    state.focusSource = null;
    state.currentWord = '';
    state.lastCueText = '';
    state.lastCueTokens = [];
    state.captionStreamWords = [];
    resetSpeakers();
    state.currentPeripheralContext = null;
    state.hasCaptionActivity = false;
    state.pauseDisplayed = false;
    if (state.timer) clearTimeout(state.timer);
    if (state.cadenceTimer) clearTimeout(state.cadenceTimer);
    clearPauseTimer();
    state.timer = null;
    state.cadenceTimer = null;
    state.pendingCadence = [];
    resetExperimentalTimelines();
    deliveryDetector.skipNextSample();
    state.ui.panel.style.visibility = 'hidden';
    state.ui.panel.hidden = false;
    syncToggleControls();
    syncOverlayLayer();
    clearWord();
    if (ensureCaptionsOn()) setNotice('Turning on captions…');
    else if (!explainCaptionState()) setNotice('Waiting for captions…');
    // If nothing has arrived after a few seconds, explain why.
    window.setTimeout(() => {
      if (state.enabled && !state.currentWord && !explainCaptionState()) {
        // v1.3: Fovea only reads YouTube's own captions; it cannot create them.
        setNotice(state.pageKind === 'shorts'
          ? 'No captions yet. Fovea reads YouTube’s captions: if this Short has them, turn them on from ⋮ → Captions. Many Shorts have none.'
          : 'Waiting for captions… If CC is on, the speaker may be silent.');
      }
    }, 4000);
    if (state.experimental.timedEnabled) attachExperimentalTextTracks();
    if (state.experimental.timedEnabled || state.timingMode === 'block') startExperimentalLoop();
    startKaraokeLoop();
    state.trackDisplayedKey = '';
    startTrackLoop();
    syncSecondLanguage();
    readCurrentCaption();
  }

  function stopReader() {
    state.enabled = false;
    state.queue = [];
    state.manualHistory = [];
    state.focusSource = null;
    state.currentWord = '';
    state.lastCueText = '';
    state.lastCueTokens = [];
    state.captionStreamWords = [];
    resetSpeakers();
    state.currentPeripheralContext = null;
    state.hasCaptionActivity = false;
    state.pauseDisplayed = false;
    if (state.timer) clearTimeout(state.timer);
    if (state.cadenceTimer) clearTimeout(state.cadenceTimer);
    clearPauseTimer();
    state.timer = null;
    state.cadenceTimer = null;
    state.pendingCadence = [];
    state.player?.classList.remove('fovea-hide-native-captions');
    restoreCaptionsIfWeChangedThem();
    clearNotice();
    exitBoxResize(false);
    state.ui.panel.hidden = true;
    syncToggleControls();
    stopExperimentalLoop();
    stopKaraokeLoop();
    stopTrackLoop();
    syncSecondLanguage();
    if (state.negativeOverlay) state.negativeOverlay.style.display = 'none';
    syncNegativeHighlight();
  }

  function clearPauseTimer() {
    if (state.pauseTimer) clearTimeout(state.pauseTimer);
    state.pauseTimer = null;
  }

  function clearWord() {
    if (!state.ui) return;
    state.currentWord = '';
    state.currentPeripheralContext = null;
    state.ui.before.textContent = '';
    state.ui.orp.textContent = '•';
    state.ui.after.textContent = '';
    state.ui.currentWord.dataset.empty = 'true';
    delete state.ui.currentWord.dataset.cue;
    delete state.ui.currentWord.dataset.emphasis;
    delete state.ui.panel.dataset.gap;
    state.ui.srCurrent.textContent = '';
    state.pauseDisplayed = false;
    refreshGhostWindow();
    syncNegativeHighlight();
  }

  function restoreCurrentWord() {
    if (!state.currentWord) {
      clearWord();
      return;
    }
    state.pauseDisplayed = false;
    renderWord(state.currentWord);
    refreshGhostWindow();
  }

  // ---------------------------------------------------------------------------
  // Focus selection (v1.1). Every timing mode supplies an ordered word list and
  // the index of the newest released word; E.selectFocus applies the focus
  // offset (current word or Fovea −1) and builds the peripheral context. There
  // is exactly one implementation of Fovea −1.
  // ---------------------------------------------------------------------------
  function focusPolicy() {
    return E.contextPolicy(state.contextMode, state.contextWords);
  }

  function manualFocusSource() {
    return {
      words: state.manualHistory.concat(state.queue.slice(0, 2)),
      speakers: state.manualHistorySpeakers.concat(state.queueSpeakers.slice(0, 2)),
      activeIndex: state.manualHistory.length - 1
    };
  }

  function selectFocusFrom(source) {
    if (!source) return null;
    return E.selectFocus(source.words, source.activeIndex, focusPolicy());
  }

  function streamSequenceFor(source, selection) {
    // Cadence sources record the stream position when they are created, so a
    // delayed display still reports the right word number.
    if (!source || !Number.isFinite(source.seqEnd) || !Array.isArray(source.words)) return {};
    return { streamSeq: source.seqEnd - source.words.length + selection.focusIndex + 1 };
  }

  /** Display the focus word chosen from source. Returns false if none yet. */
  function showFocus(source, extra = null) {
    const selection = selectFocusFrom(source);
    if (!selection || !selection.word) return false;
    // v1.9: the focus word's speaker, when the source knows it.
    if (Array.isArray(source.speakers)) {
      const speaker = source.speakers[selection.focusIndex];
      const name = Array.isArray(source.names) ? source.names[selection.focusIndex] : speakerTracker.nameOf(speaker);
      applySpeaker(speaker, name);
    }
    displayWord(selection.word, selection);
    diag('display', {
      focusOffset: focusPolicy().offset,
      focusIndex: selection.focusIndex,
      activeIndex: selection.activeIndex,
      // v1.2: absolute word number in the caption stream. activeIndex is an
      // index into a rolling 80-word window, so on long streams it sits at 79
      // even though the displayed word keeps changing.
      ...streamSequenceFor(source, selection),
      delayMs: state.timingMode === 'block' ? state.blockDelayMs : state.timingMode === 'cadence' ? state.captionBufferMs : 0,
      word: selection.word,
      ...(extra || {})
    });
    return true;
  }

  /** Re-apply the focus rule after a context setting changes. */
  function rerenderFocus() {
    if (!state.ui) return;
    if (state.timingMode === 'block') {
      state.experimental.blockDisplayedKey = '';
      if (!state.enabled || !state.video || state.paused) {
        refreshGhostWindow();
        return;
      }
      renderBlockMainReader();
      refreshGhostWindow();
      return;
    }
    const source = state.timingMode === 'manual' ? manualFocusSource() : state.focusSource;
    if (!source || !state.currentWord) {
      refreshGhostWindow();
      return;
    }
    if (state.pauseDisplayed) {
      state.currentPeripheralContext = selectFocusFrom(source);
      refreshGhostWindow();
      return;
    }
    if (!showFocus(source)) clearWord();
  }

  function refreshGhostWindow() {
    if (!state.ui) return;
    // Slots 0,1,3,4 = far-left, near-left, near-right, far-right.
    const context = state.currentPeripheralContext || {};
    const values = [context.leftFar, context.leftNear, context.rightNear, context.rightFar];
    state.ui.ghosts.forEach((element, index) => {
      // v1.12: a sound cue beside the word shows as its icon (or plain text).
      const value = values[index] || '';
      const cue = E.soundCueToken(value);
      element.textContent = cue ? (state.expressive ? cue.icon : E.plainSoundCue(value)) : value;
    });
  }

  function getCaptionText() {
    return SOURCE.readCaptionText(state.captionContainer);
  }

  function noteCaptionActivity() {
    state.lastCaptionChangeAt = Date.now();
    state.hasCaptionActivity = true;
    state.pauseDisplayed = false;
    schedulePauseMarker();
  }

  function scheduleCadenceWord(source) {
    // Each distinct caption update gets the same fixed delay offset. This is
    // event timing, not WPM pacing: the words are never accelerated to catch up.
    // source is a snapshot { words, activeIndex } of the caption word stream;
    // the shared focus selector picks the word when it is displayed.
    state.pendingCadence.push({ source, dueAt: Date.now() + state.captionBufferMs });
    // Protect against an extreme burst while the tab is background-throttled.
    if (state.pendingCadence.length > 30) state.pendingCadence = state.pendingCadence.slice(-30);
    scheduleCadenceDrain();
  }

  function scheduleCadenceDrain() {
    if (!state.enabled || state.paused || state.cadenceTimer || !state.pendingCadence.length) return;
    // v1.7: the current word stays on screen for at least wordHoldMs.
    const holdLeft = state.currentWord ? state.wordShownAt + state.wordHoldMs - performance.now() : 0;
    const delay = Math.max(0, state.pendingCadence[0].dueAt - Date.now(), holdLeft);
    state.cadenceTimer = window.setTimeout(() => {
      state.cadenceTimer = null;
      if (!state.enabled || state.paused || !state.pendingCadence.length) return;
      const item = state.pendingCadence.shift();
      showCadenceItem(item);
      updateStatusForMode();
      scheduleCadenceDrain();
    }, delay);
  }

  function showCadenceItem(item) {
    if (!item?.source) return false;
    state.focusSource = item.source;
    return showFocus(item.source);
  }

  function addCaptionCue(rawText) {
    if (!state.enabled || !rawText) return;
    // v1.7: "[Music]" and similar cues are shown as notes, never as text.
    const text = E.replaceSoundCues(E.replaceMusicCues(rawText)); // v1.12: sound cues become one token each
    // v1.9: a lone ">>" travels with the next word through the caption diff.
    const nextTokens = E.glueSpeakerMarks(E.tokenize(text));
    if (!nextTokens.length) return;

    const previousTokens = state.lastCueTokens.slice();
    const delta = E.analyseCaptionDelta(previousTokens, nextTokens);
    // v1.9: ">>" (a new person speaking) is never shown as a word; each new
    // word records its speaker for conversation mode.
    const tagged = speakerTracker.assign(delta.added);
    const additions = tagged.words;
    const additionSpeakers = tagged.speakers;
    if (delta.kind !== 'unchanged') {
      considerSuggestions({ speakerChanges: speakerTracker.changes, lyricLines: noteLiveLyrics(rawText) });
    }
    state.lastDelta = delta;
    state.lastCueTokens = nextTokens;
    state.lastCueText = text;
    if (delta.kind !== 'unchanged') {
      const now = videoTimeNow();
      diag('caption', {
        source: 'visible-dom',
        kind: delta.kind,
        totalTokens: nextTokens.length,
        newTokens: additions.length,
        overlap: delta.overlap,
        sincePreviousUpdate: Number.isFinite(state.lastCaptionVideoTime) && Number.isFinite(now)
          ? Math.round((now - state.lastCaptionVideoTime) * 1000) / 1000 : null,
        delivery: additions.length <= 1 ? 'incremental' : additions.length >= 6 ? 'block' : 'multi-word',
        text,
        added: additions
      });
      if (additions.length) state.lastCaptionVideoTime = now;
    }
    if (!additions.length) return;

    state.captionStreamWords.push(...additions);
    state.captionStreamSpeakers.push(...additionSpeakers);
    state.captionStreamSeq += additions.length;
    if (state.captionStreamWords.length > 80) state.captionStreamWords = state.captionStreamWords.slice(-80);
    if (state.captionStreamSpeakers.length !== state.captionStreamWords.length) {
      state.captionStreamSpeakers = state.captionStreamSpeakers.slice(-state.captionStreamWords.length);
      while (state.captionStreamSpeakers.length < state.captionStreamWords.length) state.captionStreamSpeakers.unshift(1);
    }

    noteCaptionActivity();
    state.player?.classList.add('fovea-hide-native-captions');

    // v1.8: with the whole track, the words come from it, not from this update.
    if (readerUsesTrack()) {
      startTrackLoop();
      return;
    }

    // v1.3: switching seeds Block interpolation from the visible caption,
    // which already contains these additions, so nothing more to do here.
    if (considerAutoTiming(additions.length)) return;

    if (state.timingMode === 'block') {
      ingestBlockInterpolation(additions, Number(state.video?.currentTime) || 0, additionSpeakers);
      startExperimentalLoop();
      renderBlockMainReader();
      updateStatusForMode();
      return;
    }

    if (isCadenceMode()) {
      feedKaraokeWords(additions, 'c', (Number(state.captionBufferMs) / 1000) * videoRate(), null);
      // YouTube cadence is the clock: the newest new word becomes the active
      // word. Normal focus shows it; Fovea −1 shows the word before it.
      const source = {
        words: state.captionStreamWords.slice(),
        speakers: state.captionStreamSpeakers.slice(),
        activeIndex: state.captionStreamWords.length - 1,
        seqEnd: state.captionStreamSeq
      };
      if (selectFocusFrom(source)) {
        scheduleCadenceWord(source);
        const contextLabel = state.contextMode === 'minus-one' ? ' · Fovea −1 peripheral context' : '';
        setStatus(`${autoLabel()}Following YouTube word by word${contextLabel} · ${state.captionBufferMs} ms delay`);
      } else {
        setStatus('Fovea −1 context · waiting for the next caption word');
      }
      return;
    }

    // Fixed-WPM mode intentionally retains the original paced queue as an option.
    state.queue.push(...additions);
    state.queueSpeakers.push(...additionSpeakers);
    if (state.queue.length > 100) {
      state.queue = state.queue.slice(-100);
      state.queueSpeakers = state.queueSpeakers.slice(-100);
    }
    refreshManualContext();
    runReaderStep();
  }

  // ---------------------------------------------------------------------------
  // Optional native timed-cue diagnostic. Block interpolation now drives the
  // main Fovea reader when selected; it is no longer a comparison lane.
  // ---------------------------------------------------------------------------
  function refreshExperimentalVisibility() {
    if (!state.ui?.expPreview) return;
    const timed = state.experimental.timedEnabled;
    state.ui.expTimedLane.hidden = !timed;
    state.ui.expPreview.hidden = !timed;
  }

  function stopExperimentalLoop() {
    if (state.experimental.rafId !== null) {
      cancelAnimationFrame(state.experimental.rafId);
      state.experimental.rafId = null;
    }
  }

  function startExperimentalLoop() {
    if (!state.enabled || state.experimental.rafId !== null) return;
    const tick = () => {
      state.experimental.rafId = null;
      if (!state.enabled) return;
      if (state.experimental.timedEnabled) {
        const now = performance.now();
        if (now - state.experimental.lastTrackScanAt > 180) {
          state.experimental.lastTrackScanAt = now;
          scanExperimentalTextTracks();
        }
      }
      if (state.timingMode === 'block' && !state.paused) renderBlockMainReader();
      renderExperimentalLanes(false);
      if (state.experimental.timedEnabled || (state.enabled && state.timingMode === 'block')) {
        state.experimental.rafId = requestAnimationFrame(tick);
      }
    };
    state.experimental.rafId = requestAnimationFrame(tick);
  }

  function onExperimentalTimeUpdate() {
    if (!state.enabled) return;
    if (state.experimental.timedEnabled) scanExperimentalTextTracks();
    if (state.timingMode === 'block' && !state.paused) renderBlockMainReader();
    renderExperimentalLanes(false);
    renderSecondLine();
  }

  function unbindExperimentalTextTracks() {
    const exp = state.experimental;
    for (const binding of exp.trackBindings) {
      try { binding.track.removeEventListener('cuechange', binding.handler); } catch (_) { /* track may have been detached */ }
    }
    for (const binding of exp.trackListBindings) {
      try { binding.list.removeEventListener(binding.type, binding.handler); } catch (_) { /* list may have been detached */ }
    }
    exp.trackBindings = [];
    exp.trackListBindings = [];
    exp.textTrackList = null;
  }

  function attachExperimentalTextTracks() {
    if (!state.video || !state.experimental.timedEnabled) return;
    const list = state.video.textTracks;
    if (!list) {
      state.experimental.timedPrecision = 'This player exposes no browser TextTrack list';
      return;
    }
    if (list === state.experimental.textTrackList) {
      scanExperimentalTextTracks();
      return;
    }
    unbindExperimentalTextTracks();
    state.experimental.textTrackList = list;
    const onListChange = () => {
      bindExperimentalTrackItems();
      scanExperimentalTextTracks();
    };
    for (const type of ['addtrack', 'removetrack', 'change']) {
      try {
        list.addEventListener(type, onListChange);
        state.experimental.trackListBindings.push({ list, type, handler: onListChange });
      } catch (_) { /* some TextTrackList implementations expose only indexed access */ }
    }
    bindExperimentalTrackItems();
    scanExperimentalTextTracks();
  }

  function bindExperimentalTrackItems() {
    const list = state.experimental.textTrackList;
    if (!list) return;
    const alreadyBound = new Set(state.experimental.trackBindings.map((item) => item.track));
    for (let i = 0; i < list.length; i += 1) {
      const track = list[i];
      if (!track || alreadyBound.has(track)) continue;
      if (!['captions', 'subtitles'].includes(String(track.kind || '').toLowerCase())) continue;
      const handler = () => scanExperimentalTextTracks();
      try {
        track.addEventListener('cuechange', handler);
        state.experimental.trackBindings.push({ track, handler });
      } catch (_) { /* cuechange may be unavailable on unusual track implementations */ }
    }
  }

  function parseWebVttTimestamp(value) {
    const text = String(value || '').trim();
    const parts = text.split(':');
    if (parts.length === 2) {
      const [minutes, seconds] = parts;
      const sec = Number(seconds);
      if (!/^\d{2}$/.test(minutes) || !Number.isFinite(sec)) return NaN;
      return Number(minutes) * 60 + sec;
    }
    if (parts.length === 3) {
      const [hours, minutes, seconds] = parts;
      const sec = Number(seconds);
      if (!/^\d{2,}$/.test(hours) || !/^\d{2}$/.test(minutes) || !Number.isFinite(sec)) return NaN;
      return Number(hours) * 3600 + Number(minutes) * 60 + sec;
    }
    return NaN;
  }

  function stripCueMarkup(text) {
    return String(text || '')
      .replace(/<\/?(?:b|i|u|ruby|rt|c(?:\.[\w-]+)*|v(?:\s+[^>]*)?|lang(?:\s+[^>]*)?)>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Speech weighting is shared with block interpolation (engine.js).
  const estimateSpeechUnits = E.estimateSpeechUnits;


  function buildTimedCueEvents(cue) {
    const raw = String(cue?.text || '');
    const start = Number(cue?.startTime);
    const end = Number(cue?.endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return { events: [], hasInlineMarkers: false };

    const markerRegex = /<(\d{2,}:\d{2}:\d{2}\.\d{3}|\d{2}:\d{2}\.\d{3})>/g;
    const markers = [];
    let match;
    while ((match = markerRegex.exec(raw)) !== null) {
      const timestamp = parseWebVttTimestamp(match[1]);
      if (Number.isFinite(timestamp) && timestamp > start && timestamp < end) {
        markers.push({ index: match.index, endIndex: markerRegex.lastIndex, time: timestamp });
      }
    }

    const segments = [];
    if (!markers.length) {
      segments.push({ start, end, text: stripCueMarkup(raw) });
    } else {
      let cursor = 0;
      let segmentStart = start;
      for (const marker of markers) {
        const segmentText = stripCueMarkup(raw.slice(cursor, marker.index));
        if (segmentText) segments.push({ start: segmentStart, end: marker.time, text: segmentText });
        segmentStart = marker.time;
        cursor = marker.endIndex;
      }
      const trailing = stripCueMarkup(raw.slice(cursor));
      if (trailing) segments.push({ start: segmentStart, end, text: trailing });
    }

    const events = [];
    for (const segment of segments) {
      const words = segment.text.match(/\S+/g) || [];
      const duration = Math.max(0, segment.end - segment.start);
      if (!words.length || duration <= 0) continue;
      const weights = words.map(estimateSpeechUnits);
      const total = weights.reduce((sum, item) => sum + item, 0) || words.length;
      let elapsed = 0;
      words.forEach((word, index) => {
        events.push({
          word,
          time: segment.start + (elapsed / total) * duration,
          cueStart: start,
          cueEnd: end,
          source: markers.length ? 'inline-marker-segment' : 'cue-window-estimate'
        });
        elapsed += weights[index];
      });
    }
    return { events, hasInlineMarkers: markers.length > 0 };
  }

  function processExperimentalCue(track, cue, trackIndex) {
    const exp = state.experimental;
    if (!cue || !Number.isFinite(Number(cue.startTime)) || !Number.isFinite(Number(cue.endTime))) return;
    const rawText = String(cue.text || '');
    if (!rawText.trim()) return;
    const cueKey = `${trackIndex}|${cue.id || ''}|${Number(cue.startTime).toFixed(3)}|${Number(cue.endTime).toFixed(3)}|${rawText}`;
    if (exp.processedCueKeys.has(cueKey)) return;
    exp.processedCueKeys.add(cueKey);
    if (exp.processedCueKeys.size > 500) {
      const keep = Array.from(exp.processedCueKeys).slice(-300);
      exp.processedCueKeys = new Set(keep);
    }

    const parsed = buildTimedCueEvents(cue);
    if (!parsed.events.length) return;
    exp.timedWords.push(...parsed.events);
    exp.timedWords.sort((a, b) => a.time - b.time);
    if (exp.timedWords.length > 500) exp.timedWords = exp.timedWords.slice(-350);
    exp.timedCueCount += 1;
    if (parsed.hasInlineMarkers) {
      exp.timedInlineMarkers += 1;
      exp.timedPrecision = 'Inline WebVTT timestamp markers found';
    } else {
      exp.timedPrecision = 'Cue start/end available · words estimated within each cue';
    }
  }

  function scanExperimentalTextTracks() {
    const exp = state.experimental;
    if (!exp.timedEnabled || !state.video) return;
    const list = state.video.textTracks;
    if (!list) {
      exp.timedPrecision = 'No browser TextTrack list exposed by this player';
      return;
    }
    let discovered = 0;
    let eligible = 0;
    let cueCollections = 0;
    const now = Number(state.video.currentTime) || 0;
    for (let i = 0; i < list.length; i += 1) {
      const track = list[i];
      if (!track || !['captions', 'subtitles'].includes(String(track.kind || '').toLowerCase())) continue;
      discovered += 1;
      // Prefer tracks the viewer has already enabled; never switch a track on
      // just to make the experiment work.
      if (String(track.mode || 'disabled') === 'disabled') continue;
      eligible += 1;
      let cues = null;
      try { cues = track.cues; } catch (_) { cues = null; }
      if (!cues) continue;
      cueCollections += 1;
      // Read-only: do not change TextTrack.mode, because that could alter the
      // user's YouTube caption selection or visible subtitle behaviour.
      for (let j = 0; j < cues.length; j += 1) {
        const cue = cues[j];
        if (!cue) continue;
        const start = Number(cue.startTime);
        const end = Number(cue.endTime);
        if (Number.isFinite(start) && Number.isFinite(end) && start <= now + 0.25 && end >= now - 0.35) {
          processExperimentalCue(track, cue, i);
        }
      }
      let active = null;
      try { active = track.activeCues; } catch (_) { active = null; }
      if (active) {
        for (let j = 0; j < active.length; j += 1) processExperimentalCue(track, active[j], i);
      }
    }
    exp.timedTrackCount = discovered;
    if (!discovered) exp.timedPrecision = 'No captions/subtitles TextTrack exposed; this video may keep captions internal to YouTube';
    else if (!eligible) exp.timedPrecision = 'Caption track exists but is disabled/not selected; Fovea will not change YouTube track settings';
    else if (!cueCollections && exp.timedCueCount === 0) exp.timedPrecision = 'Caption track detected, but cue data is not readable yet';
    else if (exp.timedCueCount === 0) exp.timedPrecision = 'Caption track found; waiting for a timed cue';
  }

  function resetBlockInterpolationTimeline({ keepPace = false } = {}) {
    if (keepPace) blockTimeline.clearWords();
    else blockTimeline.reset();
    state.experimental.blockDisplayedKey = '';
  }

  function ingestBlockInterpolation(additions, videoTime, speakers) {
    const decision = blockTimeline.ingest(additions, videoTime, speakers);
    if (decision) feedKaraokeBlock();
    if (decision) syncPaceControls();
    if (decision) {
      state.lastBlockDecision = decision;
      diag('pace', {
        elapsed: decision.elapsed === null ? null : Math.round(decision.elapsed * 1000) / 1000,
        observedWpm: decision.observedWpm,
        accepted: decision.accepted,
        reason: decision.reason,
        estimatedWpm: decision.estimatedWpm,
        baselineWpm: state.blockBaselineWpm,
        newWords: decision.newWords,
        caughtUp: decision.caughtUp,
        dropped: decision.dropped,
        fitted: decision.fitted,
        blockWpm: decision.blockWpm
      });
    }
    return decision;
  }

  function renderBlockMainReader() {
    if (!state.enabled || state.timingMode !== 'block' || !state.video || state.paused) return;
    const events = blockTimeline.state.events;
    const latestIndex = blockTimeline.latestIndex(Number(state.video.currentTime) || 0, state.blockDelayMs);
    const policy = focusPolicy();
    const focusIndex = latestIndex < 0 ? -1 : latestIndex + policy.offset;
    if (focusIndex < 0) {
      if (state.contextMode === 'minus-one' && state.currentWord) clearWord();
      if (state.contextMode === 'minus-one') setStatus('Spreading phrases · waiting for the next word for Fovea −1');
      return;
    }

    const event = events[focusIndex];
    if (!event) return;
    // Include the active index so Fovea −1's right-hand context refreshes when
    // the newer word is released, and the context settings so changes apply.
    const displayKey = `${event.time.toFixed(3)}|${event.word}|${focusIndex}|${latestIndex}|${state.contextMode}|${state.contextWords}`;
    if (displayKey === state.experimental.blockDisplayedKey) return;
    // v1.7: keep the current word for at least wordHoldMs (the frame loop retries).
    if (state.currentWord && !state.pauseDisplayed && performance.now() - state.wordShownAt < state.wordHoldMs) return;
    state.experimental.blockDisplayedKey = displayKey;

    const source = { words: events.map((item) => item.word), speakers: events.map((item) => item.speaker || 1), activeIndex: latestIndex };
    state.focusSource = source;
    showFocus(source, {
      plannedTime: Math.round(event.time * 1000) / 1000,
      plannedSource: event.source
    });
    const estimatedWpm = blockTimeline.estimatedWpm();
    const contextLabel = state.contextMode === 'minus-one' ? ' · Fovea −1' : '';
    const skipped = blockTimeline.state.skippedGapCount;
    const gapNote = skipped ? ` · ignored ${skipped} long gap${skipped === 1 ? '' : 's'}` : '';
    setStatus(`${autoLabel()}Spreading phrases${contextLabel} · ~${estimatedWpm} wpm · ${state.blockDelayMs} ms delay${gapNote}`);
  }

  function hasUnshownBlockEvents() {
    if (state.timingMode !== 'block' || !state.video) return false;
    const latestIndex = blockTimeline.latestIndex(Number(state.video.currentTime) || 0, state.blockDelayMs);
    return blockTimeline.state.events.length - 1 > latestIndex;
  }

  function selectExperimentFocus(events, offset, videoTime) {
    if (!events?.length || !Number.isFinite(videoTime)) return -1;
    const cutoff = videoTime - (state.experimental.delayMs / 1000);
    let latest = -1;
    for (let i = 0; i < events.length; i += 1) {
      if (events[i].time <= cutoff) latest = i;
      else break;
    }
    if (latest < 0) return -1;
    return latest - (offset === 'minus-one' ? 1 : 0);
  }

  function renderExperimentLane(wordsContainer, metaElement, events, focusIndex, metaText) {
    if (!wordsContainer || !metaElement) return;
    metaElement.textContent = metaText || '';
    wordsContainer.replaceChildren();
    if (focusIndex < 0 || !events.length) {
      const empty = document.createElement('span');
      empty.className = 'experiment-word';
      empty.textContent = 'Waiting for words…';
      wordsContainer.appendChild(empty);
      return;
    }
    const side = Math.max(1, Math.min(2, state.contextWords));
    const first = Math.max(0, focusIndex - side);
    const last = Math.min(events.length - 1, focusIndex + side);
    for (let i = first; i <= last; i += 1) {
      const span = document.createElement('span');
      span.className = `experiment-word${i === focusIndex ? ' focus' : ''}`;
      span.textContent = events[i].word;
      wordsContainer.appendChild(span);
    }
  }

  function renderExperimentalLanes(force) {
    if (!state.ui?.expPreview || !state.video) return;
    refreshExperimentalVisibility();
    if (!state.experimental.timedEnabled) return;
    const videoTime = Number(state.video.currentTime) || 0;
    if (state.experimental.timedEnabled) {
      const focus = selectExperimentFocus(state.experimental.timedWords, state.experimental.timedFocus, videoTime);
      const focusKey = `${focus}|${Math.floor(videoTime * 5)}|${state.experimental.delayMs}|${state.contextWords}`;
      if (force || focusKey !== state.experimental.lastTimedRenderKey) {
        renderExperimentLane(
          state.ui.expTimedWords,
          state.ui.expTimedMeta,
          state.experimental.timedWords,
          focus,
          state.experimental.timedInlineMarkers > 0
            ? `Inline timestamps in ${state.experimental.timedInlineMarkers} cue(s); other words may use cue estimates · ${state.experimental.delayMs} ms`
            : `${state.experimental.timedPrecision} · ${state.experimental.delayMs} ms`
        );
        state.experimental.lastTimedRenderKey = focusKey;
      }
    }


  }

  function resetExperimentalTimelines({ keepPace = false } = {}) {
    const exp = state.experimental;
    exp.processedCueKeys.clear();
    exp.timedWords = [];
    exp.timedPrecision = 'Waiting for browser caption tracks';
    exp.timedTrackCount = 0;
    exp.timedCueCount = 0;
    exp.timedInlineMarkers = 0;
    exp.lastTrackScanAt = 0;
    resetBlockInterpolationTimeline({ keepPace });
    clearKaraokeTrack();
    exp.lastTimedRenderKey = '';
    if (state.ui) renderExperimentalLanes(true);
  }


  // ---------------------------------------------------------------------------
  // Karaoke mode (v1.6; v1.7 made it a normal setting with a ♪ button). The
  // running timing mode supplies the words and their planned times;
  // E.createKaraokeTrack groups them into lines; this section draws one of
  // four styles inside the reading row. Only the settings are saved.
  // ---------------------------------------------------------------------------
  // DOM-fed karaoke track (v1.6). v1.8: when the whole caption track is
  // known, karaokeTrack points at a track built from it instead.
  const domKaraokeTrack = E.createKaraokeTrack();
  let karaokeTrack = domKaraokeTrack;
  const KARAOKE_REST_HOLD = 1.5;       // seconds the last line stays before the gap notes

  // ---------------------------------------------------------------------------
  // v1.8 read-ahead lyrics. track-hook.js (in the page) passes on a copy of
  // the caption track YouTube's player downloads. With it, the reader and
  // karaoke know every word and line before it is spoken. Live streams, ads
  // and videos without a track keep the caption-by-caption behaviour.
  // ---------------------------------------------------------------------------
  const trackCache = new Map();        // videoId -> parsed track (newest last, at most 6)
  const trackLanguages = new Map();    // v1.12: "videoId|lang" -> parsed track (at most 8)
  let lyricsKaraoke = null;            // { track, budget, karaoke }
  let lyricsBudgetCheckedAt = 0;

  function currentVideoId() {
    return SOURCE.videoId ? SOURCE.videoId(location) : '';
  }

  function onTrackMessage(event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'fovea-track-hook' || data.type !== 'track') return;
    const raw = data.track;
    if (!raw || typeof raw.videoId !== 'string' || !raw.videoId || !raw.json) return;
    const entry = parseTrackEntry({
      videoId: raw.videoId.slice(0, 32),
      lang: String(raw.lang || '').slice(0, 16),
      kind: raw.kind === 'asr' ? 'asr' : 'uploaded',
      translated: Boolean(raw.translated),
      json: raw.json
    });
    if (!entry) return;
    trackCache.delete(entry.videoId);
    trackCache.set(entry.videoId, entry);
    while (trackCache.size > 6) trackCache.delete(trackCache.keys().next().value);
    // v1.12: every language of a video is kept (the newest is the one being
    // read; another one can be the second language).
    const langKey = `${entry.videoId}|${entry.lang}`;
    trackLanguages.delete(langKey);
    trackLanguages.set(langKey, entry);
    while (trackLanguages.size > 8) trackLanguages.delete(trackLanguages.keys().next().value);
    diag('track', {
      words: entry.words.length,
      blocks: entry.blocks,
      wordTimed: entry.wordTimed,
      kind: entry.kind,
      lang: entry.lang,
      current: entry.videoId === currentVideoId()
    });
    if (entry.videoId === currentVideoId()) {
      onTrackChanged();
      syncSecondLanguage();
    }
  }

  /** Parse a caption track the player downloaded; null when it has no words. */
  function parseTrackEntry(base) {
    let parsed;
    let lines;
    try {
      parsed = E.parseCaptionTrack(base.json, { speakerCount: state.speakerCount });
      lines = E.parseCaptionLines(base.json);
    } catch (_) {
      return null;
    }
    if (!parsed.words.length) return null;
    return {
      ...base,
      words: parsed.words,
      lines,
      wordTimed: parsed.wordTimed,
      blocks: parsed.blocks,
      speakerChanges: parsed.speakerChanges || 0,
      lyricLines: parsed.lyricLines || 0
    };
  }

  /** v1.12: parse the kept tracks again (the number of speaker colours changed). */
  function reparseTracks() {
    for (const [key, entry] of trackLanguages) {
      const fresh = parseTrackEntry(entry);
      if (!fresh) continue;
      trackLanguages.set(key, fresh);
      if (trackCache.get(entry.videoId) === entry) trackCache.set(entry.videoId, fresh);
    }
    if (trackCache.has(currentVideoId())) onTrackChanged();
  }

  // ---------------------------------------------------------------------------
  // v1.12 dual language. YouTube's player downloads one caption track per
  // language the viewer picks. The newest is the one being read; the newest
  // other language of the same video is shown as a line under the reader.
  // ---------------------------------------------------------------------------
  let secondLineKey = '';

  function secondTrack() {
    const primary = trackCache.get(currentVideoId());
    if (!primary) return null;
    let found = null;
    for (const entry of trackLanguages.values()) {
      if (entry.videoId === primary.videoId && entry.lang !== primary.lang) found = entry;
    }
    return found;
  }

  function uiLocale() {
    return activeLocale || 'en';
  }

  function syncSecondLanguage() {
    if (!state.ui) return;
    const primary = trackCache.get(currentVideoId()) || null;
    const second = state.secondLanguage ? secondTrack() : null;
    const status = state.ui.secondLanguageStatus;
    if (!state.secondLanguage) status.textContent = '';
    else if (!primary) status.textContent = t('Waiting for captions. Turn on CC and pick a language in YouTube\'s subtitles menu.');
    else if (!second) status.textContent = t('Reading {lang}. Now pick a second language in YouTube\'s subtitles menu (or Auto-translate).', { lang: E.languageName(primary.lang, uiLocale()) || primary.lang });
    else status.textContent = t('Reading {lang}, with {second} underneath.', { lang: E.languageName(primary.lang, uiLocale()) || primary.lang, second: E.languageName(second.lang, uiLocale()) || second.lang });
    if (!second || !state.enabled) {
      state.ui.secondLine.hidden = true;
      state.ui.secondLine.textContent = '';
      secondLineKey = '';
      return;
    }
    state.ui.secondLine.lang = second.lang;
    renderSecondLine();
  }

  /** The second language's line at the video's time (called on timeupdate and track changes). */
  function renderSecondLine() {
    if (!state.ui || !state.enabled || !state.secondLanguage) return;
    const second = secondTrack();
    if (!second || !state.video) return;
    const line = E.lineAt(second.lines, (Number(state.video.currentTime) || 0) + readAheadSeconds());
    const key = line ? `${second.lang}|${line.start}` : '';
    if (key === secondLineKey) return;
    secondLineKey = key;
    state.ui.secondLine.textContent = line ? line.text : '';
    state.ui.secondLine.hidden = !line;
  }

  // ---------------------------------------------------------------------------
  // v1.12 transcript download (the track the player downloaded, kept in this tab).
  // ---------------------------------------------------------------------------
  function saveTextFile(text, fileName, type = 'text/plain') {
    const blob = new Blob([text], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function safeFilePart(value) {
    return String(value || '').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }

  function downloadTranscript() {
    const primary = trackCache.get(currentVideoId());
    if (!primary || !primary.lines?.length) {
      setStatus(t('No transcript yet: turn on captions (CC) and let the video play for a moment. Live streams have none.'));
      return;
    }
    const second = state.secondLanguage ? secondTrack() : null;
    const title = String(document.title || '').replace(/\s*-\s*YouTube\s*$/i, '').trim();
    const text = E.transcriptText({
      title,
      lang: E.languageName(primary.lang, 'en') || primary.lang,
      lines: primary.lines,
      second: second ? second.lines : null,
      secondLang: second ? (E.languageName(second.lang, 'en') || second.lang) : ''
    });
    saveTextFile(text, `fovea-transcript-${safeFilePart(title) || primary.videoId}-${safeFilePart(primary.lang) || 'captions'}.txt`);
    setStatus(t('Transcript saved ({count} lines)', { count: primary.lines.length }));
  }

  /** The whole caption track for this video, when it can be used now. */
  function captionTrack() {
    if (!state.useCaptionTrack || state.pageKind === 'live') return null;
    if (SOURCE.adShowing?.(state.player)) return null;
    if (Number(state.video?.duration) === Infinity) return null; // a live stream
    return trackCache.get(currentVideoId()) || null;
  }

  /** The reader uses track timing in Automatic only; a chosen mode is kept. */
  function readerUsesTrack() {
    return state.timingChoice === 'auto' && Boolean(captionTrack());
  }

  function readAheadSeconds() {
    return ((Number(state.readAheadMs) || 0) / 1000) * videoRate();
  }

  function readAheadLabel() {
    return state.readAheadMs > 0 ? `${state.readAheadMs} ms` : t('Off');
  }

  function onTrackChanged() {
    lyricsKaraoke = null;
    state.trackDisplayedKey = '';
    state.trackGapIndex = -1;
    state.karaoke.renderKey = '';
    if (!state.enabled) return;
    if (readerUsesTrack()) {
      clearPauseTimer();
      hideToast();
    }
    const track = captionTrack();
    if (track) considerSuggestions({ speakerChanges: track.speakerChanges, lyricLines: track.lyricLines });
    startTrackLoop();
    if (karaokeActive()) startKaraokeLoop();
  }

  function startTrackLoop() {
    if (state.trackRaf !== null || !state.enabled || !readerUsesTrack()) return;
    const tick = () => {
      state.trackRaf = null;
      if (!state.enabled || !readerUsesTrack()) return;
      renderTrackReader();
      state.trackRaf = requestAnimationFrame(tick);
    };
    state.trackRaf = requestAnimationFrame(tick);
  }

  function stopTrackLoop() {
    if (state.trackRaf !== null) cancelAnimationFrame(state.trackRaf);
    state.trackRaf = null;
  }

  /** Reader word from the track: the newest word at the video time (plus Show early). */
  function renderTrackReader() {
    const track = captionTrack();
    if (!track || !state.video || !state.ui) return;
    const now = (Number(state.video.currentTime) || 0) + readAheadSeconds();
    const index = E.timedIndexAt(track.words, now);
    if (index < 0) return;
    const word = track.words[index];
    const next = track.words[index + 1] || null;
    // A long silence after the word: the gap marker, once per gap.
    const wordEnd = word.time + (word.dur || Math.min(next ? next.time - word.time : 1, 1));
    if (state.pauseMarker && now - wordEnd >= state.pauseAfterSeconds && (!next || next.time > now)) {
      if (state.trackGapIndex !== index && !state.pauseDisplayed) {
        state.trackGapIndex = index;
        renderPauseMarker();
      }
      return;
    }
    const key = `${index}|${state.contextMode}|${state.contextWords}`;
    if (key === state.trackDisplayedKey && !state.pauseDisplayed) return;
    state.trackDisplayedKey = key;
    state.trackGapIndex = -1;
    // A window around the word: the focus rule never needs more than 2 each side.
    const from = Math.max(0, index - 4);
    const slice = track.words.slice(from, index + 5);
    const source = { words: slice.map((item) => item.word), speakers: slice.map((item) => item.speaker || 1), names: slice.map((item) => item.name || ''), activeIndex: index - from };
    state.focusSource = source;
    if (!showFocus(source, { plannedTime: word.time, plannedSource: 'track' })) return;
    const early = state.readAheadMs > 0 ? ` · words ${state.readAheadMs} ms early` : '';
    setStatus(`Auto · Whole caption track · ${track.wordTimed ? 'YouTube word times' : 'line times'}${early}`);
  }

  /** Karaoke reads the whole track when there is one; returns true if it does. */
  function syncKaraokeSource() {
    const track = karaokeActive() ? captionTrack() : null;
    if (!track) {
      if (karaokeTrack !== domKaraokeTrack) {
        karaokeTrack = domKaraokeTrack;
        state.karaoke.renderKey = '';
      }
      return false;
    }
    let budget = lyricsKaraoke?.budget;
    const nowMs = performance.now();
    if (!lyricsKaraoke || lyricsKaraoke.track !== track || nowMs - lyricsBudgetCheckedAt > 500) {
      lyricsBudgetCheckedAt = nowMs;
      budget = karaokeCharBudget();
    }
    if (!lyricsKaraoke || lyricsKaraoke.track !== track || lyricsKaraoke.budget !== budget) {
      const built = E.createKaraokeTrack({ maxEntries: 1e6 });
      const words = track.words;
      let i = 0;
      while (i < words.length) {
        const block = words[i].block;
        const items = [];
        while (i < words.length && words[i].block === block) {
          items.push({ key: `t${i}`, word: words[i].word, time: words[i].time, dur: words[i].dur });
          i += 1;
        }
        built.add(items, { block: `t${block}`, maxChars: budget });
      }
      lyricsKaraoke = { track, budget, karaoke: built };
      state.karaoke.renderKey = '';
    }
    if (karaokeTrack !== lyricsKaraoke.karaoke) {
      karaokeTrack = lyricsKaraoke.karaoke;
      state.karaoke.renderKey = '';
    }
    return true;
  }

  function karaokeActive() {
    return Boolean(state.karaokeOn);
  }

  function videoRate() {
    const rate = Number(state.video?.playbackRate);
    return rate > 0 ? rate : 1;
  }

  /** Characters per karaoke line for the reader's width and word size. */
  function karaokeCharBudget() {
    const width = state.ui?.ghostWindow?.clientWidth || 640;
    // Sing-along shows the line as a small strip above the word.
    const scale = state.karaokeStyle.startsWith('singalong') ? 0.45 : 0.9;
    const size = Math.max(12, state.wordSize * scale);
    // Heavy sans averages about 0.62 em per character; leave room for the box.
    return Math.max(14, Math.min(60, Math.floor((width - size * 1.7) / (size * 0.62))));
  }

  function clearKaraokeTrack() {
    domKaraokeTrack.clear();
    state.karaoke.lastBlockId = 0;
    state.karaoke.renderKey = '';
  }

  /** Phrase timing: copy new planned words in, and follow re-timed ones. */
  function feedKaraokeBlock() {
    if (!karaokeActive()) return;
    const k = state.karaoke;
    const events = blockTimeline.state.events;
    const fresh = events.filter((event) => Number(event.id) > k.lastBlockId);
    if (fresh.length) {
      k.blockSeq += 1;
      domKaraokeTrack.add(fresh.map((event) => ({ key: `b${event.id}`, word: event.word, time: event.time })),
        { block: `b${k.blockSeq}`, maxChars: karaokeCharBudget() });
      k.lastBlockId = Math.max(k.lastBlockId, ...fresh.map((event) => Number(event.id) || 0));
    }
    syncKaraokeBlockTimes();
  }

  function syncKaraokeBlockTimes() {
    domKaraokeTrack.syncTimes(blockTimeline.state.events.map((event) => ({ key: `b${event.id}`, time: event.time })));
  }

  /** Word by word and fixed speed: the words start now (plus the display delay). */
  function feedKaraokeWords(words, prefix, delaySeconds, durationSeconds) {
    if (!karaokeActive() || !words?.length) return;
    const k = state.karaoke;
    const start = (Number(state.video?.currentTime) || 0) + (Number(delaySeconds) || 0);
    k.blockSeq += 1;
    domKaraokeTrack.add(words.map((word) => {
      k.wordSeq += 1;
      return { key: `${prefix}${k.wordSeq}`, word, time: start, dur: durationSeconds };
    }), { block: prefix === 'm' ? null : `${prefix}${k.blockSeq}`, maxChars: karaokeCharBudget() });
    startKaraokeLoop();
  }

  function startKaraokeLoop() {
    if (!state.enabled || !karaokeActive() || !state.ui || state.karaoke.rafId !== null) return;
    const tick = () => {
      state.karaoke.rafId = null;
      if (!state.enabled || !karaokeActive() || !state.ui) return;
      renderKaraoke();
      state.karaoke.rafId = requestAnimationFrame(tick);
    };
    state.karaoke.rafId = requestAnimationFrame(tick);
  }

  function stopKaraokeLoop() {
    if (state.karaoke.rafId !== null) cancelAnimationFrame(state.karaoke.rafId);
    state.karaoke.rafId = null;
  }

  function syncKaraokeUi() {
    const ui = state.ui;
    if (!ui?.karaoke) return;
    const active = karaokeActive();
    // v1.9: one mode button for karaoke and Conversation mode.
    const choice = active ? state.karaokeStyle : state.conversationMode ? 'conversation' : 'off';
    const label = ui.karaokeChoices.find((item) => item.dataset.karaokeChoice === choice)?.textContent || 'Off';
    ui.karaokeToggle.dataset.on = String(active);
    ui.karaokeToggle.dataset.mode = active ? 'karaoke' : choice;
    const modeLabel = active ? t('Karaoke: {style}', { style: label }) : t(choice === 'conversation' ? 'Conversation mode' : 'Normal reader');
    ui.karaokeToggle.setAttribute('aria-label', t('Mode: {mode}', { mode: modeLabel }));
    ui.karaokeToggle.title = choice === 'off' ? t('Mode: karaoke or conversation') : t('Mode: {mode}', { mode: modeLabel });
    syncSpeakerName();
    ui.karaokeChoices.forEach((item) => item.setAttribute('aria-checked', String(item.dataset.karaokeChoice === choice)));
    ui.karaokeOn.checked = state.karaokeOn;
    ui.karaokeStyle.value = state.karaokeStyle;
    ui.karaokeColor.value = state.karaokeColor;
    ui.karaokeBall.checked = state.karaokeBall;
    ui.karaokeBall.disabled = state.karaokeStyle !== 'stage';
    if (active) ui.panel.dataset.karaoke = state.karaokeStyle;
    else {
      delete ui.panel.dataset.karaoke;
      delete ui.panel.dataset.karaokeRest;
    }
    ui.panel.dataset.karaokeColor = state.karaokeColor;
    ui.panel.dataset.karaokeBall = state.karaokeBall ? 'on' : 'off';
    state.karaoke.renderKey = '';
    syncNegativeHighlight();
    if (active && state.enabled) {
      startKaraokeLoop();
      renderKaraoke();
    } else {
      stopKaraokeLoop();
    }
    if (!ui.panel.hidden) applyReaderAnchor();
  }

  /** Turn karaoke on or off. */
  function setKaraoke(on) {
    const was = karaokeActive();
    state.karaokeOn = Boolean(on);
    if (state.karaokeOn && state.conversationMode) {
      state.conversationMode = false;
      syncConversationUi();
    }
    if (karaokeActive() && !was) {
      clearKaraokeTrack();
      if (state.timingMode === 'block') feedKaraokeBlock();
    }
    diag('setting', { karaoke: karaokeActive(), karaokeStyle: state.karaokeStyle });
    if (state.karaokeOn) hideSuggestion('karaoke');
    savePreferencesSoon();
    syncKaraokeUi();
  }

  /** v1.7: the ♪ button's menu: Off or one of the four styles. */
  function chooseKaraoke(choice) {
    if (choice === 'off') {
      setKaraoke(false);
      if (state.conversationMode) setConversationMode(false);
    } else if (choice === 'conversation') {
      setConversationMode(true);
    } else if (['stage', 'singalong', 'singalong-sides', 'scroll'].includes(choice)) {
      state.karaokeStyle = choice;
      if (karaokeActive()) {
        savePreferencesSoon();
        syncKaraokeUi();
      } else {
        setKaraoke(true);
      }
    }
    setKaraokeMenuOpen(false);
    state.ui?.karaokeToggle.focus();
  }

  function onKaraokeMenuOutside(event) {
    const wrap = state.ui?.karaokeMenuWrap;
    if (wrap && !event.composedPath().includes(wrap)) setKaraokeMenuOpen(false);
  }

  function setKaraokeMenuOpen(open) {
    const ui = state.ui;
    if (!ui?.karaokeMenu) return;
    ui.karaokeMenu.hidden = !open;
    ui.karaokeToggle.setAttribute('aria-expanded', String(open));
    ui.panel.classList.toggle('karaoke-menu-open', open);
    document.removeEventListener('pointerdown', onKaraokeMenuOutside, true);
    if (open) {
      document.addEventListener('pointerdown', onKaraokeMenuOutside, true);
      const checked = ui.karaokeChoices.find((item) => item.getAttribute('aria-checked') === 'true') || ui.karaokeChoices[0];
      checked.focus();
    }
  }

  function onKaraokeMenuKey(event) {
    const items = state.ui.karaokeChoices;
    const index = items.indexOf(state.shadow.activeElement);
    let next = null;
    if (event.key === 'ArrowDown') next = items[(index + 1) % items.length];
    else if (event.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length];
    else if (event.key === 'Home') next = items[0];
    else if (event.key === 'End') next = items[items.length - 1];
    else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      setKaraokeMenuOpen(false);
      if (event.key === 'Escape') state.ui.karaokeToggle.focus();
      return;
    }
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }

  function karaokeWord(text, withFill) {
    const el = document.createElement('span');
    el.className = 'kw';
    el.dataset.s = 'todo';
    const base = document.createElement('span');
    base.className = 'kw-base';
    base.textContent = text;
    el.append(base);
    if (withFill) {
      const fill = document.createElement('span');
      fill.className = 'kw-fill';
      fill.textContent = text;
      el.append(fill);
    }
    return el;
  }

  /** A big word split around its focus letter, in a base and a fill layer. */
  function karaokeFocusWord(text) {
    const parts = E.splitForOrp(text);
    const el = document.createElement('span');
    el.className = 'kw k-big';
    el.dataset.s = 'active';
    for (const layer of ['kw-base', 'kw-fill']) {
      const wrap = document.createElement('span');
      wrap.className = layer;
      const before = document.createElement('span');
      before.textContent = parts.before;
      const orp = document.createElement('span');
      orp.className = 'k-orp';
      orp.textContent = parts.orp;
      const after = document.createElement('span');
      after.textContent = parts.after;
      wrap.append(before, orp, after);
      el.append(wrap);
    }
    return el;
  }

  function karaokeLine(words, withFill, extraClass = '') {
    const line = document.createElement('span');
    line.className = `k-line${extraClass ? ` ${extraClass}` : ''}`;
    const els = [];
    words.forEach((item, index) => {
      if (index) line.append(document.createTextNode(' '));
      const el = karaokeWord(item.word, withFill);
      line.append(el);
      els.push(el);
    });
    return { line, els };
  }

  function karaokeSmallLine(words) {
    const el = document.createElement('span');
    el.className = words.length === 1 && words[0].rest ? 'k-small k-rest-line' : 'k-small';
    el.textContent = words.map((item) => item.word).join(' ');
    return el;
  }

  function lineKey(words) {
    return words.map((item) => item.key).join(',');
  }

  /** Shrink a line that is wider than the reader (never grow it). */
  function fitKaraokeLine(line) {
    if (!line || !state.ui) return;
    line.style.fontSize = '';
    const karaokeStyle = getComputedStyle(state.ui.karaoke);
    const padding = (parseFloat(karaokeStyle.paddingLeft) || 0) + (parseFloat(karaokeStyle.paddingRight) || 0);
    const available = state.ui.ghostWindow.clientWidth - padding - 8;
    const natural = line.offsetWidth;
    if (available > 0 && natural > available) line.style.fontSize = `${Math.max(0.45, available / natural).toFixed(3)}em`;
  }

  function setWordStates(els, wordIndex) {
    els.forEach((el, index) => {
      const s = index < wordIndex ? 'sung' : index === wordIndex ? 'active' : 'todo';
      if (el.dataset.s !== s) el.dataset.s = s;
    });
  }

  function renderKaraoke() {
    const ui = state.ui;
    if (!ui?.karaoke || !state.enabled || !karaokeActive()) return;
    let videoTime = Number(state.video?.currentTime) || 0;
    if (syncKaraokeSource()) {
      // v1.8: lyrics from the whole track follow the video clock exactly. The
      // Sing-along word can run early (Show each word early); the Stage ball
      // stays on the beat and the next line is shown below instead.
      if (state.karaokeStyle.startsWith('singalong')) videoTime += readAheadSeconds();
    } else if (state.timingMode === 'block') {
      syncKaraokeBlockTimes();
      videoTime -= state.blockDelayMs / 1000;
    }
    const frame = karaokeTrack.frame(videoTime, blockTimeline.rate());
    // A caption gap shows three notes, once the last line has had a moment
    // to be read (the reader's gap marker can start as the last word lands).
    const last = karaokeTrack.size ? karaokeTrack.entry(karaokeTrack.size - 1) : null;
    const resting = (state.pauseDisplayed && (!last || videoTime - last.time > KARAOKE_REST_HOLD))
      || (frame.rest && frame.wordIndex >= 0); // v1.7: a [Music] cue is an instrumental break
    if (resting) ui.panel.dataset.karaokeRest = 'true';
    else delete ui.panel.dataset.karaokeRest;
    if (state.karaokeStyle === 'stage' || state.karaokeStyle === 'scroll') renderKaraokeLines(frame, state.karaokeStyle);
    else renderKaraokeSingAlong(frame, state.karaokeStyle);
  }

  /** Stage and Lyric scroll: the line being sung, the next line, and (scroll) earlier lines. */
  function renderKaraokeLines(frame, style) {
    const ui = state.ui;
    const k = state.karaoke;
    const current = karaokeTrack.line(frame.line);
    const next = karaokeTrack.line(frame.line + 1);
    const past = style === 'scroll' ? [karaokeTrack.line(frame.line - 2), karaokeTrack.line(frame.line - 1)] : [];
    const key = [style, frame.line, lineKey(current), lineKey(next), ...past.map(lineKey)].join('|');
    if (key !== k.renderKey) {
      const lineChanged = k.renderedLine !== frame.line;
      // v1.8: the line shown below is about to become the main line.
      const promoted = lineChanged && current.length > 0 && lineKey(current) === k.belowKey;
      k.belowKey = lineKey(next);
      k.renderKey = key;
      k.renderedLine = frame.line;
      const built = karaokeLine(current, style === 'stage');
      let ball = null;
      if (style === 'stage') {
        ball = document.createElement('span');
        ball.className = 'k-ball';
        built.line.append(ball);
      }
      ui.karaokeMain.replaceChildren(built.line);
      ui.karaokeBelow.replaceChildren(next.length ? karaokeSmallLine(next) : '');
      ui.karaokeAbove.replaceChildren(...past.filter((words) => words.length).map(karaokeSmallLine));
      if (current.length || next.length) delete ui.karaoke.dataset.empty;
      else ui.karaoke.dataset.empty = 'true';
      k.view = { els: built.els, line: built.line, ball, centres: null };
      k.lastWordIndex = null;
      k.lastProgress = -1;
      k.needsFit = true;
      if (style === 'stage' && promoted && !reducedMotion() && typeof built.line.animate === 'function') {
        // v1.8: the next line eases up from below into the main line, and the
        // line after it fades in underneath.
        try {
          built.line.animate([
            { transform: 'translateY(.95em) scale(.6)', opacity: 0.6 },
            { transform: 'none', opacity: 1 }
          ], { duration: 420, easing: 'cubic-bezier(.45,0,.2,1)' });
          const below = ui.karaokeBelow.firstElementChild;
          if (below && typeof below.animate === 'function') {
            below.animate([
              { transform: 'translateY(.6em)', opacity: 0 },
              { transform: 'none', opacity: 1 }
            ], { duration: 360, delay: 160, easing: 'ease-out', fill: 'backwards' });
          }
        } catch (_) { /* decorative */ }
      }
      if (style === 'scroll' && lineChanged && current.length && !reducedMotion() && typeof built.line.animate === 'function') {
        try {
          built.line.animate([{ transform: 'translateY(.45em)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'ease-out' });
        } catch (_) { /* decorative */ }
      }
    }
    const view = k.view;
    if (!view) return;
    if (k.needsFit) {
      k.needsFit = false;
      fitKaraokeLine(view.line);
      view.centres = null;
    }
    if (k.lastWordIndex !== frame.wordIndex) {
      setWordStates(view.els, frame.wordIndex);
      k.lastWordIndex = frame.wordIndex;
      k.lastProgress = -1;
    }
    const activeEl = view.els[frame.wordIndex];
    const progress = Math.round(frame.progress * 1000) / 1000;
    if (activeEl && progress !== k.lastProgress) {
      activeEl.style.setProperty('--p', String(progress));
      k.lastProgress = progress;
    }
    if (view.ball && view.els.length) {
      if (!view.centres) view.centres = view.els.map((el) => el.offsetLeft + el.offsetWidth / 2);
      const from = view.centres[Math.max(0, frame.wordIndex)];
      const to = view.centres[frame.wordIndex + 1];
      const lineHeight = view.line.offsetHeight || 40;
      const pos = E.karaokeBallPosition(from, to, frame.wordIndex < 0 ? 0 : frame.hop, lineHeight * 0.42);
      view.ball.style.setProperty('--bx', `${pos.x.toFixed(1)}px`);
      view.ball.style.setProperty('--by', `${pos.y.toFixed(1)}px`);
    }
  }

  /** Sing-along word: the word being sung fills up, with its syllables as dots. */
  function renderKaraokeSingAlong(frame, style) {
    const ui = state.ui;
    const k = state.karaoke;
    const index = frame.activeIndex;
    const entry = index >= 0 ? karaokeTrack.entry(index) : null;
    // Between lines the frame moves on to the next line; the last word stays, full.
    const progress = !entry ? 0 : frame.wordIndex < 0 ? 1 : frame.progress;
    const sides = style === 'singalong-sides';
    const prev = sides && index > 0 ? karaokeTrack.entry(index - 1) : null;
    const next = sides && entry ? karaokeTrack.entry(index + 1) : null;
    const stripWords = !sides && entry ? karaokeTrack.line(entry.line) : [];
    const key = [style, entry?.key, prev?.key, next?.key, lineKey(stripWords)].join('|');
    if (key !== k.renderKey) {
      k.renderKey = key;
      k.renderedLine = entry ? entry.line : null;
      const row = document.createElement('div');
      row.className = 'k-row';
      let big = null;
      if (entry) {
        big = karaokeFocusWord(entry.word);
        if (sides) {
          const left = document.createElement('span');
          left.className = 'k-side left';
          left.textContent = prev?.word || '';
          const right = document.createElement('span');
          right.className = 'k-side right';
          right.textContent = next?.word || '';
          row.append(left, big, right);
        } else {
          row.append(big);
        }
      }
      ui.karaokeMain.replaceChildren(row);
      let stripEls = [];
      if (stripWords.length) {
        const strip = karaokeLine(stripWords, false, 'k-strip');
        stripEls = strip.els;
        ui.karaokeAbove.replaceChildren(strip.line);
      } else {
        ui.karaokeAbove.replaceChildren();
      }
      const dots = document.createElement('div');
      dots.className = 'k-dots';
      const total = entry ? E.karaokeSyllableDots(entry.word, 0).total : 0;
      for (let i = 0; i < total; i += 1) dots.append(document.createElement('i'));
      ui.karaokeBelow.replaceChildren(dots);
      if (entry) delete ui.karaoke.dataset.empty;
      else ui.karaoke.dataset.empty = 'true';
      const stripIndex = entry ? stripWords.findIndex((item) => item.key === entry.key) : -1;
      setWordStates(stripEls, stripIndex);
      k.view = { big, dots: Array.from(dots.children), line: null, ball: null, els: [] };
      k.lastProgress = -1;
      k.lastDots = -1;
      k.needsFit = false;
    }
    const view = k.view;
    if (!view?.big) return;
    const rounded = Math.round(progress * 1000) / 1000;
    if (rounded !== k.lastProgress) {
      view.big.style.setProperty('--p', String(rounded));
      view.big.dataset.s = rounded >= 1 ? 'sung' : 'active';
      k.lastProgress = rounded;
      const lit = E.karaokeSyllableDots(entry.word, rounded).lit;
      if (lit !== k.lastDots) {
        view.dots.forEach((dot, i) => dot.classList.toggle('on', i < lit));
        k.lastDots = lit;
      }
    }
  }

  function reducedMotion() {
    return Boolean(state.reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function getOverlayRect() {
    return state.host?.getBoundingClientRect() || { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  function getCaptionSegmentRects() {
    return SOURCE.captionRects(state.captionContainer);
  }

  function getReaderRowCentreOffset() {
    if (!state.ui?.panel || !state.ui?.ghostWindow) return 0;
    const panelRect = state.ui.panel.getBoundingClientRect();
    const rowRect = state.ui.ghostWindow.getBoundingClientRect();
    return rowRect.top - panelRect.top + rowRect.height / 2;
  }

  function makeFallbackReaderAnchor() {
    const playerRect = state.player?.getBoundingClientRect();
    if (!playerRect || playerRect.height <= 0 || !state.ui?.panel || !state.ui?.ghostWindow) {
      return { x: 0.5, y: 0.74 };
    }
    // v1.2: the reading line sits in the lower third, where short-form and
    // broadcast captions sit, and always clears YouTube's control bar
    // (about 48-64 px). v1.1 derived this from the panel's height, which
    // changed as the status line and controls appeared.
    return { x: 0.5, y: E.defaultAnchorY(playerRect.height, state.pageKind) };
  }

  function captureCaptionReaderAnchor() {
    if (!state.player) return null;
    // v1.3: Shorts always start bottom centre, just above the title overlay,
    // wherever the Short's own captions happen to sit.
    if (state.pageKind === 'shorts') return null;
    if (SOURCE.controlsHovered(state.player)) return null;
    const playerRect = state.player.getBoundingClientRect();
    if (playerRect.width <= 0 || playerRect.height <= 0) return null;
    const rects = getCaptionSegmentRects();
    if (!rects.length) return null;

    // Snapshot the native caption position once. The 7% lift is retained,
    // but subsequent YouTube hover/seekbar repositioning is deliberately ignored.
    const captionTop = Math.min(...rects.map((rect) => rect.top));
    const captionBottom = Math.max(...rects.map((rect) => rect.bottom));
    const captionCentreY = (captionTop + captionBottom) / 2;
    // v1.2: keep the automatic position in the lower half. Creator-positioned
    // captions (for example at the top of the frame) no longer pull the reader
    // to the top or middle of the video; drag to place it anywhere.
    return {
      x: 0.5,
      y: E.clampAutoAnchorYFor((captionCentreY - playerRect.top - playerRect.height * 0.07) / playerRect.height, playerRect.height, state.pageKind)
    };
  }

  function ensureAutoReaderAnchor(allowCaptionCapture = true) {
    if (!state.player || !state.ui?.panel) return false;
    if (allowCaptionCapture && !state.autoAnchorFromCaptions) {
      const captured = captureCaptionReaderAnchor();
      if (captured) {
        state.autoReaderAnchor = captured;
        state.autoAnchorFromCaptions = true;
        if (!state.manuallyPositioned) state.readerAnchor = { ...captured };
        return true;
      }
    }
    if (!state.autoReaderAnchor) {
      state.autoReaderAnchor = makeFallbackReaderAnchor();
      if (!state.manuallyPositioned) state.readerAnchor = { ...state.autoReaderAnchor };
    }
    return false;
  }

  function maybeCaptureInitialCaptionPosition() {
    if (!state.enabled || state.autoAnchorFromCaptions || state.manuallyPositioned) return;
    if (!SOURCE.hasCaptionSegments(state.captionContainer)) return;
    const captured = ensureAutoReaderAnchor(true);
    if (captured) applyReaderAnchor();
  }

  function updateTogglePosition() {
    if (!state.ui?.toggle || !state.player || !state.host) return;
    const playerRect = state.player.getBoundingClientRect();
    const hostRect = getOverlayRect();
    // v1.11: the reader's width follows the box size setting (fit the words
    // or a custom share of the video), not always the whole video.
    applyReaderWidth();
    // v1.3: on Shorts (no control bar) the button sits at the Short's top
    // centre, away from YouTube's own top-corner buttons.
    const pillWidth = state.ui.toggle.offsetWidth || 96;
    const preferredLeft = state.pageKind === 'shorts'
      ? playerRect.left - hostRect.left + playerRect.width / 2 - pillWidth / 2
      : playerRect.right - hostRect.left - 100;
    const left = Math.max(8, Math.min(hostRect.width - pillWidth - 8, preferredLeft));
    const top = Math.max(8, Math.min(hostRect.height - 42, playerRect.top - hostRect.top + 12));
    state.ui.toggle.style.left = `${left}px`;
    state.ui.toggle.style.top = `${top}px`;
  }

  /** v1.10: the Large print preset (% of the video box). */
  const LARGE_PRINT_PCT = 10;
  /** v1.10: how long a size change eases when the video box changes size. */
  const WORD_SIZE_EASE_MS = 240;
  let wordSizeEase = null;

  /** Set the text size (% of the video box) from the slider, a preset or Ctrl+scroll. */
  function setWordSizePct(pct, syncSlider = true) {
    const checked = E.sanitizeSettings({ wordSizePct: pct }, { wordSizePct: DEFAULTS.wordSizePct }).wordSizePct;
    state.wordSizePct = checked;
    if (syncSlider && state.ui?.wordSize) state.ui.wordSize.value = String(checked);
    applyWordSize(true);
    applyReaderAnchor();
    savePreferencesSoon();
    return checked;
  }

  function resizeWithWheel(event) {
    if (!event.ctrlKey || !event.deltaY) return;
    // Stops the page zooming while the pointer is over the captions.
    event.preventDefault();
    const pct = setWordSizePct(state.wordSizePct + (event.deltaY < 0 ? 0.5 : -0.5));
    showToast(`Text size ${E.formatWordSize(pct, state.wordSize)}`, false);
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(hideToast, 1600);
  }

  function setWordSizePx(px) {
    state.wordSize = px;
    state.ui.panel.style.setProperty('--word-size', `${px}px`);
    state.karaoke.needsFit = true;
    fitCurrentWord();
  }

  /**
   * v1.10: text size is a percentage of the video box. Work out the pixel
   * size for the player's current size and apply it. When the video box
   * changes size (full screen, theatre mode, a resized window) the text eases
   * to its new size instead of jumping, unless motion is reduced.
   */
  function applyWordSize(immediate = false) {
    if (!state.ui?.panel) return;
    const rect = state.player?.getBoundingClientRect();
    const target = E.wordSizePxFor(state.wordSizePct, rect?.width, rect?.height);
    if (state.ui.wordSizeValue) state.ui.wordSizeValue.textContent = E.formatWordSize(state.wordSizePct, target);
    if (state.ui.wordSize) state.ui.wordSize.setAttribute('aria-valuetext', `${E.formatWordSize(state.wordSizePct, target).replace(' · ≈', ', about')} now`);
    if (state.ui.sizeLarge) state.ui.sizeLarge.setAttribute('aria-pressed', String(state.wordSizePct === LARGE_PRINT_PCT));
    if (wordSizeEase && wordSizeEase.to === target && !immediate) return;
    if (wordSizeEase) { cancelAnimationFrame(wordSizeEase.frame); wordSizeEase = null; }
    const from = state.wordSize;
    const visible = state.ui.panel && !state.ui.panel.hidden && state.sizeApplied;
    state.sizeApplied = true;
    if (immediate || !visible || reducedMotion() || Math.abs(target - from) < 1) {
      setWordSizePx(target);
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / WORD_SIZE_EASE_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setWordSizePx(t >= 1 ? target : Math.round((from + (target - from) * eased) * 10) / 10);
      applyReaderAnchor();
      if (t < 1 && wordSizeEase) wordSizeEase.frame = requestAnimationFrame(step);
      else wordSizeEase = null;
    };
    wordSizeEase = { to: target, frame: requestAnimationFrame(step) };
  }

  /** v1.10: shrink a word that is wider than the reader (never grow it). */
  function fitCurrentWord() {
    const word = state.ui?.currentWord;
    if (!word || !state.ui.before) return;
    word.style.fontSize = '';
    // The focus letter is kept centred, so the longer side sets the width.
    const side = Math.max(state.ui.before.scrollWidth, state.ui.after.scrollWidth);
    const natural = side * 2 + state.ui.orp.scrollWidth;
    // v1.11: "Fit the words" widens the box for a long word (up to the video).
    // scrollWidth is at least the column's width, so measure the text itself.
    const textWidth = (el) => {
      if (!el.firstChild) return 0;
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().width;
    };
    const textSide = Math.max(textWidth(state.ui.before), textWidth(state.ui.after));
    noteWordWidth(state.wordSize > 0 ? (textSide * 2 + textWidth(state.ui.orp)) / state.wordSize : 0);
    if (applyReaderWidth() && !state.boxResize) applyReaderAnchor();
    const available = word.clientWidth;
    if (!(available > 0)) return;
    if (natural > available + 1) word.style.fontSize = `calc(var(--word-size) * ${Math.max(0.4, available / natural).toFixed(3)})`;
  }

  // ---------------------------------------------------------------------------
  // v1.11 reader box. By default the box fits the words (wide enough for a
  // word of about ten letters, wider for a long word), so the captions can be
  // dragged left and right as well as up and down. Settings > Look > Reader
  // box size offers a custom width (a share of the video's width, so it
  // scales with the player) and a resize mode with handles on the video.
  // ---------------------------------------------------------------------------
  /** A long word keeps the box wide for this long, so it does not flicker. */
  const BOX_FIT_HOLD_MS = 2000;
  const READER_LABEL = 'Reading display. Drag to move the reader. Use arrow keys to reposition, Shift plus arrow for larger moves, or Home to reset. Hover or focus to reveal controls.';
  const RESIZE_LABEL = 'Resizing the reader box. Left and Right arrows make it narrower or wider, Up and Down change the text size, Home fits the words. Drag to move it. Press Enter or Escape when done.';

  /** Remember the widest recent word (in em), and let the box narrow again after a pause. */
  function noteWordWidth(em) {
    if (!Number.isFinite(em) || em < 0) return;
    const fit = state.boxFit;
    const now = performance.now();
    if (em >= fit.em || now - fit.at > BOX_FIT_HOLD_MS) {
      fit.em = em;
      fit.at = now;
    }
  }

  /** Reader width per centre-column width, and the column gaps, for the side-word layout. */
  function readerSideLayout() {
    if (state.contextMode === 'off') return { ratio: 1, gaps: 0 };
    const viewport = window.innerWidth;
    const gap = viewport <= 650 ? 3 : Math.max(3, Math.min(24, state.wordSize * 0.2));
    // These match the .ghost-window grid columns (and its narrow-window variants).
    if (viewport <= 380) return { ratio: 4.5 / 2.5, gaps: 2 * gap };
    if (viewport <= 650) return { ratio: 6.1 / 2.5, gaps: 4 * gap };
    return { ratio: 6.7 / 2.7, gaps: 4 * gap };
  }

  /** Set the reader's width from the box size setting. Returns true if it changed. */
  function applyReaderWidth() {
    const panel = state.ui?.panel;
    if (!panel || !state.player) return false;
    const rect = state.player.getBoundingClientRect();
    const side = readerSideLayout();
    const width = E.readerBoxWidth({
      boxSize: state.boxSize,
      boxWidthPct: state.boxWidthPct,
      videoWidth: rect.width,
      maxFraction: window.innerWidth <= 650 ? 0.98 : 0.96,
      wordPx: state.wordSize,
      wordEm: state.boxFit.em,
      sideRatio: side.ratio,
      extraPx: side.gaps + 8,
      karaoke: karaokeActive()
    });
    if (width === null) return false;
    const value = `${width}px`;
    if (panel.style.width === value) return false;
    panel.style.width = value;
    state.karaoke.needsFit = true;
    return true;
  }

  /** How far to move something centred at `centre` (width `width`) to keep it within lo..hi. */
  function shiftToFit(centre, width, lo, hi) {
    if (!(width > 0)) return 0;
    if (hi - lo <= width) return (lo + hi) / 2 - centre;
    return Math.max(lo + width / 2, Math.min(hi - width / 2, centre)) - centre;
  }

  /**
   * v1.11: the status line, control bar, notices and resize bar are centred on
   * the reader, which can now sit to one side. Slide each one sideways just
   * enough to stay inside the video (and the settings sheet inside the tab).
   */
  function keepSatellitesInVideo(only) {
    const ui = state.ui;
    if (!ui?.panel || ui.panel.hidden || !state.player) return;
    const hostRect = getOverlayRect();
    const panelRect = ui.panel.getBoundingClientRect();
    const playerRect = state.player.getBoundingClientRect();
    let lo = 4;
    let hi = hostRect.width - 4;
    if (playerRect.width > 0) {
      const vLo = Math.max(lo, playerRect.left - hostRect.left + 4);
      const vHi = Math.min(hi, playerRect.right - hostRect.left - 4);
      if (vHi > vLo) { lo = vLo; hi = vHi; }
    }
    ui.panel.style.setProperty('--video-width', `${Math.round(Math.max(120, hi - lo))}px`);
    const centre = panelRect.left - hostRect.left + panelRect.width / 2;
    const items = { status: ui.status, dock: ui.controlDock, toast: ui.toast, suggest: ui.suggest, resize: ui.resizeBar };
    for (const [name, el] of Object.entries(items)) {
      if (!el || (only && !only.includes(name))) continue;
      if (el.hidden) continue;
      el.style.setProperty('--shift', `${Math.round(shiftToFit(centre, el.offsetWidth, lo, hi))}px`);
    }
    if (!only && ui.settings && !ui.settings.hidden && ui.settings.dataset.placement !== 'floating') {
      ui.settings.style.setProperty('--shift', `${Math.round(shiftToFit(centre, ui.settings.offsetWidth, 8, hostRect.width - 8))}px`);
    }
  }

  function formatBoxPct(pct) {
    const value = Math.round(Number(pct) * 10) / 10;
    return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
  }

  function syncBoxControls() {
    const ui = state.ui;
    if (!ui?.boxSize) return;
    ui.boxSize.value = state.boxSize;
    ui.boxWidth.value = String(Math.round(state.boxWidthPct));
    ui.boxWidthValue.textContent = formatBoxPct(Math.round(state.boxWidthPct));
    ui.boxWidth.setAttribute('aria-valuetext', `${formatBoxPct(Math.round(state.boxWidthPct))} of the video's width${state.boxSize === 'auto' ? ', not in use while the box fits the words' : ''}`);
    ui.resizeFit.setAttribute('aria-pressed', String(state.boxSize === 'auto'));
    ui.resizeSize.textContent = state.boxSize === 'auto' ? 'Width: fits the words' : `Width: ${formatBoxPct(state.boxWidthPct)} of the video`;
  }

  /** The box's width now, as a share of the video's width. */
  function currentBoxPct() {
    const playerRect = state.player?.getBoundingClientRect();
    const panelRect = state.ui?.panel?.getBoundingClientRect();
    if (!playerRect || !panelRect || playerRect.width <= 0) return state.boxWidthPct;
    return E.boxWidthPctFor(panelRect.width, playerRect.width);
  }

  function refreshReaderBox() {
    fitCurrentWord();
    applyReaderAnchor();
    keepSatellitesInVideo();
  }

  /** "Fit the words" (auto) or a custom width. */
  function setBoxSize(size) {
    state.boxSize = size === 'custom' ? 'custom' : 'auto';
    syncBoxControls();
    refreshReaderBox();
    savePreferencesSoon();
    setStatus(state.boxSize === 'auto'
      ? 'The reader box fits the words.'
      : `The reader box is ${formatBoxPct(state.boxWidthPct)} of the video's width.`);
  }

  /** A custom width, % of the video's width. The box keeps its centre. */
  function setBoxWidthPct(pct) {
    state.boxWidthPct = E.sanitizeSettings({ boxWidthPct: pct }, { boxWidthPct: DEFAULTS.boxWidthPct }).boxWidthPct;
    state.boxSize = 'custom';
    syncBoxControls();
    refreshReaderBox();
    savePreferencesSoon();
  }

  function enterBoxResize() {
    const ui = state.ui;
    if (!ui || ui.panel.hidden) return;
    state.boxResizing = true;
    ui.panel.classList.add('box-resizing');
    ui.resizeBar.hidden = false;
    ui.ghostWindow.setAttribute('aria-label', t(RESIZE_LABEL));
    syncBoxControls();
    keepSatellitesInVideo();
    ui.ghostWindow.focus({ preventScroll: true });
  }

  function exitBoxResize(announce) {
    if (!state.boxResizing) return;
    state.boxResizing = false;
    state.boxResize = null;
    const ui = state.ui;
    if (!ui) return;
    ui.panel.classList.remove('box-resizing');
    ui.resizeBar.hidden = true;
    ui.ghostWindow.setAttribute('aria-label', t(READER_LABEL));
    keepSatellitesInVideo();
    if (announce) {
      setStatus(state.boxSize === 'auto'
        ? 'Reader box saved: it fits the words.'
        : `Reader box saved: ${formatBoxPct(state.boxWidthPct)} of the video's width.`);
      ui.ghostWindow.focus({ preventScroll: true });
    }
  }

  function beginBoxResize(event) {
    if (event.button !== 0 || !state.boxResizing || !state.ui || !state.player) return;
    // Keep the reader's own drag (move) out of it.
    event.stopPropagation();
    event.preventDefault();
    const hostRect = getOverlayRect();
    const panelRect = state.ui.panel.getBoundingClientRect();
    const rowRect = state.ui.ghostWindow.getBoundingClientRect();
    state.boxResize = {
      pointerId: event.pointerId,
      edge: event.currentTarget.dataset.edge,
      handle: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: panelRect.left - hostRect.left,
      startWidth: panelRect.width,
      startPct: state.wordSizePct,
      rowHeight: Math.max(1, rowRect.height),
      rowCentre: rowRect.top - hostRect.top + rowRect.height / 2
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) { /* synthetic events */ }
  }

  function moveBoxResize(event) {
    const r = state.boxResize;
    if (!r || event.pointerId !== r.pointerId || !state.ui || !state.player) return;
    event.preventDefault();
    const dx = event.clientX - r.startX;
    const dy = event.clientY - r.startY;
    // Corners also change the text size: the box is one line of text tall.
    if (r.edge.length === 2) {
      const sign = r.edge[0] === 's' ? 1 : -1;
      const ratio = Math.max(0.1, (r.rowHeight + 2 * sign * dy) / r.rowHeight);
      const pct = Math.round(r.startPct * ratio * 2) / 2;
      if (pct !== state.wordSizePct) setWordSizePct(pct);
    }
    const hostRect = getOverlayRect();
    const playerRect = state.player.getBoundingClientRect();
    if (playerRect.width <= 0) return;
    const horizontal = r.edge.includes('w') ? 'w' : 'e';
    const video = { left: playerRect.left - hostRect.left, width: playerRect.width };
    const box = E.resizeBoxEdge(horizontal, r.startLeft, r.startWidth, dx, video, E.BOX_MIN_PX);
    state.boxSize = 'custom';
    state.boxWidthPct = E.boxWidthPctFor(box.width, playerRect.width);
    applyReaderWidth();
    const width = state.ui.panel.getBoundingClientRect().width;
    const left = horizontal === 'w' ? r.startLeft + r.startWidth - width : r.startLeft;
    commitManualPanelPosition(left, r.rowCentre - getReaderRowCentreOffset());
    fitCurrentWord();
    syncBoxControls();
    savePreferencesSoon();
  }

  function endBoxResize(event) {
    const r = state.boxResize;
    if (!r || (event.pointerId !== undefined && event.pointerId !== r.pointerId)) return;
    try { r.handle.releasePointerCapture(r.pointerId); } catch (_) { /* already released */ }
    state.boxResize = null;
    keepSatellitesInVideo();
  }

  function resizeBoxWithKeyboard(event) {
    const key = event.key;
    if (key === 'Escape' || key === 'Enter') {
      event.preventDefault();
      exitBoxResize(true);
      return;
    }
    if (key === 'Home') {
      event.preventDefault();
      setBoxSize('auto');
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      const base = state.boxSize === 'custom' ? state.boxWidthPct : currentBoxPct();
      const step = event.shiftKey ? 10 : 2;
      setBoxWidthPct(base + (key === 'ArrowRight' ? step : -step));
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      setWordSizePct(state.wordSizePct + (key === 'ArrowUp' ? 0.5 : -0.5));
    }
  }

  /** v1.10: the reader stays inside the video box (not just the tab). */
  function clampPanelToOverlay(left, top) {
    const hostRect = getOverlayRect();
    const panelRect = state.ui.panel.getBoundingClientRect();
    const playerRect = state.player?.getBoundingClientRect();
    const video = playerRect && playerRect.width > 0 && playerRect.height > 0
      ? { left: playerRect.left - hostRect.left, top: playerRect.top - hostRect.top, width: playerRect.width, height: playerRect.height }
      : null;
    return E.clampBoxToVideo(left, top, panelRect.width, panelRect.height, video, hostRect);
  }

  function applyReaderAnchor() {
    if (!state.ui?.panel || state.ui.panel.hidden || !state.player || !state.host) return;
    applyReaderWidth();
    ensureAutoReaderAnchor(false);
    const anchor = state.readerAnchor || state.autoReaderAnchor || { x: 0.5, y: 0.74 };
    const playerRect = state.player.getBoundingClientRect();
    const hostRect = getOverlayRect();
    if (playerRect.width <= 0 || playerRect.height <= 0) {
      // v1.2: never leave the reader parked at the page's top-left corner
      // while the player has no size (it is hidden or still loading).
      state.ui.panel.style.visibility = 'hidden';
      return;
    }

    // Use the current player dimensions to re-project the saved proportional
    // anchor. The anchor can be outside the player (negative or >1) but is
    // clamped to the current tab viewport so the reader remains visible.
    state.ui.panel.style.transform = 'none';
    const panelRect = state.ui.panel.getBoundingClientRect();
    const rowCentreOffset = getReaderRowCentreOffset();
    const targetCentreX = playerRect.left + anchor.x * playerRect.width;
    const targetCentreY = playerRect.top + anchor.y * playerRect.height;
    const left = targetCentreX - panelRect.width / 2 - hostRect.left;
    const top = targetCentreY - rowCentreOffset - hostRect.top;
    const position = clampPanelToOverlay(left, top);
    state.ui.panel.style.left = `${position.left}px`;
    state.ui.panel.style.top = `${position.top}px`;
    state.ui.panel.style.bottom = 'auto';
    state.ui.panel.style.visibility = '';
    keepSatellitesInVideo();
    syncNegativeHighlight();
  }

  function syncOverlayLayer() {
    if (!state.host) return;
    const layer = document.fullscreenElement || document.body || document.documentElement;
    if (state.host.parentElement !== layer) layer.appendChild(state.host);
    if (state.negativeOverlay && state.negativeOverlay.parentElement !== layer) layer.appendChild(state.negativeOverlay);
    state.host.style.position = document.fullscreenElement ? 'absolute' : 'fixed';
    state.host.style.inset = '0';
    state.host.style.width = '100%';
    state.host.style.height = '100%';
    updateTogglePosition();
    applyWordSize();
    syncPlayerButtonSize();
    placeSettings();
    state.karaoke.needsFit = true;
    if (state.ui?.panel && !state.ui.panel.hidden) {
      ensureAutoReaderAnchor(true);
      applyReaderAnchor();
    } else {
      syncNegativeHighlight();
    }
  }

  function commitManualPanelPosition(left, top) {
    const position = clampPanelToOverlay(left, top);
    const playerRect = state.player?.getBoundingClientRect();
    const hostRect = getOverlayRect();
    const panelRect = state.ui.panel.getBoundingClientRect();
    const rowCentreOffset = getReaderRowCentreOffset();

    state.manuallyPositioned = true;
    if (playerRect && playerRect.width > 0 && playerRect.height > 0) {
      const screenLeft = hostRect.left + position.left;
      const screenTop = hostRect.top + position.top;
      const readerCentreX = screenLeft + panelRect.width / 2;
      const readerCentreY = screenTop + rowCentreOffset;
      // Store the reading-line centre relative to the player, not screen px.
      // This preserves the user's chosen placement when the player resizes.
      state.readerAnchor = {
        x: (readerCentreX - playerRect.left) / playerRect.width,
        y: (readerCentreY - playerRect.top) / playerRect.height
      };
    }
    state.ui.panel.style.left = `${position.left}px`;
    state.ui.panel.style.top = `${position.top}px`;
    state.ui.panel.style.bottom = 'auto';
    state.ui.panel.style.transform = 'none';
    keepSatellitesInVideo();
    syncNegativeHighlight();
    if (state.readerAnchor) {
      state.savedAnchor = { ...state.readerAnchor };
      savePositionSoon();
    }
  }

  function beginPanelDrag(event) {
    if (event.button !== 0 || state.drag || !state.ui?.panel) return;
    const panelRect = state.ui.panel.getBoundingClientRect();
    const hostRect = getOverlayRect();
    state.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: panelRect.left - hostRect.left,
      startTop: panelRect.top - hostRect.top,
      startWidth: panelRect.width,
      moved: false
    };
    state.ui.ghostWindow.setPointerCapture?.(event.pointerId);
    state.ui.ghostWindow.focus({ preventScroll: true });
    event.preventDefault();
  }

  function movePanelDrag(event) {
    if (!state.drag || event.pointerId !== state.drag.pointerId) return;
    const deltaX = event.clientX - state.drag.startX;
    const deltaY = event.clientY - state.drag.startY;
    if (!state.drag.moved && Math.hypot(deltaX, deltaY) < 4) return;
    state.drag.moved = true;
    state.ui.panel.classList.add('dragging');
    // v1.11: the box can change width as words change ("Fit the words"), so
    // the drag follows the box's centre, not its left edge.
    const widthChange = state.ui.panel.getBoundingClientRect().width - state.drag.startWidth;
    commitManualPanelPosition(state.drag.startLeft + deltaX - widthChange / 2, state.drag.startTop + deltaY);
    event.preventDefault();
  }

  function endPanelDrag(event) {
    if (!state.drag || (event.pointerId !== undefined && event.pointerId !== state.drag.pointerId)) return;
    const moved = state.drag.moved;
    try {
      if (state.ui.ghostWindow.hasPointerCapture?.(state.drag.pointerId)) {
        state.ui.ghostWindow.releasePointerCapture(state.drag.pointerId);
      }
    } catch (_) { /* Pointer capture may already have been released by the browser. */ }
    state.drag = null;
    state.ui.panel.classList.remove('dragging');
    if (moved) setStatus('Reader moved. Drag it again or use Reset position.');
  }

  function movePanelWithKeyboard(event) {
    if (state.boxResizing) {
      resizeBoxWithKeyboard(event);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') {
      resetReaderPosition();
      return;
    }
    const panelRect = state.ui.panel.getBoundingClientRect();
    const hostRect = getOverlayRect();
    const step = event.shiftKey ? 30 : 10;
    let left = panelRect.left - hostRect.left;
    let top = panelRect.top - hostRect.top;
    if (event.key === 'ArrowLeft') left -= step;
    if (event.key === 'ArrowRight') left += step;
    if (event.key === 'ArrowUp') top -= step;
    if (event.key === 'ArrowDown') top += step;
    commitManualPanelPosition(left, top);
    setStatus('Reader moved with the keyboard. Press Home to reset its position.');
  }

  function resetReaderPosition() {
    state.manuallyPositioned = false;
    state.savedAnchor = null;
    savePositionSoon();
    ensureAutoReaderAnchor(true);
    state.readerAnchor = state.autoReaderAnchor ? { ...state.autoReaderAnchor } : makeFallbackReaderAnchor();
    applyReaderAnchor();
    setStatus('Reader returned to its automatic caption position.');
  }

  function readCurrentCaption() {
    const text = getCaptionText();
    if (!state.enabled) return;
    // If no caption was present when the reader started, take one snapshot
    // when the first measurable native caption appears. Never track it again.
    if (!state.autoAnchorFromCaptions && !state.manuallyPositioned) {
      const captured = ensureAutoReaderAnchor(true);
      if (captured) applyReaderAnchor();
    }
    if (text) addCaptionCue(text);
  }

  function renderWord(token) {
    // v1.1: per-word announcements are opt-in; at reading speed they flood
    // screen readers. The visible word is unaffected.
    state.ui.srCurrent.textContent = state.announceWords ? token : '';
    // v1.1: grapheme-safe split (engine.js). Same length-to-position rule as
    // v1.0, but numbers, abbreviations and combining accents now get a single
    // recognition character instead of the whole token.
    if (E.isMusicToken(token)) {
      // v1.7: music (a [Music] cue or a lyric's ♪) shows three notes.
      state.ui.srCurrent.textContent = state.announceWords ? t('Music') : '';
      state.ui.before.textContent = '';
      state.ui.orp.textContent = '';
      state.ui.after.textContent = '';
      state.ui.currentWord.dataset.empty = 'true';
      delete state.ui.currentWord.dataset.cue;
      delete state.ui.currentWord.dataset.emphasis;
      state.ui.panel.dataset.gap = 'notes';
      syncNegativeHighlight();
      return;
    }
    // v1.12 expressive captions: a sound cue shows its icon in the focus
    // spot with its words small beside it; with expressive captions off it is
    // shown as plain text ("[Applause]") as before.
    const cue = E.soundCueToken(token);
    noteCaptionWord(cue ? '' : token);
    syncCaptionDirection();
    if (cue && state.expressive) {
      state.ui.srCurrent.textContent = state.announceWords ? cue.label : '';
      state.ui.before.textContent = '';
      state.ui.orp.textContent = cue.icon;
      state.ui.after.textContent = cue.label;
      state.ui.currentWord.dataset.cue = 'true';
      delete state.ui.currentWord.dataset.empty;
      delete state.ui.currentWord.dataset.emphasis;
      delete state.ui.panel.dataset.gap;
      fitCurrentWord();
      syncNegativeHighlight();
      return;
    }
    delete state.ui.currentWord.dataset.cue;
    const shown = cue ? E.plainSoundCue(token) : token;
    if (cue) state.ui.srCurrent.textContent = state.announceWords ? shown : '';
    const emphasis = state.expressive ? E.wordEmphasis(shown, capsShare()) : null;
    if (emphasis) state.ui.currentWord.dataset.emphasis = emphasis;
    else delete state.ui.currentWord.dataset.emphasis;
    // v1.12: splitForDisplay keeps joined scripts (Arabic) joined across the focus letter.
    const parts = E.splitForDisplay(shown);
    state.ui.before.textContent = parts.before;
    state.ui.orp.textContent = parts.orp || '•';
    state.ui.after.textContent = parts.after;
    if (parts.orp) delete state.ui.currentWord.dataset.empty;
    else state.ui.currentWord.dataset.empty = 'true';
    delete state.ui.panel.dataset.gap;
    fitCurrentWord();
    syncNegativeHighlight();
  }

  // v1.12: recent words, to tell shouting from captions written all in
  // capitals, and to follow right-to-left captions.
  const recentCaps = [];
  const captionDirection = E.createDirectionTracker();

  function noteCaptionWord(token) {
    if (!token || !/\p{L}/u.test(token)) return;
    recentCaps.push(E.isAllCaps(token) ? 1 : 0);
    if (recentCaps.length > 30) recentCaps.shift();
    captionDirection.note(token);
  }

  function capsShare() {
    // Too few words to judge: count the caption line itself as the sample.
    if (recentCaps.length < 6) return 0;
    return recentCaps.reduce((a, b) => a + b, 0) / recentCaps.length;
  }

  /** The reader mirrors for right-to-left captions (Arabic, Hebrew, Persian, Urdu...). */
  function syncCaptionDirection() {
    if (!state.ui) return;
    const track = trackCache.get(currentVideoId());
    if (track && E.isRtlLanguage(track.lang) && captionDirection.direction !== 'rtl') captionDirection.set('rtl');
    const dir = captionDirection.direction;
    if (state.ui.ghostWindow.getAttribute('dir') !== dir) state.ui.ghostWindow.setAttribute('dir', dir);
    if (state.ui.karaoke.getAttribute('dir') !== dir) state.ui.karaoke.setAttribute('dir', dir);
  }

  function resetCaptionWords() {
    recentCaps.length = 0;
    captionDirection.reset();
  }

  /**
   * v1.2: a short "pop" as each new word lands, as in short-form video
   * captions. 120 ms, scale only (no position change of the focus letter
   * after it settles). Never runs when Reduce motion is on (Fovea setting or
   * the system setting), for the Classic style, or for the negative styles,
   * whose overlay is measured from the settled glyph.
   */
  function popWord() {
    const word = state.ui?.currentWord;
    if (!word || typeof word.animate !== 'function') return;
    if (state.reduceMotion || state.captionStyle === 'classic') return;
    if (NEGATIVE_STYLES.includes(effectiveHighlightStyle())) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    try {
      // v1.13: the letters pop, the focus marker does not (it stays on its
      // line). Each part scales about the word's centre, so together they
      // move exactly as the whole word did.
      const centre = word.clientWidth / 2;
      [state.ui.before, state.ui.orp, state.ui.after].forEach((part) => {
        part.getAnimations?.().forEach((animation) => animation.cancel());
        part.style.transformOrigin = `${centre - part.offsetLeft}px 60%`;
        part.animate(
          // Scale only: no opacity or brightness change, so there is no flicker.
          [{ transform: 'scale(0.88)' }, { transform: 'scale(1.04)', offset: 0.6 }, { transform: 'scale(1)' }],
          { duration: 120, easing: 'ease-out' }
        );
      });
    } catch (_) { /* animation is decorative */ }
  }

  function displayWord(token, peripheralContext = null) {
    clearNotice();
    state.currentWord = token;
    state.currentPeripheralContext = peripheralContext;
    state.pauseDisplayed = false;
    state.wordShownAt = performance.now();
    renderWord(token);
    popWord();
    refreshGhostWindow();
    schedulePauseMarker();
  }

  /** Fixed WPM: refresh upcoming-word context after the queue grows. */
  function refreshManualContext() {
    if (state.timingMode !== 'manual' || !state.currentWord || state.pauseDisplayed) return;
    const selection = selectFocusFrom(manualFocusSource());
    if (selection && selection.word === state.currentWord) {
      state.currentPeripheralContext = selection;
      refreshGhostWindow();
    }
  }

  function delayForWord(token) {
    const base = 60000 / Math.max(80, state.wordsPerMinute);
    const core = token.replace(/[^\p{L}\p{N}]/gu, '');
    const longWordExtra = Math.min(220, Math.max(0, Array.from(core).length - 7) * 14);
    const sentenceEnd = /[.!?…][”’"')\]]*$/.test(token);
    const clauseEnd = /[,;:][”’"')\]]*$/.test(token);
    const punctuation = sentenceEnd ? 380 : clauseEnd ? 160 : 0;
    return Math.round(base + longWordExtra + punctuation);
  }

  function runReaderStep() {
    if (!state.enabled || state.paused || state.timingMode !== 'manual' || state.timer || !state.queue.length) {
      if (state.enabled && state.timingMode === 'manual' && !state.queue.length) schedulePauseMarker();
      return;
    }
    const token = state.queue.shift();
    state.manualHistory.push(token);
    state.manualHistorySpeakers.push(state.queueSpeakers.shift() || 1);
    feedKaraokeWords([token], 'm', 0, (delayForWord(token) / 1000) * videoRate());
    if (state.manualHistory.length > 40) {
      state.manualHistory = state.manualHistory.slice(-40);
      state.manualHistorySpeakers = state.manualHistorySpeakers.slice(-40);
    }
    // The paced word is the active word; normal focus shows it and Fovea −1
    // shows the word before it (shared selector).
    showFocus(manualFocusSource());
    updateStatusForMode();
    state.timer = window.setTimeout(() => {
      state.timer = null;
      if (!state.enabled || state.paused) return;
      if (state.queue.length) runReaderStep();
      else setStatus(`Fixed ${state.wordsPerMinute} WPM · waiting for captions`);
      schedulePauseMarker();
    }, delayForWord(token));
  }

  function renderPauseMarker() {
    if (!state.ui || state.pauseDisplayed) return;
    // If the viewer switched captions off, say so rather than showing [ … ].
    if (explainCaptionState()) return;
    state.pauseDisplayed = true;
    diag('caption-gap', { afterSeconds: state.pauseAfterSeconds });
    state.ui.before.textContent = '';
    state.ui.after.textContent = '';
    if (state.pauseMarkerStyle === 'brackets') {
      state.ui.orp.textContent = '[ … ]';
      delete state.ui.panel.dataset.gap;
      delete state.ui.currentWord.dataset.empty;
    } else {
      // v1.4: three soft dots, drawn by CSS (no text to read or highlight).
      state.ui.orp.textContent = '';
      state.ui.panel.dataset.gap = 'dots';
      state.ui.currentWord.dataset.empty = 'true';
    }
    if (state.announceWords) state.ui.srCurrent.textContent = t('Pause while waiting for the next caption');
    setStatus('Caption gap · waiting for the next YouTube update');
    refreshGhostWindow();
    if (state.negativeOverlay) state.negativeOverlay.style.display = 'none';
  }

  function schedulePauseMarker() {
    clearPauseTimer();
    if (readerUsesTrack()) return; // v1.8: the track knows its own gaps
    if (!state.enabled || !state.pauseMarker || !state.hasCaptionActivity || state.paused) return;
    const elapsed = Date.now() - state.lastCaptionChangeAt;
    const remaining = Math.max(0, state.pauseAfterSeconds * 1000 - elapsed);
    state.pauseTimer = window.setTimeout(() => {
      state.pauseTimer = null;
      if (!state.enabled || !state.pauseMarker || state.paused) return;
      if (state.timingMode === 'manual' && (state.queue.length || state.timer)) {
        state.pauseTimer = window.setTimeout(schedulePauseMarker, 250);
        return;
      }
      if (state.timingMode === 'block' && hasUnshownBlockEvents()) {
        state.pauseTimer = window.setTimeout(schedulePauseMarker, 250);
        return;
      }
      if (state.cadenceTimer || state.pendingCadence.length) {
        state.pauseTimer = window.setTimeout(schedulePauseMarker, 100);
        return;
      }
      if (Date.now() - state.lastCaptionChangeAt >= state.pauseAfterSeconds * 1000) renderPauseMarker();
    }, remaining);
  }

  function resetCaptionTracking() {
    state.queue = [];
    state.manualHistory = [];
    state.focusSource = null;
    state.currentWord = '';
    state.lastCueText = '';
    state.lastCueTokens = [];
    state.captionStreamWords = [];
    resetSpeakers();
    state.currentPeripheralContext = null;
    state.hasCaptionActivity = false;
    state.pauseDisplayed = false;
    state.lastCaptionChangeAt = 0;
    if (state.timer) clearTimeout(state.timer);
    if (state.cadenceTimer) clearTimeout(state.cadenceTimer);
    clearPauseTimer();
    state.timer = null;
    state.cadenceTimer = null;
    state.pendingCadence = [];
    resetCaptionWords();
    clearWord();
  }

  function updatePlayerControls() {
    if (!state.ui || !state.video) return;
    const video = state.video;
    const isPaused = video.paused;
    const isMuted = video.muted || video.volume === 0;
    // v1.2: icon buttons. The accessible name and tooltip carry the action.
    const playLabel = t(isPaused ? 'Play video' : 'Pause video');
    state.ui.playToggle.dataset.state = isPaused ? 'paused' : 'playing';
    state.ui.playToggle.setAttribute('aria-label', playLabel);
    state.ui.playToggle.title = playLabel;
    const muteLabel = t(isMuted ? 'Unmute video' : 'Mute video');
    state.ui.muteToggle.dataset.state = isMuted ? 'muted' : 'sound';
    state.ui.muteToggle.setAttribute('aria-label', muteLabel);
    state.ui.muteToggle.title = muteLabel;
    state.ui.volume.value = String(Math.round(video.volume * 100));
    state.ui.volumeValue.textContent = `${Math.round(video.volume * 100)}%`;
    state.ui.volume.disabled = false;
  }

  function toggleVideoPlayback() {
    const video = state.video || SOURCE.findVideo(state.player);
    if (!video) {
      setStatus('YouTube video controls are not available yet.');
      return;
    }
    if (video.paused) {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => setStatus('The browser blocked playback. Use the YouTube player controls.'));
      }
    } else {
      video.pause();
    }
    updatePlayerControls();
  }

  function toggleVideoMute() {
    const video = state.video || SOURCE.findVideo(state.player);
    if (!video) {
      setStatus('YouTube video controls are not available yet.');
      return;
    }
    video.muted = !video.muted;
    updatePlayerControls();
  }

  function setVideoVolume(value) {
    const video = state.video || SOURCE.findVideo(state.player);
    if (!video) return;
    const volume = Math.max(0, Math.min(1, Number(value)));
    video.volume = volume;
    if (volume > 0 && video.muted) video.muted = false;
    updatePlayerControls();
  }

  const DIAG_VIDEO_EVENTS = ['play', 'pause', 'seeking', 'seeked', 'ratechange', 'waiting', 'stalled', 'playing', 'ended', 'emptied'];

  function onDiagVideoEvent(event) {
    const video = event.currentTarget;
    diag('video', { event: event.type, playbackRate: Number(video?.playbackRate) || null });
  }

  function bindVideoEvents() {
    const video = SOURCE.findVideo(state.player);
    if (!video || video === state.video) return;
    if (state.video) {
      state.video.removeEventListener('pause', onVideoPause);
      state.video.removeEventListener('play', onVideoPlay);
      state.video.removeEventListener('seeking', onVideoSeeking);
      state.video.removeEventListener('ratechange', onPlaybackRateChange);
      state.video.removeEventListener('volumechange', updatePlayerControls);
      state.video.removeEventListener('timeupdate', onExperimentalTimeUpdate);
      state.video.removeEventListener('seeked', onExperimentalTimeUpdate);
      for (const type of DIAG_VIDEO_EVENTS) state.video.removeEventListener(type, onDiagVideoEvent);
      unbindExperimentalTextTracks();
      diag('video', { event: 'video-element-replaced' });
    }
    state.video = video;
    state.paused = video.paused;
    video.addEventListener('pause', onVideoPause);
    video.addEventListener('play', onVideoPlay);
    video.addEventListener('seeking', onVideoSeeking);
    video.addEventListener('ratechange', onPlaybackRateChange);
    video.addEventListener('volumechange', updatePlayerControls);
    video.addEventListener('timeupdate', onExperimentalTimeUpdate);
    video.addEventListener('seeked', onExperimentalTimeUpdate);
    for (const type of DIAG_VIDEO_EVENTS) video.addEventListener(type, onDiagVideoEvent);
    updatePlayerControls();
    if (state.experimental.timedEnabled) attachExperimentalTextTracks();
  }

  function onVideoPause() {
    state.paused = true;
    updatePlayerControls();
    if (state.timer) clearTimeout(state.timer);
    if (state.cadenceTimer) clearTimeout(state.cadenceTimer);
    state.timer = null;
    state.cadenceTimer = null;
    // Preserve the newest caption that arrived just before the pause.
    const newestPending = state.pendingCadence[state.pendingCadence.length - 1];
    state.pendingCadence = [];
    if (newestPending) showCadenceItem(newestPending);
    clearPauseTimer();
    if (state.enabled) setStatus('Video paused');
  }

  function onVideoPlay() {
    state.paused = false;
    updatePlayerControls();
    if (state.enabled) {
      updateStatusForMode();
      if (isCadenceMode()) {
        scheduleCadenceDrain();
      } else if (state.timingMode === 'manual') {
        runReaderStep();
      } else if (state.timingMode === 'block') {
        startExperimentalLoop();
        renderBlockMainReader();
      }
      schedulePauseMarker();
    }
  }

  function onPlaybackRateChange() {
    if (state.enabled && state.timingMode === 'manual') updateStatusForMode();
  }

  function onVideoSeeking() {
    deliveryDetector.skipNextSample();
    resetCaptionTracking();
    state.trackDisplayedKey = '';
    state.trackGapIndex = -1;
    // A seek is not a speaking pause: clear stale words but keep the learned
    // block pace (v1.0 discarded it on every seek).
    resetExperimentalTimelines({ keepPace: true });
    window.setTimeout(() => {
      readCurrentCaption();
      if (state.experimental.timedEnabled) scanExperimentalTextTracks();
      if (state.timingMode === 'block') startExperimentalLoop();
    }, 350);
  }

  function attachCaptionObserver() {
    const container = SOURCE.findCaptionContainer(state.player);
    if (container === state.captionContainer) return;
    if (state.captionObserver) state.captionObserver.disconnect();
    state.captionObserver = null;
    state.captionContainer = container;
    if (container) {
      state.captionObserver = new MutationObserver(() => readCurrentCaption());
      state.captionObserver.observe(container, { childList:true, subtree:true, characterData:true });
      readCurrentCaption();
    }
  }

  function mount(player) {
    state.player = player;
    state.pageKind = currentPageKind();
    // v1.4: each video starts from the viewer's timing choice.
    adoptTimingChoiceForNewVideo();
    deliveryDetector.reset();
    buildInterface(player);
    bindVideoEvents();
    player.addEventListener('pointermove', maybeCaptureInitialCaptionPosition, { passive:true });
    player.addEventListener('pointerleave', maybeCaptureInitialCaptionPosition, { passive:true });
    window.addEventListener('resize', syncOverlayLayer);
    window.addEventListener('scroll', syncOverlayLayer, true);
    document.addEventListener('fullscreenchange', syncOverlayLayer);
    if (typeof ResizeObserver !== 'undefined') {
      state.playerResizeObserver = new ResizeObserver(() => syncOverlayLayer());
      state.playerResizeObserver.observe(player);
      state.playerResizeObserver.observe(state.ui.panel);
    }
    if (state.savedAnchor) {
      state.readerAnchor = { ...state.savedAnchor };
      state.manuallyPositioned = true;
    }
    syncOverlayLayer();
    // Structural changes only: caption text is watched by the caption observer.
    // (v1.0 also watched characterData here, which fired on every time-display tick.)
    state.playerObserver = new MutationObserver(() => {
      attachCaptionObserver();
      bindVideoEvents();
      ensurePlayerButton();
    });
    state.playerObserver.observe(player, { childList:true, subtree:true });
    attachCaptionObserver();
    ensurePlayerButton();
    // v1.12: an adapter can ask to start off on every page (web video test build).
    if (state.readerOn && SOURCE.autoStart !== false) startReader();
    syncToggleControls();
  }

  function resetForNavigation() {
    if (!onReadingPage()) {
      leaveReadingPage();
      return;
    }
    window.setTimeout(() => {
      if (!state.prefsLoaded) return;
      if (!onReadingPage()) {
        leaveReadingPage();
        return;
      }
      const kind = currentPageKind();
      const player = SOURCE.findPlayer(document, kind);
      if (!player) return;
      if (player !== state.player || kind !== state.pageKind || !state.host?.isConnected) {
        teardown();
        mount(player);
        return;
      }
      resetCaptionTracking();
      resetExperimentalTimelines();
      beginAutoTimingForVideo();
      onTrackChanged(); // v1.8: the new video may already have its track
      syncSecondLanguage();
      if (state.experimental.timedEnabled) attachExperimentalTextTracks();
      // A new video may carry a different caption cue layout. Re-snapshot its
      // first stable native-caption position unless the viewer chose a manual
      // position, which should remain anchored to the player across videos.
      if (!state.manuallyPositioned) {
        state.autoReaderAnchor = null;
        state.readerAnchor = null;
        state.autoAnchorFromCaptions = false;
      }
      attachCaptionObserver();
      if (state.enabled) {
        setStatus('Waiting for captions…');
        readCurrentCaption();
      }
    }, 250);
  }

  function teardown() {
    stopTrackLoop();
    window.removeEventListener('resize', syncOverlayLayer);
    window.removeEventListener('scroll', syncOverlayLayer, true);
    document.removeEventListener('fullscreenchange', syncOverlayLayer);
    if (state.playerResizeObserver) state.playerResizeObserver.disconnect();
    state.playerResizeObserver = null;
    if (state.playerObserver) state.playerObserver.disconnect();
    if (state.captionObserver) state.captionObserver.disconnect();
    if (state.video) {
      state.video.removeEventListener('pause', onVideoPause);
      state.video.removeEventListener('play', onVideoPlay);
      state.video.removeEventListener('seeking', onVideoSeeking);
      state.video.removeEventListener('ratechange', onPlaybackRateChange);
      state.video.removeEventListener('volumechange', updatePlayerControls);
      state.video.removeEventListener('timeupdate', onExperimentalTimeUpdate);
      state.video.removeEventListener('seeked', onExperimentalTimeUpdate);
      for (const type of DIAG_VIDEO_EVENTS) state.video.removeEventListener(type, onDiagVideoEvent);
    }
    unbindExperimentalTextTracks();
    stopExperimentalLoop();
    stopKaraokeLoop();
    document.removeEventListener('pointerdown', onKaraokeMenuOutside, true);
    state.karaoke.view = null;
    state.karaoke.renderKey = '';
    if (state.timer) clearTimeout(state.timer);
    if (state.cadenceTimer) clearTimeout(state.cadenceTimer);
    clearPauseTimer();
    state.player?.classList.remove('fovea-hide-native-captions');
    state.player?.removeEventListener('pointermove', maybeCaptureInitialCaptionPosition);
    state.player?.removeEventListener('pointerleave', maybeCaptureInitialCaptionPosition);
    state.host?.remove();
    state.playerButton?.remove();
    state.playerButton = null;
    state.playerButtonReference = null;
    state.negativeOverlay?.remove();
    state.negativeOverlay = null;
    state.player = null;
    state.pageKind = null;
    hideToast();
    state.settingsDrag = null;
    state.host = null;
    state.shadow = null;
    state.captionContainer = null;
    state.playerObserver = null;
    state.captionObserver = null;
    state.video = null;
    resetExperimentalTimelines();
    state.enabled = false;
    state.paused = false;
    state.queue = [];
    state.manualHistory = [];
    state.focusSource = null;
    state.currentWord = '';
    state.lastCueText = '';
    state.lastCueTokens = [];
    state.captionStreamWords = [];
    resetSpeakers();
    state.currentPeripheralContext = null;
    state.timer = null;
    state.cadenceTimer = null;
    state.pendingCadence = [];
    state.pauseTimer = null;
    state.hasCaptionActivity = false;
    state.pauseDisplayed = false;
    state.manuallyPositioned = false;
    state.autoReaderAnchor = null;
    state.readerAnchor = null;
    state.autoAnchorFromCaptions = false;
    state.drag = null;
    state.boxResizing = false;
    state.boxResize = null;
    state.boxFit = { em: 0, at: 0 };
    state.ui = null;
  }

  /** v1.2: the reader belongs to watch and live pages only. */
  function onReadingPage() {
    return typeof SOURCE.isReadingPage === 'function' ? SOURCE.isReadingPage(window.location) : true;
  }

  function currentPageKind() {
    return typeof SOURCE.pageKind === 'function' ? SOURCE.pageKind(window.location) : 'watch';
  }

  /** Remove Fovea from a page that is not a watch page. The on/off preference is kept. */
  function leaveReadingPage() {
    if (!state.host && !state.playerButton && !state.player) return;
    diag('page', { reading: false });
    teardown();
  }

  function ensurePlayer() {
    if (!state.prefsLoaded) return;
    if (!onReadingPage()) {
      leaveReadingPage();
      return;
    }
    const kind = currentPageKind();
    const player = SOURCE.findPlayer(document, kind);
    if (!player) return;
    if (player !== state.player || kind !== state.pageKind || !state.host?.isConnected) {
      teardown();
      mount(player);
    }
  }

  if (SOURCE.navigationEvent) document.addEventListener(SOURCE.navigationEvent, resetForNavigation);
  // v1.8: caption tracks from track-hook.js; ask for any it kept before Fovea loaded.
  window.addEventListener('message', onTrackMessage);
  try { window.postMessage({ source: 'fovea-content', type: 'track-request' }, location.origin); } catch (_) { /* ignore */ }
  // Back/forward can change the page before YouTube's own event fires.
  window.addEventListener('popstate', () => window.setTimeout(ensurePlayer, 0));
  const pageObserver = new MutationObserver(ensurePlayer);
  if (document.documentElement) {
    pageObserver.observe(document.documentElement, { childList:true, subtree:true });
  }

  // Toolbar button and keyboard shortcut (background.js) send this message.
  try {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === 'fovea-toggle') toggleReader();
    });
  } catch (_) { /* extension context unavailable (e.g. after an update) */ }

  loadPreferences().finally(() => {
    state.prefsLoaded = true;
    ensurePlayer();
  });
})();
