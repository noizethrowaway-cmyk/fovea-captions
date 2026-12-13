# Fovea Captions: permissions, network and privacy

## Permissions

| Item | Value | Why |
| --- | --- | --- |
| `permissions` | `storage` | Save your preferences (`chrome.storage.sync`) and the reader position (`chrome.storage.local`). |
| Content script matches | `https://www.youtube.com/*` | The reader only runs on YouTube. |
| Page script (v1.8) | `track-hook.js`, YouTube only, `"world": "MAIN"` | Keeps a copy of the caption track YouTube's own player downloads, so lyrics can be shown before they are sung. It makes no requests of its own and passes the track only to Fovea in the same tab. |
| `web_accessible_resources` | `fonts/*.woff2`, YouTube only, `use_dynamic_url` | Lets the reader load its bundled fonts. Dynamic URLs stop pages fingerprinting the extension by a fixed URL. |
| Background service worker | `background.js` | Toolbar button and Alt+Shift+F shortcut. It uses `chrome.tabs.query` and `chrome.tabs.sendMessage`, which need no extra permission. |

No `tabs`, `scripting`, `activeTab`, host-wide, microphone or other permissions are requested.

**Web video test build (v1.12, not for the stores):** the same, plus a content script on all `http` and `https` pages (except YouTube, which keeps its own) that reads the subtitle tracks of the page's own HTML5 video. Chrome therefore warns that it can "read and change data on all websites". It does nothing on pages without a captioned video, starts off on every page, and still makes no network requests and stores no caption text. Karaoke mode (v1.6) works only from the captions on screen: it never uses the microphone or listens to the audio.

## Network requests

Fovea makes **no network requests of its own**. Fonts are bundled. There is no analytics, no server, no account and no remote code. (v1.0 loaded Lexend from Google Fonts; that request is gone.)

## What is stored

- **Stored:** your settings (timing mode, speeds, colours, font, focus options, whether the reader was on, and the karaoke settings: on or off, style, colour and ball) and the reader's position relative to the player.
- **Never stored:** caption text (v1.8: the caption track is kept in the tab's memory for the last few videos and dropped when the tab closes), video URLs or titles, viewing history.
- If Chrome sync is on, Chrome syncs the settings (not the position) with your Google account, as it does for any extension using `chrome.storage.sync`.
- **Files you choose to save (v1.12):** **Download transcript** saves the video's captions, and **Save settings to a file** saves your settings, as files on your computer, only when you press the button. Fovea keeps no copy and sends them nowhere. **Load settings from a file** reads only the file you pick, and validates every value.
- **Second language (v1.12):** the caption track of each language the player downloads is kept in the tab's memory (at most 8 tracks) and dropped when the tab closes.

## Diagnostics

Caption diagnostics are off by default. When on, events are kept in the tab's memory only (last 1,000), are lost when the tab closes, and leave out caption text unless you opt in. Exported logs contain no URL or account data. Nothing is uploaded; you choose whether to share a downloaded file.

## Captions button

When "Turn on captions (CC) with Fovea" is on (default), Fovea clicks YouTube's own CC button for you when you start reading, and clicks it again when you stop, only if Fovea turned it on. It does not use any private YouTube API.
