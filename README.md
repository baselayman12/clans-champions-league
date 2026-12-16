# CLANS CHAMPIONS LEAGUE — موقع الدوري

موقع جاهز للترتيب والمباريات والنتائج، ولوحة دخول للمنظّم بالبريد وكلمة المرور.

## الملفات
| الملف | وظيفته |
|---|---|
| `index.html` | الصفحة |
| `app.js` | المنطق والبيانات |
| `styles.css` | التصميم |
| `logo.jpg` | الشعار |
| `config.js` | المكان الوحيد اللي بيتعدّل فيه |
| `firestore-rules.txt` | قواعد الأمان اللي بتتحط في Firebase |

## إعداد قاعدة البيانات (مرة واحدة — من حساب Google)
1. افتح **console.firebase.google.com** وادخل بحسابك في جوجل.
2. **Create a project** → اسم المشروع `clans-champions-league` → اقفل Google Analytics → **Create project**.
3. من القائمة الجانبية: **Build → Firestore Database → Create database** → اختار **Production mode** → **Next** → اختار مكان السيرفر (europe-west) → **Create**.
4. تاب **Rules** جوه Firestore → امسح اللي مكتوب → الصق كل اللي في `firestore-rules.txt` → **Publish**.
5. **Build → Authentication → Get started** → تاب **Sign-in method** → **Email/Password** → **Enable** → **Save**.
6. تاب **Users** → **Add user** → البريد `ramyessa21@gmail.com` + كلمة مرور مؤقتة → **Add user**.
7. دوس على ترس **Project settings** → انزل تحت **Your apps** → دوس أيقونة الويب `</>` → اسم التطبيق `site` → **Register app**.
8. هتلاقي `firebaseConfig` فيه `apiKey` و `projectId` — انسخهم.
9. افتح `config.js` وحط القيمتين بين علامات التنصيص.
10. ارفع فولدر الموقع على استضافة مجانية (مثال: **app.netlify.com/drop** — اسحب الفولدر، وهياخد ثواني ويديك لينك).

## للمنظّم بعد كده
- يفتح اللينك → **دخول المسؤول** → بريده وكلمة المرور.
- يدخل النتيجة (مثال 3 و 2) → **حفظ**. أي حد يفتح اللينك بيشوف التحديث على طول.
- نسى كلمة المرور؟ دوس **نسيت كلمة المرور؟** وهتلاقي لينك على بريده يظبط منه كلمة مرور جديدة.
