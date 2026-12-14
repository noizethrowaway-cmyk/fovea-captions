<p align="center"><img src="media/banner.png" alt="Fovea Captions" width="700"></p>

# Fovea Captions

**YouTube captions, one big word at a time.** Fovea is a Chrome extension that shows YouTube's own closed captions one word at a time, right where your eyes already are, with a highlighted focus letter that tells your eyes where to land. And when the music starts, karaoke mode lets you sing along.

🌐 **Website and live demo:** https://noizethrowaway-cmyk.github.io/fovea-captions/
🔒 **Privacy policy:** https://noizethrowaway-cmyk.github.io/fovea-captions/privacy.html

<p align="center"><img src="assets/glance.jpg" alt="Fovea at a glance: every feature on one page" width="860"></p>

## Features

- 👁️ **One word, one focus letter**, with optional faded neighbour words for context
- ⏱️ **Smart timing**: reads the caption track YouTube already loaded so each word shows as it's spoken, spreads whole-phrase captions at the speaker's pace, or a fixed 80 to 600 words per minute
- 📐 **Sized to your video** (new in 1.10): text is 2 to 15% of the video (6% by default), so it grows in full screen and shrinks in a small window; Large print in one click, or Ctrl + scroll
- ↔️ **Move it, resize it** (new in 1.11): the reader box fits the words, so you can drag it left, right, up or down; set its width in Settings → Look → Reader box size. It always stays inside the video
- 💬 **Conversation mode**: the focus letter changes colour when a new person speaks (optional)
- 🎤 **Karaoke mode**: Stage with a bouncing ball, Sing-along word (two layouts) and Lyric scroll, from the ♪ mode button. [Music] shows as ♪ ♪ ♪
- 🎨 **Your look**: bold outline, caption box or classic; any colour; colour blocks and photo-negative focus effects
- 📖 **Readable for everyone**: Lexend, Atkinson Hyperlegible, Andika and OpenDyslexic built in, colour-blind-safe themes, reduce motion, keyboard control
- 🎯 **A steady focus marker, your way** (new in 1.13): the underscore stays still and clear of g and y, or pick a line above, an arrow, a dot or none; lowercase, ALL CAPS or small caps; any font installed on your computer
- 🔊 **Expressive captions** (new in 1.12): shouted words land bigger, and sound cues show an icon: [Applause] 👏, (laughs) 😄, [door knocks] 🚪
- 🗣️ **Up to four speaker colours, with names** (new in 1.12): when captions say "JOHN:", John keeps his colour and his name shows above the word
- 🌍 **Two languages at once** (new in 1.12): read one caption language with a second one underneath, for language learners
- 📝 **Download a transcript** (new in 1.12) of any captioned video, with times
- ⚡ **One-tap profiles** (new in 1.12): Dyslexia friendly, Low vision, Fast reader, Calm; save and load your settings as a file
- 🗺️ **Español and Français** interface (new in 1.12), and right-to-left captions (Arabic, Hebrew, Persian, Urdu)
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

This repository hosts the website (GitHub Pages, served from the root of `main`), the privacy policy, the issue forms and the extension's source.

| Path | What |
| --- | --- |
| `index.html` | Product page with the live demo |
| `privacy.html`, `PRIVACY.md` | Privacy policy |
| `extension/` | The extension's source (load it unpacked from here, or use the zip from Releases) |
| `demo/` | Live demo: the unchanged Fovea v1.11 reader scripts and fonts, plus a small shim that lets them run on a normal web page |
| `assets/`, `media/` | Images, including the at-a-glance page (`assets/glance.jpg`) and the two how-it-works slides (`assets/how-1.jpg`, `assets/how-2.jpg`) |
| `.github/ISSUE_TEMPLATE/` | Bug, feature and feedback forms |

Fonts are under the SIL Open Font License (licence files beside them). Fovea Captions is an independent project, not affiliated with or endorsed by YouTube or Google.
