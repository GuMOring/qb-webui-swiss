(function () {
  try {
    var allowed = { light: true, dark: true, system: true };
    var forceTheme = null;
    var search = window.location.search || '';
    if (search) {
      var sp = new URLSearchParams(search);
      var st = sp.get('theme');
      if (st && allowed[st]) forceTheme = st;
    }
    var hash = window.location.hash || '';
    var qIdx = hash.indexOf('?');
    if (!forceTheme && qIdx !== -1) {
      var hp = new URLSearchParams(hash.slice(qIdx + 1));
      var ht = hp.get('theme');
      if (ht && allowed[ht]) forceTheme = ht;
    }

    var stored = null;
    try {
      var rawApp = localStorage.getItem('qb-v3-appearance');
      if (rawApp) {
        var parsed = JSON.parse(rawApp);
        if (parsed && parsed.themePref && allowed[parsed.themePref]) {
          stored = parsed.themePref;
        }
      }
      if (!stored) {
        var legacy = localStorage.getItem('qb-swiss-theme');
        if (legacy && allowed[legacy]) stored = legacy;
      }
    } catch (e) {}

    var mode = forceTheme || stored || 'light';
    var resolved =
      mode === 'system'
        ? window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : mode;

    document.documentElement.dataset.theme = resolved;
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    document.documentElement.style.colorScheme = resolved;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#101010' : '#ffffff');
  } catch (e) {}
})();
