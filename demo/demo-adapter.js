// Fovea live demo: this page plays the part of a YouTube video page,
// so the reader is allowed to appear here. Everything else in the adapter is unchanged.
(function () {
  'use strict';
  const yt = globalThis.FoveaAdapters && globalThis.FoveaAdapters.youtube;
  if (!yt) return;
  yt.pageKind = () => 'watch';
  yt.isReadingPage = () => true;
})();
