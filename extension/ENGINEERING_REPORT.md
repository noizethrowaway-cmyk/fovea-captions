# Engineering report — Fovea Captions v1.7.0

Base: Fovea Captions v1.6.0. Earlier folders and ZIPs were not modified; v1.7 is a new folder and ZIP.

## 1. What changed

- **Karaoke is a normal setting** (`content.js`). `karaokeActive()` is now just `karaokeOn`. The Settings group is always shown. A ♪ menu button (`aria-haspopup="menu"`, items `menuitemradio`) sits right after the Settings button in the control dock; choosing a style turns karaoke on, Off turns it off. Arrow keys, Home/End, Enter, Escape and Tab work; a pointer press outside closes it (document listener while open, removed on close and teardown). The dock stays visible while the menu is open. Removed: the music-note invitation, the logo unlock, the toast action button, the microphone button, "Hide karaoke again", and the `karaokeUnlocked`/`karaokeOffers` settings.
- **Display delays 150 → 50 ms** (`captionBufferMs`, `blockDelayMs` defaults and slider markup). `migrateSettings` moves a stored 150 to 50 once for settings saved before v1.7 (detected by the missing `wordHoldMs` key); other values are kept.
- **Word hold** (`wordHoldMs`, 50 ms default, 0–300). `displayWord` records `wordShownAt`. Word-by-word: the next pending word waits for the larger of its due time and the hold. Spread phrases: the frame loop skips a new word while the current one is inside its hold and shows it on a later frame. Fixed speed is unchanged (each word already lasts at least ~100 ms).
- **Music cues** (`replaceMusicCues`, `isMusicToken`, `MUSIC_CUE` in the engine). Bracketed or parenthesised cues containing "music" (and Spanish, Italian, French, German, Russian, Japanese, Chinese and Korean forms) are replaced by one `♪♪♪` token before tokenising, so the caption diff sees them consistently. The reader draws any notes-only token as three notes with the gap-marker element (`data-gap="notes"`), and the photo-negative overlay stays off for it. The karaoke track turns a cue into an instrumental-break line (one per run of cues) that is not handed over early, so it lasts until the next words; the renderer shows the notes for it.

## 2. Why

The owner's v1.6 test: the ♪ invitation never appeared on a real song (its captions presumably said "[Music]" rather than ♪), "[Music]" showed as text, and the owner asked for words 100 ms sooner and held an extra 50 ms.

## 3. Reading of "stay on an extra 50 ms"

Interpreted as a minimum time on screen: a word is never replaced sooner than 50 ms after it appeared. Words already shown for longer are replaced as soon as the next is due. This keeps the faster 50 ms appearance while stopping words in a quick burst from flashing past. It is a setting, so it can be raised.

## 4. Behaviour deliberately preserved

Everything else in v1.6, including the four karaoke styles and every reader feature. Other sound cues ([Applause], [Laughter]) are still shown in the reader and hidden in karaoke.

## 5. Files

Changed: `manifest.json` (version), `engine.js`, `content.js`, `README.md`, `CHANGELOG.md`, `TESTING.md`, `PRIVACY.md`, this report.
Test harness: `tests/engine.test.js` (+4, 1 replaced), `tests/browser.mock.test.js` (+4, 3 removed, 3 updated).

## 6. Tests run

- Unit (Node 22): 74 / 74 pass.
- Mock browser (headless Chromium, fake watch page and fake Short): 71 / 71, three runs with the strict page policy and one without.
- ESLint clean on the extension, `node --check`.

## 7. Not tested

v1.7 on real YouTube, in particular real "[Music]" captions in their actual form, and how 50 ms feels on auto-captions.

## 8. Known limitations and risks

- Music-cue detection is a word match inside brackets; a cue worded without "music" (for example "[instrumental]" or "[singing]") is shown as text.
- A 50 ms delay can show a word YouTube corrects a moment later; the correction rule still stops the word being replayed.

## 9. Install or update

Remove or disable v1.6, load the unpacked `fovea-captions-extension-v1.7` folder in `chrome://extensions` (Developer mode), refresh YouTube tabs. Hover the reader and press ♪ beside Settings to choose a karaoke style.
