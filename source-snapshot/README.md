# K18OS — Personal Operating System

نسخهٔ 4.6؛ وب‌اپ فارسی، راست‌به‌چپ، mobile-first و قابل نصب روی Android از طریق Chrome پس از انتشار HTTPS.

## بخش‌ها
- خانه: داشبورد تحلیلی با نمودارهای توزیع کار و پروژه، روند فعالیت، نقشهٔ فعالیت و Sankey
- اجرا: ورودی‌ها، NOW (حداکثر ۳ مورد)، NEXT (حداکثر ۵ مورد)، SOMEDAY و انجام‌شده‌ها
- هاب: پروژه‌ها، حوزه‌های زندگی، مرور و تصمیم‌ها، و اتاق فرمان **کنکور کارشناسی ارشد**
- تقویم: نمای هفتگی و ماهانهٔ شمسی، رویدادها و موعدها
- تنظیمات: چهار پوسته، خروجی/بازیابی JSON، نصب PWA و اعلان‌های مرورگر

## انتشار و نصب
این پروژه به‌صورت PWA منتشر می‌شود؛ فایل HTML تکی یا APK نیست. برای نصب روی Android باید سایت با HTTPS باز شود و Chrome گزینهٔ «Install app / Add to Home screen» را ارائه کند. گردش‌کار GitHub Actions ابتدا آزمون‌ها را اجرا می‌کند و فقط در صورت موفقیت، فایل‌های واقعی وب‌اپ را به‌عنوان Pages artifact منتشر می‌کند.

در اولین بار، GitHub Pages باید برای مخزن فعال و منبع انتشار آن روی **GitHub Actions** تنظیم شده باشد (Settings → Pages → Build and deployment → Source). مخزن فعلاً Private است؛ GitHub Pages برای مخزن خصوصی به پلن Pro/Team/Enterprise نیاز دارد. حتی با مخزن Private، سایت Pages به‌طور پیش‌فرض عمومی است؛ محتوای خصوصی یا اطلاعات شخصی را در فایل‌های سایت قرار ندهید.

## آزمون‌ها
```bash
npm run verify
```
تست‌ها نحو JS، منطق تاریخ شمسی و تقویم، محدودیت صف‌ها، ناوبری موبایل، مسیرهای PWA، فایل‌های کش و نبود دادهٔ شخصی seed شده را بررسی می‌کنند.

## حریم خصوصی و محدودیت‌ها
- داده‌های کاری در `localStorage` همان مرورگر/دستگاه ذخیره می‌شود؛ حساب کاربری، بک‌اند، همگام‌سازی ابری یا رمزنگاری سمت سرور در این نسخه وجود ندارد.
- اعلان موعدها وقتی برنامه باز است و مجوز مرورگر داده شده بررسی می‌شود. Push واقعی در پس‌زمینه/وقتی برنامه کاملاً بسته است به سرویس Push و بک‌اند نیاز دارد و در این نسخه پیاده‌سازی نشده است.
- برای انتقال اطلاعات بین دستگاه‌ها از Settings → خروجی/بازیابی JSON استفاده کن.


## Data integrity in V4.6
- New workspaces start without sample projects, personal domains, tasks, events, notes or study sessions.
- Untouched generic domain templates and placeholder projects from earlier builds are removed during migration; user-edited domains and projects are retained.
- Dashboard charts use local saved records only. No fake percentage, sample activity or fabricated progress is generated.
- No artificial loading screen, skeleton placeholder or forced waiting animation is used.


## Third-party visual component

The initial boot screen uses a browser Canvas adaptation of the **Composing** geometry from [ThinkingOrbs](https://github.com/haplollc/ThinkingOrbs), by Haplo LLC, based on the original thinking-orbs designs and engine by Jakub Antalik. The reference repository is MIT-licensed; the required notices are preserved in `THIRD_PARTY_NOTICES.md`. The K18OS adaptation is local/offline-capable and does not load a remote GIF or Swift runtime.
