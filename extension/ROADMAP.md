# Fovea roadmap

## Back burner: Live stream mode (idea only, not built)

**What the owner's livestream logs show.** On YouTube live auto-captions, the caption box does not grow word by word. Every 3.0 s or 5.0 s (very regular), YouTube replaces it with a fresh block of 9–15 words. In YouTube cadence mode Fovea shows the newest word of each update, so on a live stream it shows only the last word of each block: the "sentence ends only" effect. The roughly 5 s delay is mostly YouTube's: live captions are recognised after the words are spoken and then released in chunks. Fovea adds only its 150 ms display delay.

v1.4's **Automatic** timing (the default) spreads such streams out word by word (block interpolation); replaying the owner's livestream logs, it switches at the 3rd chunk. It is not tuned for live yet: it ignores caption gaps longer than 4.5 s when learning pace, so a 5 s chunk rhythm is never learned and it starts from the speaking pace (180 WPM unless you set it). The v1.4 player-bar pace slider is the manual stopgap, and v1.5 speeds up chunks that would overrun the rhythm (using the longest recent interval).

**Proposed live mode.**

1. Detect a live page (`/live/…`, or a video whose duration is infinite) and a regular chunk rhythm: the median interval of the last 4–6 fresh blocks, with low spread.
2. Spread each chunk's words evenly over the measured chunk period (words ÷ period), following the video clock, so the chunk finishes just as the next one arrives. If a chunk arrives early, use the existing catch-up (no skipped words).
3. Allow longer gaps (up to about 8 s) for pace learning in this mode only.
4. Apply it automatically, like v1.4's Automatic timing, with a plain note and Undo (for example "This live stream sends captions in 5-second chunks, so Fovea is timing the words to fit."), without asking the viewer to know the mode's name.
5. Optional alternative display for live: show the whole chunk as one short line with the current word highlighted (karaoke style), which suits chunked delivery and matches the short-form look. (v1.6's hidden karaoke mode already draws this as its Stage and Lyric scroll styles; a live mode could reuse it.)
6. Be honest about latency: Fovea cannot make live captions earlier than YouTube publishes them. A small "live captions run about N s behind" hint can show the measured delay.

**Tests to add before building:** synthetic 3 s and 5 s chunk streams (unit), a mock live page with chunked caption replacement (browser), and live checks on 2–3 streams with diagnostics on.

## Twitch (future adapter)

Planned separately. The engine, focus selector, renderer and settings do not know which site they run on; a Twitch version would add `adapters/twitch.js` implementing the same functions as `adapters/youtube.js` (including `isReadingPage`), add Twitch to the manifest's content-script matches, and pick the adapter by host. No private Twitch APIs, audio capture or speech recognition would be used.

## Next (after live feedback on v1.2)

1. Tune from real diagnostics logs: caption-delivery styles per video type, the correction heuristic, block pace bounds, default delays.
2. Hide the reader when the player scrolls out of view.
3. ~~Translated interface text~~ Done in v1.12 (Spanish and French; more languages are one dictionary file each, `i18n-<code>.js`).

## Other ideas

- Embedded YouTube players on other sites, and the miniplayer.
- Shorts: turning captions on through the Short's ⋮ menu if clicking the player's hidden CC button does not work on real Shorts.
- Firefox build (same Manifest V3 code with small changes): add `"scripts": ["background.js"]` beside `service_worker`, `browser_specific_settings.gecko` (id, `strict_min_version` 140, `data_collection_permissions: { required: ["none"] }`), then test and submit to addons.mozilla.org. Edge takes the Chrome store zip as it is (v1.12).
- Web video (v1.12 test build): if testing goes well, offer it in the store build as an opt-in, asking for each site's permission at the moment it is turned on (optional host permissions) instead of all sites up front.
- More interface languages (German, Portuguese, Arabic with a right-to-left settings panel).
- Chrome Web Store listing: screenshots, store description, privacy disclosure (see `PRIVACY.md`).
- Hooking into YouTube's own captions settings menu was considered; the eye button sits beside CC instead, because the settings menu's internals change often and are fragile to modify.
