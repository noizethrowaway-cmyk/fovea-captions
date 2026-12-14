/*
 * Fovea caption engine (v1.1).
 *
 * Pure functions with no DOM access, shared by content.js and the Node unit
 * tests. Loaded as a plain classic script before content.js (no build step).
 * Exposes globalThis.FoveaEngine; under Node it is also module.exports.
 */
(function (root) {
  'use strict';

  const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;
  // Scripts that are normally written without spaces between words.
  const NO_SPACE_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  // Average syllables per English word, used to turn syllable rates into WPM.
  const SYLLABLES_PER_WORD = 1.45;

  function makeSegmenter(granularity, locale) {
    try {
      if (typeof Intl === 'object' && typeof Intl.Segmenter === 'function') {
        return new Intl.Segmenter(locale || undefined, { granularity });
      }
    } catch (_) { /* unsupported locale or engine: fall back below */ }
    return null;
  }

  const graphemeSegmenter = makeSegmenter('grapheme');

  /** Split text into user-perceived characters (grapheme clusters). */
  function graphemes(text) {
    const value = String(text || '');
    if (graphemeSegmenter) return Array.from(graphemeSegmenter.segment(value), (part) => part.segment);
    return Array.from(value);
  }

  // ---------------------------------------------------------------------------
  // Tokenising and normalising
  // ---------------------------------------------------------------------------

  /**
   * Split caption text into readable tokens. Whitespace-separated text keeps
   * v1.0 behaviour exactly. Runs written in a script without spaces (Chinese,
   * Japanese, Thai...) are split with Intl.Segmenter word boundaries, and any
   * punctuation is attached to the neighbouring word so it never becomes a
   * word of its own. If Intl.Segmenter is unavailable the run stays whole.
   */
  function tokenize(text, locale) {
    const raw = String(text || '').match(/\S+/g) || [];
    if (!raw.some((token) => NO_SPACE_SCRIPT.test(token))) return raw;
    const segmenter = makeSegmenter('word', locale);
    if (!segmenter) return raw;
    const out = [];
    for (const token of raw) {
      if (!NO_SPACE_SCRIPT.test(token)) { out.push(token); continue; }
      const pieces = [];
      let leading = '';
      for (const part of segmenter.segment(token)) {
        if (part.isWordLike) pieces.push(part.segment);
        else if (pieces.length) pieces[pieces.length - 1] += part.segment;
        else leading += part.segment;
      }
      if (!pieces.length) { out.push(token); continue; }
      pieces[0] = leading + pieces[0];
      out.push(...pieces);
    }
    return out;
  }

  /** Case- and punctuation-insensitive comparison key (same rule as v1.0). */
  function normaliseToken(token) {
    return String(token || '').toLocaleLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  }

  // ---------------------------------------------------------------------------
  // Caption diff
  // ---------------------------------------------------------------------------

  /**
   * Work out which tokens of `next` are genuinely new compared with `prev`.
   * Returns { added, kind, overlap } where kind is one of:
   *   empty, initial, unchanged, cumulative, rolling, duplicate, revision, fresh.
   *
   * Rules (in order):
   *  1. Identical captions add nothing.
   *  2. Cumulative: prev is a prefix of next -> the tail is new.
   *  3. Rolling: the longest suffix of prev (at least 2 words) that starts next
   *     is overlap; the rest is new. A one-word overlap is NOT trusted, because a
   *     new cue often starts with the word the last one ended on ("...it." /
   *     "It was"). v1.0 trusted one word and dropped it.
   *  4. Duplicate: next is a single word equal to prev's last word -> nothing new.
   *  5. Revision: next keeps at least half of prev's words in the same
   *     positions (and at least one). Changed words are corrections, not new
   *     speech, so only words past prev's length are new. v1.0 re-emitted every
   *     word after the first change.
   *  6. Otherwise a fresh cue: every token is new. No global "seen" set is used,
   *     so legitimate repeats ("very, very") survive.
   */
  function analyseCaptionDelta(prev, next) {
    const prevTokens = Array.isArray(prev) ? prev : [];
    const nextTokens = Array.isArray(next) ? next : [];
    if (!nextTokens.length) return { added: [], kind: 'empty', overlap: 0 };
    if (!prevTokens.length) return { added: nextTokens.slice(), kind: 'initial', overlap: 0 };

    const p = prevTokens.map(normaliseToken);
    const n = nextTokens.map(normaliseToken);

    if (p.length === n.length && p.every((word, i) => word === n[i])) {
      return { added: [], kind: 'unchanged', overlap: p.length };
    }
    if (p.length <= n.length && p.every((word, i) => word === n[i])) {
      return { added: nextTokens.slice(p.length), kind: 'cumulative', overlap: p.length };
    }

    const maxOverlap = Math.min(p.length, n.length);
    for (let size = maxOverlap; size >= 2; size -= 1) {
      const offset = p.length - size;
      let match = true;
      for (let i = 0; i < size; i += 1) {
        if (!p[offset + i] || p[offset + i] !== n[i]) { match = false; break; }
      }
      if (match) return { added: nextTokens.slice(size), kind: 'rolling', overlap: size };
    }

    if (n.length === 1 && n[0] && n[0] === p[p.length - 1]) {
      return { added: [], kind: 'duplicate', overlap: 1 };
    }

    let positional = 0;
    for (let i = 0; i < Math.min(p.length, n.length); i += 1) {
      if (p[i] && p[i] === n[i]) positional += 1;
    }
    if (p.length >= 2 && positional >= 1 && positional * 2 >= p.length) {
      return { added: nextTokens.slice(p.length), kind: 'revision', overlap: positional };
    }

    return { added: nextTokens.slice(), kind: 'fresh', overlap: 0 };
  }

  function findCaptionDelta(prev, next) {
    return analyseCaptionDelta(prev, next).added;
  }

  // ---------------------------------------------------------------------------
  // Optimal recognition point (ORP)
  // ---------------------------------------------------------------------------

  /** v1.0 mapping from word length to highlighted position (unchanged). */
  function calculateOrpIndex(length) {
    if (length <= 1) return 0;
    if (length <= 5) return 1;
    if (length <= 9) return 2;
    if (length <= 13) return 3;
    return Math.min(4, length - 1);
  }

  /**
   * Split a token into { before, orp, after } for rendering.
   * The core runs from the first to the last letter/number grapheme; leading
   * and trailing punctuation stay outside it, as in v1.0. Counting uses
   * grapheme clusters so accents and emoji are never split. If the mapped
   * position lands on inner punctuation (o'clock, 5,000) the nearest following
   * letter/number is used instead (v1.0 highlighted the punctuation or, for
   * numbers and abbreviations, the whole token).
   */
  function splitForOrp(token) {
    const value = String(token || '');
    const chars = graphemes(value);
    let first = -1;
    let last = -1;
    chars.forEach((ch, i) => {
      if (LETTER_OR_NUMBER.test(ch)) {
        if (first < 0) first = i;
        last = i;
      }
    });
    if (first < 0) return { before: '', orp: value, after: '', index: -1 };
    const coreLength = last - first + 1;
    let index = first + calculateOrpIndex(coreLength);
    if (!LETTER_OR_NUMBER.test(chars[index])) {
      let forward = index + 1;
      while (forward <= last && !LETTER_OR_NUMBER.test(chars[forward])) forward += 1;
      if (forward <= last) index = forward;
      else {
        let back = index - 1;
        while (back >= first && !LETTER_OR_NUMBER.test(chars[back])) back -= 1;
        index = back;
      }
    }
    return {
      before: chars.slice(0, index).join(''),
      orp: chars[index],
      after: chars.slice(index + 1).join(''),
      index
    };
  }

  // ---------------------------------------------------------------------------
  // Focus selection and peripheral context (one implementation for every mode)
  // ---------------------------------------------------------------------------

  /**
   * Translate the user's peripheral-context setting into a focus policy.
   *   off        -> current word, no context
   *   past       -> current word, previous words on the left
   *   both       -> current word, previous words left, upcoming queued words right
   *                 (only Fixed WPM has queued words; other modes show none)
   *   minus-one  -> Fovea -1: previous word centred, older words left, the
   *                 newer (already revealed) word(s) right
   */
  function contextPolicy(contextMode, contextWords) {
    const width = Math.max(0, Math.min(2, Math.round(Number(contextWords) || 0)));
    switch (contextMode) {
      case 'past': return { offset: 0, width, left: true, right: false, upcoming: false };
      case 'both': return { offset: 0, width, left: true, right: true, upcoming: true };
      case 'minus-one': return { offset: -1, width, left: true, right: true, upcoming: false };
      default: return { offset: 0, width: 0, left: false, right: false, upcoming: false };
    }
  }

  /**
   * Select the focus word from an ordered word list.
   * activeIndex is the newest word the timing engine has released.
   * Right-hand context never shows a word beyond activeIndex unless the
   * policy allows upcoming (Fixed WPM queue). Missing neighbours are ''.
   * Returns null when no focus word exists yet (e.g. Fovea -1 on word 0).
   */
  function selectFocus(words, activeIndex, policy) {
    const list = Array.isArray(words) ? words : [];
    const rule = policy || contextPolicy('off', 0);
    if (!Number.isInteger(activeIndex) || activeIndex < 0 || activeIndex >= list.length) return null;
    const focusIndex = activeIndex + (rule.offset || 0);
    if (focusIndex < 0) return null;
    const rightLimit = rule.upcoming ? list.length - 1 : activeIndex;
    const at = (i) => (i >= 0 && i < list.length ? String(list[i] ?? '') : '');
    const left = (k) => (rule.left && rule.width >= k ? at(focusIndex - k) : '');
    const right = (k) => (rule.right && rule.width >= k && focusIndex + k <= rightLimit ? at(focusIndex + k) : '');
    return {
      focusIndex,
      activeIndex,
      word: at(focusIndex),
      leftNear: left(1),
      leftFar: left(2),
      rightNear: right(1),
      rightFar: right(2)
    };
  }

  // ---------------------------------------------------------------------------
  // Colour
  // ---------------------------------------------------------------------------

  function relativeLuminance(hex) {
    const clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return NaN;
    const [r, g, b] = [0, 2, 4]
      .map((i) => parseInt(clean.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrastRatio(hexA, hexB) {
    const a = relativeLuminance(hexA);
    const b = relativeLuminance(hexB);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  /** Pick whichever of dark/light text has the higher WCAG contrast on bg. */
  function readableForeground(backgroundHex, dark = '#101014', light = '#ffffff') {
    const darkRatio = contrastRatio(backgroundHex, dark);
    const lightRatio = contrastRatio(backgroundHex, light);
    if (!Number.isFinite(darkRatio) || !Number.isFinite(lightRatio)) return light;
    return darkRatio >= lightRatio ? dark : light;
  }

  // ---------------------------------------------------------------------------
  // Speech weighting (block interpolation)
  // ---------------------------------------------------------------------------

  /**
   * Approximate spoken length of a token in syllable-like units, plus a modest
   * punctuation pause. English vowel-group heuristic (v1.0). For scripts
   * without spaces each character counts as one unit (capped), because the
   * vowel heuristic does not apply there.
   */
  function estimateSpeechUnits(token) {
    const text = String(token || '');
    const core = text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (!core) return 0.6;
    const syllables = countSyllables(text);
    const ending = /[.!?…。！？][”’"')\]」』]*$/.test(text) ? 0.85
      : /[,;:、，；：][”’"')\]」』]*$/.test(text) ? 0.35 : 0;
    return syllables + ending;
  }

  /**
   * Syllable-like count of a token, 1 to 5, without the punctuation pause
   * (v1.6: split out of estimateSpeechUnits, unchanged, for karaoke).
   */
  function countSyllables(token) {
    const core = String(token || '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (!core) return 1;
    let syllables;
    if (NO_SPACE_SCRIPT.test(core)) {
      syllables = graphemes(core).length;
    } else {
      const groups = core.match(/[aeiouyáéíóúàèìòùâêîôûäëïöü]+/gu);
      syllables = groups ? groups.length : 1;
      if (core.length > 3 && /e$/.test(core) && syllables > 1) syllables -= 1;
    }
    return Math.max(1, Math.min(5, syllables));
  }

  const COMMA_END = /[,;:、，；：][”’"')\]」』]*$/;
  const CLAUSE_PAUSE = 0.8;   // v1.5: pause after a clause comma (units)
  const LIST_PAUSE = 0.2;     // v1.5: pause after a list comma
  const CLAUSE_MIN_WORDS = 3; // words each side for a comma to count as a clause break

  /**
   * v1.5: speech weights for a phrase, with comma pacing. A comma between two
   * stretches of at least three words ("when we got there, the doors were
   * shut") is a clause break and gets a longer pause; a comma beside a short
   * item ("red, green, blue") is a list comma and gets a short one. Captions
   * without punctuation (most auto-generated ones) are weighted as before.
   */
  function speechWeights(words) {
    const list = Array.isArray(words) ? words.map((w) => String(w || '')) : [];
    const weights = list.map(estimateSpeechUnits);
    const commaAt = [];
    list.forEach((w, i) => { if (COMMA_END.test(w)) commaAt.push(i); });
    if (!commaAt.length) return weights;
    commaAt.forEach((index, k) => {
      const segmentStart = k === 0 ? 0 : commaAt[k - 1] + 1;
      const before = index - segmentStart + 1;
      const nextEnd = k + 1 < commaAt.length ? commaAt[k + 1] : list.length - 1;
      const after = nextEnd - index;
      // A comma at the very end of the phrase: judge by the words before it.
      const clause = before >= CLAUSE_MIN_WORDS && (after === 0 || after >= CLAUSE_MIN_WORDS);
      weights[index] = weights[index] - 0.35 + (clause ? CLAUSE_PAUSE : LIST_PAUSE);
    });
    return weights;
  }

  function unitsPerSecondToWpm(unitsPerSecond) {
    return Math.round((unitsPerSecond / SYLLABLES_PER_WORD) * 60);
  }

  function wpmToUnitsPerSecond(wpm) {
    return (Number(wpm) / 60) * SYLLABLES_PER_WORD;
  }

  /**
   * Block-interpolation timeline. Times are video seconds (currentTime), so
   * pausing, buffering and playback rate are respected automatically.
   * settings(): { baselineWpm, maxGapSeconds, adaptationPercent }
   */
  function createBlockTimeline(settings) {
    const CATCH_UP_GAP = 0.09;      // seconds between leftover words during catch-up
    const MAX_CATCH_UP_WORDS = 12;  // bound on leftover words carried forward
    const MAX_EVENTS = 500;
    const KEEP_EVENTS = 350;
    // v1.5: fit long phrases. A phrase that would still be playing when the
    // next caption is expected is sped up to finish just before it.
    const FIT_SHARE = 0.92;         // finish by 92% of the expected interval
    const MAX_FIT_RATE = 12;        // speech units/s (~500 WPM): readable ceiling
    const INTERVAL_HISTORY = 6;     // recent caption intervals remembered

    const t = {
      events: [],
      unitsPerSecond: null,
      lastStart: null,
      lastUnits: 0,
      lastSignature: '',
      skippedGapCount: 0,
      acceptedSamples: 0,
      droppedWords: 0,
      caughtUpWords: 0,
      lastDecision: null,
      intervals: [],
      fittedBlocks: 0,
      nextId: 1                     // v1.6: stable word ids (karaoke follows re-timed words)
    };

    /**
     * Longest time this block may take: the longest recent caption interval
     * (so a phrase never runs into the next caption at the usual rhythm),
     * never more than the gap limit. Before two intervals are known, the gap
     * limit alone.
     */
    function fitWindow(maxGap) {
      const known = t.intervals.length >= 2 ? Math.max(...t.intervals) : maxGap;
      return Math.min(known, maxGap) * FIT_SHARE;
    }

    function rate() {
      return t.unitsPerSecond || wpmToUnitsPerSecond(settings().baselineWpm);
    }

    function ingest(additions, videoTime, speakers) {
      if (!Array.isArray(additions) || !additions.length) return null;
      const now = Number(videoTime);
      if (!Number.isFinite(now)) return null;
      const signature = `${now.toFixed(2)}|${additions.join(' ')}`;
      if (signature === t.lastSignature) return null;
      const cfg = settings();

      // Pace learning (v1.0 rules, now with a recorded reason).
      const decision = { videoTime: now, elapsed: null, observedWpm: null, accepted: false, reason: 'first block' };
      if (Number.isFinite(t.lastStart) && t.lastUnits > 0) {
        const elapsed = now - t.lastStart;
        decision.elapsed = elapsed;
        const maxGap = Math.max(2, Number(cfg.maxGapSeconds) || 4.5);
        if (elapsed >= 0.35 && elapsed <= maxGap) {
          t.intervals.push(elapsed);
          if (t.intervals.length > INTERVAL_HISTORY) t.intervals.shift();
        }
        if (elapsed < 0.35) {
          decision.reason = elapsed <= 0 ? 'non-positive interval' : 'interval too short';
        } else if (elapsed > maxGap) {
          t.skippedGapCount += 1;
          decision.reason = `gap ${elapsed.toFixed(2)} s above ${maxGap.toFixed(1)} s limit`;
        } else {
          const observed = t.lastUnits / elapsed;
          decision.observedWpm = unitsPerSecondToWpm(observed);
          const current = rate();
          const lower = Math.max(2.0, current * 0.65);
          const upper = Math.min(10.0, current * 1.45);
          const bounded = Math.max(lower, Math.min(upper, observed));
          const weight = Math.max(0, Math.min(0.5, Number(cfg.adaptationPercent) / 100 || 0));
          if (weight <= 0) decision.reason = 'adaptation is 0%';
          else if (observed < 1.8 || observed > 12) decision.reason = 'observed pace implausible';
          else {
            t.unitsPerSecond = current * (1 - weight) + bounded * weight;
            t.acceptedSamples += 1;
            decision.accepted = true;
            decision.reason = 'accepted';
          }
        }
      }

      const learnedRate = rate();
      const weights = speechWeights(additions);
      const totalUnits = weights.reduce((sum, w) => sum + w, 0) || additions.length;
      t.lastSignature = signature;

      // Words of the previous block that have not been reached yet. v1.0
      // deleted them (skipped words). v1.1 replays them quickly, in order,
      // just before the new block, keeping at most MAX_CATCH_UP_WORDS.
      const kept = t.events.filter((event) => event.time < now - 0.001);
      let leftover = t.events.filter((event) => event.time >= now - 0.001);
      let dropped = 0;
      if (leftover.length > MAX_CATCH_UP_WORDS) {
        dropped = leftover.length - MAX_CATCH_UP_WORDS;
        leftover = leftover.slice(-MAX_CATCH_UP_WORDS);
      }
      t.droppedWords += dropped;
      t.caughtUpWords += leftover.length;
      leftover.forEach((event, i) => {
        kept.push({ word: event.word, time: now + i * CATCH_UP_GAP, source: 'catch-up', id: event.id, speaker: event.speaker });
      });
      const blockStart = now + leftover.length * CATCH_UP_GAP;

      // v1.5: speed up a phrase that is too long for the caption rhythm. The
      // learned pace is not changed, so the next phrase starts from it again.
      let unitsPerSecond = learnedRate;
      let fitted = false;
      if (cfg.fitLongBlocks !== false) {
        const maxGap = Math.max(2, Number(cfg.maxGapSeconds) || 4.5);
        const fitSeconds = Math.max(0.5, fitWindow(maxGap) - leftover.length * CATCH_UP_GAP);
        const needed = totalUnits / fitSeconds;
        if (needed > learnedRate) {
          unitsPerSecond = Math.max(learnedRate, Math.min(MAX_FIT_RATE, needed));
          fitted = unitsPerSecond > learnedRate;
          if (fitted) t.fittedBlocks += 1;
        }
      }

      let cumulative = 0;
      additions.forEach((word, i) => {
        const speaker = Array.isArray(speakers) ? speakers[i] : undefined;
        kept.push({ word, time: blockStart + cumulative / unitsPerSecond, source: 'block-interpolation', id: t.nextId++, speaker });
        cumulative += weights[i];
      });
      kept.sort((a, b) => a.time - b.time);
      t.events = kept.length > MAX_EVENTS ? kept.slice(-KEEP_EVENTS) : kept;
      t.lastStart = now;
      t.lastUnits = totalUnits;

      decision.estimatedWpm = unitsPerSecondToWpm(learnedRate);
      decision.fitted = fitted;
      decision.blockWpm = unitsPerSecondToWpm(unitsPerSecond);
      decision.newWords = additions.length;
      decision.caughtUp = leftover.length;
      decision.dropped = dropped;
      t.lastDecision = decision;
      return decision;
    }

    /** Index of the newest event whose time has passed (minus display delay). */
    function latestIndex(videoTime, delayMs) {
      if (!t.events.length || !Number.isFinite(Number(videoTime))) return -1;
      const cutoff = Number(videoTime) - (Number(delayMs) || 0) / 1000;
      let latest = -1;
      for (let i = 0; i < t.events.length; i += 1) {
        if (t.events[i].time <= cutoff) latest = i;
        else break;
      }
      return latest;
    }

    /** Clear words after a seek or mode change, but keep the learned pace. */
    function clearWords() {
      t.events = [];
      t.lastStart = null;
      t.lastUnits = 0;
      t.lastSignature = '';
      t.intervals = [];
    }

    /** Full reset (new video, baseline pace changed). */
    function reset() {
      clearWords();
      t.unitsPerSecond = null;
      t.skippedGapCount = 0;
      t.acceptedSamples = 0;
      t.droppedWords = 0;
      t.caughtUpWords = 0;
      t.lastDecision = null;
      t.fittedBlocks = 0;
    }

    function forgetPace() { t.unitsPerSecond = null; }

    /**
     * v1.4: set the pace now (the quick pace control). Words of the current
     * block that are still to come are re-spread from videoTime at the new
     * pace, so the change is felt immediately; shown words are untouched.
     */
    function setPace(wpm, videoTime) {
      const next = wpmToUnitsPerSecond(Number(wpm));
      if (!Number.isFinite(next) || next <= 0) return;
      const previous = rate();
      t.unitsPerSecond = next;
      const now = Number(videoTime);
      if (!Number.isFinite(now) || previous <= 0) return;
      const factor = previous / next;
      for (const event of t.events) {
        if (event.time > now) event.time = now + (event.time - now) * factor;
      }
    }

    return {
      state: t,
      ingest,
      latestIndex,
      clearWords,
      reset,
      forgetPace,
      setPace,
      rate,
      estimatedWpm: () => unitsPerSecondToWpm(rate()),
      words: () => t.events.map((event) => event.word)
    };
  }

  // ---------------------------------------------------------------------------
  // Diagnostics log (local only, bounded)
  // ---------------------------------------------------------------------------

  // Fields that can contain caption text. They are dropped unless the user has
  // opted in to text logging.
  const TEXT_FIELDS = ['text', 'word', 'added', 'focusWord'];

  /**
   * Bounded in-memory event log. Nothing is persisted or sent anywhere; the
   * user can copy/download it. options(): { enabled, includeText }.
   */
  function createDiagnosticsLog(options, limit = 1000) {
    let entries = [];
    let dropped = 0;
    let seq = 0;
    function record(type, data, wallTime) {
      const opts = options();
      if (!opts.enabled) return null;
      const entry = { seq: (seq += 1), type, wall: Number.isFinite(wallTime) ? wallTime : Date.now() };
      for (const [key, value] of Object.entries(data || {})) {
        if (!opts.includeText && TEXT_FIELDS.includes(key)) continue;
        entry[key] = value;
      }
      entries.push(entry);
      if (entries.length > limit) {
        dropped += entries.length - limit;
        entries = entries.slice(-limit);
      }
      return entry;
    }
    function clear() { entries = []; dropped = 0; }
    function exportJSON(header) {
      return JSON.stringify({ ...header, droppedOldEntries: dropped, entries }, null, 2);
    }
    return { record, clear, exportJSON, entries: () => entries.slice(), size: () => entries.length };
  }

  // ---------------------------------------------------------------------------
  // Settings validation (stored preferences are untrusted input)
  // ---------------------------------------------------------------------------

  const SETTINGS_SCHEMA = {
    readerOn: { type: 'boolean' },
    wordsPerMinute: { type: 'number', min: 80, max: 600, step: 10 },
    timingMode: { type: 'enum', values: ['auto', 'cadence', 'manual', 'block'] },
    contextMode: { type: 'enum', values: ['off', 'past', 'both', 'minus-one'] },
    contextWords: { type: 'enum', values: [1, 2] },
    contextOpacity: { type: 'number', min: 20, max: 100, step: 5 },
    wordOpacity: { type: 'number', min: 50, max: 100, step: 5 },
    shadowStrength: { type: 'number', min: 0, max: 100, step: 5 },
    // v1.10: text size is a percentage of the video box (was wordSize, 26-72 px).
    wordSizePct: { type: 'number', min: 2, max: 15, step: 0.5 },
    // v1.11: the reader box. 'auto' fits the words; 'custom' is a share of the video's width.
    boxSize: { type: 'enum', values: ['auto', 'custom'] },
    boxWidthPct: { type: 'number', min: 10, max: 100, step: 0.1 },
    captionBufferMs: { type: 'number', min: 0, max: 600, step: 25 },
    blockDelayMs: { type: 'number', min: 0, max: 600, step: 25 },
    blockBaselineWpm: { type: 'number', min: 120, max: 360, step: 10 },
    blockMaxGapSeconds: { type: 'number', min: 2, max: 10, step: 0.5 },
    blockAdaptation: { type: 'number', min: 0, max: 50, step: 5 },
    pauseMarker: { type: 'boolean' },
    pauseAfterSeconds: { type: 'enum', values: [2, 3, 4, 5] },
    theme: { type: 'enum', values: ['warm', 'blue-yellow', 'cyan', 'mono', 'cvd-orange', 'cvd-blue'] },
    fontFamily: { type: 'enum', values: ['montserrat', 'default', 'lexend', 'atkinson', 'andika', 'opendyslexic', 'custom'] },
    // v1.13: the name of a font installed on the viewer's computer (fontFamily 'custom').
    customFont: { type: 'fontname' },
    // v1.13: how the focus letter is marked, and the letter case of the reader's words.
    focusMarker: { type: 'enum', values: ['underscore', 'spaced', 'overscore', 'caret', 'arrow-down', 'dot', 'none'] },
    textCase: { type: 'enum', values: ['as-is', 'lower', 'upper', 'small-caps'] },
    captionStyle: { type: 'enum', values: ['pop', 'box', 'classic'] },
    highlightColor: { type: 'color' },
    highlightStyle: { type: 'enum', values: ['underline', 'inverted', 'negative-character', 'negative-block', 'negative-word', 'negative-word-block'] },
    blockLearn: { type: 'boolean' },
    blockFitLong: { type: 'boolean' },
    pauseMarkerStyle: { type: 'enum', values: ['dots', 'brackets'] },
    reduceMotion: { type: 'boolean' },
    announceWords: { type: 'boolean' },
    autoCaptions: { type: 'boolean' },
    // v1.6 karaoke (hidden until unlocked)
    karaokeOn: { type: 'boolean' },
    karaokeStyle: { type: 'enum', values: ['stage', 'singalong', 'singalong-sides', 'scroll'] },
    karaokeColor: { type: 'enum', values: ['pink', 'gold', 'cyan', 'focus'] },
    karaokeBall: { type: 'boolean' },
    wordHoldMs: { type: 'number', min: 0, max: 300, step: 25 },
    // v1.8 read-ahead lyrics
    useCaptionTrack: { type: 'boolean' },
    readAheadMs: { type: 'number', min: 0, max: 1000, step: 50 },
    // v1.9 conversation mode
    conversationMode: { type: 'boolean' },
    speakerTwoColor: { type: 'color' },
    suggestModes: { type: 'boolean' },
    // v1.12
    expressive: { type: 'boolean' },
    speakerCount: { type: 'enum', values: [2, 3, 4] },
    speakerThreeColor: { type: 'color' },
    speakerFourColor: { type: 'color' },
    speakerNames: { type: 'boolean' },
    secondLanguage: { type: 'boolean' },
    uiLanguage: { type: 'enum', values: ['auto', 'en', 'es', 'fr'] }
  };

  function validateSetting(rule, value) {
    switch (rule.type) {
      case 'boolean': return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
      case 'enum': return rule.values.includes(value) ? { ok: true, value } : { ok: false };
      case 'color': return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
        ? { ok: true, value: value.toLowerCase() } : { ok: false };
      case 'fontname': {
        const name = cleanFontName(value);
        return name !== null ? { ok: true, value: name } : { ok: false };
      }
      case 'number': {
        if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false };
        const clamped = Math.min(rule.max, Math.max(rule.min, value));
        const stepped = Math.round((clamped - rule.min) / rule.step) * rule.step + rule.min;
        return { ok: true, value: Math.round(Math.min(rule.max, stepped) * 1000) / 1000 };
      }
      default: return { ok: false };
    }
  }

  /**
   * v1.13: a font family name typed by the viewer ("Comic Neue"). Letters,
   * digits, spaces, hyphens, underscores and dots only, at most 64 characters,
   * so the name can be quoted safely in CSS. Spaces are collapsed. Returns
   * '' for an empty name and null for an invalid one.
   */
  function cleanFontName(value) {
    if (typeof value !== 'string') return null;
    const name = value.replace(/\s+/g, ' ').trim();
    if (name === '') return '';
    if (name.length > 64 || !/^[\p{L}\p{N} ._-]+$/u.test(name)) return null;
    return name;
  }

  /**
   * Merge stored settings over defaults. Unknown keys are ignored; invalid
   * values fall back to the default; numbers are clamped to the UI range.
   * Never throws, whatever the input.
   */
  function sanitizeSettings(raw, defaults) {
    const out = {};
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    for (const [key, rule] of Object.entries(SETTINGS_SCHEMA)) {
      if (!(key in defaults)) continue;
      const has = Object.prototype.hasOwnProperty.call(source, key);
      // v1.12: a value equal to the default is kept exactly (the default
      // Outline and shadow, 78%, is not on the slider's 5% steps).
      if (has && Object.is(source[key], defaults[key])) { out[key] = defaults[key]; continue; }
      const checked = has ? validateSetting(rule, source[key]) : { ok: false };
      out[key] = checked.ok ? checked.value : defaults[key];
    }
    return out;
  }

  /**
   * v1.2 one-time migration of settings saved by v1.1. v1.1 saved every
   * setting, including the monospace default font, so a stored 'default' font
   * from v1.1 cannot be told apart from a deliberate choice. Settings with no
   * captionStyle key come from v1.1: their monospace font moves to the new
   * default (Montserrat) and the new Bold outline style applies. Every other
   * saved choice is kept. Returns a new object; never throws.
   */
  function migrateSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    let out = raw;
    const has = (key) => Object.prototype.hasOwnProperty.call(out, key);
    if (!has('captionStyle')) {
      out = { ...out, captionStyle: 'pop' };
      if (out.fontFamily === 'default') out.fontFamily = 'montserrat';
    }
    // v1.4 (settings without blockLearn come from v1.3 or older): timing
    // becomes one choice with Automatic as the default. Everyone moves to
    // Automatic once, unless they had switched v1.3's automatic timing off.
    // A pace adaptation of 0% becomes "Learn the speaker's pace" off.
    if (!has('blockLearn')) {
      out = { ...out };
      if (out.autoTiming !== false) out.timingMode = 'auto';
      out.blockLearn = out.blockAdaptation !== 0;
      if (out.blockAdaptation === 0) out.blockAdaptation = 20;
      delete out.autoTiming;
    }
    // v1.7 (settings without wordHoldMs come from v1.6 or older): the owner
    // moved both display delays from 150 ms to 50 ms. A delay left at the old
    // default moves to the new one; a delay chosen by hand is kept.
    if (!has('wordHoldMs') && (out.captionBufferMs === 150 || out.blockDelayMs === 150)) {
      out = { ...out };
      if (out.captionBufferMs === 150) out.captionBufferMs = 50;
      if (out.blockDelayMs === 150) out.blockDelayMs = 50;
    }
    // v1.8 (settings without readAheadMs come from v1.7 or older): the owner
    // removed the 50 ms display delay. A delay left at the v1.7 default moves
    // to 0; a delay chosen by hand is kept.
    if (!has('readAheadMs') && (out.captionBufferMs === 50 || out.blockDelayMs === 50)) {
      out = { ...out };
      if (out.captionBufferMs === 50) out.captionBufferMs = 0;
      if (out.blockDelayMs === 50) out.blockDelayMs = 0;
    }
    // v1.10 (settings with wordSize but no wordSizePct come from v1.9 or
    // older): the owner chose a fresh start. The old pixel size is dropped,
    // so everyone starts at the default % of the video box.
    if (isPreTextSizeSettings(out)) {
      out = { ...out };
      delete out.wordSize;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // v1.10 text size relative to the video box
  // ---------------------------------------------------------------------------

  /** With no video box yet, sizes are worked out for a player this tall. */
  const WORD_SIZE_REFERENCE_HEIGHT = 720;
  /** Never smaller than this, so tiny embeds and mini players stay readable. */
  const WORD_SIZE_MIN_PX = 14;
  /** Never larger than this, so very large screens do not fill with one word. */
  const WORD_SIZE_MAX_PX = 220;

  /** Settings saved by v1.9 or older (a pixel wordSize, no wordSizePct). */
  function isPreTextSizeSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const has = (key) => Object.prototype.hasOwnProperty.call(raw, key);
    return has('wordSize') && !has('wordSizePct');
  }

  /**
   * The video box's size basis: its height, or its width when the box is
   * taller than wide (Shorts), so a portrait video does not get landscape-sized
   * words. Falls back to the reference height when the box has no size yet.
   */
  function videoSizeBasis(width, height) {
    const w = Number(width);
    const h = Number(height);
    const okW = Number.isFinite(w) && w > 0;
    const okH = Number.isFinite(h) && h > 0;
    if (okW && okH) return Math.min(w, h);
    if (okH) return h;
    return WORD_SIZE_REFERENCE_HEIGHT;
  }

  /** Pixel size for a percentage of the video box, with a readable floor and a ceiling. */
  function wordSizePxFor(pct, width, height) {
    const p = Number.isFinite(Number(pct)) ? Number(pct) : 6;
    const px = (p / 100) * videoSizeBasis(width, height);
    return Math.round(Math.min(WORD_SIZE_MAX_PX, Math.max(WORD_SIZE_MIN_PX, px)) * 10) / 10;
  }

  /** The size label: "6% · ≈ 43 px now". */
  function formatWordSize(pct, px) {
    const p = Number(pct);
    const label = Number.isInteger(p) ? String(p) : p.toFixed(1);
    return Number.isFinite(Number(px)) ? `${label}% · ≈ ${Math.round(px)} px` : `${label}%`;
  }

  /**
   * Keep a box (the reader) inside the video box, which is itself kept inside
   * the overlay layer (the tab or the fullscreen element). Returns the clamped
   * left/top in overlay coordinates. When the reader is bigger than the video
   * it is centred on the video on that axis.
   */
  function clampBoxToVideo(left, top, boxWidth, boxHeight, video, layer) {
    const lw = Math.max(0, Number(layer?.width) || 0);
    const lh = Math.max(0, Number(layer?.height) || 0);
    let minX = 0; let maxX = lw; let minY = 0; let maxY = lh;
    if (video && video.width > 0 && video.height > 0) {
      minX = Math.max(0, video.left); maxX = Math.min(lw, video.left + video.width);
      minY = Math.max(0, video.top); maxY = Math.min(lh, video.top + video.height);
      if (maxX <= minX) { minX = 0; maxX = lw; }
      if (maxY <= minY) { minY = 0; maxY = lh; }
    }
    const fit = (value, lo, hi, size) => {
      if (hi - lo <= size) return lo + (hi - lo - size) / 2;
      return Math.max(lo, Math.min(hi - size, value));
    };
    return { left: fit(left, minX, maxX, boxWidth), top: fit(top, minY, maxY, boxHeight) };
  }

  // ---------------------------------------------------------------------------
  // v1.11 reader box width
  // ---------------------------------------------------------------------------

  /** A custom box is between these shares of the video's width. */
  const BOX_WIDTH_MIN_PCT = 10;
  const BOX_WIDTH_MAX_PCT = 100;
  /** Never narrower than this (or the video, if the video is narrower). */
  const BOX_MIN_PX = 80;
  /**
   * "Fit the words": the reading column is at least this many times the text
   * size wide (room for a word of about ten letters with its focus letter
   * centred). Longer words widen the box instead of shrinking.
   */
  const BOX_FIT_BASE_EM = 8;
  /** Extra room around the word, in em (the caption box padding and outline). */
  const BOX_FIT_PAD_EM = 0.8;

  /**
   * The reader box's width in px for the current video and text.
   *   boxSize       'auto' (fit the words) or 'custom'
   *   boxWidthPct   the custom width, % of the video's width
   *   videoWidth    the video box's width in px
   *   maxFraction   the widest "Fit the words" box, as a share of the video (0.96)
   *   wordPx        the text size in px
   *   wordEm        the current word's natural width in em (0 for none)
   *   sideRatio     reader width per centre-column width (1 with side words off)
   *   extraPx       fixed extra width (column gaps and the panel's padding)
   *   karaoke       true when a karaoke style is showing (full width when fitting)
   * Returns null when the video has no width yet.
   */
  function readerBoxWidth(o) {
    const opts = o || {};
    const vw = Number(opts.videoWidth);
    if (!Number.isFinite(vw) || vw <= 0) return null;
    const floor = Math.min(BOX_MIN_PX, vw);
    if (opts.boxSize === 'custom') {
      const pct = Number.isFinite(Number(opts.boxWidthPct)) ? Number(opts.boxWidthPct) : 50;
      const clampedPct = Math.min(BOX_WIDTH_MAX_PCT, Math.max(BOX_WIDTH_MIN_PCT, pct));
      return Math.round(Math.max(floor, Math.min(vw, (clampedPct / 100) * vw)) * 10) / 10;
    }
    const fraction = Number(opts.maxFraction) > 0 && Number(opts.maxFraction) <= 1 ? Number(opts.maxFraction) : 0.96;
    const maxW = Math.max(floor, vw * fraction);
    // Karaoke shows whole lyric lines (split to fit the width), so "Fit the
    // words" keeps the full width there, as in v1.10. A custom width still applies.
    if (opts.karaoke) return Math.round(maxW * 10) / 10;
    const px = Number(opts.wordPx) > 0 ? Number(opts.wordPx) : 42;
    const em = Number(opts.wordEm) > 0 ? Number(opts.wordEm) + BOX_FIT_PAD_EM : 0;
    const column = Math.max(BOX_FIT_BASE_EM, em) * px;
    const ratio = Number(opts.sideRatio) >= 1 ? Number(opts.sideRatio) : 1;
    const extra = Number(opts.extraPx) > 0 ? Number(opts.extraPx) : 0;
    return Math.round(Math.max(floor, Math.min(maxW, column * ratio + extra)) * 10) / 10;
  }

  /** A box width in px as a custom width (% of the video's width, 10-100, 0.1 steps). */
  function boxWidthPctFor(px, videoWidth) {
    const vw = Number(videoWidth);
    const w = Number(px);
    if (!Number.isFinite(vw) || vw <= 0 || !Number.isFinite(w)) return 50;
    const pct = Math.min(BOX_WIDTH_MAX_PCT, Math.max(BOX_WIDTH_MIN_PCT, (w / vw) * 100));
    return Math.round(pct * 10) / 10;
  }

  /**
   * Resize the box by dragging one side edge. The opposite edge stays put; the
   * dragged edge stops at the video's edge and the box never gets narrower
   * than minWidth. edge is 'e' (right) or 'w' (left); left/width/dx are px in
   * the same coordinates as video.left. Returns { left, width }.
   */
  function resizeBoxEdge(edge, startLeft, startWidth, dx, video, minWidth) {
    const left0 = Number(startLeft) || 0;
    const width0 = Math.max(0, Number(startWidth) || 0);
    const d = Number(dx) || 0;
    const vLeft = Number(video?.left) || 0;
    const vWidth = Math.max(0, Number(video?.width) || 0);
    const min = Math.min(Math.max(1, Number(minWidth) || BOX_MIN_PX), vWidth || Infinity);
    if (edge === 'w') {
      const right = left0 + width0;
      const room = vWidth ? right - vLeft : Infinity;
      const width = Math.max(min, Math.min(room, width0 - d));
      return { left: right - width, width };
    }
    const room = vWidth ? vLeft + vWidth - left0 : Infinity;
    const width = Math.max(min, Math.min(room, width0 + d));
    return { left: left0, width };
  }

  /** Validate a stored reader position ({ x, y } proportional to the player). */
  function sanitizePosition(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const x = Number(raw.x);
    const y = Number(raw.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < -1 || x > 2 || y < -1 || y > 2) return null;
    return { x, y };
  }

  /**
   * v1.2 default reader position: the reading line's centre as a fraction of
   * the player height. Lower third, but always at least 80 px (or 20%) above
   * the player's bottom edge so YouTube's control bar never covers it.
   */
  function lowerThirdAnchorY(playerHeight) {
    const h = Number(playerHeight);
    if (!Number.isFinite(h) || h <= 0) return 0.8;
    const fromBottom = Math.max(80, h * 0.2);
    return Math.max(0.5, Math.min(0.8, (h - fromBottom) / h));
  }

  /** Keep an automatic (caption-derived) anchor in the lower half, clear of the controls. */
  function clampAutoAnchorY(y, playerHeight) {
    if (!Number.isFinite(y)) return lowerThirdAnchorY(playerHeight);
    const h = Number(playerHeight);
    const base = lowerThirdAnchorY(h);
    const controlsLimit = Number.isFinite(h) && h > 0 ? (h - 64) / h : 0.86;
    const maxY = Math.max(base, Math.min(0.86, controlsLimit));
    return Math.max(0.5, Math.min(maxY, y));
  }

  /**
   * v1.3: Shorts. The bottom quarter of a Short carries YouTube's title,
   * channel and description overlay, so the reading line sits at 72% of the
   * player height (bottom centre, just above that overlay). Watch pages use
   * lowerThirdAnchorY.
   */
  function defaultAnchorY(playerHeight, kind) {
    const base = lowerThirdAnchorY(playerHeight);
    return kind === 'shorts' ? Math.min(base, 0.72) : base;
  }

  /** Caption-derived anchors on Shorts stay between the middle and the overlay. */
  function clampAutoAnchorYFor(y, playerHeight, kind) {
    const clamped = clampAutoAnchorY(y, playerHeight);
    return kind === 'shorts' ? Math.min(clamped, 0.74) : clamped;
  }

  /**
   * v1.3: decide whether a video's captions arrive word by word (YouTube's
   * auto-captions, which append 1-2 words at a time) or as phrase blocks
   * (uploaded captions and live chunks, 4+ new words at once).
   *
   * Hysteresis, so it cannot flip-flop:
   *  - the first caption update after a start or seek is ignored (it is the
   *    already-visible caption, not a delivery);
   *  - 'block' needs two block-sized updates in a row with no word-sized
   *    update in the window (v1.4: phrase captions switch about one caption
   *    sooner), or at least 3 block-sized updates among the last 6 that
   *    outnumber the word-sized ones;
   *  - 'word' needs at least 5 word-sized updates among the last 6;
   *  - once decided, the decision holds until reset() (a new video).
   * Updates of exactly 3 new words count for neither.
   */
  function createDeliveryDetector(options = {}) {
    const windowSize = options.windowSize || 6;
    const blockWords = options.blockWords || 4;
    const wordWords = options.wordWords || 2;
    let samples = [];
    let skipNext = true;
    let decision = null;
    return {
      reset() { samples = []; skipNext = true; decision = null; },
      skipNextSample() { skipNext = true; },
      observe(addedCount) {
        if (decision) return decision;
        const n = Number(addedCount) || 0;
        if (n <= 0) return null;
        if (skipNext) { skipNext = false; return null; }
        samples.push(n >= blockWords ? 'block' : n <= wordWords ? 'word' : 'neutral');
        if (samples.length > windowSize) samples.shift();
        const blocks = samples.filter((x) => x === 'block').length;
        const words = samples.filter((x) => x === 'word').length;
        const lastTwoBlock = samples.length >= 2 && samples[samples.length - 1] === 'block' && samples[samples.length - 2] === 'block';
        if ((lastTwoBlock && words === 0) || (blocks >= 3 && blocks > words)) decision = 'block';
        else if (words >= 5) decision = 'word';
        return decision;
      },
      get decision() { return decision; },
      get samples() { return samples.slice(); }
    };
  }


  // ---------------------------------------------------------------------------
  // v1.6 karaoke mode (a hidden extra). Pure line and timing logic; content.js
  // draws it. Word times come from whichever timing mode is running, so they
  // are estimates exactly like the reader's (captions carry no sung timing).
  // ---------------------------------------------------------------------------

  const MUSIC_NOTE = /[♪♫\u{1F3B5}\u{1F3B6}]/u;
  const MUSIC_NOTES = /[♪♫\u{1F3B5}\u{1F3B6}]/gu;
  const NOTE_BEFORE = /^[^\p{L}\p{N}]*[♪♫\u{1F3B5}\u{1F3B6}]/u;
  const NOTE_AFTER = /[♪♫\u{1F3B5}\u{1F3B6}][^\p{L}\p{N}]*$/u;
  const SENTENCE_END = /[.!?…。！？][”’"')\]」』]*$/;

  /** True when caption text carries music notes (♪ ♫), as song lyrics usually do. */
  function hasMusicNotes(text) {
    return MUSIC_NOTE.test(String(text || ''));
  }

  // v1.7: sound cues that mean music ("[Music]", "(music)", "[upbeat music]",
  // "[Música]" ...) are never shown as text. They become one MUSIC_CUE token,
  // which the reader draws as three notes and karaoke as an instrumental break.
  const MUSIC_CUE = '\u266A\u266A\u266A';
  const MUSIC_CUE_PATTERN = /[[(（【［]\s*[^\][()（）【】［］]*?(?:music|músic|musik|musiq|musica|музык|音楽|音乐|음악)[^\][()（）【】［］]*[\])）】］]/giu;

  /** Replace bracketed music cues in caption text with MUSIC_CUE. */
  function replaceMusicCues(text) {
    return String(text || '').replace(MUSIC_CUE_PATTERN, ` ${MUSIC_CUE} `).replace(/\s+/g, ' ').trim();
  }

  /** A token made only of music notes (a cue, or a lyric's ♪ marks). */
  function isMusicToken(token) {
    const t = String(token || '');
    return t.length > 0 && !LETTER_OR_NUMBER.test(t) && MUSIC_NOTE.test(t) && /^[\s\u266A\u266B\u{1F3B5}\u{1F3B6}]+$/u.test(t);
  }

  /** Lit syllable dots for a word part-way through: at least one, all when done. */
  function karaokeSyllableDots(word, progress) {
    const total = countSyllables(word);
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    const lit = p >= 1 ? total : Math.min(total, Math.floor(p * total) + 1);
    return { total, lit };
  }

  /**
   * Bouncing ball: lands on a word as it starts and arcs to the next one.
   * hop 0..1 is the share of the way between the two word starts.
   */
  function karaokeBallPosition(fromX, toX, hop, height) {
    const h = Math.max(0, Math.min(1, Number(hop) || 0));
    const a = Number(fromX) || 0;
    const b = Number.isFinite(Number(toX)) ? Number(toX) : a;
    return { x: a + (b - a) * h, y: -(Number(height) || 0) * 4 * h * (1 - h) };
  }

  /**
   * Karaoke track: caption words grouped into short lines, each word with a
   * planned video time. Lines are decided once, as words arrive, so a line
   * never re-flows while it is on screen. A new line starts:
   *  - after a sentence end, or a music note (♪) or a sound cue like [Music];
   *  - when the line would pass maxChars;
   *  - after a pause longer than gapSeconds;
   *  - at a new caption phrase (3+ words) once the line has 2+ words, so
   *    uploaded lyric captions keep their own line breaks.
   * Music notes and [bracketed cues] are never shown as words.
   */
  function createKaraokeTrack(options = {}) {
    const maxEntries = options.maxEntries || 240;
    const gapSeconds = options.gapSeconds || 1.6;
    let entries = [];
    const byKey = new Map();
    let lineId = 0;
    let lineChars = 0;
    let lineWords = 0;
    let breakNext = true;
    let inCue = false;
    let lastBlock = null;

    function startLine() {
      lineId += 1;
      lineChars = 0;
      lineWords = 0;
      breakNext = false;
    }

    function clear() {
      entries = [];
      byKey.clear();
      lineChars = 0;
      lineWords = 0;
      breakNext = true;
      inCue = false;
      lastBlock = null;
    }

    /**
     * Append words in spoken order. items: [{ key, word, time, dur? }]; a
     * key already in the track is ignored (use syncTimes to re-time it).
     * block: one id per caption update. maxChars: the line budget.
     */
    function add(items, { block = null, maxChars = 36 } = {}) {
      const fresh = (Array.isArray(items) ? items : [])
        .filter((item) => item && item.key !== undefined && item.key !== null && !byKey.has(item.key));
      if (!fresh.length) return 0;
      const shownWords = fresh.filter((item) => LETTER_OR_NUMBER.test(String(item.word || '').replace(MUSIC_NOTES, ''))).length;
      const newBlock = block !== null && block !== lastBlock;
      let added = 0;
      for (const item of fresh) {
        const raw = String(item.word || '').trim();
        // v1.7: a music cue is an instrumental break of its own (one per run).
        if (raw === MUSIC_CUE && !inCue) {
          const last = entries[entries.length - 1];
          if (!last || !last.rest) {
            startLine();
            const entry = { key: item.key, word: '\u266A \u266A \u266A', time: Number(item.time), dur: null, line: lineId, rest: true };
            entries.push(entry);
            byKey.set(item.key, entry);
            lineWords = 1;
            added += 1;
          }
          breakNext = true;
          continue;
        }
        if (inCue) {
          if (/\]$/.test(raw)) inCue = false;
          breakNext = true;
          continue;
        }
        if (/^\[/.test(raw)) {
          inCue = !/\]$/.test(raw);
          breakNext = true;
          continue;
        }
        const word = raw.replace(MUSIC_NOTES, '').trim();
        if (!word || !LETTER_OR_NUMBER.test(word)) {
          breakNext = true;
          continue;
        }
        const time = Number(item.time);
        const prev = entries[entries.length - 1];
        let newLine = breakNext || NOTE_BEFORE.test(raw) || !prev || lineWords === 0;
        if (!newLine) {
          const length = graphemes(word).length;
          if (SENTENCE_END.test(prev.word)) newLine = true;
          else if (lineChars + 1 + length > maxChars) newLine = true;
          else if (Number.isFinite(time) && Number.isFinite(prev.time) && time - prev.time > gapSeconds) newLine = true;
          else if (newBlock && added === 0 && shownWords >= 3 && lineWords >= 2) newLine = true;
        }
        if (newLine) startLine();
        const entry = { key: item.key, word, time, dur: Number(item.dur) > 0 ? Number(item.dur) : null, line: lineId };
        entries.push(entry);
        byKey.set(item.key, entry);
        lineChars += (lineWords ? 1 : 0) + graphemes(word).length;
        lineWords += 1;
        added += 1;
        if (NOTE_AFTER.test(raw)) breakNext = true;
      }
      if (block !== null) lastBlock = block;
      if (entries.length > maxEntries) {
        // Drop whole old lines (a line never loses its start), down to maxEntries.
        const cut = entries.length - maxEntries;
        const splitLine = entries[cut - 1].line === entries[cut].line;
        const cutLine = Math.min(lineId, entries[cut].line + (splitLine ? 1 : 0));
        const keep = entries.filter((entry) => entry.line >= cutLine);
        for (const entry of entries) if (entry.line < cutLine) byKey.delete(entry.key);
        entries = keep;
      }
      return added;
    }

    /** Re-time words already in the track (block catch-up, pace changes). */
    function syncTimes(items) {
      for (const item of Array.isArray(items) ? items : []) {
        const entry = byKey.get(item?.key);
        const time = Number(item?.time);
        if (entry && Number.isFinite(time)) entry.time = time;
      }
    }

    /** Index of the newest word whose time has come (times are in order). */
    function activeIndex(videoTime) {
      const now = Number(videoTime);
      if (!Number.isFinite(now)) return -1;
      let latest = -1;
      for (let i = 0; i < entries.length; i += 1) {
        if (entries[i].time <= now) latest = i;
        else break;
      }
      return latest;
    }

    /**
     * What to draw at videoTime. unitsPerSecond is the speaking pace in
     * syllable units: a word's fill lasts its syllables at that pace, or
     * until the next word starts if that is sooner. Returns the line on
     * screen, the sung word's place in it (-1 before the line starts), its
     * fill (0..1) and the ball's hop towards the next word (0..1).
     */
    function frame(videoTime, unitsPerSecond) {
      const ups = Number(unitsPerSecond) > 0 ? Number(unitsPerSecond) : wpmToUnitsPerSecond(180);
      const now = Number(videoTime);
      const active = activeIndex(now);
      if (active < 0) {
        return { activeIndex: -1, line: entries.length ? entries[0].line : 0, wordIndex: -1, progress: 0, hop: 0, gap: 0 };
      }
      const entry = entries[active];
      const next = entries[active + 1] || null;
      const nextGap = next && Number.isFinite(next.time) ? Math.max(0, next.time - entry.time) : Infinity;
      const sung = Math.max(0.15, countSyllables(entry.word) / ups);
      const dur = Math.max(0.06, entry.dur || Math.min(nextGap, sung * 1.25));
      const progress = Math.max(0, Math.min(1, (now - entry.time) / dur));
      let wordIndex = 0;
      for (let i = active - 1; i >= 0 && entries[i].line === entry.line; i -= 1) wordIndex += 1;
      // The line is finished and the next one is known: show it, unsung.
      // An instrumental break stays until the next words start.
      if (progress >= 1 && next && next.line !== entry.line && !entry.rest) {
        return { activeIndex: active, line: next.line, wordIndex: -1, progress: 0, hop: 0, gap: nextGap };
      }
      const hop = next && next.line === entry.line && nextGap > 0
        ? Math.max(0, Math.min(1, (now - entry.time) / nextGap)) : 0;
      return { activeIndex: active, line: entry.line, wordIndex, progress, hop, gap: nextGap, rest: Boolean(entry.rest) };
    }

    /** Words of one line, in order (copies). */
    function line(id) {
      return entries.filter((entry) => entry.line === id).map((entry) => ({ key: entry.key, word: entry.word, time: entry.time, rest: Boolean(entry.rest) }));
    }

    return {
      add,
      syncTimes,
      clear,
      frame,
      line,
      activeIndex,
      entry: (i) => (entries[i] ? { ...entries[i] } : null),
      get size() { return entries.length; },
      get lastLine() { return lineId; },
      get firstLine() { return entries.length ? entries[0].line : 0; }
    };
  }


  // ---------------------------------------------------------------------------
  // v1.9 conversation mode: speaker changes
  // ---------------------------------------------------------------------------

  /**
   * Captions mark a new person speaking with ">>" (">>>" for a new topic).
   * YouTube never says who is speaking, so Fovea only alternates between two
   * speakers at each mark. Returns { change, rest }: rest is what is left of
   * the token once the mark is removed (">>Bob:" -> "Bob:").
   */
  function speakerMark(token) {
    const match = /^(?:>{2,3}|&gt;&gt;(?:&gt;)?)(.*)$/su.exec(String(token || ''));
    if (!match) return { change: false, rest: String(token || '') };
    return { change: true, rest: match[1] };
  }

  /**
   * v1.12: a speaker's name label at the start of their line, as uploaded
   * subtitles and some live captioners write it: "JOHN:", "MARIA:" (capitals
   * and a colon), or "John:" straight after a ">>" mark. Returns the name as
   * written without the colon, or '' when the token is not a name label.
   */
  const NAME_LABEL_CAPS = /^[\p{Lu}][\p{Lu}\p{M}'’.\-]*[\p{Lu}\p{M}]:$/u;
  const NAME_LABEL_MIXED = /^[\p{Lu}][\p{Ll}\p{M}'’.\-]+:$/u;
  function speakerNameLabel(token, afterMark = false, lineStart = afterMark) {
    const value = String(token || '');
    if ((lineStart || afterMark) && NAME_LABEL_CAPS.test(value)) return value.slice(0, -1);
    if (afterMark && NAME_LABEL_MIXED.test(value)) return value.slice(0, -1);
    return '';
  }

  /** "JOHN" or "john" -> "John"; "MARY-ANN" -> "Mary-Ann". */
  function displaySpeakerName(name) {
    return String(name || '').toLocaleLowerCase().replace(/(^|[\s'’.\-])(\p{L})/gu, (_, sep, ch) => sep + ch.toLocaleUpperCase());
  }

  /**
   * Speakers at each mark. assign(tokens) removes the ">>" marks and returns
   * { words, speakers } with one speaker number per word. Two marks with no
   * words between them count once, so a mark seen twice (a caption rolling or
   * being revised) does not swap the colours back.
   *
   * v1.9 alternated between two speakers. v1.12: with count 3 or 4 an
   * unnamed mark moves on to the next colour in turn (1, 2, 3, 1...), and a
   * name label ("JOHN:") gives that person the same colour every time they
   * speak. Name labels stay in the words; they are not removed. With the
   * default count of 2 and no name labels this is exactly the v1.9 tracker.
   */
  function createSpeakerTracker(options = {}) {
    let count = Math.max(2, Math.min(4, Math.round(Number(options.count) || 2)));
    let speaker = 1;
    let wordsSinceChange = 0;
    let changes = 0;
    let names = new Map();          // name key -> speaker number
    let slotNames = new Map();      // speaker number -> display name (latest)
    function moveTo(next, counted) {
      if (next !== speaker) {
        speaker = next;
        if (counted) changes += 1;
      }
    }
    function assign(tokens) {
      const words = [];
      const speakers = [];
      const speakerNames = [];
      let markPending = false;
      let lineStart = true;
      (Array.isArray(tokens) ? tokens : []).forEach((token) => {
        const mark = speakerMark(token);
        if (mark.change) {
          if (wordsSinceChange > 0) {
            speaker = (speaker % count) + 1;
            changes += 1;
          }
          wordsSinceChange = 0;
          markPending = true;
        }
        if (!mark.rest) return;
        // Name labels count only where a line starts: after a mark, at the
        // start of the text, or after the end of a sentence.
        const name = speakerNameLabel(mark.rest, mark.change || markPending, lineStart);
        lineStart = SENTENCE_END.test(mark.rest);
        if (name) {
          const key = name.toLocaleLowerCase();
          let slot = names.get(key);
          if (!slot) {
            slot = (names.size % count) + 1;
            names.set(key, slot);
          }
          slotNames.set(slot, displaySpeakerName(name));
          // A mark just moved on a colour: the name decides which one.
          moveTo(slot, !markPending && wordsSinceChange > 0);
          wordsSinceChange = 0;
        }
        markPending = false;
        words.push(mark.rest);
        speakers.push(speaker);
        speakerNames.push(slotNames.get(speaker) || '');
        wordsSinceChange += 1;
      });
      // names (v1.12) is not enumerable, so { words, speakers } compares as in v1.9.
      return Object.defineProperty({ words, speakers }, 'names', { value: speakerNames, enumerable: false });
    }
    return {
      assign,
      reset() { speaker = 1; wordsSinceChange = 0; changes = 0; names = new Map(); slotNames = new Map(); },
      get speaker() { return speaker; },
      /** Speaker changes counted since the last reset. */
      get changes() { return changes; },
      /** v1.12: how many speaker colours are in use (2 to 4). */
      get count() { return count; },
      set count(value) { count = Math.max(2, Math.min(4, Math.round(Number(value) || 2))); if (speaker > count) speaker = 1; },
      /** v1.12: the latest name seen for a speaker number, or ''. */
      nameOf(slot) { return slotNames.get(slot) || ''; }
    };
  }

  /**
   * v1.9: a caption line that looks like sung lyrics: a music note (♪ ♫) and
   * real words beside it. "[Music]" on its own is not lyrics.
   */
  function isLyricLine(text) {
    const value = String(text || '').replace(/\[[^\]]*\]/g, ' ');
    return /[\u266A\u266B\u{1F3B5}\u{1F3B6}]/u.test(value) && /\p{L}{2,}/u.test(value.replace(/[\u266A\u266B\u{1F3B5}\u{1F3B6}]/gu, ' '));
  }

  /**
   * Attach a lone ">>" to the word after it (">> fine" -> ">>fine"), so the
   * caption diff matches it like the word itself ("fine") and a caption that
   * rolls forward is not mistaken for new text.
   */
  function glueSpeakerMarks(tokens) {
    const out = [];
    let pending = '';
    (Array.isArray(tokens) ? tokens : []).forEach((token) => {
      const mark = speakerMark(token);
      if (mark.change && !mark.rest) { pending = '>>'; return; }
      out.push(pending ? `>>${mark.change ? mark.rest : token}` : token);
      pending = '';
    });
    if (pending) out.push(pending);
    return out;
  }

  /**
   * Uploaded subtitles often mark dialogue with a dash at the start of a line
   * ("- Hi.\n- Hello."). Turn those dashes into ">>" marks. Only for text
   * with real line breaks (the whole caption track), where the dash is known
   * to start a line.
   */
  function dialogueDashesToMarks(text) {
    return String(text || '').replace(/(^|\n)[ \t]*[-‐–—](?=[ \t]*[\p{L}\p{N}"'‘“(\[])/gu, '$1>> ');
  }

  /**
   * v1.8: parse the caption track YouTube's player downloads (json3) into
   * timed words, so karaoke and the reader can see lyrics before they are
   * sung. Auto-generated tracks time each word (segs[].tOffsetMs); uploaded
   * tracks time each caption line only, so a line's words are spread over it
   * by their syllables, at no slower than secondsPerUnit. Returns
   * { words: [{ word, time, dur, block }], wordTimed, blocks } with times in
   * seconds, in order. Never throws; an unusable input gives no words.
   */
  function parseCaptionTrack(json, options = {}) {
    const secondsPerUnit = Number(options.secondsPerUnit) > 0 ? Number(options.secondsPerUnit) : 0.7;
    const events = json && Array.isArray(json.events) ? json.events : [];
    const words = [];
    let timedEvents = 0;
    let textEvents = 0;
    let block = 0;
    let lyricLines = 0;
    const toSeconds = (ms) => (Number.isFinite(Number(ms)) ? Number(ms) / 1000 : null);
    const speakers = createSpeakerTracker({ count: options.speakerCount });
    const cleanText = (value) => replaceSoundCues(replaceMusicCues(value));
    const spread = (rawTokens, start, span, blockId) => {
      // v1.9: remove ">>" marks; each word records its speaker (1 or 2).
      const tagged = speakers.assign(rawTokens);
      const tokens = tagged.words;
      if (!tokens.length) return;
      const weights = speechWeights(tokens).map((w) => Math.max(0.3, w));
      const total = weights.reduce((a, b) => a + b, 0);
      const length = Math.max(0.05, Math.min(span > 0 ? span : total * 0.3, total * secondsPerUnit));
      let at = start;
      tokens.forEach((word, i) => {
        const dur = (length * weights[i]) / total;
        words.push({ word, time: Math.round(at * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, block: blockId, speaker: tagged.speakers[i], name: tagged.names[i] });
        at += dur;
      });
    };
    for (const event of events) {
      if (!event || !Array.isArray(event.segs)) continue;
      const start = toSeconds(event.tStartMs);
      if (start === null || start < 0) continue;
      const end = start + Math.max(0, toSeconds(event.dDurationMs) || 0);
      const segs = event.segs.map((seg) => ({ text: String(seg && seg.utf8 !== undefined ? seg.utf8 : ''), offset: seg ? toSeconds(seg.tOffsetMs) : null }));
      const text = segs.map((seg) => seg.text).join('');
      if (!text.trim()) continue;
      textEvents += 1;
      block += 1;
      if (isLyricLine(text)) lyricLines += 1;
      const timed = segs.length > 1 && segs.some((seg) => seg.offset !== null && seg.offset > 0);
      if (!timed) {
        spread(tokenize(cleanText(dialogueDashesToMarks(text))), start, end - start, block);
        continue;
      }
      timedEvents += 1;
      const live = segs.filter((seg) => seg.text.trim());
      live.forEach((seg, i) => {
        const at = start + (seg.offset || 0);
        const nextAt = i + 1 < live.length ? start + (live[i + 1].offset || 0) : Math.max(at, end);
        const tokens = tokenize(cleanText(seg.text));
        const single = tokens.length === 1 ? speakers.assign(tokens) : null;
        if (single) {
          if (single.words.length) words.push({ word: single.words[0], time: Math.round(at * 1000) / 1000, dur: null, block, speaker: single.speakers[0], name: single.names[0] });
        } else spread(tokens, at, nextAt - at, block);
      });
    }
    // Overlapping captions: keep spoken order and never let time run backwards.
    words.sort((a, b) => a.time - b.time);
    return { words, wordTimed: textEvents > 0 && timedEvents / textEvents >= 0.3, blocks: textEvents, speakerChanges: speakers.changes, lyricLines };
  }

  /** v1.8: index of the newest word at or before t in a time-sorted list (-1 if none). */
  function timedIndexAt(list, t) {
    const now = Number(t);
    if (!Array.isArray(list) || !list.length || !Number.isFinite(now)) return -1;
    let lo = 0;
    let hi = list.length - 1;
    if (list[0].time > now) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid].time <= now) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  // ---------------------------------------------------------------------------
  // v1.12 expressive captions: sound cues as icons, shouted words bigger
  // ---------------------------------------------------------------------------

  // Bracketed sound cues ("[Applause]", "(laughs)", "[door creaks]") that get
  // an icon. Music cues are handled first by replaceMusicCues. Each entry is
  // [pattern tested against the cue's words, icon]. Icons are single code
  // points, so they render the same everywhere.
  const SOUND_CUES = [
    [/applau|clapp|aplaus|beifall/iu, '\u{1F44F}'],                  // 👏
    [/laugh|chuckl|giggl|risa|rire|lach|rindo/iu, '\u{1F604}'],      // 😄
    [/cheer|whoop|ovation|vítore/iu, '\u{1F64C}'],                   // 🙌
    [/gasp/iu, '\u{1F62E}'],                                         // 😮
    [/sigh|exhal/iu, '\u{1F60C}'],                                   // 😌
    [/\bcr(y|ies|ying)\b|sob|weep|llora|pleur/iu, '\u{1F622}'],      // 😢
    [/scream|shriek|yell|shout/iu, '\u{1F631}'],                     // 😱
    [/whisper|susurr|chuchot/iu, '\u{1F92B}'],                       // 🤫
    [/sing|chant|\bhum(s|ming)?\b|canta/iu, '\u{1F3A4}'],            // 🎤
    [/bell|chime|\bding/iu, '\u{1F514}'],                            // 🔔
    [/phone|ringtone|ringing/iu, '\u{1F4DE}'],                       // 📞
    [/knock|door/iu, '\u{1F6AA}'],                                   // 🚪
    [/footstep/iu, '\u{1F463}'],                                     // 👣
    [/bark|\bdog|woof|growl/iu, '\u{1F415}'],                        // 🐕
    [/meow|\bcat\b|purr/iu, '\u{1F408}'],                            // 🐈
    [/bird|chirp|tweet/iu, '\u{1F426}'],                             // 🐦
    [/explo|\bboom\b|\bbang\b|gunshot|gunfire|blast/iu, '\u{1F4A5}'], // 💥
    [/thunder|storm|rain|water|splash|drip/iu, '\u{1F4A7}'],         // 💧
    [/\bwind\b|whoosh|swoosh/iu, '\u{1F4A8}'],                       // 💨
    [/\bfire\b|crackl/iu, '\u{1F525}'],                              // 🔥
    [/engine|\bcar\b|horn|siren|traffic/iu, '\u{1F697}'],            // 🚗
    [/silen|no audio|sin audio/iu, '\u{1F910}'],                     // 🤐
    [/inaudible|indistinct|unintelligible|mumbl|chatter|murmur/iu, '\u{1F4AC}'], // 💬
    [/foreign|speaking [a-z]+|in [a-z]+ language|idioma/iu, '\u{1F310}'], // 🌐
    [/cough|sneez/iu, '\u{1F637}'],                                  // 😷
    [/kiss/iu, '\u{1F48B}'],                                         // 💋
    [/baby|infant/iu, '\u{1F476}'],                                  // 👶
    [/heartbeat|heart beat/iu, '\u{1F493}'],                         // 💓
    [/beep|buzz|alarm/iu, '\u{1F6A8}']                               // 🚨
  ];
  const SOUND_CUE_PATTERN = /[[(（【［]\s*([^\][()（）【】［］]{1,40}?)\s*[\])）】］]/gu;
  const WORD_JOINER = '⁠';
  const SOUND_TOKEN = /^\[(\p{Extended_Pictographic})⁠([^\]]+)\]$/u;

  /**
   * Turn bracketed sound cues into one token each: "[crowd cheering]" ->
   * "[🙌⁠crowd⁠cheering]" (the words joined by an invisible word joiner, so
   * the cue stays one token). Cues of more than four words, and cues no icon
   * fits, are left as they are. Karaoke already skips "[...]" tokens.
   */
  function replaceSoundCues(text) {
    const value = String(text || '');
    if (!/[[(（【［]/u.test(value)) return value;
    return value.replace(SOUND_CUE_PATTERN, (whole, inner) => {
      const words = String(inner).trim().split(/\s+/).filter(Boolean);
      if (!words.length || words.length > 4 || !/\p{L}/u.test(inner)) return whole;
      const match = SOUND_CUES.find(([pattern]) => pattern.test(inner));
      if (!match) return whole;
      return ` [${match[1]}${WORD_JOINER}${words.join(WORD_JOINER)}] `;
    }).replace(/[ \t]+/g, ' ').trim();
  }

  /** { icon, label } for a sound-cue token from replaceSoundCues, else null. */
  function soundCueToken(token) {
    const match = SOUND_TOKEN.exec(String(token || ''));
    if (!match) return null;
    return { icon: match[1], label: match[2].split(WORD_JOINER).join(' ') };
  }

  /** A sound-cue token as plain caption text again: "[crowd cheering]". */
  function plainSoundCue(token) {
    const cue = soundCueToken(token);
    return cue ? `[${cue.label}]` : String(token || '');
  }

  /** True when every cased letter of the word is a capital (2 or more of them). */
  function isAllCaps(token) {
    const letters = String(token || '').match(/\p{L}/gu) || [];
    const cased = letters.filter((ch) => ch.toLocaleLowerCase() !== ch.toLocaleUpperCase());
    return cased.length >= 2 && cased.every((ch) => ch === ch.toLocaleUpperCase());
  }

  /**
   * v1.12: how a word should be emphasised. 'loud' for a word ending in "!"
   * or a shouted word in capitals (3+ letters). capsShare is the share of
   * recent words written in capitals: captions written all in capitals
   * (capsShare 0.5 or more) never count as shouting.
   */
  function wordEmphasis(token, capsShare = 0) {
    const value = String(token || '');
    if (!/\p{L}/u.test(value) || soundCueToken(value)) return null;
    if (/!+[”’"')\]」』]*$/u.test(value)) return 'loud';
    const letters = (value.match(/\p{L}/gu) || []).length;
    if (letters >= 3 && isAllCaps(value) && !(Number(capsShare) >= 0.5)) return 'loud';
    return null;
  }

  // ---------------------------------------------------------------------------
  // v1.12 right-to-left captions
  // ---------------------------------------------------------------------------

  const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;
  const JOINING_LETTER = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Adlam}]/u;
  const RTL_LANGS = new Set(['ar', 'he', 'iw', 'fa', 'ur', 'yi', 'ps', 'sd', 'ug', 'dv', 'ckb', 'syr', 'nqo']);

  /** 'rtl', 'ltr' or '' (no letters) for one word, by its first strong letter. */
  function textDirection(token) {
    for (const ch of String(token || '')) {
      if (RTL_LETTER.test(ch)) return 'rtl';
      if (/\p{L}/u.test(ch)) return 'ltr';
    }
    return '';
  }

  /** True for a language code written right to left ("ar", "he-IL", "fa"). */
  function isRtlLanguage(code) {
    return RTL_LANGS.has(String(code || '').toLowerCase().split(/[-_]/)[0]);
  }

  /**
   * Direction of the caption text, from recent words with hysteresis: it
   * changes only when most of the last words (at least 3 with letters) point
   * the other way, so one English name in Arabic captions does not flip it.
   */
  function createDirectionTracker(size = 8) {
    let recent = [];
    let direction = 'ltr';
    return {
      note(token) {
        const dir = textDirection(token);
        if (!dir) return direction;
        recent.push(dir);
        if (recent.length > size) recent.shift();
        const rtl = recent.filter((d) => d === 'rtl').length;
        const ltr = recent.length - rtl;
        if (direction === 'ltr' && rtl >= 3 && rtl > ltr) direction = 'rtl';
        else if (direction === 'rtl' && ltr >= 3 && ltr > rtl) direction = 'ltr';
        return direction;
      },
      set(dir) { direction = dir === 'rtl' ? 'rtl' : 'ltr'; recent = []; },
      reset() { recent = []; direction = 'ltr'; },
      get direction() { return direction; }
    };
  }

  /**
   * splitForOrp for display. In joined scripts (Arabic and others) the
   * letters on either side of the focus letter are drawn in separate boxes,
   * which would break the joins, so a zero-width joiner is added at each cut
   * between two letters: every piece keeps its joined letter shapes.
   */
  function splitForDisplay(token) {
    const parts = splitForOrp(token);
    if (!parts.orp || !JOINING_LETTER.test(String(token || ''))) return parts;
    const ZWJ = '‍';
    const joinable = (ch) => Boolean(ch) && JOINING_LETTER.test(ch);
    const lastOf = (text) => graphemes(text).slice(-1)[0];
    const firstOf = (text) => graphemes(text)[0];
    const out = { ...parts };
    if (parts.before && joinable(lastOf(parts.before)) && joinable(parts.orp)) {
      out.before = parts.before + ZWJ;
      out.orp = ZWJ + out.orp;
    }
    if (parts.after && joinable(parts.orp) && joinable(firstOf(parts.after))) {
      out.orp = out.orp + ZWJ;
      out.after = ZWJ + parts.after;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // v1.12 caption lines: dual language and transcripts
  // ---------------------------------------------------------------------------

  /**
   * The caption track (json3) as timed lines: [{ start, end, text }] in
   * seconds, in order. ">>" speaker marks become a dash; music cues become
   * notes. Never throws.
   */
  function parseCaptionLines(json) {
    const events = json && Array.isArray(json.events) ? json.events : [];
    const lines = [];
    for (const event of events) {
      if (!event || !Array.isArray(event.segs)) continue;
      const start = Number(event.tStartMs) / 1000;
      if (!Number.isFinite(start) || start < 0) continue;
      const span = Math.max(0, Number(event.dDurationMs) / 1000 || 0);
      const raw = event.segs.map((seg) => String(seg && seg.utf8 !== undefined ? seg.utf8 : '')).join('');
      const text = replaceMusicCues(raw)
        .replace(/(^|\s)(?:>{2,3}|&gt;&gt;(?:&gt;)?)\s*/g, '$1– ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || !/[\p{L}\p{N}♪]/u.test(text)) continue;
      lines.push({ start: Math.round(start * 1000) / 1000, end: Math.round((start + span) * 1000) / 1000, text });
    }
    lines.sort((a, b) => a.start - b.start);
    return lines;
  }

  /** The line on screen at time t (held a moment after it ends), or null. */
  function lineAt(lines, t, holdSeconds = 0.6) {
    const list = Array.isArray(lines) ? lines : [];
    const now = Number(t);
    if (!list.length || !Number.isFinite(now) || list[0].start > now) return null;
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid].start <= now) lo = mid;
      else hi = mid - 1;
    }
    const line = list[lo];
    return now <= Math.max(line.end, line.start + 0.5) + holdSeconds ? line : null;
  }

  /** 75 -> "1:15"; 3725 -> "1:02:05". */
  function formatClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  /**
   * Plain-text transcript: a short header, then one "[m:ss] text" line per
   * caption line. With a second language, its line at the same moment
   * follows, indented (each second-language line once).
   */
  function transcriptText({ title = '', lang = '', lines = [], second = null, secondLang = '' } = {}) {
    const out = [];
    const withSecond = Array.isArray(second) && second.length > 0;
    if (title) out.push(String(title));
    out.push(`Transcript${lang ? ` (${lang})` : ''}${withSecond ? ` with ${secondLang || 'a second language'}` : ''}, from the video's captions. Saved by Fovea Captions.`);
    out.push('');
    const seen = new Set();
    for (const line of Array.isArray(lines) ? lines : []) {
      out.push(`[${formatClock(line.start)}] ${line.text}`);
      if (withSecond) {
        const other = lineAt(second, line.start + 0.25, 0) || lineAt(second, line.start + 0.25, 1);
        if (other && !seen.has(other)) {
          seen.add(other);
          out.push(`        ${other.text}`);
        }
      }
    }
    return `${out.join('\n')}\n`;
  }

  /** A language code as a name in the given language ("es" -> "Spanish"). */
  function languageName(code, displayLocale = 'en') {
    const value = String(code || '').trim();
    if (!value) return '';
    try {
      const names = new Intl.DisplayNames([displayLocale || 'en', 'en'], { type: 'language' });
      const name = names.of(value);
      if (name && name !== value) return name;
    } catch (_) { /* unknown code or no Intl.DisplayNames */ }
    return value;
  }

  // ---------------------------------------------------------------------------
  // v1.12 one-tap profiles and settings files
  // ---------------------------------------------------------------------------

  /**
   * Starting points for common needs. Each sets a handful of settings and
   * leaves the rest as they are. They are suggestions, not treatments.
   */
  const PROFILES = {
    dyslexia: {
      fontFamily: 'opendyslexic', captionStyle: 'box', wordSizePct: 8, wordHoldMs: 150,
      contextMode: 'off', highlightStyle: 'underline', reduceMotion: true, readAheadMs: 0
    },
    'low-vision': {
      wordSizePct: 10, captionStyle: 'box', shadowStrength: 100, fontFamily: 'atkinson',
      theme: 'mono', highlightColor: '#ffff00', highlightStyle: 'inverted', contextMode: 'off', wordOpacity: 100
    },
    fast: {
      timingMode: 'cadence', wordHoldMs: 0, captionBufferMs: 0, readAheadMs: 150, contextMode: 'off',
      captionStyle: 'pop', wordSizePct: 6
    },
    calm: {
      reduceMotion: true, captionStyle: 'classic', wordHoldMs: 200, pauseMarker: true, pauseMarkerStyle: 'dots',
      contextMode: 'past', contextWords: 1, contextOpacity: 40, shadowStrength: 60, suggestModes: false, expressive: false
    }
  };

  /** Settings with a profile laid over them (validated; unknown keys ignored), or null. */
  function applyProfile(current, name, defaults) {
    const profile = Object.prototype.hasOwnProperty.call(PROFILES, name) ? PROFILES[name] : null;
    if (!profile) return null;
    return sanitizeSettings({ ...(current || {}), ...profile }, defaults);
  }

  const SETTINGS_FILE_KIND = 'fovea-settings';

  /** The text of a settings file (JSON) for these saved settings. */
  function settingsFileText(settings, version = '') {
    return `${JSON.stringify({ kind: SETTINGS_FILE_KIND, product: 'Fovea Captions', version: String(version || ''), savedAt: new Date().toISOString(), settings }, null, 2)}\n`;
  }

  /**
   * Read a settings file. Returns { ok: true, settings } with every value
   * validated (anything missing or invalid keeps its default), or
   * { ok: false, error } for a file that is not a Fovea settings file.
   * Never throws.
   */
  function readSettingsFile(text, defaults) {
    let data;
    try { data = JSON.parse(String(text || '')); } catch (_) { return { ok: false, error: 'not-json' }; }
    if (!data || typeof data !== 'object' || data.kind !== SETTINGS_FILE_KIND || !data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) {
      return { ok: false, error: 'not-fovea' };
    }
    return { ok: true, settings: sanitizeSettings(migrateSettings(data.settings), defaults) };
  }

  const api = {
    countSyllables,
    hasMusicNotes,
    replaceMusicCues,
    isMusicToken,
    MUSIC_CUE,
    karaokeSyllableDots,
    karaokeBallPosition,
    createKaraokeTrack,
    parseCaptionTrack,
    timedIndexAt,
    defaultAnchorY,
    clampAutoAnchorYFor,
    createDeliveryDetector,
    lowerThirdAnchorY,
    clampAutoAnchorY,
    SETTINGS_SCHEMA,
    sanitizeSettings,
    cleanFontName,
    migrateSettings,
    isPreTextSizeSettings,
    wordSizePxFor,
    videoSizeBasis,
    formatWordSize,
    clampBoxToVideo,
    readerBoxWidth,
    boxWidthPctFor,
    resizeBoxEdge,
    BOX_WIDTH_MIN_PCT,
    BOX_WIDTH_MAX_PCT,
    BOX_MIN_PX,
    BOX_FIT_BASE_EM,
    WORD_SIZE_REFERENCE_HEIGHT,
    WORD_SIZE_MIN_PX,
    WORD_SIZE_MAX_PX,
    sanitizePosition,
    createDiagnosticsLog,
    SYLLABLES_PER_WORD,
    graphemes,
    tokenize,
    normaliseToken,
    analyseCaptionDelta,
    findCaptionDelta,
    calculateOrpIndex,
    splitForOrp,
    contextPolicy,
    selectFocus,
    relativeLuminance,
    contrastRatio,
    readableForeground,
    estimateSpeechUnits,
    speechWeights,
    unitsPerSecondToWpm,
    wpmToUnitsPerSecond,
    createBlockTimeline,
    speakerMark,
    createSpeakerTracker,
    dialogueDashesToMarks,
    glueSpeakerMarks,
    isLyricLine,
    speakerNameLabel,
    displaySpeakerName,
    replaceSoundCues,
    soundCueToken,
    plainSoundCue,
    isAllCaps,
    wordEmphasis,
    textDirection,
    isRtlLanguage,
    createDirectionTracker,
    splitForDisplay,
    parseCaptionLines,
    lineAt,
    formatClock,
    transcriptText,
    languageName,
    PROFILES,
    applyProfile,
    settingsFileText,
    readSettingsFile
  };

  root.FoveaEngine = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
