# K18OS — Personal Operating System

نسخهٔ 6.1.6.0؛ وب‌اپ فارسی، راست‌به‌چپ، mobile-first و قابل نصب روی Android از طریق Chrome پس از انتشار HTTPS.

## بخش‌ها
- خانه: یک نمای مرتب و کوتاه؛ اولویت‌های امروز، ترکیب سبد پروژه‌ها به‌صورت treemap و پروژه‌های در جریان در صدر، و همهٔ نمودارها/شاخص‌های تحلیلی داخل یک بخش جمع‌شده (`جزئیات`)
- اجرا: ورودی‌ها، NOW، NEXT، SOMEDAY و انجام‌شده‌ها؛ هیچ سقف ظرفیتی وجود ندارد و ترتیب هر صف دستی با ▲▼ تعیین می‌شود؛ وضعیت، تکرار، برچسب، تاریخچه، جست‌وجو، فیلتر و مرتب‌سازی
- هاب: ده حوزهٔ اصلی با میان‌بُرهای دسکتاپ و فهرست کامل موبایل؛ پروژه‌ها با لینک مخزن/دمو
- تقویم: نمای ۲۴ ساعتهٔ هفتگی و ماهانهٔ شمسی، جزئیات هر هفت روز و رویدادهای تکرارشونده
- منابع: مقاله و مقالهٔ علمی با URL، نویسنده، سال، حوزه و چکیده؛ یادداشت و منابع قابل جست‌وجو
- تجربه کاربری: الگوهای واکنش‌گرا با الهام از Apple HIG، تایپوگرافی خوانای فارسی، دسترسی با کیبورد و پشتیبانی از کاهش حرکت/شفافیت؛ لایه طراحی در `design-system.css` جدا و قابل نگهداری است
- تنظیمات: چهار پوسته، خروجی/بازیابی JSON، نصب PWA و تنظیمات هفت‌گانه اعلان‌ها
- مرکز اعلان: هشدار بحرانی، یادآور، Daily Check-in، بینش، پیشرفت، بازبینی و راهبردی؛ با اولویت مستقل، فیلتر، خوانده‌شده/حل‌شده و ساعات سکوت

## انتشار و نصب
انتشار Production از طریق اتصال GitHub به Vercel انجام می‌شود؛ هر commit روی شاخهٔ `main` به‌صورت خودکار Build و Deploy می‌شود. GitHub Actions فقط سورس canonical و تست‌ها را بررسی می‌کند و مسئول Deploy نیست. قبل از اعلام انتشار موفق، هم نتیجهٔ CI و هم وضعیت READY در Vercel باید بررسی شود.

برای نصب روی Android، سایت را با HTTPS در Chrome باز کن و از گزینهٔ «Install app / Add to Home screen» استفاده کن.

## Notification Engine
- هفت دسته مستقل‌اند؛ اولویت، کانال و زمان‌بندی از دسته جدا نگه داشته شده‌اند.
- رویدادهای تکراری با کلید یکتا deduplicate می‌شوند؛ اعلان‌ها خوانده‌شده، حل‌شده یا از فهرست پنهان می‌شوند.
- Daily Check-in پیش‌فرض ساعت ۲۰:۳۰ است و زمان آن قابل تغییر است. ساعات سکوت برای اعلان مرورگر اعمال می‌شود.
- Insight فقط وقتی دادهٔ کافی وجود داشته باشد تولید می‌شود؛ برای دادهٔ ناکافی اعلان ساختگی ساخته نمی‌شود.

## آزمون‌ها
```bash
npm run verify
```
تست‌ها نحو JS، منطق تاریخ شمسی و تقویم، آزادی ظرفیت صف‌ها و ترتیب دستی، ناوبری موبایل، مسیرهای PWA، فایل‌های کش و نبود دادهٔ شخصی seed شده را بررسی می‌کنند.

## حریم خصوصی و محدودیت‌ها
- داده‌ها ابتدا در `localStorage` و سپس در Vercel Private Blob ذخیره می‌شوند. API فقط از طریق دامنهٔ محافظت‌شدهٔ SSO در دسترس است؛ برای انتقال دستی نیز JSON backup/restore باقی است.
- موتور اعلان، رویدادهای واقعی کارها/تقویم/مطالعه/مرور را هنگام فعال‌بودن اپ ارزیابی می‌کند؛ Daily Check-in و بازبینی هفتگی نیز در زمان تنظیم‌شده بررسی می‌شوند.
- اعلان سیستم فقط در صورت اعطای مجوز مرورگر ارسال می‌شود. Push واقعی در پس‌زمینه/وقتی برنامه کاملاً بسته است به سرویس Push و بک‌اند نیاز دارد و در این نسخه پیاده‌سازی نشده است.
- اعلان‌ها و چک‌این‌ها محلی cache می‌شوند و همراه snapshot به فضای ابری خصوصی منتقل می‌شوند؛ به‌دلیل single-owner بودن این نسخه، حساب دیگری در مدل داده تعریف نشده است.
- برای انتقال اطلاعات بین دستگاه‌ها از Settings → خروجی/بازیابی JSON استفاده کن.


## K18OS 6.1.6.0 — master plan, manual priority, liquid glass

- مسترپلن: یک فاز زندگی زیر یک پلن با همهٔ کارها، پروژه‌ها، رویدادها، یادداشت‌ها و مرورها؛ حذف پلن یا فاز فقط برچسب را برمی‌دارد و هیچ کاری را حذف نمی‌کند.
- اولویت دستی: NOW/NEXT/SOMEDAY صف‌های بدون سقف‌اند و ترتیب درون هر صف با ▲▼ و فیلد `order` روی Task ذخیره می‌شود.
- ترکیب سبد پروژه‌ها: treemap با چیدمان squarified (Bruls)، SVG پیکسلی بدون viewBox، برچسب فقط وقتی جا شود، کیبورد کامل و جدول sr-only.
- ظاهر: پس‌زمینهٔ WebGL GlassFold، نوار موبایل شیشهٔ مایع با لنز متحرک و کارت‌های liquid glass؛ همهٔ حرکت‌ها به `prefers-reduced-motion` احترام می‌گذارند.
- امنیت: `/api/state` بدون `K18OS_SYNC_KEY` با ۵۰۳ بسته می‌شود؛ کلید نامعتبر ۴۰۱ و Origin غیرهم‌مبدأ روی PUT ۴۰۳ می‌گیرد.
- سقف نرخ: هر نشانی IP در دقیقه ۶۰ درخواست و ۱۰ تلاش ناموفق دارد؛ پاسخ ۴۲۹ همراه `Retry-After` است، پس حملهٔ حدس کلید یا مصرف سهمیه گران می‌شود.
- ادغام فازبه‌فاز: پلن‌ها به‌صورت رکورد یکی نمی‌شوند؛ فازهای هر پلن بر اساس `id` اجتماع می‌گیرند و حذف فاز با tombstone جداگانه (`planPhases:<planId>:<phaseId>`) روی همهٔ دستگاه‌ها اعمال می‌شود.
- یک منبع ظاهری برای دکمه: کل paint‌کردن `.btn` فقط در `styles.css` است و تست رگرسیون نمی‌گذارد `design-system.css` دوباره آن را خنثی کند.

## Data integrity and schema migration in V5.3.4
- New workspaces start without sample projects, personal domains, tasks, events, notes or study sessions.
- Untouched generic domain templates and placeholder projects from earlier builds are removed during migration; user-edited domains and projects are retained.
- Dashboard charts use local saved records only. No fake percentage, sample activity or fabricated progress is generated.
- The initial Composing splash is a deliberate branded intro, with a ten-second minimum display time; it is not a fake progress indicator.


## Third-party visual component

The initial boot screen uses a browser Canvas adaptation of the **Composing** geometry from [ThinkingOrbs](https://github.com/haplollc/ThinkingOrbs), by Haplo LLC, based on the original thinking-orbs designs and engine by Jakub Antalik. The reference repository is MIT-licensed; the required notices are preserved in `THIRD_PARTY_NOTICES.md`. The K18OS adaptation is local/offline-capable and does not load a remote GIF or Swift runtime.


## Data foundation (V5.3.4)
- Workspace snapshots are normalized through the versioned data layer (schema version 5) before persistence, cloud hydration and backup export.
- The 12 life-domain definitions are a taxonomy registry, not prefilled user records. New workspaces remain free of demo or personal seed data.
- Backup import validates application identity, supported schema, required collections, collection types and duplicate identifiers before replacement confirmation.
- Schema migration is additive and preserves existing records; unsupported future schema versions are rejected rather than silently downgraded.


## Project Engine (V5.7.1)
- پروژه می‌تواند هدف، اولویت، مانع، ریسک، تصمیم و تغییر دامنه ثبت کند.
- هر پروژه فازهای مستقل با وضعیت و وابستگی دارد؛ ارجاع گمشده، وابستگی به خود و چرخه رد می‌شود.
- هر فاز خروجی‌های قابل تحویل دارد؛ بستن فاز تا تکمیل همه خروجی‌ها ممکن نیست.
- پیشرفت فقط از خروجی‌های واقعاً تکمیل‌شده محاسبه می‌شود؛ بدون خروجی، مقدار Unknown نمایش داده می‌شود.
- وضعیت فاز و خروجی از کارت پروژه قابل تغییر است و در همان workspace ذخیره می‌شود.

 
## Phase 7 acceptance hardening (V5.7.1)
- Timeline dates and phase-level blocker/risk metadata are persisted and visible.
- Bottleneck detection distinguishes blocked phases, dependency waits and overdue phases.
- Every newly created deliverable requires an explicit acceptance criterion; legacy deliverables can be upgraded before completion.
- Execution tasks can reference a phase inside their linked project; invalid cross-project phase references are rejected by workspace validation.
- Completed dependency phases cannot be reopened while downstream phases remain complete.
