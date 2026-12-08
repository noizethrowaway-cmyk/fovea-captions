<p align="center"><img src="media/banner.png" alt="Fovea Captions" width="700"></p>

# Fovea Captions

**YouTube captions, one big word at a time.** Fovea is a Chrome extension that shows YouTube's own closed captions one word at a time, right where your eyes already are, with a highlighted focus letter that tells your eyes where to land. And when the music starts, karaoke mode lets you sing along.

🌐 **Website and live demo:** https://noizethrowaway-cmyk.github.io/fovea-captions/
🔒 **Privacy policy:** https://noizethrowaway-cmyk.github.io/fovea-captions/privacy.html

<p align="center"><img src="media/screenshot-reader.png" width="420"> <img src="media/screenshot-karaoke.png" width="420"></p>

## Features

- 👁️ **One word, one focus letter**, with optional faded neighbour words for context
- ⏱️ **Smart timing**: follows word-by-word captions, spreads whole-phrase captions at the speaker's pace, or a fixed 80 to 600 words per minute
- 🎤 **Karaoke mode**: Stage with a bouncing ball, Sing-along word (two layouts) and Lyric scroll, from the ♪ button. [Music] shows as ♪ ♪ ♪
- 🎨 **Your look**: bold outline, caption box or classic; any colour; photo-negative focus effects; 26 to 72 px words
- 📖 **Readable for everyone**: Lexend, Atkinson Hyperlegible, Andika and OpenDyslexic built in, colour-blind-safe themes, reduce motion, keyboard control
- 📱 Videos, livestreams and Shorts

## Install

- **Chrome Web Store:** coming soon. The link will appear here and on the website.
- **Before then:** download the latest zip from [Releases](https://github.com/noizethrowaway-cmyk/fovea-captions/releases), unzip it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder.

Then open a YouTube video with captions and click the eye button next to CC (or the toolbar icon, or press Alt+Shift+F).

## Privacy in one line

One permission (`storage`), runs only on youtube.com, no network requests, no analytics, no microphone, captions never stored or sent. Full details: [PRIVACY.md](PRIVACY.md).

## Feedback, bugs and ideas

Everything goes through [GitHub Issues](https://github.com/noizethrowaway-cmyk/fovea-captions/issues/new/choose):

- 🐞 [Report a bug](https://github.com/noizethrowaway-cmyk/fovea-captions/issues/new?template=bug_report.yml)
- 💡 [Request a feature](https://github.com/noizethrowaway-cmyk/fovea-captions/issues/new?template=feature_request.yml)
- 💬 [Feedback or a question](https://github.com/noizethrowaway-cmyk/fovea-captions/issues/new?template=feedback.yml)

Please 👍 existing requests rather than opening duplicates, and don't post personal details (issues are public).

## Updates

New versions are listed in [Releases](https://github.com/noizethrowaway-cmyk/fovea-captions/releases) and [CHANGELOG.md](CHANGELOG.md). Once Fovea is on the Chrome Web Store, Chrome updates it automatically.

## What's in this repository

This repository hosts the website (GitHub Pages, served from the root of `main`), the privacy policy and the issue forms.

| Path | What |
| --- | --- |
| `index.html` | Product page with the live demo |
| `privacy.html`, `PRIVACY.md` | Privacy policy |
| `demo/` | Live demo: the unchanged Fovea v1.7 reader scripts and fonts, plus a small shim that lets them run on a normal web page |
| `assets/`, `media/` | Images |
| `.github/ISSUE_TEMPLATE/` | Bug, feature and feedback forms |

Fonts are under the SIL Open Font License (licence files beside them). Fovea Captions is an independent project, not affiliated with or endorsed by YouTube or Google.
