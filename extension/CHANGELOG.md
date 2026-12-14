# Changelog

## v1.13.0 — a steady focus marker, marker styles, letter case, and your own fonts

From the owner's feedback on everyday use (and a fix for a new video starting with "settings"): the focus underscore bounced up and down between words, looked thinner than the words' outline, and the tail of a "g" or "y" ran into it (also with Reduce motion on).

### Changed

- **The focus marker stays on one line.** The underscore is now its own mark, placed from the text size and the reading font's measurements instead of from each letter, so it no longer moves from word to word. The landing "pop" scales the letters only, a shouted word grows upwards away from the marker, and a long word that shrinks to fit leaves the marker where it is.
- **It clears descenders.** The marker sits below the lowest descender of the font (g, j, p, q, y), with a small gap between the letters' outline and the marker's own dark edge. Each font is measured, so OpenDyslexic's long tails are cleared too. In ALL CAPITALS or Small capitals the marker comes up closer, as there are almost no descenders.
- **It matches the words' weight.** About the thickness of the letters' strokes, with the same dark edge as the Bold outline (the edge follows the Outline and shadow slider). The bar is the same width under every letter.
- The **Focus effect** option "Coloured letter, underlined" is now "Coloured letter", since the marker has its own setting.

### Fixed

- **A new video no longer starts by showing "settings".** When captions come on, YouTube's player briefly shows its own notice in the caption area ("English (auto-generated)", "Click ⚙ for settings"), drawn like a caption. Fovea read it as words, so the reader showed "settings". The YouTube adapter now skips that notice (recognised by the gear icon or by its wording in English, Spanish, French, German and Portuguese), so the reader shows "Waiting for captions…" until the real captions start. Speech that mentions settings ("click the settings icon") is still read.

### Added

- **Focus marker** (Settings → Look): **Underscore** (default), **Underscore, set lower** (more space under the word), **Line above the letter**, **Up arrow ^ under the letter**, **Down arrow above the letter**, **Dot under the letter**, or **None** (colour only). The arrows are drawn shapes, so they look the same in every font. The solid colour block and the negative letter styles already mark the letter, so they show no marker (the setting is greyed out for them); the negative whole word styles keep the marker, as they kept the underline before.
- **Letter case** (Settings → Look): **As written** (default), **all lowercase**, **ALL CAPITALS** or **Small capitals**, for the reader's word and side words. Only the look changes: the focus letter is still chosen from the words as written, and shouting is still detected.
- **A font on your computer** (Settings → Look → Reading font): type the name of any font installed on your computer, for example one downloaded from Google Fonts. Fovea checks whether it is installed and says so; if it isn't, Montserrat is shown. Fovea does not download fonts (see "Google Fonts" in ENGINEERING_REPORT.md for why).
- Spanish and French translations for every new setting.

### Not changed

Permissions (`storage` only), YouTube only, no network requests of Fovea's own, caption text never stored or uploaded. Every v1.12 setting keeps its value; the new settings start at Underscore, As written and no custom font. The default look stays a coral underscore under the focus letter, now steadier, a little lower and a little thicker.

## v1.12.0 — expressive captions, more speakers, two languages, transcripts, profiles, Spanish and French

From the owner's picks of the enhancement ideas (D, E, F, G, H, J, L, M).

### Added

- **Expressive captions** (Settings → Look, on by default). A shouted word in capitals, or a word ending in "!", lands 20% bigger. Captions written all in capitals never count as shouting. Sound cues get an icon in the focus spot with their words small beside it: [Applause] 👏, (laughs) 😄, [crowd cheering] 🙌, [door knocks] 🚪, [phone ringing] 📞, [inaudible] 💬 and about 25 more. A cue of several words ("[crowd cheering]") is now one item instead of two half-bracketed words. Karaoke still skips cues. Untick it to see cues as plain text.
- **More speaker colours and speaker names** (Conversation mode). **Speaker colours**: 2 (as before), 3 or 4, each with its own colour (the third and fourth default to Okabe–Ito yellow and reddish purple). An unnamed ">>" change moves on to the next colour in turn. When captions name the speaker ("JOHN:", or "John:" after ">>"), that person keeps the same colour every time, and their name shows in a small label above the word (Settings → Look → **Show the speaker's name**).
- **Second language** (Settings → Reading → Second language), for language learners. In YouTube's subtitles menu, pick one language and then another (or Auto-translate). YouTube's player downloads each one; Fovea keeps both in the tab, reads the newest, and shows the other as a line under the reader, in time with the video. A short line in Settings says which languages are in use. Fovea still never requests captions itself.
- **Download transcript** (Settings → Reading → Transcript): saves the video's captions as a .txt file with times ("[1:15] ..."), from the track the player already downloaded. With a second language on, its lines follow each line. Saved on your computer only.
- **Quick setup profiles** (a new first section in Settings): **Dyslexia friendly**, **Low vision**, **Fast reader** and **Calm**. Each changes a handful of settings and keeps the rest; a note with **Undo** puts everything back. They are starting points, not treatments.
- **Save settings to a file / Load settings from a file** (Settings footer): a small JSON file, to move your setup to another browser or share it. Loaded files are fully validated (unknown or invalid values fall back to defaults) and offer Undo.
- **Interface language** (Settings → Accessibility): English, Spanish (Español) or French (Français), or the browser's language (the default). Every setting, button, label, note and status line is translated, and screen readers are told the language. The extension's store name and description are translated too (`_locales`). The translations are Claude's; native-speaker review is welcome.
- **Right-to-left captions**: Arabic, Hebrew, Persian, Urdu and other right-to-left captions mirror the reader (previous words on the right, the focus letter's sides swapped), and joined scripts such as Arabic keep their letters joined on either side of the focus letter. The direction follows the words (one English name does not flip it) or the caption track's language.
- **Web video test build** (separate zip, not for the stores): Fovea on other sites' own HTML5 videos with standard subtitle tracks (WebVTT), such as many course, school and conference sites. It starts off on each page and shows a floating Fovea button over the video. WebVTT voice tags (<v Mary>) become named speakers. Because it runs on all sites, Chrome shows a broader permission warning; the store build is unchanged.
- **Packaging script** `tools/package.py` makes the store zip (Chrome Web Store and Microsoft Edge Add-ons take the same file), the unpacked-folder zip, and the web video test zip.

### Changed

- The default Outline and shadow (78%) is no longer rounded to 80% when settings are loaded.
- Text that said "Chrome" ("Saved to your Chrome profile", "Chrome blocked playback") now says "browser", ready for Edge and other browsers.
- track-hook.js keeps one copy of the caption track per video and language (was per video), up to 8.

### Not changed

Store build permissions (`storage` only), YouTube only, no network requests of Fovea's own, caption text never stored or uploaded (a transcript is saved only when you press Download, to your own computer). Every v1.11 setting keeps its value; the new settings start at their defaults (expressive captions on, 2 speaker colours, names shown, second language off, interface language from the browser).

## v1.11.0 — a reader box you can move sideways and resize

From the owner's use: the draggable reader spanned the whole width of the video, so it could only move up and down. Moving the captions to one side, out of the way of what you are watching, was not possible.

### Changed

- **The reader box fits the words.** By default the box is just wide enough for the words (about eight times the text size, room for a word of about ten letters with its focus letter centred). A longer word widens the box instead of shrinking, and the box narrows again two seconds after the long word. With side words on, the box grows around the centre word. Karaoke styles show whole lyric lines, so with Fit the words they keep the full width, as before (a custom width applies to karaoke too; long lines then split to fit).
- **Drag the captions left and right** as well as up and down. They still start centred, low in the video, and still can't leave the video box. The place is kept as a position relative to the video, so it scales with the player.
- **The control bar, status line, notices and settings** stay centred on the reader, but slide sideways when the reader is near an edge so they never hang off the video (or, for settings, off the tab). The control bar no longer wraps onto two rows in a narrow box.

### Added

- **Reader box size** in Settings → Look (a closed "Reader box size" section, so it stays out of the way):
  - **Box width**: Fit the words (default) or Custom width.
  - **Custom width**: 10–100% of the video's width. Because it is a share of the video, the box grows and shrinks with the player (window, theatre mode, full screen). Words too long for a custom box shrink to fit, as in v1.10.
  - **Resize the box on the video**: a dashed frame with handles. Drag a side to change the width while the other side stays still; drag a corner to change the width and the text size together, keeping the reading line where it is. The frame stops at the video's edges. A bar under the box shows the width, with **Fit the words** and **Done**. Keyboard: Left/Right arrows make the box narrower or wider (2%, Shift 10%), Up/Down change the text size, Home fits the words, Enter or Escape finishes.
- The box size is saved with your other settings; **Reset all settings** returns to Fit the words.

### Not changed

Permissions (`storage` only), no network requests of Fovea's own, caption text never stored or uploaded. Settings from v1.10 keep their size and place (the new box setting starts at Fit the words).

## v1.10.0 — text size follows the video

From the owner's use: captions did not scale with the video, and could sit outside it on the page.

### Changed

- **Text size is a percentage of the video**, not pixels. The slider runs from 2% to 15% of the video's height (6% by default), so captions grow in full screen and theatre mode and shrink in a small window. Portrait videos (Shorts) size from their width. The size never goes below 14 px, so tiny players stay readable, and never above 220 px. The label shows both numbers, for example "6% · ≈ 43 px".
- **Eased resizing.** When the video changes size (entering full screen, theatre mode, resizing the window) the text eases to its new size over a quarter of a second instead of jumping. With Reduce motion on, it changes at once.
- **The reader stays inside the video.** It can no longer be dragged, or pushed by a resize, outside the video onto the page. A word too long for the reader shrinks to fit instead of spilling out.
- **No 940 px width cap**, so the reading line uses the width of a full-screen video.
- **Fresh start for everyone.** Settings from v1.9 or older drop the old pixel size and the saved reader position once, so everyone starts at 6% and in the default place: centred, low in the video, where captions usually sit. Every other setting is kept.

### Added

- **Large print** button (10%) and a **Default** button (6%) beside the size slider.
- **Ctrl + scroll** over the captions changes the size in 0.5% steps (and stops the page zooming while the pointer is over the captions). A short notice shows the new size.

### Not changed

Permissions (`storage` only), no network requests of Fovea's own, caption text never stored or uploaded.

## v1.9.0 — conversation mode, mode suggestions, one mode button

From the owner's idea: give the focus letter a different colour when a different person is talking.

### What YouTube's captions can tell

Captions mark a new person speaking with ">>" (YouTube's automatic captions add it on some videos; many uploaded captions use it, and uploaded subtitles often use a dash at the start of each line of dialogue). They never say *who* is speaking, so Fovea cannot tell a third person from the first one coming back. Conversation mode therefore alternates between two colours at each change.

### Added

- **Conversation mode** (off by default). At each speaker change the focus letter swaps between your focus colour and a second colour (cyan by default; Settings → Look → Second speaker colour). Works with every timing mode and with the whole caption track (v1.8). Captions without speaker marks stay in one colour. Two marks with no words between them count once, so a caption that rolls forward never swaps the colours back.
- **Suggestions.** When the captions show speaker changes, a small pop-up offers Conversation mode; when they look like sung lyrics (a ♪ with words beside it), it offers karaoke. **Turn on** or **Not now**; each is offered at most once per video and never when it is already on. Switch them off with Settings → Look → "Suggest Conversation mode or karaoke".

### Changed

- **One mode button.** The ♪ button is now the mode button: Off, **Conversation**, or one of the four karaoke styles. One mode at a time, so if a suggestion guessed wrong you switch from Conversation to karaoke (or back) in the same menu. The icon shows speech bubbles in the second speaker colour while Conversation mode is on, and the ♪ in pink while karaoke is on.
- **">>" is never shown as a word.** v1.8 showed the mark itself as a focus word; it is now removed whether or not Conversation mode is on.

### Not changed

Permissions (`storage` only), no network requests of Fovea's own, no audio or microphone, caption text never stored or uploaded.

## v1.8.0 — read-ahead lyrics, no display delay

From the owner's test of the track probe (an uploaded lyric track: whole track to 291 s, received at 0 s of playback): Fovea can know every lyric line before it is sung.

### Added

- **Read ahead with the whole caption track.** When captions are on, YouTube's player downloads the whole caption track for the video at once. A small page script (`track-hook.js`, run in the page with Manifest V3 `"world": "MAIN"`) keeps a copy of that response and passes it to Fovea in the tab. Fovea never requests captions itself and nothing leaves the browser. Auto-generated tracks carry YouTube's own time for every word; uploaded tracks time each line, and Fovea spreads the line's words by syllables. Live streams, ads and videos without a track keep the caption-by-caption behaviour. Setting: Settings → Reading → Read ahead (on by default).
- **Reader on the track.** In Automatic timing, the reader shows each word at its time in the track (no pace learning or catch-up needed). A chosen timing mode (word by word, spread phrases, fixed speed) is kept as chosen.
- **Show each word early** (Settings → Reading → Read ahead, Off to 1000 ms). Shows each word this much before it is spoken, so you can sing or say it on time. Applies to the reader and to the Sing-along word; the Stage ball stays on the beat. Needs the whole track.
- **Karaoke from the track.** Every karaoke style draws from the whole track when there is one, so each full line, and the line after it, is shown before it is sung, and the ball follows the video clock (pause, seek and playback speed stay in step).
- **Stage: next line eases into place.** The next line waits below the ball line; when its time comes it eases up into the main line (420 ms) and the following line fades in below. Off with Reduce motion.

### Changed

- **No display delay.** Both display delays (word by word, spread phrases) default to **0 ms** (was 50 ms). Settings saved by v1.7 that still have the 50 ms default move to 0 once; a delay you chose yourself is kept. "Keep each word on screen at least" stays at 50 ms.

### Not changed

Permissions (`storage` only), no network requests of Fovea's own, no audio or microphone, caption text never stored or uploaded.

## v1.7.0 — karaoke in plain sight, quicker words, music cues as notes

From the owner's test of v1.6: the music-note invitation never appeared on a real song, "[Music]" captions showed as text, and words should appear sooner and stay a little longer.

### Changed

- **Karaoke is a normal setting.** No hidden unlock: the Settings → Karaoke section is always there, and a new **♪ button** beside the Settings button in the reader's control bar opens a menu: Off, Stage, Sing-along word (line above), Sing-along word (words either side), Lyric scroll. The button turns pink while karaoke is on. Keyboard: arrows move through the menu, Enter chooses, Escape closes. Removed: the music-note invitation, the five-presses-on-the-logo unlock, the microphone button and "Hide karaoke again".
- **Words appear sooner.** Both display delays (word-by-word and spread phrases) default to **50 ms** (was 150 ms). Settings saved by v1.6 or older that still have the old 150 ms default move to 50 ms once; a delay you chose yourself is kept.
- **Music cues show notes.** Captions such as [Music], (music), [upbeat music] or [Música] are never shown as text. The reader shows three notes (♪ ♪ ♪) in place of the word; karaoke shows an instrumental break of three notes that lasts until the next words. A lyric's own ♪ marks also show as notes instead of a dot. Other cues (for example [Applause]) are unchanged.

### Added

- **Keep each word on screen at least** (Settings → Reading, 50 ms default, 0–300 ms). When captions arrive in a quick burst, each word stays up at least this long before the next one replaces it, instead of flashing past. Applies to word-by-word and spread-phrase timing (fixed reading speed already paces every word).

### Not changed

Karaoke's four styles and their drawing, every other setting and default, permissions (`storage` only), no network requests, no audio or microphone, no caption storage. The v1.6 settings for the unlock and the invitation count are no longer read.

## v1.6.0 — karaoke mode (hidden extra)

The owner asked for a hidden karaoke mode and chose all three concepts from the ideas round: Stage with a bouncing ball, Sing-along word (with a words-either-side option) and Lyric scroll. The Konami-code unlock was dropped at the owner's request.

### Added

- **Karaoke mode**, hidden until found. Two ways to find it: a note offering **🎤 Karaoke** when a video's captions contain music notes (♪), shown at most once per video and three times in all; or pressing the Fovea logo in Settings five times within four seconds. Once found: a **Karaoke** section in Settings (on/off, style, colour, bouncing ball, **Hide karaoke again**) and a microphone button in the reader's control bar.
- **Four styles.** *Stage* (whole line in a dark box, colour sweep per word, bouncing ball, next line below), *Sing-along word, line above* (one big word with its focus letter filling up, syllable dots, the line small above), *Sing-along word, words either side*, and *Lyric scroll* (earlier lines above, current word glowing, next line below). Caption gaps show three notes.
- Karaoke draws inside the reading row, so it uses the reader's position, dragging, font, word size and outline strength. It works with every Timing choice; its word times come from the timing that is running and are estimates.

### Changed

- The photo-negative overlay is turned off while karaoke is on (karaoke draws its own words).
- Settings logo is now a button (it is the second way to find karaoke). It does nothing until pressed five times.
- Engine: `countSyllables` split out of `estimateSpeechUnits` (timing unchanged, unit-tested), and block-timeline words carry a stable `id` so karaoke can follow a word when catch-up re-times it.

### Not changed

With karaoke hidden or off, the reader behaves exactly as in v1.5 (all 60 v1.5 browser checks still pass). Permissions are still `storage` only, with no network requests, no audio or microphone, and no caption storage. Six new settings are saved: whether karaoke was found and is on, its style, colour, ball, and how many music-note notes have been shown.

## v1.5.0 — long phrases keep up, comma pacing

From the owner's v1.4 test: Automatic timing works well; very long phrases fall behind.

### Changed

- **Long phrases fit the caption rhythm.** When a phrase would still be playing when the next caption is expected, Fovea speeds up that phrase so it finishes just before (by 92% of the longest recent caption interval, never longer than the gap limit; before two intervals are known, the gap limit). The learned pace is not changed, so the next phrase starts at the normal pace again. Never faster than about 500 WPM. Settings → Reading → Fine-tune → **Speed up long phrases so they finish before the next caption** (on by default).
- **Clause commas pace a phrase.** A comma between two stretches of three or more words ("when we got there, the doors were shut") now gets a clear pause; a comma beside a short list item ("red, green, blue") gets a short one. Captions without punctuation (most auto-generated captions) are timed exactly as before.

## v1.4.0 — Automatic timing that works, one pace control, quieter gap marker

From the owner's live test of v1.3: automatic timing never triggered on real YouTube.

### Fixed

- **Automatic timing did not trigger.** Replaying the owner's v1.1 livestream logs through the v1.3 detector shows it would have switched at the 4th caption, so the detector itself worked. The most likely cause is the rule that it ran only while the saved mode was **YouTube cadence**: if Block interpolation or Fixed WPM had been chosen while testing earlier versions, that choice was saved and automatic timing never ran. (This is our best explanation from the code and the logs; it was not confirmed live.)
  - Timing now has an **Automatic (recommended)** choice, which is the default. It runs whatever the earlier choice was.
  - Updating moves the saved Timing choice to Automatic once. If automatic timing had been turned off in v1.3, the chosen mode is kept.
  - It decides sooner: two phrase-sized updates in a row (with no word-sized one yet) now switch, as well as the v1.3 rule. On the owner's livestream logs it switches at the 3rd caption update. Word-by-word captions still never switch (unit-tested).

### Changed

- **Plain names.** Timing choices are now *Automatic (recommended)*, *Follow YouTube word by word*, *Spread phrases over time (block interpolation)* and *Fixed reading speed*. The note when Automatic switches reads "These captions arrive as whole phrases, so Fovea is now spacing the words out to match the speech." with **Undo**. Internally the modes keep their names (`cadence`, `block`, `manual`).
- **Settings follow the choice.** The settings for the chosen timing appear directly under **Timing**; the others are hidden instead of greyed out further down. Automatic shows both the word-by-word and the phrase settings. The line under Timing explains the current choice, and the Settings sheet now sits above the switch note when both are open.
- **One speaking-pace control.** "Fallback conversation pace" and "Pace adaptation strength" are combined. **Speaking pace** is where each phrase starts; **Learn the speaker's pace as captions arrive** (on by default) lets Fovea follow the speaker from there. Moving the pace yourself holds it for the current video. **Fine-tune** keeps the advanced values (how quickly it learns, display delay, ignore caption gaps longer than).
- **Gap marker.** The `[ … ]` marker is replaced by three small soft dots that breathe slowly (still with Reduce motion). Brackets remain an option under **Gap marker**.

### Added

- **Pace slider in the player bar**, beside the volume, shown only while phrases are being spread. It shows the pace in use; dragging it re-times the words still to come at once and holds that pace for the video; **Auto** beside it goes back to following the speaker.

### Not changed

Everything else in v1.3, including Shorts, the photo-negative effects and movable settings. Permissions are still `storage` only, with no network requests, no audio and no caption storage.

## v1.3.0 — Shorts, whole-word photo negative, automatic timing, movable settings

From the owner's live test of v1.2.

### Added

- **YouTube Shorts.** Fovea now runs on `/shorts/…` pages and reads the active Short's own player (the hidden watch player in the page is ignored). Shorts have no control bar, so a small Fovea button sits at the Short's top centre. The reader sits bottom centre, just above the Short's title overlay. Fovea tries to turn the Short's captions on; if the Short has none, it says "This Short has no captions, so there is nothing to read."; if it cannot tell, it explains where Shorts keep their captions switch (⋮ → Captions). Fovea cannot create captions where YouTube has none: it never listens to audio.
- **Photo negative for the whole word.** Two new focus effects: **Negative whole word** (every letter shows the inverted video; the focus letter keeps a coloured underline) and **Whole word on a negative box**. The menu is now called **Focus effect (incl. photo negative)** with the four negative options grouped together, since the v1.1 negative options were easy to miss. Falls back to the solid block in Windows high-contrast mode.
- **Automatic timing.** Phrase-delivered captions switch YouTube cadence to Block interpolation for that video, with a small message and **Undo**. Rules: the caption already on screen at start or after a seek is ignored; three phrase-sized updates (4+ new words) among the last six, outnumbering word-sized ones, are needed; five word-sized updates lock in word-by-word; at most one switch per video and never back by itself; every new video starts in your chosen mode; a manual choice overrides it; the saved mode is never changed by it. On by default; can be turned off.
- **Movable settings.** Drag the settings header (or use the move button with arrow keys) to pin settings anywhere in the window; they stay put while the page scrolls to the comments. Home or a double-click puts them back.

### Fixed

- **Focus underline drawn black in Bold outline** (v1.2): the text outline also stroked the underline, so it vanished on dark video. It is now a separate bar in the focus colour.
- **Long words on narrow players** (seen on Shorts): text before the focus letter overflowed to the right and ran under it. It now always grows leftwards, and with side words off the word gets the reader's full width.


## v1.2.0 — live feedback and short-form caption redesign

From the owner's first live tests of v1.1 (two diagnostics logs included).

### Fixed

- **Reader showing on Home, Subscriptions and Search.** YouTube keeps one player alive across its pages and moves it into the hover previews, so v1.1 attached to it there. Fovea now runs only on `/watch?v=…` and `/live/…` pages, removes its reader, eye button and caption hiding when you leave, and comes back when you open a video (if you left it on). This also fixes the scrambled hover previews and the reader jumping to the top-left (no player size) or the middle-left (the hover preview's position).
- **Eye button off-centre (low and to the right).** The button was an inline-flex box sitting on YouTube's 48 px text baseline, with 6 px of extra padding. It now copies the CC button's size and icon size and centres the icon explicitly. In a mock of YouTube's classic control bar, v1.1's button sat 12 px below the CC button and its icon 6 px below the CC icon (and smaller); v1.2 measures 0 px on both.
- **Reader start position.** It now starts in the lower third (reading line at 80% of the player height, at least 80 px above the bottom), stays hidden until placed (no top-left flash), and a caption-derived position is kept in the lower half, so top-of-frame captions no longer pull it up. Settings open above the reader instead of pushing it.
- **"Frozen at 79" in diagnostics.** Not a reader bug: `activeIndex` is a position in an 80-word rolling window, so it stays at 79 on long streams while the displayed word keeps changing. Display events now also log `streamSeq`, the word's absolute number in the caption stream.

### Changed (design)

- New default **Bold outline** caption style modelled on short-form video captions: Montserrat ExtraBold (bundled, OFL), white fill, black outline, soft shadow, coloured focus letter, and a 120 ms scale-only pop as each word lands (off under Reduce motion or the system setting). Also **Caption box** and **Classic** (the v1.1 look).
- The focus letter now sits exactly at the reader's centre for every font (the centre column sizes to the letter instead of a fixed `1ch`), so proportional fonts no longer leave gaps around it.
- Control dock redesigned as one glass pill of icon buttons with accessible names and tooltips.
- Settings redesigned as a sheet with **Look**, **Reading**, **Accessibility** and a collapsible **Advanced and diagnostics** section; Esc and a close button close it; forced-colours (Windows high contrast) support.
- Word size range widened to 26–72 px. "Text-shadow strength" is now "Outline and shadow".
- One-time migration: settings saved by v1.1 keep every choice, except that v1.1's monospace default font moves to Montserrat (v1.1 saved the default, so it cannot be told apart from a deliberate choice). Pick Monospace again in Settings to keep it; from v1.2 on that choice sticks.

### Not changed

Timing modes, delays, focus-letter rule, Fovea −1, colours and themes, negative styles, CC handling, permissions (still `storage` only), privacy (no network requests, no audio, no caption storage).


## v1.1.0 — Fovea (Claude iteration of Rhylo v1.0)

Renamed from **Rhylo Captions** to **Fovea Captions** at the owner's request. "Rhylo −1" is now called "Fovea −1"; its meaning is unchanged.

### Fixed (each covered by a test; v1.0 failed the same browser checks)

- **Lost first word:** a new caption that started with the previous caption's last word ("…said it." then "It was late") dropped that word. Rolling-caption overlap now needs at least two matching words.
- **Replayed words after a correction:** "I want to go" corrected to "I wanted to go home" re-read "to go". Corrections are no longer read as new speech; only genuinely new words are.
- **Skipped words in block mode:** when a new caption block arrived before the previous block's predicted words were shown, v1.0 deleted them (7 of 10 words in the mock test). They are now shown quickly in order (90 ms apart, at most 12) before the new block.
- **Future word revealed in block mode with Fovea −1:** the far-right slot could show a word before its time. Right-hand context now never goes past the newest released word.
- **"Previous words only" showed the wrong words** in YouTube cadence mode (earlier displayed words rather than the caption's real neighbours).
- **Numbers and abbreviations** ("$5,000", "U.S.", "3.5", "10:30") lost their focus letter and were drawn whole in the highlight colour.
- **Accents typed with combining marks** could split, highlighting a bare accent. Focus letters are now grapheme-safe.
- **Low-contrast solid inverted style:** the default coral used white text (2.87:1). Fovea now picks whichever of dark or white text has the higher WCAG contrast (6.59:1 for coral).
- **Colour theme menu did nothing to the highlight.** Each theme now sets its matching highlight colour.
- **Unexplained placeholder when captions are off:** Fovea now turns CC on with the reader (optional) and shows a plain-language notice when captions are off or unavailable, instead of `[ … ]`.
- **Word size and speed labels** were not restored from state (only visible once settings were saved).

### Added

- **Saved settings** (Chrome profile sync) and saved reader position (this device), with validation, safe defaults and **Reset all settings**.
- **One shared focus selector** for every timing mode. Fovea −1 now also works in Fixed WPM.
- **Caption diagnostics panel**: local, off by default, bounded to 1,000 events, caption text only by opt-in, copy/download/clear.
- **Eye button in YouTube's control bar** next to CC, plus a **toolbar button** and **Alt+Shift+F** shortcut.
- **Bundled readability fonts**: Lexend, Atkinson Hyperlegible, Andika, OpenDyslexic (SIL Open Font License, licence files included). No Google Fonts request.
- **Colour-blind-safe** (Okabe–Ito) and **high-contrast** highlight presets; two colour-blind-safe themes.
- **Opt-in screen-reader word announcements** (previously every word was announced).
- **Word splitting for Chinese, Japanese and Thai** using Chrome's `Intl.Segmenter`.
- **Icons** (an eye whose centre is empty space, with one focus dot).

### Changed

- Learned block pace is kept across seeks and timing-mode switches (still reset for a new video or a new baseline pace).
- A focus letter that would land on inner punctuation moves to the next letter (for example "o'clock" now highlights "c", not the apostrophe). The length-to-position rule is unchanged.
- Code split into `engine.js` (pure, unit-tested logic), `adapters/youtube.js` (all YouTube selectors) and `content.js` (page and UI). No build step.
- The player observer no longer watches text changes across the whole player (caption text has its own observer), which cuts work on every time-display tick.

### Unchanged on purpose

Default timing mode (YouTube cadence), all delays and paces (150 ms, 300 WPM, 180 WPM, 4.5 s, 20%), side-word opacity (60%), word size (42 px), the monospace reading font, underline focus style, the coral highlight, the one-time caption-position snapshot with its 7% lift, proportional dragging, keyboard movement, play/pause/mute/volume controls, the caption-gap marker, reduced motion, and the native timed-cue diagnostic.

## v1.0.0 — Rhylo

- Promoted Block interpolation to a selectable main timing mode in the central reader.
- Rhylo −1 for Block interpolation; calibration controls; long-gap rejection; native TextTrack diagnostic kept separate.
