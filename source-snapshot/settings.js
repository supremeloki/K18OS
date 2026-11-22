'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const THEME_KEY = 'k18os-theme';
  const NOTIFY_KEY = 'k18os-notifications';
  const DAILY_NOTIFY_KEY = 'k18os-last-daily-notification';
  const themes = ['turquoise','midnight','lime','light'];
  const fa = (n) => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  function setTheme(theme) {
    if (!themes.includes(theme)) theme = 'turquoise';
    document.documentElement.dataset.theme = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = theme === 'light' ? '#f3f7f7' : theme === 'midnight' ? '#090e16' : theme === 'lime' ? '#0b100d' : '#080d10';
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
    const select = $('themeSelect');
    if (select) select.value = theme;
    document.querySelectorAll('[data-theme-choice]').forEach(btn => {
      const active = btn.dataset.themeChoice === theme;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('active', active);
    });
  }
  function notifyStatus(message) {
    const node = $('notificationStatus');
    if (node) node.textContent = message;
  }
  function notificationSupported() {
    return 'Notification' in window && window.isSecureContext;
  }
  function sendNotification(title, body, tag='k18os-reminder') {
    if (!notificationSupported() || Notification.permission !== 'granted') return false;
    try {
      const options = {body, tag, icon:'./icon-192.webp', badge:'./icon-192.webp', dir:'rtl', lang:'fa', renotify:false};
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => reg.showNotification(title, options)).catch(() => new Notification(title, options));
      } else new Notification(title, options);
      return true;
    } catch (error) { console.warn('K18OS notification:', error); return false; }
  }
  async function enableNotifications() {
    if (!('Notification' in window)) { notifyStatus('این مرورگر از اعلان پشتیبانی نمی‌کند.'); return; }
    if (!window.isSecureContext) { notifyStatus('برای اعلان و نصب، برنامه را روی HTTPS یا localhost اجرا کن.'); return; }
    try {
      const permission = await Notification.requestPermission();
      const enabled = permission === 'granted';
      localStorage.setItem(NOTIFY_KEY, enabled ? '1' : '0');
      if ($('notificationsEnabled')) $('notificationsEnabled').checked = enabled;
      notifyStatus(enabled ? 'اعلان‌ها فعال‌اند؛ برای دریافت اعلان موعدها برنامه باید دست‌کم گاهی باز شود.' :
        permission === 'denied' ? 'مجوز اعلان رد شده؛ از تنظیمات مرورگر آن را فعال کن.' : 'مجوز اعلان داده نشد.');
      if (enabled) sendNotification('K18OS فعال شد', 'اعلان آزمایشی برای اطمینان از عملکرد سیستم.', 'k18os-welcome');
    } catch { notifyStatus('فعال‌سازی اعلان با خطا مواجه شد.'); }
  }
  function dueItemsToday() {
    const state = window.K18OS?.getState?.();
    if (!state) return [];
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    const tasks = (state.tasks || []).filter(x => x.due === iso && !x.done && !['done','completed'].includes(String(x.lane||'').toLowerCase()));
    const events = (state.events || []).filter(x => x.date === iso);
    return [...tasks.map(x => ({title:x.title || 'کار بدون عنوان', kind:'موعد کار'})),
      ...events.map(x => ({title:x.title || 'رویداد بدون عنوان', kind:'رویداد'}))];
  }
  function checkDueNotifications() {
    if (localStorage.getItem(NOTIFY_KEY) !== '1' || !notificationSupported() || Notification.permission !== 'granted') return;
    if (document.visibilityState !== 'visible') return;
    const now = new Date();
    const dayKey = `${now.getFullYear()}-${now.getMonth()+1}-${now.getDate()}`;
    let lastDailyKey = '';
    try { lastDailyKey = localStorage.getItem(DAILY_NOTIFY_KEY) || ''; } catch {}
    if (lastDailyKey === dayKey) return;
    const items = dueItemsToday();
    if (!items.length) return;
    const body = items.length === 1 ? `${items[0].kind}: ${items[0].title}` : `${fa(items.length)} مورد برای امروز داری. اولین مورد: ${items[0].title}`;
    if (sendNotification('یادآور امروز K18OS', body, `k18os-due-${dayKey}`)) {
      try { localStorage.setItem(DAILY_NOTIFY_KEY, dayKey); } catch {}
    }
  }
  function init() {
    let stored = 'turquoise';
    try { stored = localStorage.getItem(THEME_KEY) || 'turquoise'; } catch {}
    setTheme(stored);
    $('themeSelect')?.addEventListener('change', e => setTheme(e.target.value));
    document.querySelectorAll('[data-theme-choice]').forEach(btn => btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice)));
    const enabled = localStorage.getItem(NOTIFY_KEY) === '1';
    if ($('notificationsEnabled')) $('notificationsEnabled').checked = enabled;
    if (!notificationSupported()) notifyStatus('اعلان‌ها فقط در مرورگر سازگار و روی HTTPS یا localhost فعال می‌شوند.');
    else if (Notification.permission === 'denied') notifyStatus('مجوز اعلان در مرورگر مسدود شده است.');
    else if (enabled && Notification.permission === 'granted') notifyStatus('اعلان‌ها فعال‌اند؛ موعدهای امروز هنگام بازبودن برنامه بررسی می‌شوند.');
    else notifyStatus('اعلان‌ها خاموش‌اند. برای فعال‌سازی، دکمه زیر را بزن.');
    $('enableNotifications')?.addEventListener('click', enableNotifications);
    $('notificationsEnabled')?.addEventListener('change', async e => {
      if (e.target.checked) await enableNotifications();
      else { localStorage.setItem(NOTIFY_KEY,'0'); notifyStatus('اعلان‌ها غیرفعال شدند.'); }
    });
    $('testNotification')?.addEventListener('click', () => {
      if (!notificationSupported()) { notifyStatus('برای اعلان آزمایشی، برنامه را روی HTTPS یا localhost باز کن.'); return; }
      if (Notification.permission !== 'granted') { notifyStatus('ابتدا مجوز اعلان را فعال کن.'); return; }
      notifyStatus(sendNotification('اعلان آزمایشی K18OS','سیستم اعلان مرورگر درست کار می‌کند.','k18os-test') ?
        'اعلان آزمایشی ارسال شد.' : 'ارسال اعلان ناموفق بود.');
    });
    setTimeout(checkDueNotifications, 1600);
    setInterval(checkDueNotifications, 60_000);
    document.addEventListener('visibilitychange', checkDueNotifications);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();