/* ============================================================
   إعدادات الموقع: الملف الوحيد اللي بيتغيّر فيه البيانات.
   عدّل القيم هنا، ومش محتاج تلمس صفحات الموقع.
   ============================================================ */
window.FAHAM_CONFIG = {

  /* releaseState:
     "review" = النسخة قيد المراجعة: زر التحميل مقفول ومفيش لينك.
     "live"   = النسخة معتمدة: زر التحميل يفتح apkUrl.
     غيّرها لـ "live" بعد ما تحط apkUrl. */
  releaseState: "live",

  /* لينك التحميل النهائي (صيغة GitHub Releases الموثّقة):
     https://github.com/<USER>/<REPO>/releases/latest/download/<اسم-الملف>.apk
     مهم: نفس اسم الملف المرفوع في الإصدار بالحرف. */
  apkUrl: "https://github.com/ahibrahimgad-tech/faham-deenak/releases/download/v3.29/faham-deenak-3.29.apk",

  /* صفحة الإصدارات كلها. سيبها فاضية وهيختفي اللينك من صفحة التحميل. */
  releasesUrl: "https://github.com/ahibrahimgad-tech/faham-deenak/releases",

  /* بيانات النسخة اللي تظهر في بطاقة التحميل. أي خانة فاضية
     هيظهر مكانها «يُعلن عند الاعتماد» بدل رقم مخترع. */
  version: "3.29",
  apkName: "faham-deenak-3.29.apk",          // مثال: "faham-deenak-1.0.apk"
  apkSize: "49,879,968 بايت",          // مثال: "6.4 ميجابايت"
  minAndroid: "أندرويد 8.0 فأحدث (API 26)",       // مثال: "أندرويد 8 وأحدث"
  releaseDate: "26 ديسمبر 2026",      // مثال: "20 ديسمبر 2026"
  sha256: "6d4a191f2abf3632f849e2837a2488760e830bc10209c98ccdee477f93e081eb",           // sha256sum faham-deenak-1.0.apk

  /* نصوص الحالة اللي تظهر للزائر */
  pendingNote: "النسخة قيد المراجعة. لينك التحميل يظهر هنا بعد اعتمادها.",
  liveNote: "النسخة متاحة للتحميل الآن."
};
