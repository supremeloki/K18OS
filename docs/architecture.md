# معماری K18OS (نسخهٔ ۶٫۱٫۶٫۰)

این سند مرزهای واقعی کد را ثبت می‌کند، نه آرزوها. هر ادعا با نام فایل و تابع قابل بررسی است.

## لایه‌ها و ترتیب بارگذاری

ترتیب `<script defer>` در `source-snapshot/index.html` قرارداد است، نه سلیقه: هر ماژول به ماژول‌های قبلی تکیه دارد و باندلر (`tools/bundle.cjs`) همین ترتیب را در `kernel.js` حفظ می‌کند.

| ترتیب | فایل | نقش | صادر می‌کند |
|-------|------|-----|-------------|
| ۰ | `orb-loader.js` | اسپلش و انیمیشن ورود؛ تنها اسکریپت مستقل | `window.K18Splash` |
| ۱ | `time-engine.js` | تقویم جلالی، منطقهٔ زمانی، اسلات‌ها | `window.K18Time` |
| ۲ | `core.js` | توابع خالص: تاریخ محلی، ارقام فارسی، شناسه | `window.K18Core` |
| ۳ | `execution-engine.js` | چرخهٔ کار، lane، تاریخ‌های سررسید | `window.K18Execution` |
| ۴ | `project-engine.js` | فازها، تحویل‌شدنی‌ها، پیشرفت | `window.K18Projects` |
| ۵ | `plan-engine.js` | مسترپلن، فاز، پیوند کار به فاز | `window.K18Plans` |
| ۶ | `data-layer.js` | نرمال‌سازی، merge، tombstone، backup، اعتبارسنجی | `window.K18Data` |
| ۷ | `storage.js` | یک در برای همهٔ کلیدهای محلی: خواندن، نوشتن، پاک‌کردن | `window.K18Storage` |
| ۸ | `persistence.js` | آینهٔ IndexedDB زیر `localStorage` (نوشتن، بازیابی، پاک‌سازی) | `window.K18Persistence` |
| ۹ | `life-domain-engine.js` | حوزه‌های زندگی و رتبه‌بندی | `window.K18Domains` |
| ۱۰ | `charts.js` | ریاضی نمودار: treemap، sankey، heatmap | `window.K18Charts` |
| ۱۱ | `glass-fold.js` | بک‌دراپ شیشه‌ای (canvas) | `window.K18Glass` |
| ۱۲ | `app-runtime.js` | کمکی‌های خالص مشترک: `$`، `$$`، `escapeHTML`، `jalaliDate`، `makeId`، `empty`، قالب `html` | `window.K18Shell` |
| ۱۳ | `view-logic.js` | ریاضی نما: جای رویداد، ارتفاع نقشه، ETag، فیلتر لینک | `window.K18View` |
| ۱۴ | `workspace-search.js` | جست‌وجوی فضای کار: یکسان‌سازی حروف/ارقام فارسی و فهرست فیلدهای هر نوع | `window.K18Search` |
| ۱۵ | `app-forms.js` | کنترل‌های فرم: کمبوباکس سفارشی و ارتقای `<select>` بومی | `window.K18UI.forms` |
| ۱۶ | `app-modal-sections.js` | رشتهٔ HTML هر بخش مودال + ناحیهٔ حذف | `window.K18ModalSections` |
| ۱۷ | `views.js` | رندر نماهای خانه: treemap، heatmap، matrix، sankey + state چارت (cursor، hidden areaها، modelها) | `window.K18Views` |
| ۱۸ | `app.js` | پوسته: وضعیت، persist، همگام‌سازی ابری، رندر نما، مودال، حذف، چسباندن نتیجهٔ جست‌وجو | `window.K18OS` |
| ۱۹ | `notifications.js` | مرکز اعلان و یادآوری | `window.K18NotificationsUI` |
| ۲۰ | `settings.js` | پوسته، کلید ابری، ترجیحات محلی | `window.K18SettingsUI` |

قاعده: ماژول‌های ۱ تا ۱۴ هیچ‌گاه DOM را نمی‌شناسند. `app-runtime.js` هیچ‌گاه وضعیت را نمی‌شناسد و فقط کمکی خالص می‌دهد؛ تنها پوسته (۱۸) مالک `state` فضای کار است و بقیه فقط ورودی می‌گیرند و خروجی می‌دهند. `views.js` (۱۷) مالک `state` چارت است، نه `state` فضای کار: همان جابه‌جایی‌ای که محور ۱۷ را از ۴۹.۹٪ به ۴۱.۳٪ رساند. مرز `app-forms.js` این است که هیچ تابعی در آن `state` را نمی‌خواند؛ همان چیزی که آن را مستقل و قابل تست کرده است. مرز `workspace-search.js` هم همین است: فضای کار و یک تابع برچسب تاریخ می‌گیرد و فهرست نتیجه می‌دهد، پس درخواست جست‌وجو بدون DOM آزموده می‌شود.

## جدول‌های تصمیم (پس از شکستن سه تابع بزرگ)

سه تابع بزرگ پوسته با یک الگوی واحد شکسته شدند: هر «نوع رکورد» یک تابع نام‌دار است و یک جدول، نوع را به تابع نگاشت می‌کند. این کار شاخه‌های تودرتو را از یک تابع ۲۰۰+ شاخه‌ای به چند تابع مستقل برد.

| تابع قبلی | شاخه‌ها | جدول جدید | توابع |
|-----------|---------|-----------|-------|
| `saveForm` | ۱۹۹ | `SAVE_RECORDS` | `saveTask`, `saveProject`, `saveEvent`, `saveDomain`, `saveSubject`, `saveNote`, `savePlan`, `savePlanPhase`, `saveTimeBlock` |
| `openModal` | ۱۴۱ | `MODAL_SECTIONS` | `modalTaskSections` … `modalPlanPhaseSections` + `modalDangerZone` |
| `validateWorkspace` (forEaching) | ۱۷۷ | `COLLECTION_RULES` | `validateTaskRecord` … `validateTeamRecord` |
| router کلیک `bindDelegatedClicks` | ۹۳ | `CLICK_ROUTES` | `routeHomeAndLegends`, `routeTasksAndSubjects`, `routePlans`, `routeRecordActions` |

قرارداد هر خانواده:

- `SAVE_RECORDS[type](data, now, form)` مقدار `false` برمی‌گرداند اگر خطای اعتبارسنجی قبلاً toast شده باشد؛ در این صورت `persist()` اجرا نمی‌شود. `true` یعنی ذخیره شد. `saveEvent` بررسی‌های پیش از ذخیرهٔ رویداد (تیم، مدت، تکرار، منطقهٔ زمانی) را هم در خود دارد.
- `MODAL_SECTIONS[type](context)` فقط رشتهٔ HTML همان نوع را می‌سازد؛ ناحیهٔ حذف در `modalDangerZone` است، چون به `id` رکورد بسته است نه به نوعش.
- `COLLECTION_RULES[key](item, index, errors)` قواعد فیلدهای یک نوع را push می‌کند؛ حلقه فقط قواعد مشترک (شیء بودن، شناسهٔ پایدار، تکرار نشدن) را نگه می‌دارد. `validateReviewRecord` برای مرورهای قدیمی بدون `domainId` بی‌صدا رد می‌شود — همان رفتار حلقهٔ قبلی.
- `CLICK_ROUTES` به ترتیب اجرا می‌شود و اولین مسیری که `true` برگرداند کلیک را مصرف می‌کند؛ معادل `return`های قبلی.

## جریان داده

```
کاربر → app.js (رویداد)
      → state در حافظهٔ app.js
      → persist(): localStorage  (کلید k18os.v4)
      → queueCloudSync(): PUT /api/state با If-Match
      → merge با نسخهٔ ابری در data-layer
```

`app.js` تنها مالک `state` است. هیچ ماژول دیگری وضعیت را تغییر نمی‌دهد؛ آن‌ها فقط ورودی می‌گیرند و نتیجه برمی‌گردانند. این قاعده دلیل وجودی `Data.mergeWorkspaceStates` است: ادغام باید در لایهٔ داده اتفاق بیفتد تا دو دستگاه بتوانند هر دو صحیح باشند.

## ناپایداری‌های ثابت‌شده (invariant)

هر مورد زیر با یک تست واقعی محافظت می‌شود؛ شکستن آن‌ها رگرسیون است، نه سلیقه.

1. **ادغام بدون گم‌شدن کار.** یک نوشتن هم‌زمان (`409`) باید هر دو نسخه را ادغام کند؛ tombstone مانع بازگشت رکورد حذف‌شده است. تست: `browser-acceptance.cjs` (سناریوی 409) و `data-layer.test.cjs`.
2. **کلیک همگام‌سازی هرگز دور ریخته نمی‌شود.** اگر پاس در جریان باشد، درخواست در `cloudSyncFollowUp` صف می‌شود و در پایان پاس جاری اجرا می‌شود. تست: `pwa.test.cjs` + `auditTwoDevices`.
3. **نشانگر تریمپ مستقل از DOM است.** بازسازی `ResizeObserver` تایل‌ها را جدا می‌کند؛ وضعیت در `treemapActiveCell` می‌ماند و `Escape` حتی وقتی فوکوس به `body` افتاده پاک می‌کند. تست: `pwa.test.cjs` و `app-dom.test.cjs`.
4. **هاور فقط با حرکت واقعی اشاره‌گر.** بازسازی SVG زیر موس ساکن، `pointerover` را دوباره می‌فرستد؛ شنونده فقط `pointermove` را قبول می‌کند. تست: `app-dom.test.cjs` (pointerover تزریق‌شده نباید انتخاب کند).
5. **دادهٔ خراب هرگز بازنویسی نمی‌شود.** اگر `localStorage` غیرقابل‌خواندن باشد، `storageRecoveryBlocked` هر نوشتن مخرب را مسدود می‌کند و کارت بازیابی نشان داده می‌شود.
6. **هیچ رشتهٔ کاربر بدون `escapeHTML` در HTML نمی‌نشیند.** ۳۰۱ فراخوانی `escapeHTML` در برابر ۵۶ انتساب `innerHTML`؛ تست stored-XSS در مجموعهٔ مرورگری هر پنج تم و همهٔ نماها را می‌گردد.
7. **بدون شبکه، اپ سالم است.** `navigator.onLine === false` هیچ درخواستی نمی‌فرستد و دادهٔ محلی دست‌نخورده می‌ماند.

## لایه‌های آزمون

| لایه | فایل | چه چیزی را ثابت می‌کند | سرعت |
|------|------|------------------------|------|
| منطق خالص | `tests/*engine*.test.cjs`, `tests/data-layer.test.cjs`, `tests/treemap.test.cjs` | ریاضی، ادغام، تاریخ | ~۱ ثانیه |
| پوستهٔ واقعی | `tests/app-dom.test.cjs` + `tests/dom-harness.cjs` | بوت، فرم، مودال، تریمپ، حذف، خروجی، جست‌وجو، تقویم | ~۱۳ ثانیه |
| قرارداد سورس | `tests/pwa.test.cjs` | ترتیب بارگذاری، بودجه، CSP، سیاست امنیتی | ~۱ ثانیه |
| محصول منتشرشده | `tests/browser-acceptance.cjs` | دسترس‌پذیری، کنتراست، PWA، دو دستگاه، پوشش هر ماژول | ~۷ دقیقه |

### پوشش، ماژول به ماژول

`kernel.js` یک خط است، پس پوشش روی آن بی‌معنی است. `tests/csp-server.cjs` صفحهٔ `source.html` را فقط در حالت تست سرو می‌کند و هر ماژول را با URL مستقل خودش (`/src/app.js`) به مرورگر می‌دهد؛ Chrome با `Profiler.takePreciseCoverage` می‌گوید کدام خط از کدام فایل اجرا شده و `tests/source-coverage.cjs` آن را به درصد تبدیل می‌کند. `tests/coverage-journey.cjs` همان سفر کاربر است که هم پروب کالیبراسیون و هم گیت اجرا می‌کنند، تا عددِ گیت با عددِ قابل بازتولید یکی باشد. کف‌ها در `COVERAGE_FLOORS` هستند و از اندازه‌گیری واقعی گرد شده‌اند؛ بالا رفتن مجاز است، پایین آمدن نه.


## قاعدهٔ رشد

- هر فایل UI جدید باید ≤۹۰۰ خط بماند و در `index.html` **قبل از** مصرف‌کننده‌اش بار شود.
- گیت‌های اندازه در `eslint.config.mjs` سقف‌های **اندازه‌گیری‌شده‌اند**، نه آرزو: `max-lines` ۴۰۰۰ (خط کد، بدون کامنت و خط خالی)، `max-lines-per-function` ۲۴۰، `complexity` ۶۰. امروز هیچ تابعی از ۶۰ شاخه بیشتر ندارد و هیچ فایلی از ۴۰۰۰ خط کد رد نمی‌شود؛ عددها فقط می‌توانند پایین بیایند.
- تنها استثنای صریح: کارخانهٔ UMD در `charts.js` و `data-layer.js` با `eslint-disable-next-line max-lines-per-function` معاف است، چون خودش دامنهٔ ماژول است و بودجه‌اش همان `max-lines` فایل است.
- هر قابلیت جدید یک تست در `app-dom.test.cjs` (رفتار) یا `browser-acceptance.cjs` (تجربه) می‌گیرد؛ تست مبتنی بر regex روی متن سورس فقط برای قرارداد بیلد مجاز است.
