'use strict';
(() => {
  const $ = id => document.getElementById(id);
  // The theme list lives in the data layer only. A local copy is how crimson (a
  // selectable, contrast-audited palette) ended up rejected here while the card
  // that offers it stayed on screen.
  const themes = () => window.K18Data.THEMES;
  const settingsStore = window.K18Data.createSettingsStore({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)}, 'k18os.settings.v1');
  function reloadFromStorage() {
    let stored = 'turquoise';
    try {
      const raw = settingsStore.readRaw();
      if (raw) stored = settingsStore.read().theme;
      else stored = localStorage.getItem('k18os-theme') || 'turquoise';
    } catch { try { stored = localStorage.getItem('k18os-theme') || 'turquoise'; } catch {} }
    setTheme(stored);
    renderDiagnostics();
  }
  function setTheme(theme, announce = false) {
    if (!themes().includes(theme)) theme = 'turquoise';
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    const colors = (window.K18Data && window.K18Data.THEME_COLORS) || {};
    if (meta) meta.content = colors[theme] || '#080d10';
    let themeSaved = false;
    try { localStorage.setItem('k18os-theme', theme); const saved=settingsStore.read(); saved.theme=theme; settingsStore.write(saved); themeSaved = true; } catch {}
    const themeStatus = $('themePreferenceStatus');
    if (themeStatus) themeStatus.textContent = themeSaved ? 'پوسته انتخاب‌شده ذخیره شد.' : 'پوسته تغییر کرد، اما ذخیره‌سازی آن ناموفق بود.';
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
  function renderDiagnostics() {
    const target=$('settingsDiagnostics'); if(!target)return;
    // Every row is user-facing text: Persian label first, identifier only where the
    // value itself is a technical name (permission, time zone, service worker).
    const fa = value => String(value ?? '').replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
    const yesNo = value => value ? 'بله' : 'خیر';
    const permissionLabel = value => ({ granted: 'مجاز', denied: 'رد شده', default: 'پرسیده نشده' }[value] || value);
    const rows=[];
    try { const key='__k18os_diagnostic_probe__'; localStorage.setItem(key,'1'); localStorage.removeItem(key); rows.push('حافظهٔ محلی: قابل نوشتن'); } catch { rows.push('حافظهٔ محلی: در دسترس نیست یا مسدود شده'); }
    rows.push('شبکه: '+(navigator.onLine?'آنلاین':'آفلاین'));
    const notificationSupported = 'Notification' in window;
    rows.push('زمینهٔ امن (Secure context): '+yesNo(window.isSecureContext));
    rows.push('Notification API: '+(notificationSupported?'پشتیبانی می‌شود':'پشتیبانی نمی‌شود'));
    rows.push('اعلان مرورگر: '+(notificationSupported?permissionLabel(Notification.permission):'نامشخص'));
    if (!window.isSecureContext) rows.push('اعلان سیستمی فقط در زمینهٔ امن (HTTPS یا localhost) کار می‌کند');
    else if (!notificationSupported) rows.push('اعلان سیستمی در دسترس نیست: Notification API پشتیبانی نمی‌شود');
    else if (Notification.permission !== 'granted') rows.push('اعلان سیستمی در دسترس نیست: مجوز کنونی «'+permissionLabel(Notification.permission)+'» است');
    rows.push('Service Worker: '+('serviceWorker' in navigator?(navigator.serviceWorker.controller?'فعال و کنترل‌کننده':'بدون کنترل‌کنندهٔ فعال'):'پشتیبانی نمی‌شود'));
    let configuredZone='unknown'; try{configuredZone=settingsStore.read().timeZone||window.K18Time?.systemTimeZone?.()||'unknown';}catch{} rows.push('منطقهٔ زمانی: '+configuredZone); rows.push('منطقهٔ زمانی دستگاه: '+(window.K18Time?.systemTimeZone?.()||'unknown'));
    try { const version=document.querySelector('.sidebar-foot')?.textContent?.trim(); if(version)rows.push('نسخهٔ ساخت: '+version); } catch {}
    target.textContent=rows.join(' · ');
    if(navigator.storage?.estimate) navigator.storage.estimate().then(result=>{const used=Number(result.usage||0),quota=Number(result.quota||0);if(quota)target.textContent+=' · فضای ذخیره‌سازی: '+fa(Math.round(used/1048576))+' / '+fa(Math.round(quota/1048576))+' مگابایت';}).catch(()=>{});
  }
  function init() {
    let stored = 'turquoise';
    try {
      const raw=settingsStore.readRaw();
      if(raw) stored=settingsStore.read().theme;
      else { stored=localStorage.getItem('k18os-theme') || 'turquoise'; settingsStore.write({theme:stored}); }
    } catch { try { stored=localStorage.getItem('k18os-theme') || 'turquoise'; } catch {} }
    setTheme(stored);
    const zoneInput = $('timeZoneSelect');
    const settings = settingsStore.read();
    if (zoneInput) { zoneInput.value = settings.timeZone || window.K18Time?.systemTimeZone?.() || 'UTC'; zoneInput.addEventListener('change', () => { const zone=zoneInput.value.trim(); if (!window.K18Time?.validTimeZone?.(zone)) { $('timeZoneStatus').textContent='شناسه منطقه زمانی معتبر نیست؛ از نام IANA مانند Asia/Tehran استفاده کن.'; zoneInput.value=settingsStore.read().timeZone; return; } const next=settingsStore.read(); next.timeZone=zone; try { settingsStore.write(next); $('timeZoneStatus').textContent='منطقه زمانی ذخیره شد. رویدادهای جدید با این منطقه ثبت می‌شوند.'; window.dispatchEvent(new Event('k18os:localdatachange')); } catch { $('timeZoneStatus').textContent='ذخیره منطقه زمانی ناموفق بود.'; } }); }
    const about=$('settingsAboutVersion'); if(about){const version=document.querySelector('.sidebar-foot')?.textContent?.trim()||'نسخه نامشخص';about.textContent='K18OS · '+version+' · PWA';}
    renderDiagnostics();
    window.K18SettingsUI = { reloadFromStorage };
    $('themeSelect')?.addEventListener('change', e => setTheme(e.target.value, true));
    document.querySelectorAll('[data-theme-choice]').forEach(btn => btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice, true)));
    $('enableNotifications')?.addEventListener('click', async () => {
      const status = $('notificationEngineStatus');
      if (!('Notification' in window) || !window.isSecureContext) {
        status.textContent = 'اعلان مرورگر فقط با Notification API و در محیط امن HTTPS/localhost فعال می‌شود.';
        renderDiagnostics();
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          $('browserNotificationsEnabled').checked = true;
          $('browserNotificationsEnabled').dispatchEvent(new Event('change', {bubbles:true}));
          status.textContent = 'مجوز اعلان مرورگر فعال شد؛ تحویل اعلان به پشتیبانی مرورگر و Service Worker وابسته است.';
        } else {
          $('browserNotificationsEnabled').checked = false;
          $('browserNotificationsEnabled').dispatchEvent(new Event('change', {bubbles:true}));
          status.textContent = 'مجوز اعلان مرورگر داده نشد؛ وضعیت فعلی: '+permission+'.';
        }
      } catch (error) {
        status.textContent = 'دریافت مجوز اعلان ناموفق بود: '+(error?.message||'خطای مرورگر');
      }
      renderDiagnostics();
    });
    $('testNotification')?.addEventListener('click', async () => {
      const status = $('notificationEngineStatus');
      if (!('Notification' in window) || !window.isSecureContext || Notification.permission !== 'granted') {
        status.textContent = 'ارسال اعلان ممکن نیست؛ Notification API، محیط امن و مجوز granted لازم است.';
        renderDiagnostics();
        return;
      }
      const options = {body:'کانال اعلان مرورگر K18OS درست کار می‌کند.',icon:'./icon-192.webp',badge:'./icon-192.webp',dir:'rtl',lang:'fa',tag:'k18os-test'};
      try {
        if (navigator.serviceWorker?.controller) {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification('اعلان آزمایشی K18OS', options);
        } else {
          new Notification('اعلان آزمایشی K18OS', options);
        }
        status.textContent = 'درخواست اعلان آزمایشی با موفقیت به مرورگر تحویل شد.';
      } catch (error) {
        status.textContent = 'تحویل اعلان آزمایشی ناموفق بود: '+(error?.message||'خطای مرورگر');
      }
      renderDiagnostics();
    });
    window.addEventListener('online', renderDiagnostics);
    window.addEventListener('offline', renderDiagnostics);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})();