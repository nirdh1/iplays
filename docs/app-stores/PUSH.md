# התראות לטלפון באפליקציה מהחנות

## איך זה עובד

אותו תור התראות שכבר קיים (`notification_outbox`) שולח עכשיו לשלושה סוגי מכשירים:

| מכשיר | דרך | איפה נשמר |
|---|---|---|
| דפדפן / "מסך הבית" | Web Push (VAPID), כמו היום | `push_subscriptions` |
| Android מהחנות | Firebase Cloud Messaging (FCM v1) | `native_push_tokens` (platform = android) |
| iPhone מהחנות | APNs ישירות מול Apple | `native_push_tokens` (platform = ios) |

- האפליקציה מבקשת הרשאה רק כשהמשתמש לוחץ "הפעלת התראות" (בפעמון או בהגדרות), שומרת את הטוקן דרך `save_native_push_token`,
  ומוחקת אותו בכיבוי (`forget_native_push_token`). לחיצה על התראה פותחת את המסך שלה.
- הפונקציה `notify-dispatch` שולחת לכל המכשירים של המשתמש, ומוחקת טוקנים שהאפליקציה שלהם הוסרה.
- בלי המפתחות שלמטה, הבנייה עובדת כרגיל בלי התראות לטלפון (הכפתור לא מוצג).

## הגדרה (פעם אחת, אחרי שיש חשבונות מפתחים)

### Android: Firebase
1. console.firebase.google.com ← Add project ← "iplays" (Analytics לא צריך).
2. Add app ← Android ← package name `io.iplays.app` ← להוריד `google-services.json` ← לשים ב-`android/app/` במק. **לא להעלות ל-GitHub** (הריפו ציבורי; הקובץ כבר מוחרג ב-`.gitignore`).
3. Project settings ← Service accounts ← Generate new private key ← קובץ JSON. **סוד**: לא בצ'אט ולא במייל.
4. Supabase ← Edge Functions ← Secrets: `FCM_SERVICE_ACCOUNT` = כל תוכן קובץ ה-JSON.

### iPhone: מפתח APNs
1. developer.apple.com ← Certificates, IDs & Profiles ← Keys ← + ← "iPlays push" ← לסמן Apple Push Notifications service ← להוריד את קובץ ה-`.p8` (אפשר להוריד פעם אחת בלבד).
2. Supabase Secrets:
   - `APNS_KEY_P8` = תוכן קובץ ה-.p8 (כולל שורות BEGIN/END)
   - `APNS_KEY_ID` = מזהה המפתח (10 תווים, מופיע ליד המפתח)
   - `APNS_TEAM_ID` = Team ID (בפינה הימנית העליונה באתר המפתחים)
   - `APNS_BUNDLE_ID` = `io.iplays.app`
   - `APNS_PRODUCTION` = `1` (לבניות מ-TestFlight ומהחנות; ריק רק לבדיקה שמריצים ישר מ-Xcode)
3. ב-Xcode: Push Notifications + Background Modes ← Remote notifications (GUIDE.md שלב 5).

### פריסה ובנייה
1. לפרוס מחדש את `notify-dispatch` (אותו קוד מ-`supabase/functions/notify-dispatch/index.ts`, דרך Edge Functions ← הפונקציה ← עריכה ← Deploy).
2. להוסיף ל-`.env.local` במק: `VITE_NATIVE_PUSH=1`, ואז `npm run build:native` ולבנות מחדש.
3. בדיקה: באפליקציה בטלפון להפעיל התראות, ואז ממשתמש אחר לשנות שעת אימון. ההתראה אמורה להגיע תוך דקה.

## למה זה חשוב מול Apple

Apple דוחה אפליקציות שהן "אתר בתוך מסגרת" (סעיף 4.2). מה שמבדיל את iPlays: הקוד ארוז בתוך האפליקציה, התראות נייטיב,
מסך פתיחה, ניהול כפתור חזרה, והרשאות מצלמה/תמונות של המכשיר. כדאי לכתוב את זה גם בהערות לבודק (App Review notes).
