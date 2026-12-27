// Sets the theme before the first paint (no flash). A separate file because the server's security policy does not allow inline scripts.
// Same rules as src/lib/theme.js (KEEP IN SYNC).
(function () {
  var choice = 'system';
  try { choice = localStorage.getItem('baa_theme') || 'system'; } catch (e) { /* private mode */ }
  var light = choice === 'light' || (choice !== 'dark' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
  if (!light) return;
  document.documentElement.classList.add('theme-light');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#F3F8F7');
})();
