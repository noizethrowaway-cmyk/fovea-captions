// Fovea background service worker.
// Toolbar button and keyboard shortcut toggle the reader in the active tab.
// Uses no permissions: the tab id comes from the click or the active-tab query,
// and the message is only received where Fovea's content script runs (YouTube).
'use strict';

async function toggleInTab(tabId) {
  if (typeof tabId !== 'number') return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'fovea-toggle' });
  } catch (_) {
    // Not a YouTube tab, or the page was open before Fovea was installed.
  }
}

chrome.action.onClicked.addListener((tab) => toggleInTab(tab?.id));

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-reader') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  toggleInTab(tab?.id);
});
