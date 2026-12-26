/* ------------------------------------------------------------------
   جسر الويب: بديل AndroidBridge في نسخة المتصفح.
   نفس أسماء الدوال ونفس شكل الردود التي يقرأها app.js.
   حساب المواقيت بمكتبة adhan-js (نفس مكتبة adhan-java المستخدمة في نسخة أندرويد).
------------------------------------------------------------------ */
(function () {
  'use strict';
  var A = window.adhan || null;

  /* ---------- المواقيت ---------- */
  function paramsFor(k) {
    if (!A) return null;
    var p;
    switch (k) {
      case 'muslim_world_league': p = A.CalculationMethod.MuslimWorldLeague(); break;
      case 'karachi': p = A.CalculationMethod.Karachi(); break;
      case 'umm_al_qura': p = A.CalculationMethod.UmmAlQura(); break;
      case 'north_america': p = A.CalculationMethod.NorthAmerica(); break;
      case 'dubai': p = A.CalculationMethod.Dubai(); break;
      case 'kuwait': p = A.CalculationMethod.Kuwait(); break;
      case 'singapore':
        p = A.CalculationMethod.Singapore();
        /* adhan-js يقرّب لفوق في سنغافورة، وadhan-java (نسخة أندرويد) يقرّب لأقرب
           دقيقة؛ نُوحّدهما على الأقرب ليتفق الحساب في النسختين */
        p.rounding = A.Rounding.Nearest;
        break;
      default: p = A.CalculationMethod.Egyptian();
    }
    return p;
  }

  /* "0,1,0,0,-2" -> [0,1,0,0,-2]؛ أي قيمة تالفة أو أكبر من ٣٠ دقيقة تُهمَل */
  function parseOffsets(s) {
    if (!s) return null;
    var parts = String(s).split(',');
    if (parts.length < 5) return null;
    var out = [], any = false;
    for (var i = 0; i < 5; i++) {
      var v = parseInt(parts[i], 10);
      if (isNaN(v)) v = 0;
      if (v < -30) v = -30;
      if (v > 30) v = 30;
      out.push(v);
      if (v !== 0) any = true;
    }
    return any ? out : null;
  }

  function hm(ms, tz) {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz || undefined
      }).format(new Date(ms));
    } catch (e) {
      var d = new Date(ms);
      var h = d.getHours(), m = d.getMinutes();
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }
  }

  function prayerTimes(lat, lon, y, m, d, method, tz, madhhab, offsets) {
    if (!A) return '{}';
    try {
      var p = paramsFor(method || 'egyptian');
      p.madhab = (madhhab === 'hanafi') ? A.Madhab.Hanafi : A.Madhab.Shafi;
      var pt = new A.PrayerTimes(new A.Coordinates(lat, lon), new Date(y, m - 1, d), p);
      var ms = [pt.fajr.getTime(), pt.sunrise.getTime(), pt.dhuhr.getTime(),
                pt.asr.getTime(), pt.maghrib.getTime(), pt.isha.getTime()];
      var o = parseOffsets(offsets);
      if (o) {   /* التصحيح لا يمسّ الشروق، كما في تطبيق أندرويد */
        ms[0] += o[0] * 60000; ms[2] += o[1] * 60000; ms[3] += o[2] * 60000;
        ms[4] += o[3] * 60000; ms[5] += o[4] * 60000;
      }
      var zone = tz || (Intl.DateTimeFormat().resolvedOptions().timeZone || '');
      function pair(x) { return { ms: x, t: hm(x, zone) }; }
      return JSON.stringify({
        fajr: pair(ms[0]), sunrise: pair(ms[1]), dhuhr: pair(ms[2]),
        asr: pair(ms[3]), maghrib: pair(ms[4]), isha: pair(ms[5]),
        qibla: new A.Qibla(new A.Coordinates(lat, lon)).direction,
        tz: zone
      });
    } catch (e) { window.fdFail && window.fdFail('prayerTimes', e); return '{}'; }
  }

  /* ---------- الموقع ---------- */
  function requestLocation() {
    if (!navigator.geolocation) { window.onLocationDenied && window.onLocationDenied(); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      window.onLocation && window.onLocation(JSON.stringify({
        lat: pos.coords.latitude, lon: pos.coords.longitude
      }));
    }, function () {
      window.onLocationDenied && window.onLocationDenied();
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  }

  /* ---------- البوصلة ---------- */
  var headingHandler = null;
  function startCompass() {
    if (typeof DeviceOrientationEvent === 'undefined') return;
    var attach = function () {
      headingHandler = function (e) {
        var deg = null, acc = 0;
        if (typeof e.webkitCompassHeading === 'number') {
          deg = e.webkitCompassHeading; acc = e.webkitCompassAccuracy || 0;
        } else if (typeof e.alpha === 'number') {
          deg = (360 - e.alpha) % 360; acc = 0;
        }
        if (deg != null && window.onHeading) window.onHeading(deg, acc);
      };
      window.addEventListener('deviceorientationabsolute', headingHandler, true);
      window.addEventListener('deviceorientation', headingHandler, true);
    };
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(function (r) {
        if (r === 'granted') attach();
        else if (window.onHeading) window.onHeading(null, 0);
      }).catch(function () { if (window.onHeading) window.onHeading(null, 0); });
    } else attach();
  }
  function stopCompass() {
    if (!headingHandler) return;
    window.removeEventListener('deviceorientationabsolute', headingHandler, true);
    window.removeEventListener('deviceorientation', headingHandler, true);
    headingHandler = null;
  }

  /* ---------- الصوت ---------- */
  var adhanAsset = 'audio/adhan_egypt.ogg', audioEl = null;
  function playAudio(src) {
    stopAudio();
    audioEl = new Audio(src);
    var pr = audioEl.play();
    if (pr && pr.catch) pr.catch(function () {});
  }
  function stopAudio() {
    if (audioEl) { try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) {} audioEl = null; }
  }

  /* ---------- بطاقة المشاركة ---------- */
  var CARD = { W: 1080, H: 1350, PAPER: '#FFF8E8', GOLD: '#C9A227', GOLDD: '#8A6A1F',
               INK: '#12263A', MUTED: '#6B6250' };

  function cardFonts() {
    /* نفس ملفات خطوط التطبيق: NotoNaskh للآية، NotoKufi للاسم، Cairo للحقوق */
    var faces = [
      ['76px NaskhUI', 'fonts/NotoNaskhArabic-Regular.ttf'],
      ['42px KufiCard', 'fonts/NotoKufiArabic-Regular.ttf'],
      ['31px Cairo', 'fonts/Cairo-400.ttf']
    ];
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all(faces.map(function (f) {
      return document.fonts.load(f[0]).catch(function () {});
    }));
  }

  function wrapText(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var trial = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(trial).width <= maxW || !line) line = trial;
      else { lines.push(line); line = words[i]; }
    }
    if (line) lines.push(line);
    return lines;
  }

  function star(ctx, cx, cy, r) {
    var k = r * 0.26;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx + k, cy - k, cx + r, cy);
    ctx.quadraticCurveTo(cx + k, cy + k, cx, cy + r);
    ctx.quadraticCurveTo(cx - k, cy + k, cx - r, cy);
    ctx.quadraticCurveTo(cx - k, cy - k, cx, cy - r);
    ctx.closePath();
    ctx.fill();
  }

  function arNum(n) {
    var d = '٠١٢٣٤٥٦٧٨٩', s = String(n), out = '';
    for (var i = 0; i < s.length; i++) out += (s[i] >= '0' && s[i] <= '9') ? d[+s[i]] : s[i];
    return out;
  }

  function drawCard(text, surahName, ayah) {
    var W = CARD.W, maxW = W - 220, top = 210, footer = 320, maxH = 2600;
    var body = '\uFD3F' + String(text).trim() + '\uFD3E';
    var cv = document.createElement('canvas');
    var ctx = cv.getContext('2d');
    var size = 76, lines, need;
    do {
      ctx.font = size + 'px NaskhUI, serif';
      lines = wrapText(ctx, body, maxW);
      need = top + Math.round(lines.length * size * 1.75) + footer;
      if (need <= maxH) break;
      size -= 4;
    } while (size >= 30);
    var H2 = Math.max(CARD.H, need);
    /* تغيير مقاس اللوحة يُصفّر حالة السياق، فيجب أن يكون قبل ضبط المحاذاة */
    cv.width = W; cv.height = H2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = CARD.PAPER; ctx.fillRect(0, 0, W, H2);
    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.strokeStyle = CARD.GOLD; ctx.lineWidth = 3;
    roundRect(34, 34, W - 68, H2 - 68, 26);
    ctx.save(); ctx.globalAlpha = 0.59; ctx.lineWidth = 1.5;
    roundRect(54, 54, W - 108, H2 - 108, 18);
    ctx.restore();
    ctx.fillStyle = CARD.GOLD; star(ctx, W / 2, 150, 26);

    ctx.fillStyle = CARD.INK;
    ctx.font = size + 'px NaskhUI, serif';
    var y = top + size;
    for (var i = 0; i < lines.length; i++) { ctx.fillText(lines[i], W / 2, y); y += size * 1.75; }

    var srcY = H2 - 308, ruleY = srcY + 43, appY = ruleY + 65, credY = appY + 52;
    ctx.fillStyle = CARD.GOLDD;
    ctx.font = '38px KufiCard, sans-serif';
    ctx.fillText('سورة ' + (surahName || '') + '\u060C الآية ' + arNum(ayah), W / 2, srcY);
    ctx.strokeStyle = CARD.GOLD; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2 - 90, ruleY); ctx.lineTo(W / 2 + 90, ruleY); ctx.stroke();
    ctx.fillStyle = CARD.INK;
    ctx.font = '42px KufiCard, sans-serif';
    ctx.fillText('فاهم دينك', W / 2, appY);
    ctx.fillStyle = CARD.MUTED;
    ctx.font = '31px Cairo, sans-serif';
    ctx.fillText('أحمد جاد — مجرد عابر سبيل', W / 2, credY);
    return cv;
  }

  function shareCard(text, surahName, ayah) {
    try {
      if (!text || !text.trim()) return 'empty';
      cardFonts().then(function () {
        var cv = drawCard(text, surahName, ayah);
        cv.toBlob(function (blob) {
          if (!blob) { window.fdCardFallback && window.fdCardFallback(text); return; }
          var file = new File([blob], 'faham-deenak-card.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], text: text.trim() }).catch(function () {});
          } else {
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url; a.download = 'faham-deenak-card.png';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          }
        }, 'image/png');
      });
      return 'ok';
    } catch (e) { window.fdFail && window.fdFail('shareCard', e); return 'draw'; }
  }

  /* ---------- الحافظة والمشاركة ---------- */
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    } else legacyCopy(text);
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }
  function share(text) {
    if (navigator.share) return navigator.share({ text: text }).catch(function () {});
    throw new Error('no-share');
  }

  /* ---------- الباقي: لا شيء على الويب ---------- */
  function noop() {}
  function jsonEmpty() { return '{}'; }

  window.AndroidBridge = {
    /* المواقيت والقبلة */
    prayerTimes: prayerTimes,
    qibla: function (lat, lon) {
      try { return new A.Qibla(new A.Coordinates(lat, lon)).direction; } catch (e) { return 0; }
    },
    requestLocation: requestLocation,
    hasCompass: function () { return typeof DeviceOrientationEvent !== 'undefined'; },
    startCompass: startCompass,
    stopCompass: stopCompass,

    /* الحافظة والمشاركة */
    copy: copy,
    share: share,
    shareCard: shareCard,
    openUrl: function (u) { try { window.open(u, '_blank', 'noopener'); } catch (e) {} },
    vibrate: function (ms) { if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } },

    /* الأذان داخل الصفحة (لا يعمل والشاشة مقفولة على iOS) */
    setAdhanAsset: function (p) { if (p) adhanAsset = p; },
    getAdhanAsset: function () { return adhanAsset; },
    previewAdhan: function (p) { playAudio(p || adhanAsset); },
    stopAdhanPreview: stopAudio,
    stopAdhan: stopAudio,
    adhanTest10: function () { playAudio(adhanAsset); },
    adhanCancelTest: stopAudio,
    adhanStatus: jsonEmpty,
    adhanFix: noop,
    testAdhan: function () { playAudio(adhanAsset); },
    cancelAdhan: noop,

    /* الراديو */
    radioPlay: function (id, name, url) { if (url) playAudio(url); },
    radioStop: stopAudio,
    radioState: jsonEmpty,

    /* لا جدولة خلفية ولا إشعارات على الويب */
    setAdhan: noop, setSkip: noop, setLead: noop, setFlip: noop,
    setPrayerContext: noop, readerMode: noop,
    worshipSet: noop,
    worshipStatus: function () {
      return JSON.stringify({ nextAt: 0, notif: false, exact: false, battery: false, channel: false });
    },
    worshipTest: noop, worshipCancelTest: noop, worshipOff: noop,

    /* التنزيلات والتحديثات: خاصة بأندرويد */
    dlStart: noop, dlList: jsonEmpty, dlPath: function () { return ''; }, dlDelete: noop,
    updVersion: function () {
      return JSON.stringify({ code: 0, name: '', canInstall: false, result: '', resultAt: 0 });
    },
    updCheck: noop, updAuto: noop, updDownload: noop, updInstall: noop,
    updCanInstall: function () { return false; }, updOpenSettings: noop, updClear: noop,
    updDownloadState: jsonEmpty,

    version: function () { return '3.28-web'; }
  };
})();
