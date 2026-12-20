'use strict';
(() => {
  const $ = id => document.getElementById(id);
  // The theme list lives in the data layer only. A local copy is how crimson (a
  // selectable, contrast-audited palette) ended up rejected here while the card
  // that offers it stayed on screen.
  const themes = () => window.K18Data.THEMES;
  // The shell's storage seam owns the key names; this screen keeps only the
  // named access it needs. Without the module the settings screen would be the
  // one place that still writes a literal key.
  const Store = window.K18Storage;
  if (!Store) throw new Error('K18OS storage must load before the settings screen');
  const settingsStore = window.K18Data.createSettingsStore(Store.asBackend(), Store.KEYS.settings);
  function reloadFromStorage() {
    let stored = 'turquoise';
    const raw = settingsStore.readRaw();
    if (raw) stored = settingsStore.read().theme;
    else stored = Store.get('theme') || 'turquoise';
    setTheme(stored);
    renderDiagnostics();
  }
  function setTheme(theme, announce = false) {
    if (!themes().includes(theme)) theme = 'turquoise';
    // Swap the palette without a colour fade: mid-transition the old text colour
    // sits on the new surface, and that frame genuinely fails contrast.
    window.K18Shell.swapTheme(theme);
    const meta = /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="theme-color"]'));
    const colors = (window.K18Data && window.K18Data.THEME_COLORS) || {};
    if (meta) meta.content = colors[theme] || '#080d10';
    let themeSaved = false;
    themeSaved = Store.set('theme', theme);
    if (themeSaved) { const saved=settingsStore.read(); saved.theme=theme; settingsStore.write(saved); }
    const themeStatus = $('themePreferenceStatus');
    if (themeStatus) themeStatus.textContent = themeSaved ? 'پوسته انتخاب‌شده ذخیره شد.' : 'پوسته تغییر کرد، اما ذخیره‌سازی آن ناموفق بود.';
    if (announce) {
      Store.set('themeUpdated', new Date().toISOString());
      window.dispatchEvent(new Event('k18os:localdatachange'));
    }
    const select = /** @type {HTMLSelectElement | null} */ ($('themeSelect'));
    if (select) select.value = theme;
    document.querySelectorAll('[data-theme-choice]').forEach(btn => {
      const active = /** @type {HTMLElement} */ (btn).dataset.themeChoice === theme;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('active', active);
    });
  }
  function renderDiagnostics() {
    const target=$('settingsDiagnostics'); if(!target)return;
    // Every row is user-facing text: Persian label first, identifier only where the
    // value itself is a technical name (permission, time zone, service worker).
    const fa = value => String(value ?? '').replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
    const yesNo = value => value ? 'بله' : 'خیر';
    const permissionLabel = value => ({ granted: 'مجاز', denied: 'رد شده', default: 'پرسیده نشده' }[value] || value);
    const rows=[];
    try { settingsStore.write(settingsStore.read()); rows.push('ذخیره‌سازی محلی: آماده'); } catch { rows.push('ذخیره‌سازی محلی: در دسترس نیست یا مسدود شده'); }
    rows.push('شبکه: '+(navigator.onLine?'آنلاین':'آفلاین'));
    const notificationSupported = 'Notification' in window;
    rows.push('محیط امن (Secure context): '+yesNo(window.isSecureContext));
    rows.push('Notification API: '+(notificationSupported?'پشتیبانی می‌شود':'پشتیبانی نمی‌شود'));
    rows.push('اعلان مرورگر: '+(notificationSupported?permissionLabel(Notification.permission):'نامشخص'));
    if (!window.isSecureContext) rows.push('اعلان سیستمی فقط در محیط امن (HTTPS یا localhost) کار می‌کند');
    else if (!notificationSupported) rows.push('اعلان سیستمی در دسترس نیست: مرورگر Notification API را پشتیبانی نمی‌کند');
    else if (Notification.permission !== 'granted') rows.push('اعلان سیستمی خاموش است: اجازهٔ کنونی «'+permissionLabel(Notification.permission)+'» است');
    rows.push('Service Worker: '+('serviceWorker' in navigator?(navigator.serviceWorker.controller?'فعال':'ثبت نشده'):'پشتیبانی نمی‌شود'));
    let configuredZone='unknown'; try{configuredZone=settingsStore.read().timeZone||window.K18Time?.systemTimeZone?.()||'unknown';}catch{} rows.push('منطقهٔ زمانی: '+configuredZone); rows.push('منطقهٔ زمانی دستگاه: '+(window.K18Time?.systemTimeZone?.()||'unknown'));
    try { const version=document.querySelector('.sidebar-foot')?.textContent?.trim(); if(version)rows.push('نسخهٔ ساخت: '+version); } catch {}
    target.textContent=rows.join(' · ');
    if(navigator.storage?.estimate) navigator.storage.estimate().then(result=>{const used=Number(result.usage||0),quota=Number(result.quota||0);if(quota)target.textContent+=' · فضای ذخیره‌سازی: '+fa(Math.round(used/1048576))+' / '+fa(Math.round(quota/1048576))+' مگابایت';}).catch(()=>{});
  }
  function init() {
    let stored = Store.get('theme') || 'turquoise';
    const raw=settingsStore.readRaw();
    if(raw) stored=settingsStore.read().theme;
    else { try { settingsStore.write({theme:stored}); } catch {} }
    setTheme(stored);
    const zoneInput = /** @type {HTMLSelectElement | null} */ ($('timeZoneSelect'));
    const settings = settingsStore.read();
    if (zoneInput) { zoneInput.value = settings.timeZone || window.K18Time?.systemTimeZone?.() || 'UTC'; zoneInput.addEventListener('change', () => { const zone=zoneInput.value.trim(); if (!window.K18Time?.validTimeZone?.(zone)) { $('timeZoneStatus').textContent='شناسه منطقه زمانی معتبر نیست؛ از نام IANA مانند Asia/Tehran استفاده کن.'; zoneInput.value=settingsStore.read().timeZone; return; } const next=settingsStore.read(); next.timeZone=zone; try { settingsStore.write(next); $('timeZoneStatus').textContent='منطقه زمانی ذخیره شد. رویدادهای جدید با این منطقه ثبت می‌شوند.'; window.dispatchEvent(new Event('k18os:localdatachange')); } catch { $('timeZoneStatus').textContent='ذخیره منطقه زمانی ناموفق بود.'; } }); }
    const about=$('settingsAboutVersion'); if(about){const version=document.querySelector('.sidebar-foot')?.textContent?.trim()||'نسخه نامشخص';about.textContent='K18OS · '+version+' · PWA';}
    renderDiagnostics();
    window.K18SettingsUI = { reloadFromStorage };
    $('themeSelect')?.addEventListener('change', e => setTheme(/** @type {HTMLSelectElement} */ (e.target).value, true));
    document.querySelectorAll('[data-theme-choice]').forEach(btn => btn.addEventListener('click', () => setTheme(/** @type {HTMLElement} */ (btn).dataset.themeChoice, true)));
    $('enableNotifications')?.addEventListener('click', async () => {
      const status = $('notificationEngineStatus');
      if (!('Notification' in window) || !window.isSecureContext) {
        status.textContent = 'اعلان مرورگر فقط در محیط امن (HTTPS یا localhost) و با مرورگری که اعلان وب را پشتیبانی کند فعال می‌شود.';
        renderDiagnostics();
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          /** @type {HTMLInputElement} */ ($('browserNotificationsEnabled')).checked = true;
          $('browserNotificationsEnabled').dispatchEvent(new Event('change', {bubbles:true}));
          status.textContent = 'اجازهٔ اعلان مرورگر داده شد؛ اعلان‌ها را مرورگر و سرویس‌ورکر تحویل می‌دهند.';
        } else {
          /** @type {HTMLInputElement} */ ($('browserNotificationsEnabled')).checked = false;
          $('browserNotificationsEnabled').dispatchEvent(new Event('change', {bubbles:true}));
          status.textContent = 'اجازهٔ اعلان داده نشد؛ وضعیت فعلی: '+permission+'.';
        }
      } catch (error) {
        status.textContent = 'گرفتن اجازهٔ اعلان ناموفق بود: '+(error?.message||'خطای مرورگر');
      }
      renderDiagnostics();
    });
    $('testNotification')?.addEventListener('click', async () => {
      const status = $('notificationEngineStatus');
      if (!('Notification' in window) || !window.isSecureContext || Notification.permission !== 'granted') {
        status.textContent = 'فرستادن اعلان ممکن نیست؛ مرورگر باید در محیط امن باشد و اجازهٔ اعلان داده شده باشد.';
        renderDiagnostics();
        return;
      }
      /** @type {NotificationOptions} */
      const options = {body:'کانال اعلان مرورگر K18OS درست کار می‌کند.',icon:'./icon-192.webp',badge:'./icon-192.webp',dir:'rtl',lang:'fa',tag:'k18os-test'};
      try {
        if (navigator.serviceWorker?.controller) {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification('اعلان آزمایشی K18OS', options);
        } else {
          new Notification('اعلان آزمایشی K18OS', options);
        }
        status.textContent = 'اعلان آزمایشی فرستاده شد.';
      } catch (error) {
        status.textContent = 'فرستادن اعلان آزمایشی ناموفق بود: '+(error?.message||'خطای مرورگر');
      }
      renderDiagnostics();
    });
    window.addEventListener('online', renderDiagnostics);
    window.addEventListener('offline', renderDiagnostics);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})();