/* عامل الخدمة: الأصول الأساسية تُحفظ أول فتح، وصفحات المصحف والملفات الكبيرة
   تُحفظ عند أول استخدام. أي تعديل في الأصول يحتاج تغيير رقم CACHE. */
var CACHE = 'faham-deenak-web-v1';

var CORE = [
  './',
  'index.html',
  'app.css',
  'app.js',
  'bridge-web.js',
  'web-note.js',
  'web.css',
  'vendor/adhan.umd.min.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'img/logo.png',
  'img/kaaba_dial.jpg',
  'fonts/Cairo-400.ttf',
  'fonts/Cairo-500.ttf',
  'fonts/Cairo-700.ttf',
  'fonts/Cairo-900.ttf',
  'fonts/NotoNaskhArabic-Regular.ttf',
  'fonts/NotoKufiArabic-Regular.ttf',
  'fonts/AmiriQuran-Regular.ttf',
  'fonts/UthmanicHafs.ttf',
  'data/quran.js',
  'data/names99.js',
  'data/asma_maani.js',
  'data/adhkar.js',
  'data/arbain.js',
  'data/learn.js',
  'data/ibtihal.js',
  'data/wudu_art.js',
  'data/steps.js',
  'data/cities.js',
  'data/surahpages.js',
  'data/ayahloc.js',
  'data/ayahhot.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* كل ملف على حدة حتى لا يفشل التثبيت كله لو واحد ناقص */
      return Promise.all(CORE.map(function (u) {
        return c.add(u).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* التنقل: الصفحة من الشبكة، وإن كان الجهاز بلا اتصال نرجع النسخة المحفوظة */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (r) {
        var copy = r.clone();
        caches.open(CACHE).then(function (c) { c.put('index.html', copy); });
        return r;
      }).catch(function () {
        return caches.match('index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }

  /* الباقي: من الحفظ أولًا، وإلا من الشبكة ثم يُحفظ (المصحف، الأذان، التفسير، المكتبة) */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        if (r && r.ok && (r.type === 'basic' || r.type === 'default')) {
          var copy = r.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return r;
      });
    })
  );
});
