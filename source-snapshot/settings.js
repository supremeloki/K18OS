'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const themes = ['turquoise','midnight','lime','crimson','light'];
  const settingsStore = window.K18Data.createSettingsStore({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)}, 'k18os.settings.v1');
  function reloadFromStorage() {
    let stored = 'turquoise';
    try {
      const raw = settingsStore.readRaw();
      if (raw) stored = settingsStore.read().theme;
      else stored = localStorage.getItem('k18os-theme') || 'turquoise';
    } catch { try { stored = localStorage.getItem('k18os-theme') || 'turquoise'; } catch {} }
    setTheme(stored);
  }
  function setTheme(theme, announce = false) {
    if (!themes.includes(theme)) theme = 'turquoise';
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'light' ? '#f3f7f7' : theme === 'midnight' ? '#090e16' : theme === 'lime' ? '#0b100d' : theme === 'crimson' ? '#08090b' : '#080d10';
    try { localStorage.setItem('k18os-theme', theme); const saved=settingsStore.read(); saved.theme=theme; settingsStore.write(saved); } catch {}
    if (announce) {
      try { localStorage.setItem('k18os-theme-updated', new Date().toISOString()); } catch {}
      window.dispatchEvent(new Event('k18os:localdatachange'));
    }
    const select = $('themeSelect');
    if (select) select.value = theme;
    document.querySelectorAll('[data-theme-choice]').forEach(btn => {
      const active = btn.dataset.themeChoice === theme;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('active', active);
    });
  }
  function init() {
    let stored = 'turquoise';
    try {
      const raw=settingsStore.readRaw();
      if(raw) stored=settingsStore.read().theme;
      else { stored=localStorage.getItem('k18os-theme') || 'turquoise'; settingsStore.write({theme:stored}); }
    } catch { try { stored=localStorage.getItem('k18os-theme') || 'turquoise'; } catch {} }
    setTheme(stored);
    window.K18SettingsUI = { reloadFromStorage };
    $('themeSelect')?.addEventListener('change', e => setTheme(e.target.value, true));
    document.querySelectorAll('[data-theme-choice]').forEach(btn => btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice, true)));
    $('enableNotifications')?.addEventListener('click', async () => {
      if (!('Notification' in window) || !window.isSecureContext) { $('notificationEngineStatus').textContent='اعلان مرورگر فقط روی HTTPS و در مرورگر سازگار فعال می‌شود.'; return; }
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        $('browserNotificationsEnabled').checked = true;
        $('browserNotificationsEnabled').dispatchEvent(new Event('change', {bubbles:true}));
        $('notificationEngineStatus').textContent = 'مجوز اعلان مرورگر فعال شد.';
      } else $('notificationEngineStatus').textContent = 'مجوز اعلان مرورگر داده نشد.';
    });
    $('testNotification')?.addEventListener('click', () => {
      if (!('Notification' in window) || !window.isSecureContext || Notification.permission !== 'granted') { $('notificationEngineStatus').textContent='ابتدا مجوز اعلان مرورگر را فعال کن.'; return; }
      const options = {body:'کانال اعلان مرورگر K18OS درست کار می‌کند.',icon:'./icon-192.webp',badge:'./icon-192.webp',dir:'rtl',lang:'fa',tag:'k18os-test'};
      if (navigator.serviceWorker?.controller) navigator.serviceWorker.ready.then(reg => reg.showNotification('اعلان آزمایشی K18OS', options));
      else new Notification('اعلان آزمایشی K18OS', options);
      $('notificationEngineStatus').textContent = 'اعلان آزمایشی ارسال شد.';
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})();