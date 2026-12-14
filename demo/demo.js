// Fovea live demo: runs the real Fovea v1.11 reader (engine.js, adapters/youtube.js,
// content.js, copied unchanged from the extension) on a stand-in player.
// demo-shim.js provides the few Chrome extension APIs the reader uses.
// This file plays scripted captions and wires up the demo's buttons.
(function () {
  'use strict';
  const player = document.getElementById('movie_player');
  const video = player.querySelector('video');
  const capBox = player.querySelector('.ytp-caption-window-container');
  const ccButton = player.querySelector('.ytp-subtitles-button');

  // ---- caption scripts ---------------------------------------------------
  // Rolling, word-by-word captions (like YouTube auto-captions).
  function rolling(text, start, perWord, lineWords) {
    const words = text.split(/\s+/);
    const cues = [];
    let t = start;
    words.forEach((w, i) => {
      const line = Math.floor(i / lineWords);
      const lineStart = line * lineWords;
      const prevLine = line > 0 ? words.slice(lineStart - lineWords, lineStart).join(' ') : '';
      const cur = words.slice(lineStart, i + 1).join(' ');
      cues.push({ t, text: prevLine ? prevLine + '\n' + cur : cur });
      t += perWord * (w.length > 7 ? 1.35 : w.length < 3 ? 0.75 : 1) + (/[.,!?]$/.test(w) ? 0.25 : 0);
    });
    cues.push({ t: t + 1.2, text: '' });
    return cues;
  }
  // Whole-phrase captions (like uploaded subtitles and song lyrics).
  function phrases(list) {
    return list.map(([t, text]) => ({ t, text }));
  }

  const CLIPS = {
    story: {
      label: 'Chatty vlog', bg: 'demo/video/sunset.jpg', timing: 'cadence', mode: 'reader',
      cues: rolling("Hey, welcome back! Today we're trying something new. Instead of reading a whole line of captions, every word lands right here, in the middle of the screen. See that coloured letter? That's the focus letter. It tells your eyes exactly where to look, so you can relax and just watch the video.", 0.8, 0.36, 7)
    },
    song: {
      label: 'Sing-along song', bg: 'demo/video/concert.jpg', timing: 'block', mode: 'stage',
      cues: phrases([
        [0.3, '[Music]'], [3.2, '♪ We were young and the night was ours ♪'], [7.2, '♪ Dancing under a million stars ♪'],
        [11.0, '♪ So turn it up and sing along ♪'], [14.8, '♪ Every word is in this song ♪'], [18.6, '[Music]'],
        [21.0, '♪ Hold on tight, the lights are low ♪'], [25.0, '♪ Sing it loud and steal the show ♪'], [29.0, '']
      ])
    },
    fast: {
      label: 'Fast talker', bg: 'demo/video/city.jpg', timing: 'block', mode: 'reader',
      cues: phrases([
        [0.5, 'Okay, quick recap, because we have a lot to cover today.'], [3.6, 'Some captions arrive as a whole sentence at once,'],
        [6.4, 'which is hard to read when people talk this fast.'], [9.4, 'Fovea spreads each phrase out at the speaker’s pace,'],
        [12.6, 'one word at a time, right where you are already looking,'], [15.8, 'so you can actually keep up and still enjoy the video.'],
        [19.2, 'Try the settings to change the size, colour and font.'], [22.6, 'And yes, it works on livestreams and Shorts too.'], [26.0, '']
      ])
    },
    // v1.9: captions mark a new speaker with ">>"; Conversation mode swaps the focus colour.
    talk: {
      label: 'Interview', bg: 'demo/video/city.jpg', timing: 'cadence', mode: 'conversation',
      cues: rolling(">> So what made you try reading captions like this? >> Honestly, my eyes kept jumping all over the screen. >> And now? >> Now they just stay in one place. And I can move the words off to the side when I want to watch the whole picture. >> Nice, that is a good trick.", 0.8, 0.36, 7)
    }
  };

  let clip = CLIPS.story;
  let shown = null;
  function setCaption(text) {
    if (text === shown) return;
    shown = text;
    capBox.replaceChildren();
    if (!text) return;
    for (const line of text.split('\n')) {
      const span = document.createElement('span');
      span.className = 'ytp-caption-segment';
      span.textContent = line;
      capBox.appendChild(span);
    }
  }
  function captionAt(t) {
    let text = '';
    for (const c of clip.cues) { if (c.t <= t) text = c.text; else break; }
    return text;
  }
  function tick() {
    setCaption(ccButton.getAttribute('aria-pressed') === 'true' ? captionAt(video.currentTime) : '');
    requestAnimationFrame(tick);
  }

  // ---- talking to the reader (its controls live in an open shadow root) ----
  const shadow = () => document.getElementById('fovea-captions-host')?.shadowRoot || null;
  const q = (sel) => shadow()?.querySelector(sel) || null;
  function setControl(sel, value) {
    const el = q(sel);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value); else el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const eye = () => document.querySelector('.fovea-player-button');
  const readerOn = () => eye()?.getAttribute('aria-pressed') === 'true';

  // ---- demo buttons ------------------------------------------------------
  const ui = document.getElementById('demoUi');
  const status = document.getElementById('demoStatus');
  function mark(group, value) {
    ui.querySelectorAll(`[data-g="${group}"]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(value))));
  }
  function setMode(mode) {
    if (mode === 'reader' || mode === 'conversation') {
      setControl('#fovea-karaoke-on', false);
      setControl('#fovea-conversation-mode', mode === 'conversation');
    } else {
      setControl('#fovea-conversation-mode', false);
      setControl('#fovea-karaoke-style', mode);
      setControl('#fovea-karaoke-on', true);
    }
    mark('mode', mode);
  }
  // v1.11: the reader box fits the words by default; it can be narrowed or resized on the video.
  function setBox(value) {
    if (value === 'resize') { q('.box-resize')?.click(); return; }
    if (value === 'narrow') setControl('#fovea-box-width', 35);
    else setControl('#fovea-box-size', 'auto');
    mark('box', value);
  }
  function loadClip(key) {
    clip = CLIPS[key];
    player.style.backgroundImage = `url("${clip.bg}")`;
    setControl('#fovea-timing', clip.timing);
    setMode(clip.mode || 'reader');
    mark('clip', key);
    shown = null;
    video.currentTime = 0;
    video.play().catch(() => {});
  }
  function syncPower() {
    const on = readerOn();
    const b = document.getElementById('demoPower');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Fovea is on' : 'Fovea is off';
    status.textContent = on ? 'This is the real Fovea reader running in your browser. Hover it for its own controls and settings.' : 'Fovea is off, so you see ordinary captions. Turn it on to compare.';
  }

  ui.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-g]');
    if (!b) return;
    const { g, v } = b.dataset;
    if (g === 'clip') loadClip(v);
    if (g === 'mode') setMode(v);
    if (g === 'look') { setControl('#fovea-caption-style', v); mark('look', v); }
    if (g === 'font') { setControl('#fovea-font-family', v); mark('font', v); }
    if (g === 'colour') { setControl('#fovea-highlight-preset', v); mark('colour', v); }
    if (g === 'context') { setControl('#fovea-context-mode', v); mark('context', v); }
    if (g === 'box') setBox(v);
    // v1.13: focus marker styles ("Block" is the solid colour block focus effect) and letter case.
    if (g === 'marker') {
      setControl('#fovea-highlight-style', v === 'block' ? 'inverted' : 'underline');
      if (v !== 'block') setControl('#fovea-focus-marker', v);
      mark('marker', v);
    }
    if (g === 'case') { setControl('#fovea-text-case', v); mark('case', v); }
  });
  document.getElementById('demoPower').addEventListener('click', () => { eye()?.click(); setTimeout(syncPower, 50); });
  document.getElementById('demoPlay').addEventListener('click', (e) => {
    if (video.paused) { video.play().catch(() => {}); e.currentTarget.textContent = 'Pause'; }
    else { video.pause(); e.currentTarget.textContent = 'Play'; }
  });
  document.getElementById('demoRestart').addEventListener('click', () => { shown = null; video.currentTime = 0; video.play().catch(() => {}); });

  // Start when the reader has loaded: turn it on and play the first clip.
  let tries = 0;
  (function waitForReader() {
    if (!eye() || !q('#fovea-timing')) { if (++tries < 200) setTimeout(waitForReader, 50); return; }
    new MutationObserver(syncPower).observe(eye(), { attributes: true, attributeFilter: ['aria-pressed'] });
    if (!readerOn()) eye().click();
    // v1.10+: text size is a % of the video (2-15%); small screens get a larger share.
    setControl('#fovea-word-size', window.matchMedia('(max-width: 600px)').matches ? 12 : 9);
    loadClip('story');
    mark('look', q('#fovea-caption-style').value);
    mark('font', q('#fovea-font-family').value);
    mark('colour', q('#fovea-highlight-preset').value);
    mark('context', q('#fovea-context-mode').value);
    mark('marker', q('#fovea-highlight-style').value === 'inverted' ? 'block' : q('#fovea-focus-marker').value);
    mark('case', q('#fovea-text-case').value);
    mark('box', q('#fovea-box-size').value === 'auto' ? 'auto' : 'narrow');
    syncPower();
  })();
  requestAnimationFrame(tick);
})();
