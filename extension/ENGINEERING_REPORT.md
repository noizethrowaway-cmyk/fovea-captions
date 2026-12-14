# Engineering report: Fovea Captions v1.13.0

Base: Fovea Captions v1.12.0. Earlier folders and ZIPs were not modified. v1.13 is a new folder and a new ZIP. Earlier reports are in the CHANGELOG.

## 1. What changed

- **The focus marker is its own element.** `<i class="focus-mark">` sits inside `.current-word`, which is now `position:relative`. Until v1.12 the marker was a `text-decoration` underline in the Classic and Caption box styles, and an `.orp::after` bar in Bold outline. Both followed the focus glyph's box, so they moved with the pop animation, with a shouted word's 1.2× size and with fit-to-width shrinking. They also sat inside the descender area. The new marker works like this:
  - It is centred horizontally at 50%. The grid `1fr auto 1fr` always centres the focus letter.
  - Vertically it sits at `50% + (--fm-desc + --mark-gap) × --word-size + 2 × --mark-edge`. Every term comes from the reader's text size (`--word-size`), never from the size of the current word, so nothing per word can move it.
  - `--fm-desc` and `--fm-asc` are measured once per font or letter-case change by `updateMarkerMetrics()`. It uses canvas `measureText` with the word's computed font: `fontBoundingBoxAscent/Descent` gives the CSS half-leading baseline position, `(A − D) / 2` below the line centre, and `actualBoundingBoxDescent` of "gjpqyQJ" ("HQJ" in capitals) gives the lowest descender. It then sets shares of the text size on the panel.
  - The thickness is 0.13 × text size, close to Montserrat ExtraBold's stems. The dark edge is `0.075 × size × Outline strength`, half of the text stroke, so the marker looks like a letter stroke. The gap is measured between the outline and the marker's own edge.
- **The pop animation scales the three letter spans** with a shared transform origin (`centre − offsetLeft`), not the word element. The letters move exactly as before and the marker does not move.
- **A shouted word** (`data-emphasis="loud"`) is shifted up by 0.2 × descender depth, or down for the markers placed above, so it grows away from the marker. The marker is compensated so it stays put.
- **New settings** (`engine.js` schema, `content.js` defaults and UI):
  - `focusMarker`: underscore | spaced | overscore | caret | arrow-down | dot | none. Default: underscore.
  - `textCase`: as-is | lower | upper | small-caps. Default: as-is. It uses CSS `text-transform` / `font-variant-caps` on the reader and side words, and is copied to the photo-negative overlay.
  - `fontFamily: 'custom'` + `customFont`: a new `fontname` type. `cleanFontName` allows only letters, digits, space, `._-`, up to 64 characters, so the name is always safe inside the CSS string `--custom-font: "<name>"`.
- The arrows are `clip-path` chevrons inside a wrapper with a `drop-shadow` filter (the filter applies after the child's clip). They look the same in every font.
- In forced-colours mode the marker is painted in `Highlight`.
- **YouTube's caption notice is skipped** (`adapters/youtube.js`). When captions come on, the player draws "English (auto-generated)" / "Click ⚙ for settings" in a `.caption-window` with ordinary `.ytp-caption-segment` spans, so Fovea showed "settings" at the start of a video. `captionSegments()` now drops any caption window whose segments hold an icon (svg/img), or whose short text (90 characters or fewer) matches the hint in English, Spanish, French, German or Portuguese. The patterns are tight: only a gap for the icon is allowed between "click" and "for settings", so speech that mentions settings is still read. The localised wordings other than English are from memory, not checked against live YouTube.
- Interface text: the new strings have Spanish and French entries. "Coloured letter, underlined" became "Coloured letter".

## 2. Why

The owner noticed a new page started with "Settings" in the reader. The owner's usability feedback:
- The underscore bounced between words.
- It looked thinner than the outlined letters.
- The tail of a g or y clipped into it, even with Reduce motion on.

The owner also asked for these choices: no marker, a spaced marker, a marker above the letter, ^ and down arrows, other letter cases, and more fonts.

## 3. Google Fonts: assessed, not built as a download

- **Store rules.** The Chrome Web Store's Manifest V3 "remotely hosted code" ban covers JavaScript and Wasm, not fonts or CSS. So loading a font file from `fonts.gstatic.com` is not forbidden as such.
- **Fovea's own promise.** The store listing, PRIVACY.md and the website say Fovea makes no network requests of its own. Fetching fonts from Google would send each viewer's IP address and font choice to Google. That would break the promise, need a privacy-policy and data-disclosure change, and probably a host permission. In 2022 a German court (LG München, 3 O 17493/20) found that embedding Google Fonts from Google's servers without consent breached the GDPR.
- **Page policy.** Fovea loads its bundled fonts from bytes for this reason: YouTube's `font-src` policy and Trusted Types can block a URL font.
- **What was built instead.** "A font on your computer" lets anyone install any Google Font (or any other font) on their own system and use it by name. Fovea makes no request, needs no new permission and changes nothing for privacy.
- **Possible later step.** Every Google Font is open-licensed (OFL or Apache), so a few popular ones can be bundled in the extension, as was done with Lexend, Atkinson Hyperlegible, Andika and OpenDyslexic, at about 15–35 KB each.

## 4. Behaviour deliberately preserved

- The default look is unchanged: a coral bar under the focus letter. It is steadier, slightly lower and slightly thicker.
- Solid block and negative letter: no marker, as before.
- Negative whole word: keeps its marker, as before.
- Karaoke and the experimental timed-words line are unchanged.
- Every v1.12 setting keeps its value.

## 5. Files

- Changed: `manifest.json` (version), `engine.js`, `content.js`, `adapters/youtube.js`, `i18n-es.js`, `i18n-fr.js`, `README.md`, `CHANGELOG.md`, `TESTING.md`, this report.
- Test harness: `tests/engine.test.js` (2 new tests), `tests/browser.mock.test.js` (6 new tests, 2 updated).

## 6. Tests run

- Unit (Node 22): 112 / 112 pass.
- Mock browser (headless Chromium, fake watch page, strict page policy): 109 / 109 pass.
- Web video test build: see TESTING.md.
- ESLint is clean, `node --check` passes, and the manifest is valid JSON.

## 7. Not tested

- Live YouTube, including the exact markup and wording of the player's caption notice. The mock copies its structure, and the fix was checked to fail on v1.12 and pass on v1.13.
- Windows and macOS system fonts. The measurement is the same code, but only Linux fonts were available here: the Monospace choice resolves to DejaVu Sans Mono on this machine, Consolas or SF Mono elsewhere.
- Real installed Google Fonts other than the DejaVu family.

## 8. Known limitations and risks

- The bar has the same width under every letter. A very wide letter (W, m) is wider than the bar, and a narrow one (i, l) is narrower. This is deliberate: a bar that changed width with each letter would move again.
- An accented capital (Å, É) can reach above the "Line above the letter" marker, because the ascender is measured from plain letters to keep the marker close.
- Small capitals are drawn by the browser when a font has no true small capitals, so they can look a little light.
- Checking whether a font is installed compares text widths. A font that happens to match both fallback fonts' widths exactly would be reported as missing, but it is still used if present.

## 9. Install or update

Remove or disable v1.12, then load the unpacked `fovea-captions-extension-v1.13` folder in `chrome://extensions` (Developer mode), and refresh YouTube tabs. New options are in Settings → Look: **Focus marker**, **Letter case**, and Reading font → **A font on your computer…**.
