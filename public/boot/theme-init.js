// Applies the saved (or OS) light/dark choice before the first paint so light-mode users never
// see a flash of the dark theme. External file so the CSP needs no 'unsafe-inline'.
(function () {
  var theme = 'dark';
  try {
    var saved = window.localStorage.getItem('fleet_theme');
    if (saved === 'light' || saved === 'dark') {
      theme = saved;
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      theme = 'light';
    }
  } catch (_) {
    // Storage blocked: keep the default
  }
  var root = document.documentElement;
  root.classList.remove('dark', 'light');
  root.classList.add(theme);
  root.style.colorScheme = theme;
})();
