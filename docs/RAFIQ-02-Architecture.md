# RAFIQ-02 — Architecture & Migration
Version: 0.1 (working draft) | 2026-12-09
Baseline: 14ea16c07f2dc813e5a48038d65e0dc009ad026a

## 1. القرار المعماري

Firebase معتمد. الاقتراح التقني: React Native + Expo + TypeScript باستخدام Firebase Native SDK via React Native Firebase وExpo development builds، ثم Android أولًا. لا يعد اختيار الموبايل نهائيًا قبل اختبار تسجيل الصوت والتكامل على جهاز فعلي. البدائل: Capacitor (إعادة استخدام UI)، Flutter (إعادة كتابة معظم المنطق)، أو إضافة native audio module إلى React Native إذا لزم. لا اختيار إصدارات dependencies قبل فحص توافقها.

## 2. مكونات النظام

- تطبيق موبايل: RTL، Firebase Auth، Firestore، FCM، offline content؛ واجهات صريحة للطالب والمعلم.
- Firebase: Auth، Cloud Firestore، Security Rules، App Check، Cloud Functions عند الحاجة، Storage فقط عند الحاجة، Crashlytics بسياسة منع تسرب البيانات الشخصية.
- خدمات ذات صلاحيات: تحقق من ID token، role/membership، صحة المدخلات، rate limits وidempotency. لا ثقة في حقول الدور أو التقييم المرسلة من العميل.
- Recitation API: نقل من Node.js/Express الحالي إلى خدمة مستقلة، Google Cloud Speech-to-Text V2، HTTP للملفات المؤقتة أولًا؛ WebSocket للبث المباشر بعد اختبار. Cloud Run مرشح للاستضافة، مع timeouts/reconnect.
- المحتوى الثابت: نصوص مُراجعة بإصدارات وchecksums ومراجع ومصادر وتراخيص، نسخة محلية للقرآن. لا تستبدل النص المرجعي من مدخل المستخدم.
- بيئتان منفصلتان rafiq-dev وrafiq-prod (الأسماء النهائية حسب توفرها). لا بيانات إنتاج أو مصادقات حقيقية في بيئة التطوير. لا مفاتيح حسابات خدمة في git، واستخدام managed identity على الخادم حيث يتاح.

## 3. نموذج Firestore المبدئي

| Path / collection | الوظيفة والملكية |
|---|---|
| users/{uid} | ملف شخصي محدود؛ صاحب الحساب يقرأه ويعدل الحقول المسموحة فقط |
| teacherProfiles/{uid} | ملف المعلم وحالة الاعتماد؛ الاعتماد من خدمة موثوقة |
| circles/{circleId} | الحلقة ومالكها وحالتها؛ المعلم المعتمد فقط ينشئها |
| circles/{circleId}/memberships/{uid} | عضوية وحالة وصلاحيات مستقلة؛ الدعوة وقبولها عبر عملية محكومة |
| circles/{circleId}/assignments/{id} | تكليف بنطاق آيات ومعرّف إصدار محتوى وموعد |
| circles/{circleId}/assignments/{id}/submissions/{uid} | نتيجة الطالب؛ نتيجة التدريب الآلي ليست اعتمادًا |
| circles/{circleId}/assessments/{id} | تقييم معلّم موثوق مع مراجعة أثر التغييرات |
| users/{uid}/memorizationPlans/{id} | خطة خاصة |
| users/{uid}/reviewItems/{id} | مراجعة مستحقة |
| users/{uid}/recitationSessions/{id} | نتيجة جلسة ومرجع المحتوى، بلا ملف صوت دائم افتراضيًا |
| users/{uid}/learningProgress/{id} | تقدم تعليمي |
| contentVersions/{id} | الإصدار المعتمد ونسب المحتوى للمصدر |
| auditLogs/{id} | أحداث إدارية مهمة؛ كتابة خادم فقط |

تحدد تفاصيل الحقول والاستعلامات والفهارس بعد تحديد سيناريوهات الاستخدام. تصميم استعلام حلقاتي للطالب والمعلم يحتاج فهرسًا/عرضًا آمنًا للعضويات، لا قراءة شاملة للحلقات. استخدم document IDs ثابتة أو idempotency keys للأحداث؛ لا تخزن snapshot متضخمًا. اجعل التقييمات أحداثًا مستقلة، وحدد سياسة تعارض offline بدل الاعتماد الأعمى على last-write-wins.

## 4. قواعد الأمان والخصوصية

- deny-by-default، فصل فرق التطوير والإنتاج، عزل الطالب والحلقة، منع تصعيد الدور.
- المعلم المعتمد فقط يدير حلقته؛ العضو النشط يرى التكليفات والبيانات المخولة؛ اعتماد النتيجة مقصور على المعلم المخول.
- Firebase Admin SDK لا يطبق Security Rules الخاصة بالعميل؛ يجب تنفيذ التحقق من الصلاحيات في كل خدمة موثوقة.
- منع مشاركة بيانات الطالب خارج سياق عضو الحلقة؛ إلغاء العضوية فوري على الخادم، ومعالجة البيانات المخزنة محليًا عند تسجيل الخروج/تغيير المستخدم.
- لا تخزين دائم للصوت افتراضيًا؛ تسجيل ملحوظ وإذن صريح، معالجة مؤقتة، إزالة الملفات وفق سياسة احتفاظ، وعدم تسريب الصوت أو الرموز الأمنية إلى سجلات الأعطال.
- ضبط الحصص والمدة والحجم والاتصالات المتزامنة وخدمة التقييم، وإجراءات حذف الحساب والبيانات.
- لا استقبال بيانات قُصّر حقيقية قبل اعتماد مسار الموافقة والحماية والتحقق من ملاءمته.
- قواعد firestore.rules واختبارات Emulator جزء من كل ميزة تتعامل مع البيانات.

## 5. إعادة استخدام الكود

| المكون | المسار الحالي | قرار النقل |
|---|---|---|
| Quran diff | src/utils/quranDiffEngine.ts | استخراج منطق خالص واختبارات golden fixtures |
| Recitation evaluator | src/utils/recitationEvaluator.ts | الاحتفاظ؛ اختبار دقة مستقل وحالات uncertainty |
| Quiz | src/utils/quranQuizGenerator.ts وquizUnifiedScoring.ts | استخراج وحدات منطق |
| Hadith | src/utils/hadithMemorizationEngine.ts وhadithQuizEngine.ts | الاحتفاظ في مرحلة داعمة |
| Plans and review | src/components/MemorizationScreen.tsx وsrc/App.tsx | فصل المنطق عن UI وstorage |
| Content | src/data وdata/hadith-library | مراجعة المصادر والإصدارات قبل النشر |
| Audio | src/components/QuizVoiceRecitationInput.tsx | إعادة بناء device adapter؛ لا نقل DOM APIs |
| API | server.ts وserver/liveRecitationSocket.ts وserver/speechToTextV2.ts | فصل الخدمة وإعادة تصميم auth والحدود |
| Account store | server/authStore.ts | استبدال بـ Firebase Auth/Firestore |
| Web UI | src/components | مرجع تصميمي وليس واجهة native قابلة للنقل مباشرة |

## 6. انتقال تدريجي

لا حذف أو نقل عشوائي للملفات الأصلية. يبدأ العمل في apps/mobile وpackages/core وservices/recitation-api وfirebase/ مع اختبارات مستقلة؛ يحفظ root prototype للتوافق المرجعي حتى اعتماد التكافؤ. تضاف تطبيقات الويب والمكتبات الأخرى عند الحاجة. يحتفظ Git بتاريخ النسخة الأصلية. لا ترحيل بيانات مستخدمين قبل معرفة وجودها ومصدرها والموافقة على خطة الترحيل؛ بيئة التطوير تستخدم بيانات اختبار فقط.

## 7. مخاطر التسميع

الكود الحالي يعتمد على STT عام ومقارنة نصية. تلميحات المرجع قد تحسن التعرف أو تخفي الأخطاء؛ نختبر مع/دون التلميحات. لا تقييم مخارج أو مدود من النص وحده. تعرض النتيجة باعتبارها تدريبًا؛ حالات الثقة المنخفضة تطلب إعادة التسميع. نقيس precision/recall للأخطاء، false positives، latency، تكلفة الجلسة، وإعادة الاتصال؛ الحدود النهائية تعتمد مع مراجع مختص قبل التفعيل.

## 8. مراجع تقنية

- https://docs.expo.dev/guides/using-firebase/
- https://firebase.google.com/docs/firestore/manage-data/enable-offline
- https://firebase.google.com/docs/firestore/security/get-started
- https://docs.expo.dev/versions/latest/sdk/audio/
- https://docs.cloud.google.com/run/docs/triggering/websockets
