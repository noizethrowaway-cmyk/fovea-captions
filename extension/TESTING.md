# Fovea v1.13.0 test guide

Tests are grouped by what they actually exercise. **No automated test ran on live YouTube.** v1.1 to v1.4 were tried live by the owner (v1.4's automatic timing worked well; very long phrases fell behind, which v1.5 aims to fix). Later versions have been run on the mock page only, apart from the owner's own use. Shorts support was built from published page details and a mock Short, not a real one.

| Layer | What it is | Result for v1.13.0 |
| --- | --- | --- |
| Unit | `engine.js` and `i18n.js` pure functions in Node 22 (`node --test tests/engine.test.js`) | 112 / 112 pass |
| Mock browser | The unpacked extension loaded into headless Chromium (Playwright build), on a **fake** YouTube page served at `https://www.youtube.com/watch?v=mock` with a generated test video and a strict page policy (Trusted Types, `font-src 'self'`, `connect-src 'self'`) | 109 / 109 pass |
| Web video test build | The web-video test zip loaded into headless Chromium, on a **fake** course page (`https://lessons.example.com`) with an HTML5 video and a WebVTT subtitle track (`node tests/web-video.mock.test.js <folder>`) | 6 / 6 pass |
| Static | `node --check`, manifest JSON, referenced-file check | Clean |
| Live YouTube | Real videos in desktop Chrome | **Not run** (not possible from the build environment) |

The test harness (tests, mock page, test video, v1.0 reference copy) ships separately as `fovea-dev-tests-v1.13.zip`, not inside the extension. Unzip it next to the extension folder `fovea-captions-extension-v1.13`. The web video test build has its own test file in the same harness (`tests/web-video.mock.test.js`), run against the unzipped `fovea-captions-web-video-test-v1.13` folder.

## v1.13 additions

Unit (2 new): YouTube's "Click for settings" notice is recognised in five languages, while speech such as "click the settings icon" and long text are not; the focus marker, letter case and installed-font settings are validated (unknown values fall back to Underscore and As written); font names are trimmed, and names that could break out of CSS quoting (quotes, backslashes, semicolons, brackets) or are over 64 characters are refused; profiles leave the new settings alone.

Mock browser (6 new, 2 updated):

1. The marker's top edge is the same to a half pixel for "cat", "yoga", "giggly", a shouted "WOW!" and a long word that shrinks to fit; it is centred under the focus letter, below the measured lowest descender with a gap, and at least 11% of the text size thick.
2. With Reduce motion off, the landing pop animates the letters for several frames while the marker's position never changes.
3. Each marker style is in place: Underscore, Underscore set lower (lower by at least 10% of the text size), Line above (clear of the measured ascenders), ^ under, down arrow above, dot under, None hidden; the solid block and negative letter styles hide the marker and grey out the setting; the negative whole word keeps it.
4. Letter case: lowercase, ALL CAPITALS and Small capitals set the reader's and side words' look, and the focus letter stays the one chosen from the words as written.
6. YouTube's notice: caption windows built like the player's ("English (auto-generated)" / "Click for settings", in text or with the gear icon) are skipped and the status says "Waiting for captions…"; a real caption window beside the notice is read, and so is speech about settings. The same test fails on v1.12 (the reader showed "settings").
5. A font on your computer: the name field shows only for that choice; an installed font (DejaVu Sans) is used and reported; a missing font is reported and Montserrat is shown; a name with CSS characters is refused and the previous name kept; no network request is made.
- Updated: the v1.3 Bold outline colour test now measures the marker bar itself; the v1.3 negative whole word test checks the marker is shown instead of a text underline.

Not tested: real Windows and macOS system fonts (the monospace font on those systems is measured the same way, but only Linux fonts were available here), and live YouTube.

## v1.12 additions

Unit (15 new): sound cues become one token with an icon (music cues, cues over four words and brackets without a sound word stay as they are), also in a caption track, and karaoke still skips them; "!" and shouted capitals are loud, all-caps captions and short acronyms are not, and scripts without case never are; text direction by script with hysteresis, and right-to-left language codes; Arabic keeps its joins either side of the focus letter (Latin and Hebrew unchanged); 3 and 4 speaker colours cycle and the default of 2 is exactly v1.9; "JOHN:" keeps one colour and is reported per word, mixed-case names count only after ">>", and a capitalised word with a colon mid-sentence is not a name; parseCaptionTrack takes the speaker count; caption lines, the line at a time, the clock and the transcript text (with a second language); profiles change only their own settings and every profile value is valid; a default value is kept exactly (78% outline); settings files round-trip, are validated and other files are refused; interface language resolution and fallback; status lines built from parts translate part by part; every translation keeps its placeholders and every interface text in the settings template has a Spanish and a French translation.

Mock browser (8 new; the v1.2 settings test now also expects the Quick setup section):

1. Expressive captions: [Applause] shows 👏 and its word; a shouted word and a word with "!" are 20% bigger; with the setting off, [crowd cheering] shows as one plain item.
2. Conversation mode with 3 colours cycles 1, 2, 3, 1 (third colour Okabe–Ito yellow); "JOHN:" and "MARY:" keep their colours and names; the name label hides when switched off and outside conversation mode.
3. Low vision profile: 10% text, monochrome theme, yellow focus block, caption box, Atkinson; a note with Undo; Settings stay open; Undo restores every saved setting exactly.
4. Settings file: Save downloads `fovea-settings-<date>.json`; Load applies it with a note; a file that is not a Fovea settings file is refused with a plain message.
5. Dual language: with an English track and a Spanish translation (`tlang=es`), the reader reads English and the Spanish line under it follows the video; Settings says "Reading English, with Spanish underneath."
6. Transcript: Download saves `fovea-transcript-<title>-en.txt` with "[0:00] one0 two0" lines and the Spanish line under each.
7. Interface language: Español translates group titles, profile buttons, the reset button, the settings button's label, the eye button's label and option text, and saves the choice; English puts it back.
8. Right-to-left: Arabic captions set the reader's direction to right to left, put the previous word on the right, and keep zero-width joiners at the focus letter; English captions flip it back.

Web video test build (6): joins the largest captioned video (not a small one) and starts off with a floating button over it; turning on switches the subtitle track to hidden, hides the browser's own caption drawing and reads the cues in time; WebVTT voice spans become named speakers in Conversation mode; the reader stays inside the video and turning off puts the track back to disabled; a page without a subtitle track gets no Fovea; no page errors and no requests to other hosts.

Not tested: real sites with custom players, YouTube's real Auto-translate behaviour (whether the player downloads both tracks in every case), Spanish and French text lengths in every narrow layout, and live right-to-left captions.

## v1.11 additions (reader box)

Unit (4 new): the box settings accept auto/custom and a 10–100% width and fall back otherwise; "Fit the words" is 8 em plus padding, widens for a long word, never passes 96% (98% on narrow windows) of the video, grows around the centre column with side words, and keeps the full width for karaoke (a custom width still applies); a custom width is a share of the video at any player size, with a 10% and 80 px floor; dragging a side edge keeps the other edge still, stops at the video edge and never goes below the minimum.

Mock browser (9 new):

1. By default the box fits the words (267 px of a 960 px video for "hello"), starts centred, drags left by the amount dragged, and stops at the video's right edge.
2. A very long word widens the box (no shrinking, text inside the box and the video), and two seconds later a short word narrows it back to the same width.
3. With the box at an edge, the control bar and status line stay inside the video, the control bar stays on one row, and the settings sheet stays inside the tab.
4. Side words widen the box around the centred word; karaoke keeps the full width, as in v1.10; turning karaoke off returns to the fitted width.
5. Settings: Reader box size is closed by default; the custom-width slider switches to Custom and sets 30% of the video, keeping the box centred.
6. Scaling: a custom box moved to one side keeps exactly 30% of the video and the same relative place when the player goes from 960 to 640 px and back.
7. Resize mode: opened from Settings (which close); frame and bar shown, control bar hidden; the right handle narrows the box by the distance dragged with the left edge still; the left handle stops at the video's left edge with the right edge still; a corner drag changes the text size (6% → 9%) and keeps the reading line in place.
8. Keyboard in resize mode: Right +2%, Shift+Left −10%, Up +0.5% text, Home back to Fit the words, Escape finishes and restores the reader's label; the box is saved to Chrome storage; arrow keys move the reader again afterwards.
9. A custom width and place come back after a reload; Reset all settings returns to Fit the words.

Screenshots of the fitted box, the box dragged to the left, a long word, the settings section, resize mode and a resized box in a smaller player were reviewed by eye on the mock page.

## v1.7 additions

Unit (4 new, 1 replaced): v1.6-era delays left at 150 ms move to 50 ms once, chosen delays and v1.7 settings are untouched; music cues ([Music], (music), [ MUSIC ], [upbeat music playing], [Música]) become one notes token while [Applause] and the word "music" in speech are untouched, and notes-only tokens are recognised; a music cue is an instrumental-break line of its own (repeated cues make one break) that lasts until the next words; karaoke settings validate and the v1.6 unlock settings are gone (replaces the v1.6 settings test).

Mock browser (4 new; the v1.6 invitation, unlock and invitation-count checks are removed; three checks updated):

1. Karaoke is a normal setting: the Settings section is shown, the ♪ button sits right after the Settings button, reads "Karaoke: off" and opens a menu.
2. ♪ menu: lists Off and the four styles with Off ticked, focuses the ticked item, keeps the control bar visible, Arrow Down moves, Escape closes and returns focus, Enter on Stage turns karaoke on (button label, Settings checkbox and style follow, saved), a click outside closes it.
3. [Music] cues: the reader shows three notes and no text; words after the cue read normally; "(upbeat music)" also shows notes; in karaoke the cue shows the notes break, no "Music" text, and the next words start a new line.
4. Timing: the delay sliders default to 50 ms and the hold to 50 ms; the first word appears about 50 ms after its caption; three caption updates 5 ms apart each show, each held at least 50 ms.

Updated: the v1.2 settings check now lists the Karaoke group; the cadence delay check looks 15 ms after the caption (50 ms delay); the Stage check compares the reading line with karaoke on and off (instead of before the first caption, which moved by the reader's one-time caption snapshot).

The browser suite ran three times with the strict page policy and once without it: 71 / 71 each time. Screenshots of the ♪ menu, [Music] in the reader, the karaoke break and the styles were reviewed by eye on the mock page.

## v1.6 additions (karaoke mode)

Unit (9 new): `countSyllables` gives exactly the syllables inside `estimateSpeechUnits` (so speech timing is unchanged); music notes are recognised; karaoke lines start after sentence ends, music notes and [sound cues], at the length budget, after a pause over 1.6 s and at a new phrase of 3+ words, but word-by-word captions only break on length, punctuation or pauses; lines never re-flow, duplicates are ignored, old lines are dropped whole; the fill lasts the word's syllables at the pace and completes by the next word, an explicit duration wins, and the ball hops between word starts; a finished line hands over to the next known line, re-timed words are followed, clear empties the track; syllable dots and the ball arc; block-timeline words keep their id through catch-up; settings validate.

Mock browser (11 new; the v1.2 settings check now counts visible groups only, because the Karaoke group is hidden until found):

1. Hidden by default: no Karaoke group, no microphone button, the logo is a button named "Fovea".
2. Music-note captions show "♪ Music in the captions. Sing along?" with a 🎤 Karaoke button and no Undo; pressing it turns on Stage, shows the group and the pressed microphone, and saves unlocked, on, Stage and one invitation shown.
3. Stage with phrase timing: the first sentence, then the second, with the second waiting below the first; sung words only grow; the sweep is seen part-way through words; the ball is shown, moves only forward and arcs between words; the reader's own word is hidden; the reading line moves by at most 2 px.
4. Sing-along word: words in order, "wonderful" has focus letter "n", 3 syllable dots, the line above, the fill part-way, lit dots within range; the words-either-side option shows "wonderful" and "sunshine" beside "morning" and no line above.
5. Lyric scroll: while the second sentence is sung the first is above and the third below; on the third, both earlier lines are above; sung, current and upcoming words show together.
6. Word-by-word captions: the line builds as words arrive; the newest word is the one being sung.
7. Fixed reading speed: the line grows word by word and the fill is seen part-way.
8. A caption gap shows three notes; the next caption (after the pause) starts a new line; the ball follows its checkbox and is hidden with Reduce motion.
9. Photo-negative overlay off during karaoke; the microphone button turns karaoke off and the reader word returns, with the overlay.
10. Hide karaoke again hides it; four logo presses do nothing; the fifth unlocks and turns it on with a note; hidden state is saved.
11. The music-note invitation appears once per video and three times in all (the count is saved).

Screenshots of the four styles, the invitation and the Settings section were reviewed by eye on the mock page (`preview-*.png` beside the ZIP).

## v1.5 additions

Unit (8 new): with captions every 5 s, a 16-word phrase finishes by 4.6 s (without fitting it runs past 5 s) and the learned pace is the same either way; a phrase that already fits is untouched; a long first phrase (no rhythm yet) fits within the gap limit; fitting never exceeds about 500 WPM; an uneven uploaded-caption rhythm (2, 2, 4, 2 s) does not squeeze a 10-word line; a seek forgets the rhythm; clause commas pause 0.8 units and list commas 0.2, with unpunctuated phrases weighted exactly as before; in a spread phrase the gap at a clause comma is more than 1.5 times a normal gap.

Mock browser (1 new): the Fine-tune option is on by default, and a 24-word phrase at 120 WPM (about 12 s unfitted) reaches its last word within 4.6 s. The v1.4 pace-slider check turns fitting off for its own measurement.

## v1.4 additions

Unit (4 new, migration and detector tests updated): the owner's livestream log pattern (caption update sizes from the v1.1 logs, two video starts) switches at the 3rd update after each start; a word-by-word stream never switches; v1.3 settings migrate to Automatic (and keep the mode if automatic timing was off; 0% adaptation becomes learning off); `setPace` re-times only the words still to come.

Mock browser (8 new; the 3 v1.3 automatic-timing checks are replaced; the word-by-word checks now choose *Follow YouTube word by word* explicitly, because Automatic would rightly treat their multi-word updates as phrases):

1. Automatic is the default; its two settings panels sit directly under Timing; no pace control in the player bar.
2. Automatic: four phrase captions on a new video switch at the 3rd; the note text, Undo and `role="status"`; Timing still reads Automatic, status reads "Automatic · Spreading phrases"; the saved choice is `auto`; Undo returns to word by word and it does not switch again on that video.
3. The next video starts word by word again; word-by-word captions keep it there and show the newest word.
4. *Follow YouTube word by word* never switches, and shows only its own settings.
5. Each Timing choice shows only its own settings.
6. Player-bar pace: shown only while spreading phrases; dragging to 120 WPM holds learning (Auto off) and moves the Settings slider too; dragging to 360 WPM part-way through a 16-word phrase at least doubles the words shown in the next 1.5 s; Auto turns learning back on; hidden for word by word.
7. Gap marker: three dots after a 2 s gap, gone at the next word; brackets when chosen.
8. The learning checkbox turns learning off and on.

## v1.3 additions

Unit (7 new): Shorts page kind (and 6 look-alike paths rejected); Shorts bottom-centre position; caption-delivery detector: word-by-word recognised and never flipped, phrases switch after three phrase updates, mixed and exactly-3-word updates stay undecided, zero-word updates ignored, seek and new-video resets; new settings validate.

Mock browser (10 new, plus a second fake page modelled on a Short: portrait player, hidden control bar, hidden watch player, active-reel attribute):

1. Bold outline: the focus underline is in the focus colour. **v1.2 fails this check** (its underline was stroked black).
2. Negative whole word: every overlay letter sits on the reader's letter to 0 px, the reader's own letters are transparent, the focus underline stays, and about 30% of the word's box is inverted video in a screenshot comparison.
3. Whole word on a negative box: the box covers the whole word and about 70% of its pixels are inverted video; the overlay goes away when the effect is turned off.
4. The focus-effect menu groups the four photo-negative options.
5. Settings: dragged by the header to the window edge (clamped), unchanged after scrolling 1,600 px to the comments, arrow key moves 20 px, Home docks it back.
6. (Replaced in v1.4.) Automatic timing: four phrase captions switch to Block at the fourth (the first is the start snapshot), the toast and Undo appear, the saved mode stays YouTube cadence, Undo returns to cadence and it does not switch again on that video.
7. (Replaced in v1.4.) The next video starts in YouTube cadence; word-by-word captions keep it there and the newest word is shown.
8. (Replaced in v1.4.) Automatic timing can be turned off.
9. Shorts: the reader attaches to the Short (not the hidden watch player), the Fovea button sits at the Short's top centre, captions are switched on through the hidden CC button, words are read, a long word grows left of the focus letter with the focus letter centred, and the reading line sits at 72% of the Short's height.
10. Shorts without captions: the notice "This Short has no captions, so there is nothing to read."

Screenshots of both whole-word negatives, the toast and a Short were reviewed by eye; that review found the black underline and the long-word overlap, both fixed and now tested.

## v1.2 additions

Unit (4 new): watch/live page detection (13 non-video pages rejected, including Home, Subscriptions, Search, channels, Shorts and `/watch` without a video); lower-third default position at player heights 200–2160 px, always at least 80 px above the bottom; caption-derived positions kept in the lower half and clear of the controls; one-time migration of v1.1 settings and validation of the new caption style.

Mock browser (9 new):

1. Eye button: icon centred in its button (0 px), level with the CC button and the same drawn size, on a mock of YouTube's classic control bar (inline-block buttons on a 48 px line). **v1.1 fails this check** (button 12 px low, icon 6 px low and smaller), matching the owner's report.
2. Default style is Bold outline with bundled Montserrat ExtraBold (weight 800, outline present).
3. Caption box draws one continuous dark box behind the word; Classic has no outline.
4. The focus letter's centre stays at the reader's centre (0 px) for "illicit", "WWWWWWW" and "mi" in a proportional font.
5. Settings open above the reading line, on screen, in four groups, without moving the reader; the close button works.
6. Diagnostics: over 100 caption words, `activeIndex` stays at 79 (the window) while the new `streamSeq` keeps counting.
7. Default position: reading line at 80% of the player height and centred, visible before captions, and moves less than 1% when the first caption arrives.
8. Leaving for Home, Subscriptions and Search (with a caption in the moved player, as in a hover preview) removes the reader, eye button, negative overlay and caption hiding; returning to the video restores exactly one reader and one button.
9. Loading Home directly with Fovea switched on shows no reader or button.

Screenshots of the three caption styles, the control dock and the settings sheet were reviewed by eye on the mock page.

## v1.0 comparison

The same mock-browser checks were run against the unchanged v1.0 build before the Fovea rename and new features were added (27 checks at that point). v1.0 failed 8: lost first word on a fresh cue, replayed words after a correction, 7 of 10 words skipped when a block arrived early, future word in the far-right slot, wrong "previous words", Rhylo −1 unavailable in Fixed WPM, "$5,000" with no focus letter, and white-on-coral inverted text. v1.1 passes all of them.

## Unit tests (Node)

- Tokenising: whitespace text identical to v1.0; Japanese and Chinese split into words with punctuation attached; graphemes keep accents and emoji whole.
- Caption diff, synthetic sequences: word-by-word (1), 2–3-word increments (2), a full 6–12-word block (3), rolling overlap (4), a correction not replayed (5), legitimate repeats like "very, very" kept (6), empty/unchanged/duplicate captions (15); agreement with v1.0 on cumulative and multi-word rolling cases.
- Focus letter: identical to v1.0 on a word corpus wherever v1.0 picked a letter; length mapping unchanged; short, long, hyphenated, accented, numbers, abbreviations, round-trip safety.
- Focus selector: current word, Fovea −1, 1 and 2 context words, sequence boundaries (no invented or repeated words), no read-ahead except Fixed WPM's queue, identical output for any timing source.
- Contrast: WCAG ratio formula; best text colour for every preset.
- Speech weighting: identical to v1.0 for Latin script; punctuation pauses; CJK character counting.
- Block timeline: weighted spreading and total duration (3), long-gap rejection and EMA maths (7, 8), 0% adaptation, too-short intervals, catch-up instead of skipping, bounded backlog, video-clock scheduling with pause and seek (9, 10), full reset for a new video (12), duplicate updates ignored.
- Diagnostics log: off by default, caption text excluded unless opted in, bounded, valid JSON export.
- Settings: missing or corrupt storage gives defaults, numbers clamped to the UI range, unknown keys dropped, position validation.

## Mock-browser tests (headless Chromium, fake YouTube page)

Labelled mock: the page, player, caption DOM and CC button are fakes written for the tests.

1. One reader host; eye button beside CC; starts off.
2. Turning on shows the reader, turns CC on, shows a visible notice.
3. Cadence: newest word after the display delay (50 ms from v1.7; not shown 15 ms after the caption); multi-word update shows only the newest word.
4. Cadence + Fovea −1 with 1 and 2 context words; "Previous words only" uses real neighbours.
5. Fixed WPM: every word once, in order; fresh-cue first word kept; corrected caption not replayed; Fovea −1 available.
6. Block: a sentence read word by word in the main reader with no secondary row; early block catches up with no skipped words; pausing freezes the timeline; 2× playback advances exactly 2 video-seconds per real second (measured 2.00); Fovea −1 never reveals a future word; seeking clears stale words.
7. Rendering: "$5,000" focus letter; dark text on coral in solid inverted style; negative overlay aligned to the letter to under 1 px; colour themes change the highlight.
8. Fonts: all four bundled fonts load and are used, with no external font request, under the strict page policy.
9. Photo-negative style: a screenshot comparison found about 40% of pixels in the focus-letter box are the inverted video (the rest is background and glyph edges).
10. Controls: play/pause and volume drive the real `<video>`; drag position stays proportional after a player resize; Reset position.
11. Diagnostics: off by default; records caption, pace and display events; caption text excluded; JSON download works.
12. Toolbar/shortcut path: a message from the service worker toggles the reader. (The toolbar click and the key press themselves cannot be driven in headless mode.)
13. Saved settings and position survive a reload; corrupt stored settings fall back to defaults; Reset all settings.
14. Turning off restores native captions and turns CC back off; turning captions off mid-video shows a clear notice instead of the gap marker.
15. No page or console errors during the whole run.

## Not tested

- **v1.5 on live YouTube**: how fitted long phrases and comma pauses feel on real livestreams and uploaded captions. **v1.4 on live YouTube**: whether Automatic switches on real uploaded and live captions and stays word by word on auto-generated ones, the feel of the player-bar pace slider, the gap dots over real video. **v1.3 on live YouTube**: real Shorts (their player, whether clicking the hidden CC button turns captions on, where their captions sit), automatic timing on real uploaded, auto-generated and live captions, the negative effects over real video. **v1.2 on live YouTube**: the new page detection against YouTube's real navigation, the eye button in YouTube's current control bar (the mock models the classic one; the button copies whatever size YouTube's CC button has), the new styles over real video, real caption DOM, auto-generated versus uploaded captions, timing feel, livestreams, Shorts, theatre/fullscreen/miniplayer layouts, ads, YouTube's real control bar and CC button, YouTube's real page policy.
- Playback at 0.5× (2× and 1× were tested).
- Native TextTrack/WebVTT cues (synthetic tests 13 and 14): YouTube normally does not expose caption tracks to the browser, and the mock does not either.
- Browser zoom levels and hardware-accelerated video for the negative styles.
- Chrome Web Store packaging, Windows and macOS (tests ran on Linux).

## Live test checklist (please run in desktop Chrome)

For each video, note: whether captions arrive word by word or as phrases, whether the eye button appears beside CC, the timing mode used, whether words feel early or late, and anything odd. Turn on **Caption diagnostics** and **Download log** after a minute or two.

1. A language lesson or slow speaker with auto-generated captions (word by word): try YouTube cadence, then Fovea −1.
2. A long conversation or podcast with uploaded captions (phrase blocks): try Block interpolation.
3. A lecture or presentation.
4. News or documentary narration.
5. A video with long pauses: check the pace does not slow after pauses.
6. A livestream with live captions (expect only chunk ends in YouTube cadence until live mode exists; see `ROADMAP.md`).
7. Fullscreen and theatre mode: reader stays put, no bouncing when controls appear.
8. Change settings, reload the page: settings and position come back.
9. Turn CC off while reading: the notice appears; turn Fovea off: CC returns to how it was.
10. Try each reading font and the negative character / negative block styles over bright and dark scenes.
11. (v1.2) Turn Fovea on, then go to Home, Subscriptions and Search and hover thumbnails: no reader, no eye button in previews, no scrambled previews. Open a video: the reader returns.
12. (v1.2) Check the eye button sits level with CC, in normal, theatre and fullscreen.
13. (v1.2) Try Bold outline, Caption box and Classic; tick Reduce motion and confirm the pop stops.
14. (v1.3) Open 3–4 Shorts with Fovea on, including one you know has captions and one without: check the button at the top, whether captions come on by themselves, the notice when there are none, and scrolling to the next Short.
15. (v1.3) Play a video with uploaded captions (phrases): after a few captions the "switched to Block interpolation" message should appear; try Undo. Then open a video with auto-generated captions: it should stay in YouTube cadence.
16. (v1.3) Settings → Look → Focus effect: try Negative whole word and Whole word on a negative box over bright and dark scenes.
17. (v1.3) Open settings, drag them by the header to the side, scroll down to the comments, and change a setting.
18. (v1.4) After updating, open Settings → Reading: Timing should say **Automatic (recommended)**, with the word-by-word and phrase settings right under it.
19. (v1.4) Play a video with uploaded captions (phrases), with diagnostics on: within the first three captions the note "These captions arrive as whole phrases…" should appear. Try Undo once, then reload and leave it. Open a video with auto-generated captions: no note should appear.
20. (v1.4) In a phrase-caption video or livestream, hover the reader: a pace slider sits beside the volume. Drag it slower and faster and check the words follow; press Auto to let Fovea follow the speaker again.
21. (v1.4) Pause speech for a few seconds: three soft dots should appear in place of `[ … ]`. Check they are visible but not distracting over bright and dark scenes.
22. (v1.5) On a livestream or podcast with uploaded captions, with diagnostics on: watch for long caption lines. They should play faster and finish before the next caption arrives, then the pace should return to normal. Diagnostics `pace` events show `fitted: true` and the phrase's `blockWpm` when this happens.
23. (v1.5) On a video with punctuated (uploaded) captions, check that sentences with clause commas get a natural short pause at the comma, and lists ("red, green, blue") do not.
