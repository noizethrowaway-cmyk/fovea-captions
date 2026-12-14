# Fovea Captions v1.13.0

Fovea is a browser extension (Chrome and Microsoft Edge) that turns YouTube's own closed captions into a calm, one-word-at-a-time reading display. Each word sits in a fixed spot with one highlighted focus letter, so your eyes do not have to scan along a subtitle line. Optional neighbouring words give context.

Fovea is the Claude iteration of the earlier **Rhylo Captions v1.0** prototype. Every v1.0 feature is kept. v1.2 adds a short-form caption look (bold outlined words, as on TikTok, Reels and Shorts), with the earlier look still available as **Classic**; see `CHANGELOG.md` for what changed.

## Install (unpacked, developer mode)

1. Unzip `Fovea_Captions_Chrome_Extension_v1.13.0.zip`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. If an older Fovea or Rhylo copy is loaded, turn it off or remove it so two readers do not run at once.
4. Click **Load unpacked** and choose the `fovea-captions-extension-v1.13` folder (the one containing `manifest.json`).
5. Refresh any open YouTube tabs.

To update later, replace the folder and click the reload arrow on the extension's card, then refresh YouTube tabs.

## Use

- Fovea appears only on video pages (`/watch`, `/live/…` and, from v1.3, `/shorts/…`). It stays out of Home, Subscriptions, Search and channel pages, including their hover previews, and comes back when you open a video if you left it on.
- **Shorts (v1.3):** Shorts have no control bar, so a small **Fovea ON/OFF** button sits at the top centre of the Short. The reader sits bottom centre, just above the Short's title. Fovea reads YouTube's own captions only: it cannot create captions for a Short that has none, and says so. Captions on a Short are switched from its **⋮ menu → Captions**; Fovea also tries to switch them on for you.
- Open a YouTube video. A small **eye button** appears in the player's control bar, next to the CC button. Click it to turn Fovea on or off.
- You can also click the Fovea icon in Chrome's toolbar, or press **Alt+Shift+F**. (Change the shortcut at `chrome://extensions/shortcuts`.)
- Turning Fovea on also turns on YouTube captions if they are off, and turns them back off when you stop (only if Fovea turned them on). Untick **Turn on captions (CC) with Fovea** in Settings to stop this.
- If captions are off or the video has none, Fovea says so in plain words above the reader.
- The reader starts in the lower third of the video, clear of YouTube's controls.
- Hover over the reader (or Tab to it) to show a small control bar: play/pause, mute, volume, **Reset position** (target icon) and **Settings** (sliders icon). Settings open above the reader without moving it; press Esc to close. Drag the settings header to move them anywhere in the window, for example to keep them open while you scroll down to the comments (the move button and arrow keys do the same; Home or a double-click on the header puts them back).
- Drag the reader anywhere inside the video: up, down, left or right. Arrow keys move it (Shift for bigger steps); Home resets it. From v1.11 the reader box is only as wide as the words (wider for a long word), so it can sit to one side of the video, out of the way of what you are watching.

## Settings

Settings are saved in your Chrome profile (they follow you to other computers if Chrome sync is on). The reader's position is saved on this computer only. **Reset all settings** returns everything to the defaults.

### Timing (how fast words appear)

| Choice in Settings → Reading → Timing | Best for | How it works |
| --- | --- | --- |
| **Automatic (recommended, default from v1.4)** | Any video | Starts word by word. If the captions turn out to arrive as whole phrases, it starts spreading them out to match the speech and says so in a small note with **Undo**. |
| Follow YouTube word by word | Captions that appear word by word | Shows the newest caption word with no delay by default (0 ms from v1.8, 0–600 ms). Internally called YouTube cadence. |
| Spread phrases over time | Captions that appear a whole phrase at a time (uploaded captions, live chunks) | Spreads each phrase's words over time at an estimated speaking pace, following the video's clock. Internally called block interpolation. |
| Fixed reading speed | A steady pace you choose | Shows every new caption word at the speed you set (80–600 WPM). |

Only the settings for your choice are shown, directly under **Timing**.

**How Automatic decides (v1.4):** the caption already on screen when a video starts (or after a seek) is ignored. Two phrase-sized updates in a row (4 or more new words, with no word-sized update yet), or three phrase-sized updates that outnumber word-sized ones, switch the video to spreading phrases. Five word-sized updates settle it as word by word. It switches at most once per video and never back by itself; **Undo** keeps that video word by word. Every new video starts word by word again, and the **Timing** choice stays **Automatic**. On the owner's v1.1 livestream logs it would switch at the 3rd caption update.

Updating from v1.3 or earlier moves your Timing choice to **Automatic** once (unless you had turned automatic timing off in v1.3, which keeps your mode). You can pick a fixed choice at any time.

**Speaking pace (phrase captions):** one control, in two places. While phrases are being spread, a **pace slider** appears in the player bar beside the volume (hover the reader). It shows the pace in use. Dragging it sets the pace straight away (words still to come speed up or slow down) and holds it for this video; press **Auto** beside it to follow the speaker again. Settings → Reading has the same **Speaking pace** slider, which is also the starting pace for new videos (180 WPM default), and **Learn the speaker's pace as captions arrive** (on by default). **Keep each word on screen at least** (v1.7, 50 ms default, 0–300 ms): when captions arrive in a quick burst, each word still stays up this long before the next one replaces it. **Fine-tune** keeps the advanced values: how quickly it learns (20%), display delay (0 ms from v1.8) and ignore caption gaps longer than (4.5 s). The pace is an **estimate** from caption changes, not real word timestamps.

**Long phrases (v1.5):** if a phrase would still be playing when the next caption is due (judged from the longest of the last six caption intervals, never more than the gap limit), Fovea speeds up that phrase so it finishes just before, up to about 500 WPM. Your learned pace is unchanged, so the next phrase starts at the normal speed. Turn it off under Fine-tune → **Speed up long phrases so they finish before the next caption**.

**Commas (v1.5):** a comma with three or more words on each side is treated as a clause break and gets a clear pause; a comma next to a short list item gets only a short one. Captions without punctuation (most auto-generated ones) are timed as before.

**Caption gaps:** when captions pause for 3 seconds (2–5 s), three soft dots breathe gently in the reader (still dots with Reduce motion). The v1.1 `[ … ]` marker is still available under **Gap marker**, or untick **Show a marker during caption gaps**.

### Focus and context

- **Off**: one word only.
- **Previous words only**: the words just before the focus word, on the left.
- **Previous + upcoming**: also shows queued upcoming words on the right (Fixed reading speed only, since only that mode has a queue).
- **Fovea −1**: the previous word goes in the centre and the newest word sits on its right. Works in all three timing modes.
- **Context words each side**: 1 or 2. Side-word opacity defaults to 60%.

### Appearance and accessibility

- **Caption style** (v1.2): **Bold outline** (default: heavy white words with a black outline and soft shadow, like short-form video captions, with a short "pop" as each word lands), **Caption box** (the word on a dark rounded box, like those apps' auto-captions) or **Classic** (the v1.1 look). **Outline and shadow** sets the outline, shadow and box strength.
- **Reading font**: Montserrat ExtraBold (default from v1.2), Monospace, or the readability fonts Lexend, Atkinson Hyperlegible, Andika and OpenDyslexic. All are bundled with the extension, so nothing is downloaded. Some readers find the readability fonts easier; none is a guaranteed treatment for dyslexia. **A font on your computer** (v1.13) uses any font installed on your computer, by name (for example one you installed from Google Fonts); Fovea says whether it found it, and shows Montserrat if not.
- **Letter case** (v1.13): As written (default), all lowercase, ALL CAPITALS or Small capitals. Only the look changes; the focus letter is chosen from the words as written.
- **Focus marker** (v1.13): Underscore (default), Underscore set lower, Line above the letter, Up arrow ^ under the letter, Down arrow above the letter, Dot under the letter, or None. The marker stays on one fixed line from word to word, clear of descenders like g and y, and as thick as the letters' strokes. The solid block and negative letter styles show no marker.
- **Text size**: 2–15% of the video box (6% default), with a **Large print** (10%) button. It grows and shrinks with the video in a window, theatre mode or full screen, never goes below 14 px, and eases to the new size when the video changes size. Hold **Ctrl and scroll** over the captions to resize in 0.5% steps.
- **Reader box size** (v1.11, Settings → Look → Reader box size, closed by default): **Fit the words** (default) keeps the box just wide enough for the words, growing for a long word and narrowing again after a pause (karaoke keeps the full width for its lyric lines). **Custom width** is 10–100% of the video's width, so it grows and shrinks with the player. **Resize the box on the video** shows handles: drag a side to change the width (the other side stays put), or a corner to change the width and the text size together. Arrow keys work too (Left/Right width, Up/Down text size, Home fits the words); press Done, Enter or Escape to finish. The box always stays inside the video, and its place is kept relative to the video.
- **Colour theme**: each theme sets a matching highlight colour, including two colour-blind-safe themes.
- **Highlight colour**: presets, colour-blind-safe (Okabe–Ito) and high-contrast presets, or any custom colour.
- **Focus effect** (Settings → Look): coloured underlined letter (default), letter on a solid colour block (text colour picked automatically for the best contrast), and four **photo-negative** effects that invert the video behind them: negative focus letter, focus letter on a negative box, **negative whole word** and **whole word on a negative box** (both new in v1.3; the focus letter keeps a coloured underline). Where blend effects cannot work (Windows high-contrast mode), the solid block is used instead.
- **Music cues** (v1.7): captions such as [Music], (music) or [upbeat music] are shown as three notes (♪ ♪ ♪), never as bracketed text. Other sound cues such as [Applause] are shown as before.
- **Reduce motion**: turns off the word pop and interface fades. It follows your system's reduced-motion setting by default and never changes reading timing. The pop is a 120 ms scale change only, with no flashing or brightness change.
- **Announce each word to screen readers**: off by default, because announcing every word at reading speed floods a screen reader.

### Read ahead (v1.8)

When captions are on, YouTube's player downloads the whole caption track for the video at once. Fovea keeps a copy of it in the tab (a small page script, `track-hook.js`; Fovea never requests captions itself), so it knows every word and lyric line before it is spoken. Auto-generated tracks give YouTube's own time for each word; uploaded tracks time each line, and Fovea spreads the words by syllables.

- In **Automatic** timing the reader shows each word at its time in the track. A timing mode you chose yourself is kept.
- **Show each word early** (Off to 1000 ms): each word appears this much before it is spoken, so you can sing or say it on time. Reader and Sing-along word only; the Stage ball stays on the beat.
- **Karaoke** draws from the track: the full line and the next line are on screen before they are sung, and on Stage the next line eases up into place when its time comes.
- Not on live streams, during ads, or with **Use the whole caption track** off: those use the captions on screen as before.

### Conversation mode (v1.9, more speakers and names in v1.12)

Captions mark a new person speaking with ">>" (and uploaded subtitles often start each line of dialogue with a dash). With **Conversation mode** on, the focus letter changes colour at each change, so you can see when someone else starts talking. Turn it on from the mode button (the ♪ button) or Settings → Look. Fovea suggests it when a video's captions show speaker changes, and suggests karaoke when they look like a song; switch the suggestions off in Settings → Look.

- **Speaker colours** (v1.12): 2 (default), 3 or 4. YouTube does not say who is speaking, so an unnamed change moves on to the next colour in turn.
- **Named speakers** (v1.12): when captions name the speaker ("JOHN:", or "John:" right after ">>"), that person keeps the same colour every time, and **Show the speaker's name** puts their name in a small label above the word.

### Expressive captions (v1.12)

On by default (Settings → Look). A shouted word in capitals, or a word ending in "!", shows 20% bigger; captions written all in capitals never count as shouting. Sound cues show an icon with their words small beside it: [Applause] 👏, (laughs) 😄, [crowd cheering] 🙌, [door knocks] 🚪, [phone ringing] 📞, [inaudible] 💬 and about 25 more. Music cues keep their three notes. Untick it to see cues as plain text.

### Second language and transcripts (v1.12)

- **Second language** (Settings → Reading): for language learners. In YouTube's subtitles menu, pick one language and then another (or Auto-translate). YouTube's player downloads each; Fovea keeps both in the tab, reads the newest, and shows the other as a line under the reader. A note in Settings says which languages are in use. Not on live streams.
- **Download transcript** (Settings → Reading): saves the captions as a .txt file with times, from the track the player already downloaded; with a second language on, its lines are included. Saved on your computer only.

### Quick setup, settings files and interface language (v1.12)

- **Quick setup** (first section of Settings): **Dyslexia friendly** (OpenDyslexic, caption box, 8% text, each word held a little longer, no motion), **Low vision** (Large print, high-contrast monochrome, yellow focus block, Atkinson Hyperlegible), **Fast reader** (word by word, no hold, words 150 ms early) and **Calm** (no motion, classic look, softer outline, one side word). Each keeps your other settings; **Undo** on the note puts everything back. They are starting points, not treatments.
- **Save settings to a file / Load settings from a file** (Settings footer): move your setup to another browser or share it. Loaded files are validated and offer Undo.
- **Interface language** (Settings → Accessibility): the browser's language (default), English, Español or Français.
- **Right-to-left captions**: Arabic, Hebrew, Persian, Urdu and other right-to-left captions mirror the reader, and Arabic letters stay joined either side of the focus letter.


### Karaoke mode (v1.6, a normal setting from v1.7)

Press the **♪ button** beside the Settings button in the reader's control bar (hover the reader to see it) and pick **Off** or one of four styles. The same choices are in Settings → **Karaoke**, with the colour and the bouncing ball. The ♪ button turns pink while karaoke is on.

- **Stage**: the whole caption line in a dark box, a colour sweep through each word as it is sung, a bouncing ball hopping from word to word, and the next line waiting underneath.
- **Sing-along word, line above**: Fovea's one big word, with its focus letter, filling with colour as it is sung; dots under it light up syllable by syllable; the whole line sits small above it.
- **Sing-along word, words either side**: the same, with the previous and next words either side instead of the line.
- **Lyric scroll**: lines roll upwards; sung words take the colour, the current word glows, and the next line waits below.

Words are timed by whichever Timing choice is running (word by word, spread phrases or fixed speed), so karaoke works on any video with captions. Captions carry no singing times, so the sweep is an estimate and can run ahead of or behind the singer. Caption gaps and music cues such as [Music] show three notes (♪ ♪ ♪). Colours: neon pink, gold, cyan or the focus-letter colour. The ball is hidden when Reduce motion is on. Fovea never listens to the audio.

### Caption diagnostics (for troubleshooting)

Off by default. When on, Fovea keeps the last 1,000 timing events in the tab's memory (caption updates, new-word counts, diff decisions, pace learning, displayed words, pause/seek/speed changes). Caption words are left out unless you tick **Include caption text**. **Download log** saves a JSON file you can share; **Clear log** empties it. Nothing is sent anywhere.

The older **native timed-cue diagnostic** (browser TextTrack/WebVTT) is still available and still separate from the main reader.

## Permissions and privacy

See `PRIVACY.md`. In short: the only permission is `storage`; Fovea runs only on `https://www.youtube.com/*`; it makes no network requests of its own, records no audio, and stores no captions, URLs or history.

## Troubleshooting

- **No eye button**: refresh the YouTube tab after installing. If YouTube has changed its player, use the toolbar icon or Alt+Shift+F; a floating "Fovea OFF/ON" pill also appears when the control bar cannot be found.
- **"Captions are off"**: press C or the CC button. Some videos have no captions at all.
- **Words feel early or late**: adjust the delay for your timing mode in 25 ms steps.
- **Spread phrases slow down after pauses**: lower Fine-tune → "Ignore caption gaps longer than".
- **Something looks wrong on a particular video**: turn on Caption diagnostics, reproduce it, then Download log and send it with the video link and timestamp.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Manifest V3 configuration |
| `engine.js` | Pure caption, timing, focus, colour, settings and diagnostics logic (unit-tested) |
| `adapters/youtube.js` | All YouTube-specific page selectors (the only file a new site adapter replaces) |
| `adapters/html5.js` | v1.12 web video test build only: reads any page's own HTML5 video subtitle tracks |
| `i18n.js`, `i18n-es.js`, `i18n-fr.js` | v1.12 interface translations (English text to Spanish and French) |
| `_locales/` | The extension's name and description in English, Spanish and French |
| `content.js` | Reader overlay, controls, settings UI and page wiring |
| `background.js` | Toolbar button and keyboard shortcut |
| `fonts/` | Bundled fonts (Montserrat, Lexend, Atkinson Hyperlegible, Andika, OpenDyslexic) with their SIL Open Font License files |
| `icons/` | Extension icons (SVG source plus PNGs) |
| `CHANGELOG.md`, `TESTING.md`, `PRIVACY.md`, `ROADMAP.md`, `ENGINEERING_REPORT.md` | Release documentation |

## Known limitations

- **v1.5 to v1.12 changes are not yet tested on live YouTube** (the owner confirmed with a probe that the whole caption track arrives at the start of a video) (v1.4 was tried live by the owner). All automated browser testing used a mock YouTube page in headless Chromium (see `TESTING.md`); v1.1 was tried live by the owner.
- YouTube's page structure is undocumented and can change; the selectors live in `adapters/youtube.js`.
- Block interpolation and pace learning are estimates. Fovea cannot tell a pause inside a phrase from slow speech.
- Caption corrections are detected with a heuristic: if most words stay in place, changed words are treated as corrections and not re-read.
- Word-by-word timing's delay uses the wall clock, so it does not scale with playback speed (spreading phrases follows the video clock).
- Fixed reading speed can fall behind fast speech; its queue holds at most 100 words.
- Second language (v1.12) needs YouTube's player to download both tracks in this tab: if the player reuses a track it already had, pick the other language again. Lines of the two languages are matched by time, not by meaning.
- Speaker names (v1.12) come only from captions that write them ("JOHN:"); Fovea never identifies voices.
- The Spanish and French interface (v1.12) was translated by Claude and has not yet been reviewed by native speakers.
- The web video test build (v1.12) reads standard browser subtitle tracks only; players that draw captions from their own data, and DRM streaming services, are not readable.
- Livestreams: live auto-captions arrive in 3–5 second chunks. Automatic timing spreads them out word by word (on the owner's logs it switches at the 3rd chunk); a tuned live mode is still planned (`ROADMAP.md`). The miniplayer and embedded players on other sites are not supported.
- Shorts support (v1.3) is built from research and a mock Short; it has not been tried on real Shorts yet.
- Andika and OpenDyslexic are bundled for Latin scripts only; other scripts fall back to the default font.
- Chinese, Japanese and Thai word splitting relies on Chrome's built-in word segmentation.
