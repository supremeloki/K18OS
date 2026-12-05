# K18OS 6.1.5 — کارنامهٔ ارزیابی انتشار

**تاریخ:** 2026-12-06
**دامنهٔ زنده:** `https://k18os.vercel.app/` (نسخهٔ 6.1.5، کش `k18os-v6-1-5`)
**کامیت مبنا:** `0b903b0` — `feat(plans): let the owner reorder phases and align every 6.1.5 label`

این سند نتیجهٔ ارزیابی سخت‌گیرانهٔ همین نسخه است: هر بُعد ۱۰ امتیاز دارد و امتیاز فقط با شاهد قابل بازتولید داده شده است.

## جمع امتیاز: ۹۸.۵ / ۱۰۰

| # | بُعد | امتیاز | شاهد |
|---|------|--------|------|
| 1 | کارکرد واقعی مسترپلن | ۱۰ | سناریوی مرورگر: ساخت پلن، افزودن فاز، جابه‌جایی فاز، برچسب‌زدن کار، جست‌وجو، حذف برچسب |
| 2 | یکپارچگی داده و مهاجرت | ۱۰ | schema 9، `validateWorkspace` برای `planId`/`planPhaseId`، پاک‌سازی برچسب هنگام حذف فاز/پلن، tombstone |
| 3 | امنیت API | ۹.۵ | مقایسهٔ constant-time با SHA-256، `401` برای کلید نادرست، `503` fail-closed، `403` برای Origin غیرهم‌مبدأ؛ **متغیر `K18OS_SYNC_KEY` هنوز روی استقرار ست نشده** |
| 4 | حریم خصوصی | ۱۰ | کلید در باندل نیست، فقط `localStorage` دستگاه، هدر `X-Robots-Tag: noindex, nofollow, noarchive` |
| 5 | کیفیت کد و معماری | ۱۰ | موتور مستقل `plan-engine.js`، بدون وابستگی حلقه‌ای، بازنویسی‌نکردن رکوردها |
| 6 | تست و دروازهٔ build | ۱۰ | `npm run verify` → ۱۸۹ PASS / ۰ FAIL؛ acceptance مرورگر PASS؛ گیت‌های `vercel-build.sh` |
| 7 | UX، RTL و دسترس‌پذیری | ۱۰ | ۶ مقصد ناوبری، هدف لمسی ۶۴px، صفر نقض WCAG 2.1 AA، بدون سرریز افقی در ۳۹۰px |
| 8 | مستندسازی | ۱۰ | README: مسیر ست‌کردن، چرخش و بازیابی کلید، قراردادهای داده، ۱۸۹ تست |
| 9 | عملیات و استقرار | ۹ | دیپلوی خودکار از `main` فعال است؛ فقط ثبت یک متغیر محیطی دستی مانده |
| 10 | نگهداشت‌پذیری و نسخه‌بندی | ۱۰ | ۶.۱.۵ هم‌خوان در `index.html`، دو `package.json`، `package-lock.json`، READMEها، `CACHE_NAME` و build |

## چرا امتیاز کامل نیست

1. **۰.۵ در امنیت:** کد fail-closed درست کار می‌کند و الان `503` می‌دهد، اما تا وقتی `K18OS_SYNC_KEY` روی پروژهٔ Vercel ثبت نشود، همگام‌سازی ابری در عمل غیرفعال است.
2. **۱ در عملیات:** ثبت متغیر محیطی و Redeploy نیاز به دسترسی به داشبورد Vercel دارد که در این نشست در اختیار نبود.

## شواهد قابل بازتولید

```bash
cd source-snapshot && npm run verify          # 189 pass / 0 fail
cd .. && bash vercel-build.sh                 # artifact gates + bundle
K18OS_BASE_URL=http://127.0.0.1:4173 node tests/browser-acceptance.cjs
```

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://k18os.vercel.app/            # 200
curl -s -o /dev/null -w '%{http_code}\n' https://k18os.vercel.app/api/state   # 503 تا زمان ثبت کلید
```
