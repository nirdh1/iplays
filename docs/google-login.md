# כניסה עם Google

הכניסה עם Google נוספת **לצד** הכניסה הקיימת. מייל וסיסמה, "שכחתי סיסמה" והקוד החד-פעמי למייל נשארים בדיוק כמו שהם.

## איך זה עובד

- הכפתור "המשך עם Google" מופיע מעל טופס המייל, במסך הכניסה ובמסך ההרשמה. הוא מוצג רק כשמשתנה הסביבה `VITE_GOOGLE_LOGIN=1` מוגדר, כך שאפשר למזג את הקוד בלי שהכפתור יופיע לפני שההגדרות מוכנות.
- **משתמש קיים עם אותו מייל:** Supabase מחבר את Google לחשבון הקיים. אותו מזהה משתמש, אותם תפקידים, קבוצות, קודי הצטרפות ונתונים. לא מופיע שום שלב נוסף.
- **מייל שונה ב-Google:** נכנסים פעם אחת בדרך הרגילה, ובמסך "הפרטים שלי" לוחצים "חיבור חשבון Google". כך לא נפתח חשבון חדש וריק. (דורש "Allow manual linking" ב-Supabase.)
- **משתמש חדש:** אחרי Google הוא עונה פעם אחת על שאלות ההרשמה הרגילות: שם (ממולא מ-Google), טלפון, תפקיד, ענף למאמן, ואישור תנאי השימוש ומדיניות הפרטיות. משם הכול ממשיך כמו בהרשמה עם מייל.
- **קודי הצטרפות והזמנות** נשמרים במכשיר לפני היציאה ל-Google, ומופעלים מיד כשחוזרים.
- **נשארים מחוברים:** אותו חיבור של Supabase כמו בכל שיטה אחרת (נשמר במכשיר ומתחדש לבד).
- **קטינים:** לא לכל ילד יש חשבון Google שמאפשר כניסה לאתרים (מתחת לגיל 13 צריך Family Link ואישור הורה, ולפעמים זה חסום). לכן הקוד החד-פעמי למייל נשאר. במסך ההשלמה מופיע ש"חשבון של ילד או נער מתחת לגיל 18 פותח הורה, או שהוא נפתח באישור ההורה", כמו בתנאי השימוש.
- **אפליקציית החנות (מעטפת Capacitor):** הכפתור לא מוצג שם, כי Google חוסמת כניסה מתוך חלון דפדפן פנימי. נדרשת פתיחה בדפדפן המערכת, שלב נפרד.

הקוד: `src/auth/google.ts`, `src/auth/oauthReturn.ts`, `src/screens/GoogleFinishSignup.tsx`. בדיקות: `tools/studio-qa/flows-google.cjs`.

## הגדרה (פעם אחת, בלי עלות)

המפתחות נכנסים רק ללוח הבקרה של Supabase. לא בצ'אט, לא בקוד ולא ב-GitHub.

סדר מומלץ: קודם Staging, בודקים, ורק אחרי אישור את הייצור (Production).

### 1. Google Cloud Console

1. נכנסים ל-https://console.cloud.google.com ויוצרים פרויקט חדש בשם `iPlays`.
2. **Google Auth Platform → Branding** (או "OAuth consent screen"): שם האפליקציה `iPlays`, מייל תמיכה, ובשדה Authorized domains מוסיפים `iplays.io` ו-`supabase.co`. קישורים לתנאי השימוש ולמדיניות הפרטיות: `https://iplays.io/#terms` ו-`https://iplays.io/#privacy`.
3. **Audience:** סוג משתמשים External, ואז "Publish app" כדי שכל אחד יוכל להיכנס (במצב Testing רק משתמשי בדיקה). ההרשאות שנדרשות הן רק `openid`, `email`, `profile`, ולכן לא נדרש אימות מיוחד של Google.
4. **Clients → Create client:** סוג Web application, שם `iPlays web`.
   - Authorized JavaScript origins: `https://www.iplays.io` ו-`https://iplays.io` (האתר החי רץ על www; iplays.io מפנה אליו)
   - Authorized redirect URIs: כתובת ה-Callback שמופיעה ב-Supabase (שלב 2). לייצור: `https://niqgnexxkkiyxgccbrct.supabase.co/auth/v1/callback`. ל-Staging מוסיפים גם את כתובת ה-Callback של פרויקט ה-Staging.
5. שומרים. Google מציג Client ID ו-Client secret. מעתיקים אותם ישר לשלב הבא.

### 2. Supabase (לכל פרויקט, קודם Staging)

1. Authentication → Sign In / Providers → Google → Enable.
2. מדביקים Client ID ו-Client secret. כאן מופיעה גם כתובת ה-Callback לשלב 1.4.
3. Authentication → URL Configuration: לוודא ש-`https://www.iplays.io/` נמצאת ב-Redirect URLs (וגם `https://iplays.io/`). ב-Staging: כתובת ה-Preview, למשל `https://*.vercel.app/**`. האפליקציה חוזרת בדיוק לכתובת שממנה יצאו, ולכן www חייבת להופיע.
4. Authentication → Sign In / Providers → "Allow manual linking": להפעיל (בשביל "חיבור חשבון Google" כשהמייל שונה).
5. Authentication → Sessions: לוודא ש-"Time-box user sessions" ו-"Inactivity timeout" כבויים, כדי שמשתמשים יישארו מחוברים.

### 3. Vercel

משתנה סביבה `VITE_GOOGLE_LOGIN` עם הערך `1`: קודם רק ל-Preview של הענף, ואחרי הבדיקה גם ל-Production, ואז Redeploy.

### בדיקה אחרי ההגדרה

1. משתמש קיים עם Gmail זהה: נכנס עם Google ורואה את אותם נתונים ותפקידים.
2. Gmail חדש: עובר את שלב ההשלמה ונכנס.
3. ביטול בחלון של Google: חוזר למסך הכניסה עם הודעה בעברית.
4. סגירת הדפדפן ופתיחה מחדש: עדיין מחובר.
5. מסך "הפרטים שלי": כרטיס "כניסה עם Google" מראה מחובר.

הכניסה עם סיסמה **לא** מבוטלת בשלב הזה. ביטול שלה, אם בכלל, רק אחרי שכל משתמש קיים קושר ונבדק, ובאישור נפרד.
