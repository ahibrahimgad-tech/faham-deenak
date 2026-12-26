/* فاهم دينك — app logic */
(function () {
'use strict';

var B = window.AndroidBridge || null;
/* screens kept in the project but switched off in the shipped build */
var FEATURES = {adhkar:true};
var SCREENS = ['splash','home','more','prayer','qibla','quran','surah','adhkar','chapter','tasbih','about','track','fav','learn','lesson','settings','library','book','ibtihal','listen','city','zakat','hijri','asma','fadl','wird','hifz','arbain','khatma','qada','hadith','search','cal','fast','notif','worship','radio','wudu','salah','update'];
var PRAYERS = [
  {k:'fajr', n:'الفجر'}, {k:'sunrise', n:'الشروق'}, {k:'dhuhr', n:'الظهر'},
  {k:'asr', n:'العصر'}, {k:'maghrib', n:'المغرب'}, {k:'isha', n:'العشاء'}
];
var FIVE = ['fajr','dhuhr','asr','maghrib','isha'];

/* ---------- storage ---------- */
function get(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

var city = get('fd_city', {n:'القاهرة', la:30.0444, lo:31.2357});
var adhanOn = get('fd_adhan', true);
/* قلب الموبايل على وشه يوقف الأذان: المفتاح هنا، والمستمع في AdhanService ولا يعمل إلا وقت الأذان */
var flipMute = get('fd_flip', true);
/* أصوات الأذان: كلها تسجيلات بترخيص مفتوح (ملكية عامة) على archive.org، والاسم
   والمصدر مكتوبين من بيانات العنصر نفسه. المفتاح fd_adhan_voice. */
var ADHAN_VOICES = [
  {id: 'audio/adhan_ramadan.ogg', n: 'الحرم المكي', s: 'أذان رمضان'},
  {id: 'audio/adhan_egypt.ogg', n: 'الشيخ عبد الناصر حرك', s: 'أذان مصري'},
  {id: 'audio/adhan_hindi.ogg', n: 'عبد الرحمن الهندي', s: 'دبي مول'},
  {id: 'audio/adhan_quba.ogg', n: 'عبدالمجيد السريحي', s: 'مؤذن مسجد قباء'}
];
var adhanVoice = get('fd_adhan_voice', ADHAN_VOICES[0].id);
function voiceOf(id) { for (var i = 0; i < ADHAN_VOICES.length; i++) if (ADHAN_VOICES[i].id === id) return ADHAN_VOICES[i]; return ADHAN_VOICES[0]; }
function setAdhanVoice(id) {
  adhanVoice = voiceOf(id).id;
  set('fd_adhan_voice', adhanVoice);
  if (B && B.setAdhanAsset) { try { B.setAdhanAsset(adhanVoice); } catch (e) {} }
  render(current);
  toast('صوت الأذان: ' + voiceOf(adhanVoice).n);
}
function pushAdhanVoice() {
  if (B && B.setAdhanAsset) { try { B.setAdhanAsset(adhanVoice); } catch (e) {} }
}
function pushFlip() {
  if (!B || !B.setFlip) return;
  try { B.setFlip(!!flipMute); } catch (e) {}
}
var leadMin = get('fd_lead', 10);
/* أي صلاة تُنبّه: الافتراضي الخمس كلها. الإيقاف يصل إلى الطبقة الأصلية أيضًا،
   فلا ينبّه المنبّه المحسوب على الجهاز لصلاة أوقفها هو. */
var notifOn = get('fd_notif', {fajr:true, dhuhr:true, asr:true, maghrib:true, isha:true});
/* لكل صلاة ثلاث حالات: أذان كامل، تنبيه صامت من غير صوت، أو إيقاف.
   المخزَّن القديم (fd_notif صحيح/خطأ) بيتحوّل تلقائيًا. */
var notifMode = (function () {
  var m = get('fd_nmode', null), out = {};
  ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k) {
    var v = m && m[k];
    if (v !== 'adhan' && v !== 'silent' && v !== 'off') v = (notifOn[k] === false ? 'off' : 'adhan');
    out[k] = v;
  });
  return out;
})();
function setNotifMode(k, mode) {
  notifMode[k] = mode;
  notifOn[k] = (mode !== 'off');
  set('fd_nmode', notifMode);
  set('fd_notif', notifOn);
}
function notifWord(k) {
  return notifMode[k] === 'off' ? 'إيقاف' : (notifMode[k] === 'silent' ? 'صامت' : 'أذان');
}
function pushSkip() {
  if (!B || !B.setSkip) return;
  var off = [];
  PRAYERS.forEach(function (p) {
    if (p.k === 'sunrise') return;
    if (notifMode[p.k] === 'off') off.push(p.n);
    else if (notifMode[p.k] === 'silent') off.push('@' + p.n);
  });
  try { B.setSkip(off.join(',')); } catch (e) {}
}
var lastRead = get('fd_last', {s:2, a:183});
var SURAH_PAGE = window.SURAH_PAGE || {};
/* the scanned Madinah Mushaf pages are bundled (35 MB of the build) and are the
   reader's default view; «نص» is the drawn text page for anyone who prefers it. */
var PAGES_BUNDLED = true;
var surahMode = get('fd_surahmode', PAGES_BUNDLED ? 'pages' : 'text');
var showTafsir = get('fd_showtafsir', false);   /* لوح التفسير تحت الآيات */
/* v3: the printed pages are bundled, so the reader opens on them. Earlier builds
   pinned everyone to the drawn text page; anyone who has not chosen since gets the
   pages once, and their own later choice is respected from then on. */
if (!get('fd_mode_v3', 0)) {
  set('fd_mode_v3', 1);
  if (PAGES_BUNDLED) { set('fd_surahmode', 'pages'); surahMode = 'pages'; }
}
var pageNo = get('fd_page', 1);
var curSurah = 1;
var curAyah = 1;
var tasbih = get('fd_tasbih', {n:0, target:33, d:0});
var progress = get('fd_prog_' + todayKey(), {});

function todayKey() {
  var d = new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

/* ---------- helpers ---------- */
function el(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}
var toastT;
function toast(msg) {
  var t = el('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = ard(String(msg)); t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 1800);
}
function showFail(where, e) {
  /* errors are logged for diagnosis and never shown on screen */
  try { if (window.console && console.warn) console.warn(where, e); } catch (x) {}
}
var AR_DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
var AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
function dateLine(d) {
  d = d || new Date();
  return AR_DAYS[d.getDay()] + ' ' + ard(d.getDate()) + ' ' + AR_MONTHS[d.getMonth()];
}
function two(n) { return (n < 10 ? '0' : '') + n; }
function hhmm(d) { return ard(two(d.getHours()) + ':' + two(d.getMinutes())); }
function ampm(d) { return d.getHours() < 12 ? 'ص' : 'م'; }
function clock12(d) {
  var h = d.getHours() % 12; if (h === 0) h = 12;
  return ard(h + ':' + two(d.getMinutes())) + ' ' + ampm(d);
}
function arNum(n) { return String(n); }

/* the design he approved writes numbers in Arabic-Indic digits */
var AR_D = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
function ard(v) { return String(v).replace(/[0-9]/g, function (d) { return AR_D[+d]; }); }
/* Arabic counts need their own plural form, not "2 س 14 د" */
function plural(n, one, two_, few, many) {
  if (n === 1) return one;
  if (n === 2) return two_;
  if (n >= 3 && n <= 10) return ard(n) + ' ' + few;
  return ard(n) + ' ' + many;
}
function remainPhrase(ms) {
  if (ms < 0) ms = 0;
  var h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  var out = '';
  if (h > 0) out = plural(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
  if (m > 0 || h === 0) {
    var mp = plural(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
    out = out ? out + ' و' + mp : mp;
  }
  return 'بعد ' + out;
}

/* ---------- prayer times ---------- */
var timesCache = {};

var METHODS = [
  {k:'egyptian', n:'الهيئة المصرية العامة للمساحة', s:'مصر'},
  {k:'muslim_world_league', n:'رابطة العالم الإسلامي', s:'مكة المكرمة'},
  {k:'karachi', n:'جامعة العلوم الإسلامية بكراتشي', s:'باكستان والهند'},
  {k:'umm_al_qura', n:'أم القرى', s:'السعودية'},
  {k:'north_america', n:'الهيئة الإسلامية لأمريكا الشمالية', s:'أمريكا وكندا'},
  {k:'dubai', n:'دائرة الشؤون الإسلامية بدبي', s:'الإمارات'},
  {k:'kuwait', n:'وزارة الأوقاف الكويتية', s:'الكويت'},
  {k:'singapore', n:'مجلس علماء سنغافورة', s:'جنوب شرق آسيا'}
];
var method = get('fd_method', 'egyptian');
/* مذهب العصر: الجمهور (شافعي/مالكي/حنبلي) أو الحنفي. يفرق في العصر وحده. */
var madhhab = get('fd_madhhab', 'shafi');
function madhhabName() { return madhhab === 'hanafi' ? 'الحنفي' : 'الجمهور'; }
function setMadhhab(k) {
  madhhab = (k === 'hanafi') ? 'hanafi' : 'shafi';
  set('fd_madhhab', madhhab); timesCache = {}; pushCtx(); render(current);
}
function cityTz() {
  if (city && city.tz) return city.tz;
  for (var i = 0; i < CITIES.length; i++) if (CITIES[i].n === (city && city.n)) return CITIES[i].tz || '';
  return 'Africa/Cairo';
}
function cityTimeNote() {
  var tz = cityTz();
  if (!tz) return '';
  var dev = '';
  try { dev = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { dev = ''; }
  if (!dev || dev === tz) return '';
  return 'المواقيت بتوقيت ' + city.n;
}
function methodName() { for (var i = 0; i < METHODS.length; i++) if (METHODS[i].k === method) return METHODS[i].n; return METHODS[0].n; }
function setMethod(k) { method = k; set('fd_method', k); timesCache = {}; pushCtx(); render(current); }

/* ---------- تصحيح المواقيت والإقامة ----------
   التصحيح: ± دقائق لكل صلاة (بدون الشروق)، للمطابقة مع مسجد قريب. يُطبَّق في دالة
   واحدة على الجانب الأصلي، فالشاشة والمنبّه والودجت بياخدوا نفس الدقيقة.
   الإقامة: دقائق لكل صلاة، صفر = مقفولة، ومفيش أي تنبيه بيتولد منها. */
var FARD = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
var offs = {}, iqama = {};
FARD.forEach(function (k) {
  offs[k] = clampInt(get('fd_off_' + k, 0), -30, 30);
  /* الافتراضي أول مرة: ١٠ دقايق لكل صلاة والمغرب ٥. القيمة اللي المستخدم ظبطها بنفسه
     (حتى لو صفر) هي اللي تتحسب، والافتراضي ما بيتمسحش ولا بيتكتب مكانها. */
  var iqSaved = get('fd_iq_' + k, null);
  iqama[k] = clampInt(iqSaved === null ? (k === 'maghrib' ? 5 : 10) : iqSaved, 0, 45);
});
function clampInt(v, lo, hi) { v = parseInt(v, 10); if (isNaN(v)) v = 0; return Math.max(lo, Math.min(hi, v)); }
function offsetsStr() { return FARD.map(function (k) { return offs[k]; }).join(','); }
function offsetsAny() { return FARD.some(function (k) { return offs[k] !== 0; }); }
function iqamaAny() { return FARD.some(function (k) { return iqama[k] > 0; }); }
function setOff(k, v) {
  offs[k] = clampInt(v, -30, 30);
  set('fd_off_' + k, offs[k]);
  timesCache = {}; pushCtx(); render('prayer');
}
function setIqama(k, v) {
  iqama[k] = clampInt(v, 0, 45);
  set('fd_iq_' + k, iqama[k]);
  render('prayer');
}
/* الأرقام الموقّعة داخل نص عربي: العلامة لازم تلتصق بالرقم من الشمال، فبنعزلها LTR */
function sgnText(v) { return '\u2066' + (v > 0 ? '+' : '−') + ard(Math.abs(v)) + '\u2069'; }
function offWord(k) {
  var v = offs[k];
  if (!v) return 'مضبوط';
  return nameOf(k) + ' ' + sgnText(v);
}
function corrSummary() { return offsetsAny() ? FARD.filter(function (k) { return offs[k] !== 0; }).map(offWord).join(' · ') : 'مضبوط'; }
function iqSummary() { return iqamaAny() ? FARD.filter(function (k) { return iqama[k] > 0; }).map(function (k) { return nameOf(k) + ' ' + ard(iqama[k]); }).join(' · ') : 'مقفولة'; }

/* the iqama window we are inside right now, or null: between the adhan and the iqama */
function activeIqama() {
  if (!iqamaAny()) return null;
  var now = Date.now();
  var t = timesFor(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate());
  for (var i = 0; i < FARD.length; i++) {
    var k = FARD[i];
    if (!iqama[k] || !t[k] || !t[k].ms) continue;
    var end = t[k].ms + iqama[k] * 60000;
    if (now >= t[k].ms && now < end) return { k: k, left: end - now };
  }
  return null;
}
/* the widget and the adhan alarms read these three values from the native side;
   they are pushed on every change so the widget never keeps a stale copy */
function pushAdhanVoiceOnce() { try { pushAdhanVoice(); } catch (e) {} }

function pushCtx() {
  if (!B || !B.setPrayerContext) return;
  try { B.setPrayerContext(city.la, city.lo, method, cityTz(), madhhab, offsetsStr()); } catch (e) {}
}

function timesFor(y, m, d) {
  var key = y + '-' + m + '-' + d + '-' + method + '-' + madhhab + '-' + offsetsStr();
  if (timesCache[key]) return timesCache[key];
  var out = null;
  if (B && B.prayerTimes) {
    try { out = JSON.parse(B.prayerTimes(city.la, city.lo, y, m, d, method, cityTz(), madhhab, offsetsStr())); } catch (e) { out = null; }
  }
  if (!out) out = stubTimes(y, m, d);
  ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k) {
    if (out[k] && out[k].ms) out[k].t = clock12(new Date(out[k].ms));
    else if (out[k] && out[k].t) out[k].t = ard(out[k].t);
  });
  timesCache[key] = out;
  return out;
}
/* Only used when there is no native bridge (browser preview). Not shipped behaviour. */
function stubTimes(y, m, d) {
  function t(h, mi) { var x = new Date(y, m - 1, d, h, mi, 0, 0); return {t: hhmm(x), ms: x.getTime()}; }
  return {fajr:t(5,13), sunrise:t(6,46), dhuhr:t(11,53), asr:t(14,40), maghrib:t(16,58), isha:t(18,28), qibla:136.14};
}

function nextPrayer() {
  var now = Date.now(), today = new Date();
  var t = timesFor(today.getFullYear(), today.getMonth() + 1, today.getDate());
  for (var i = 0; i < FIVE.length; i++) {
    var p = t[FIVE[i]];
    if (p && p.ms > now) return {key: FIVE[i], name: nameOf(FIVE[i]), t: p, ms: p.ms - now, today: true};
  }
  var tm = new Date(now + 86400000);
  var t2 = timesFor(tm.getFullYear(), tm.getMonth() + 1, tm.getDate());
  var p2 = t2.fajr;
  return {key: 'fajr', name: 'الفجر', t: p2, ms: p2.ms - now, today: false};
}
function nameOf(k) { for (var i = 0; i < PRAYERS.length; i++) if (PRAYERS[i].k === k) return PRAYERS[i].n; return k; }
function remainText(ms) {
  if (ms < 0) ms = 0;
  var h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  if (h > 0) return ard(h + ':' + two(m));
  return ard(m + ':' + two(s));
}
function remainWords(ms) {
  if (ms < 0) ms = 0;
  var h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  if (h > 0) return h + ' س ' + m + ' د';
  return m + ' دقيقة';
}

/* ---------- Qur'an text accessor ----------
   The shipped data joins the basmala onto ayah 1 of each surah (except 1 and 9),
   and QURAN.bas[n] holds its length. Every Qur'an quotation in the app must come
   through ayahText() so no screen can show the basmala as part of an ayah. */
function ayahText(s, a) {
  var row = (window.QURAN && QURAN.text[s - 1]) || [];
  var t = row[a - 1] || '';
  var bas = (QURAN.bas && QURAN.bas[s - 1]) || 0;
  if (a === 1 && bas > 0) t = t.slice(bas).replace(/^\s+/, '');
  return t;
}
function verseBlock(refs) {
  return refs.map(function (r) { return ayahText(r[0], r[1]); }).join(' ');
}
function refLabel(refs) {
  if (!refs || !refs.length) return '';
  var s = refs[0][0], a = refs[0][1], b = refs[refs.length - 1][1];
  var nm = QURAN.surahs[s - 1].name;
  if (refs.length === 1) return 'سورة ' + nm + ' · الآية ' + a;
  return 'سورة ' + nm + ' · الآيتان ' + '\u200E' + a + '-' + b + '\u200E';
}

/* ---------- verse of the day ---------- */
var VERSE_REFS = [[2,183],[53,39],[16,128],[62,9],[103,1],[2,286],[94,5],[65,3],[13,28],[3,139],[39,53],[40,60],[2,152],[14,7]];
function verseOfDay() {
  var d = new Date();
  var start = new Date(d.getFullYear(), 0, 0);
  var doy = Math.floor((d - start) / 86400000);
  var ref = VERSE_REFS[doy % VERSE_REFS.length];
  var s = ref[0], a = ref[1];
  var txt = ayahText(s, a);
  return {s: s, a: a, text: txt, name: QURAN.surahs[s - 1].name};
}

/* ---------- navigation ---------- */
var current = 'splash';
function go(name) {
  if (SCREENS.indexOf(name) < 0) name = 'home';
  if (el('reader') && el('reader').classList.contains('on')) {
    el('reader').classList.remove('on');
    document.body.classList.remove('rd-open');
    if (B && B.readerMode) { try { B.readerMode(false); } catch (e) {} }
  }
  /* entering المواقيت afresh shows the next prayer again, not the row last tapped */
  if (name === 'prayer' && current !== 'prayer') selKey = null;
  if (FEATURES[name] === false) { toast('هذا القسم قيد الإصلاح'); return; }
  current = name;
  SCREENS.forEach(function (s) {
    var e = el('scr-' + s);
    if (e) e.classList.toggle('on', s === name);
  });
  var tabOf = {khatma:'quran', qada:'prayer', hadith:'more', home:'home', prayer:'prayer', qibla:'prayer', track:'prayer', quran:'quran', surah:'quran', listen:'quran', fav:'quran', tasbih:'tasbih', adhkar:'more', chapter:'more', about:'more', learn:'more', lesson:'more', settings:'more', library:'more', book:'more', ibtihal:'more', city:'more', zakat:'more', hijri:'more', asma:'more', fadl:'more', wird:'more', hifz:'more', arbain:'more', search:'more', cal:'more', fast:'more', notif:'more', worship:'more', radio:'more', wudu:'more', salah:'more', update:'more', more:'more'};
  var active = tabOf[name] || 'home';
  Array.prototype.forEach.call(document.querySelectorAll('#tabbar .it'), function (b) {
    b.classList.toggle('on', b.getAttribute('data-go') === active);
  });
  el('tabbar').style.display = (name === 'splash') ? 'none' : 'flex';
  if (name === 'qibla') startCompass(); else stopCompass();
  if (name !== 'ibtihal') { try { ibStop(); } catch (e) {} }
  render(name);
  var body = el('scr-' + name) && el('scr-' + name).querySelector('.body');
  if (body) body.scrollTop = 0;
}

/* every number the interface shows is Arabic-Indic, one place, no exceptions */
function arabize(root) {
  if (!root) return;
  var skip = {INPUT: 1, TEXTAREA: 1, SCRIPT: 1, STYLE: 1};
  var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
  var nodes = [], n;
  while ((n = walk.nextNode())) nodes.push(n);
  nodes.forEach(function (t) {
    if (t.parentNode && (skip[t.parentNode.nodeName] ||
        (t.parentNode.hasAttribute && t.parentNode.hasAttribute('data-noar')))) return;
    if (!/[0-9]/.test(t.nodeValue)) return;
    t.nodeValue = ard(t.nodeValue);
  });
}

function render(name) {
  /* الخروج من شاشة المواقيت بيوقف أي معاينة شغالة */
  if (name !== 'prayer') { try { stopPreview(); } catch (e) {} }
  try { renderScreen(name); arabize(el('scr-' + name)); } catch (e) { showFail('شاشة ' + name, e); }
}
function renderScreen(name) {
  if (name === 'home') renderHome();
  else if (name === 'more') renderMore();
  else if (name === 'prayer') renderPrayer();
  else if (name === 'qibla') renderQibla();
  else if (name === 'quran') renderQuran();
  else if (name === 'adhkar') renderAdhkar();
  else if (name === 'tasbih') renderTasbih();
  else if (name === 'about') renderAbout();
  else if (name === 'update') renderUpdate();
  else if (name === 'track') renderTrack();
  else if (name === 'fav') renderFav();
  else if (name === 'learn') renderLearn();
  else if (name === 'settings') renderSettings();
  else if (name === 'library') renderLibrary();
  else if (name === 'book') renderBook();
  else if (name === 'ibtihal') renderIbtihal();
  else if (name === 'search') renderSearch();
  else if (name === 'cal') renderCal();
  else if (name === 'fast') renderFast();
  else if (name === 'notif') renderNotif();
  else if (name === 'worship') renderWorship();
  else if (name === 'radio') renderRadio();
  else if (name === 'wudu') renderSteps('wudu');
  else if (name === 'salah') renderSteps('salah');
  else if (name === 'listen') renderListen();
  else if (name === 'city') renderCityScreen();
  else if (name === 'zakat') renderZakat();
  else if (name === 'hijri') renderHijri();
  else if (name === 'asma') renderAsma();
  else if (name === 'fadl') renderFadl();
  else if (name === 'wird') renderWird();
  else if (name === 'hifz') renderHifz();
  else if (name === 'khatma') renderKhatma();
  else if (name === 'qada') renderQada();
  else if (name === 'hadith') renderHadithDay();
  else if (name === 'arbain') renderArbain();
}


/* ---------- sub-screen header: parent name, back pill, computed label ---------- */
var PARENTS = {
  arbain:  {p:'المزيد',    t:'الأربعون النووية',   s:'اثنان وأربعون حديثًا بمتنها وتخريجها',       to:'more'},
  khatma:  {p:'القرآن',    t:'الختمة',             s:'خطة قراءة على ٦٠٤ صفحة',                    to:'quran'},
  qada:    {p:'الصلاة',    t:'قضاء الفوائت',       s:'ما فاتك وما قضيته',                          to:'prayer'},
  hadith:  {p:'المزيد',    t:'حديث اليوم',         s:'حديث من الأربعين بمتنه وتخريجه',            to:'more'},
  hifz:    {p:'المزيد',    t:'حفظ القرآن',         s:'ما حفظته وما بقي',                          to:'more'},
  wird:    {p:'المزيد',    t:'الورد',              s:'جلسة قراءة مؤقتة كل يوم',                    to:'more'},
  fadl:    {p:'المزيد',    t:'الأيام الفاضلة',     s:'ما بقي من الأيام والمناسبات',                to:'more'},
  asma:    {p:'المزيد',    t:'أسماء الله الحسنى',  s:'التسعة والتسعون كما في رواية الترمذي',      to:'more'},
  city:    {p:'المزيد',    t:'المدينة',           s:'مواقيت الصلاة تُحسب على إحداثيات مدينتك',   to:'more'},
  zakat:   {p:'المزيد',    t:'حاسبة الزكاة',       s:'النصاب ثم ٢٫٥٪ على ما حال عليه الحول',      to:'more'},
  hijri:   {p:'المزيد',    t:'التقويم الهجري',     s:'اليوم بالهجري وما حوله من الشهر',           to:'more'},
  listen:  {p:'القرآن',    t:'الاستماع',          s:'التلاوة تُنزَّل مرة ثم تُقرأ بدون إنترنت', to:'quran'},
  adhkar:  {p:'المزيد',    t:'الأذكار والأدعية',   s:'حصتك اليومية من الذكر',                    to:'more'},
  track:   {p:'المواقيت',  t:'تتبع الصلوات',       s:'',                                          to:'prayer'},
  fav:     {p:'القرآن',    t:'المفضلة',           s:'آيات حفظتها من المصحف',                    to:'quran'},
  learn:   {p:'المزيد',    t:'تعلّم',             s:'أساسيات بلغة سهلة، ومعها المصادر',         to:'more'},
  ibtihal: {p:'المزيد',    t:'الابتهالات',        s:'تسجيلات الابتهالات',                       to:'more'},
  search:  {p:'المزيد',    t:'البحث',             s:'بحث واحد في كل الأقسام',                    to:'more'},
  cal:     {p:'المزيد',    t:'التقويم الميلادي',  s:'شبكة الشهر الميلادي بالهجري والمواقيت',      to:'more'},
  fast:    {p:'المزيد',    t:'الصيام',            s:'سجل الصيام وأيام القضاء',                   to:'more'},
  notif:   {p:'المزيد',    t:'تنبيهات الصلاة',    s:'أي صلاة تُنبّه، وقبلها بكم',                 to:'more'},
  worship: {p:'المزيد',    t:'تنبيهات العبادات',  s:'أذكار الصباح والمساء والنوم، وتذكير بالورد', to:'more'},
  radio:   {p:'المزيد',    t:'إذاعة القرآن',      s:'بثّ حي يحتاج إنترنت، ويشتغل في الخلفية',      to:'more'},
  wudu:    {p:'المزيد',    t:'خطوات الوضوء',      s:'الخطوات المشتركة مع دليلها من القرآن',       to:'more'},
  salah:   {p:'المزيد',    t:'خطوات الصلاة',      s:'الخطوات المشتركة مع دليلها من القرآن',       to:'more'},
  library: {p:'المزيد',    t:'المكتبة',           s:'نصوص محفوظة على جهازك، تعمل بدون إنترنت',  to:'more'},
  settings:{p:'المزيد',    t:'الإعدادات',         s:'المواقيت تُحسب على جهازك من موقعك وتاريخ اليوم', to:'more'},
  update:  {p:'المزيد',    t:'تحديث التطبيق',     s:'الفحص والتنزيل والتحقق من التوقيع',          to:'more'}
};
function backLabel(p) { return 'رجوع لل' + (p.slice(0, 2) === 'ال' ? p.slice(2) : p); }
function bheadHTML(key, subOverride) {
  var d = PARENTS[key]; if (!d) return '';
  var s = (subOverride === undefined) ? d.s : subOverride;
  return '<div class="bhead">' +
    '<button class="bk" data-go="' + d.to + '">' +
      '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>' +
      esc(backLabel(d.p)) + '</button>' +
    '<div class="tw"><div class="pk">' + esc(d.p) + '</div>' +
      '<div class="tt">' + esc(d.t) + '</div>' +
      (s ? '<div class="st">' + esc(s) + '</div>' : '') +
    '</div></div>';
}

/* ---------- home ---------- */
function renderHome() {
  var np = nextPrayer();
  var d0 = new Date();
  var t = timesFor(d0.getFullYear(), d0.getMonth() + 1, d0.getDate());
  var v = verseOfDay();

  /* the ring: how much of the interval between the two prayers has gone */
  var now = Date.now(), prev = null;
  PRAYERS.forEach(function (p) {
    var x = t[p.k];
    if (x && x.ms && x.ms <= now && (!prev || x.ms > prev.ms)) prev = x;
  });
  var dur = (prev && np.t && np.t.ms) ? (np.t.ms - prev.ms) : 3 * 3600 * 1000;
  var pct = Math.max(0.02, Math.min(1, 1 - np.ms / (dur || 1)));
  var arc = (pct * 219.9).toFixed(1);

  var ring = '<svg class="ring" width="76" height="76" viewBox="0 0 76 76">' +
    '<circle cx="38" cy="38" r="35" fill="none" stroke="rgba(232,217,163,.28)" stroke-width="2"/>' +
    '<circle cx="38" cy="38" r="35" fill="none" stroke="#C9A227" stroke-width="3" stroke-linecap="round" ' +
      'stroke-dasharray="' + arc + ' 220" transform="rotate(-90 38 38)"/></svg>';

  var quick = [
    ['quran', 'القرآن الكريم', 'اقرأ وتدبّر', '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M8 3v15"/>'],
    ['adhkar', 'الأذكار', 'حصتك اليومية', '<circle cx="12" cy="5" r="1.6"/><circle cx="17" cy="8" r="1.6"/><circle cx="18" cy="14" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="6.5" cy="14" r="1.6"/><circle cx="7" cy="8" r="1.6"/>'],
    ['prayer', 'مواقيت الصلاة', 'حسب موقعك', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.8"/>'],
    ['library', 'المكتبة', 'أحاديث وكتب', '<path d="M12 6.5C10.5 5 8.5 4.5 5 4.5v13c3.5 0 5.5.5 7 2 1.5-1.5 3.5-2 7-2v-13c-3.5 0-5.5.5-7 2z"/><path d="M12 6.5v13"/>']
  ].map(function (q) {
    return '<button class="qtile" data-go="' + q[0] + '">' +
      '<div class="ic"><svg viewBox="0 0 24 24">' + q[3] + '</svg></div>' +
      '<div class="t">' + q[1] + '</div><div class="s">' + q[2] + '</div></button>';
  }).join('');

  var strip = PRAYERS.map(function (p) {
    var on = (p.k === np.key && np.today);
    return '<div' + (on ? ' class="now"' : '') + '>' + p.n + '<b>' + (t[p.k] ? t[p.k].t : '—') + '</b></div>';
  }).join('');

  el('home-body').innerHTML =
    '<div class="hshell">' +
      '<div class="hrow">' +
        '<div class="hpill"><svg viewBox="0 0 24 24"><path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>' + esc(city.n) + '</div>' +
        '<button class="hicon" data-go="settings"><svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></button>' +
      '</div>' +
      '<div class="hbrand"><img src="img/logo.png" alt=""><div class="wm">فاهم دينك</div><div class="tg">تطبيق إسلامي</div></div>' +
    '</div>' +
    '<div class="hpad">' +
      '<div class="hgreet">السلام عليكم<br>ورحمة الله وبركاته</div>' +
      '<div class="hsub">أهلاً بك في فاهم دينك، ابدأ يومك بابتسامة والباقي سهل</div>' +
      '<div class="hdate">' + dateLine() + '</div>' +

      '<div class="np2">' +
        '<div class="lbl">الصلاة القادمة</div>' +
        '<div class="nm" id="np-name">صلاة ' + np.name + (np.today ? '' : ' · غدًا') + '</div>' +
        '<div class="at" id="np-at">اليوم ' + clock12(new Date(np.t.ms)) + '</div>' +
        '<div class="cd"><div class="v">' + ring + '<div class="in"><span id="cdw">' + hhmmLeft(np.ms) + '</span></div></div>' +
          '<div class="c">متبقي على الأذان</div></div>' +
        '<div class="tstrip">' + strip + '</div>' +
        '<button class="cta" data-go="prayer">عرض جميع المواقيت</button>' +
      '</div>' +

      '<div class="quick">' + quick + '</div>' +

      '<button class="streak" data-go="track">' +
        '<div><div class="t">سلسلة الصلوات</div><div class="s">سجّل صلواتك وابدأ السلسلة</div></div>' +
        '<div class="dots"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '</button>' +

      '<button class="hrow2" data-go="more"><div><div class="t">كل الأقسام</div>' +
        '<div class="s">كل الأقسام في مكان واحد</div></div><div class="ch">›</div></button>' +

      '<div class="vcard"><div class="hd"><b>آية اليوم</b>' +
        '<button class="chip" id="share-verse" style="color:var(--goldd);border-color:rgba(201,162,39,.55)">مشاركة</button></div>' +
        '<div class="txt">﴿' + esc(v.text) + '﴾</div>' +
        '<div class="src">سورة ' + esc(v.name) + ' — الآية <span class="dgt">' + ard(v.a) + '</span></div>' +
      '</div>' +
    '</div>';

  var sv = el('share-verse');
  if (sv) sv.onclick = function () {
    shareCard(v.text, v.name, v.a);
  };
}



/* the clock behind the home and prayer countdowns */
function hhmmLeft(ms) {
  var m = Math.max(0, Math.floor(ms / 60000));
  return ard(two(Math.floor(m / 60)) + ':' + two(m % 60));
}
/* how long until prayer k today, in ms; negative once it has passed */
function prayerLeftMs(k) {
  var d = new Date();
  var t = timesFor(d.getFullYear(), d.getMonth() + 1, d.getDate());
  if (!t || !t[k] || !t[k].ms) return null;
  return t[k].ms - Date.now();
}

function tick() {
  if (current !== 'home' && current !== 'prayer') return;
  var np = nextPrayer();
  var cd = el('cd'); if (cd) cd.textContent = remainText(np.ms);
  var iq = el('iq-left');
  if (iq) {
    var a = activeIqama();
    if (a) iq.textContent = remainText(a.left);
    else renderPrayer();
  }
  var cw = el('cdw'); if (cw) cw.textContent = hhmmLeft(np.ms);
  var at = el('np-at'); if (at) at.textContent = clock12(new Date(np.t.ms));
  /* المواقيت has its own hero: keep it counting, and move it on when the prayer
     changes while the screen is open instead of latching on the old one */
  if (current === 'prayer') {
    var h = el('np-hero');
    if (h) {
      var k = h.getAttribute('data-k');
      var sel = h.getAttribute('data-sel') === '1';
      if (!sel && k !== np.key) { renderPrayer(); return; }
      /* the next prayer may be tomorrow's fajr; np.ms already accounts for that */
      var left = sel ? prayerLeftMs(k) : np.ms;
      if (left != null) {
        if ((h.getAttribute('data-past') === '1') !== (left < 0)) { renderPrayer(); return; }
        if (cd) cd.textContent = remainText(Math.abs(left));
      }
    }
    return;
  }
  /* the prayer has changed while the screen was open: rebuild once, quietly */
  if (at && el('np-name') && el('np-name').textContent !== np.name) renderHome();
}

/* ---------- المزيد: the whole map, ١ to ٥٢ in ركن's order ---------- */
var MORE_MAP = [
  ['القرآن', [
    ['القرآن', '١١٤ سورة · بحث وتقدّم الختمة', 'quran'],
    ['الورد', 'وردك اليومي بجلسات مؤقتة', 'wird'],
    ['الختمة', 'خطة قراءة · النسبة والأيام الباقية', 'khatma'],
    ['التفسير', 'خمسة تفاسير · سورة وآية', ''],
    ['الاستماع', 'قرّاء · تكرار · مؤقت نوم', 'listen'],
    ['إذاعة القرآن', 'بثّ حي يحتاج إنترنت', 'radio'],
    ['التجويد', 'ستة أبواب بأحكام مبسطة', ''],
    ['حفظ القرآن', 'ورد الحفظ والسلسلة', 'hifz'],
    ['الفهرس الموضوعي', 'مواضيع تجمع مواضع الآيات', ''],
    ['المصحف المعلم', 'آية بآية مع وقفة الرد', '']
  ]],
  ['الصلاة والذكر', [
    ['المواقيت', 'مواقيت اليوم والعد التنازلي', 'prayer'],
    ['الأذان', 'صوت الأذان والتنبيه قبله', 'settings'],
    ['تنبيهات الصلاة', 'تنبيه لكل صلاة', 'notif'],
    ['تنبيهات العبادات', 'أذكار الصباح والمساء والنوم', 'worship'],
    ['القبلة', 'البوصلة ومسافة الكعبة', 'qibla'],
    ['قضاء الفوائت', 'سجل الصلوات الفائتة', 'qada'],
    ['الأذكار', 'صباح ومساء · عدّاد', 'adhkar'],
    ['أدعية المواقف', 'دعاء لكل موقف من الحصن', ''],
    ['المسبحة', 'عدّاد التسبيح والأهداف', 'tasbih']
  ]],
  ['العلم والسيرة', [
    ['السيرة', 'خط زمني للسيرة', ''],
    ['الغزوات', 'الغزوات بترتيبها', ''],
    ['قصص الأنبياء', 'قصص الأنبياء', ''],
    ['أسماء الله الحسنى', 'التسعة والتسعون اسمًا', 'asma'],
    ['رياض الصالحين', 'أبواب وأحاديث', 'library'],
    ['الأربعون النووية', '٤٢ حديثًا بمتنها وتخريجها', 'arbain'],
    ['حديث اليوم', 'حديث كل يوم بمصدره', 'hadith'],
    ['أحكام الفقه', 'مسائل مصنفة بالفصل', ''],
    ['الصيام', 'متابعة الصيام والقضاء', 'fast']
  ]],
  ['حياتي', [
    ['المهام', 'مهام بتنبيهات', ''],
    ['خطة اليوم', 'توزيع اليوم بين الصلوات', ''],
    ['العادات', 'عادات وسلاسل', ''],
    ['أهدافي', 'أهداف لسنوات قادمة', ''],
    ['التقويم الهجري', 'تقويم أم القرى', 'hijri'],
    ['التقويم الميلادي', 'شبكة الشهر الميلادي', 'cal'],
    ['الأيام الفاضلة', 'عدّ للأيام والمناسبات', 'fadl']
  ]],
  ['فلوسي', [
    ['المصاريف', 'مصاريف بالشهر والفئة', ''],
    ['المشتريات', 'قائمة مشتريات', ''],
    ['الإحصائيات', 'سلاسل وشارات وتقرير', 'track'],
    ['حاسبة الزكاة', 'النصاب و٢٫٥٪', 'zakat']
  ]],
  ['المحتوى والأطفال', [
    ['حكايات الأطفال', 'حكايات قبل النوم', ''],
    ['خطوات الوضوء', 'الخطوات المشتركة بالدليل', 'wudu'],
    ['خطوات الصلاة', 'الخطوات المشتركة بالدليل', 'salah'],
    ['صور من حياة الصحابة', 'سير الصحابة', ''],
    ['مذكرة تدبّر', 'خواطرك على الآيات', 'fav'],
    ['تحدي', 'مسابقات من نصوص التطبيق', ''],
    ['المراجعة', 'بطاقات سؤال وجواب', ''],
    ['تطوير ذات', 'أدوات صغيرة للحياة', '']
  ]],
  ['النظام', [
    ['البحث', 'بحث واحد في كل الأقسام', 'search'],
    ['التنزيلات', 'التلاوات المنزّلة', 'listen'],
    ['المدينة', 'اختيار المدينة أو GPS', 'city'],
    ['جديد في التطبيق', 'ما الجديد في كل إصدار', ''],
    ['التنبيهات والنسخ', 'التنبيهات والنسخ الاحتياطي', ''],
    ['الإعدادات', 'المدينة والشكل والخط', 'settings'],
    ['عن التطبيق', 'النسخة والمصادر والخصوصية', 'about']
  ]]
];
function renderMore() {
  var n = 0;
  var html = MORE_MAP.map(function (g) {
    return '<div class="mgrp"><h3>' + g[0] + '</h3>' + g[1].map(function (r) {
      if (!r[2]) return '';
      n++;
      var attr = 'data-go="' + r[2] + '"';
      return '<button class="mrow" ' + attr + '>' +
        '<div class="num">' + ard(n) + '</div>' +
        '<div><div class="t">' + r[0] + '</div><div class="s">' + r[1] + '</div></div>' +
        '<div class="ch">›</div></button>';
    }).join('') + '</div>';
  }).join('');

  html += '<div class="mgrp mine"><h3>خاص بيك</h3>' +
    [['الابتهالات', 'باب داخل الذكر · ابتهال مسموع', 'ibtihal'],
     ['سجل الصلوات', 'سلسلة وأيام', 'track']].map(function (r) {
      if (!r[2]) return '';
      return '<button class="mrow" data-go="' + r[2] + '">' +
        '<div class="num"><svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M12 4l2.4 5 5.6.6-4.2 3.7 1.2 5.5L12 16l-5 2.8 1.2-5.5L4 9.6 9.6 9z"/></svg></div>' +
        '<div><div class="t">' + r[0] + '</div><div class="s">' + r[1] + '</div></div>' +
        '<div class="ch">›</div></button>';
    }).join('') + '</div>';

  el('more-body').innerHTML =
    '<div class="mhead"><h1>المزيد</h1>' +
    '<div class="msub">كل الأقسام مجموعة تحت عناوينها، بترتيبها</div>' +
    '<div class="mdate">' + dateLine() + ' · ' + esc(city.n) + '</div></div>' + html;
}

/* ---------- prayer ---------- */
var selKey = null;
var corrOpen = false, iqOpen = false;

var voiceOpen = false;

/* قائمة الأصوات: الاسم والمسجد تحت كل صوت، والاختيار بيتحفظ ويسري على الأذان والتجربة */
/* معاينة صوت واحد بس في نفس الوقت: أي معاينة جديدة بتوقف اللي قبلها،
   والخروج من الشاشة أو قفل المنتقي بيوقف الصوت. */
var previewing = '';
function togglePreview(id) {
  if (previewing === id) { stopPreview(); renderPrayer(); return; }
  if (B && B.previewAdhan) { try { B.previewAdhan(id); } catch (e) { toast('المعاينة غير متاحة'); return; } }
  previewing = id;
  renderPrayer();
  toast('معاينة: ' + voiceOf(id).n);
}
function stopPreview() {
  if (!previewing) return;
  previewing = '';
  if (B && B.stopAdhanPreview) { try { B.stopAdhanPreview(); } catch (e) {} }
}

function voicePanel() {
  return '<div class="tiny muted" style="line-height:1.85;padding:2px 2px 6px">كل الأصوات تسجيلات من archive.org، ولكل واحد ترخيصه ولينك صفحته في صفحة المصادر. الاسم اللي تحت الصوت مأخوذ من بيانات العنصر نفسه.</div>' +
    ADHAN_VOICES.map(function (v) {
      var on = v.id === adhanVoice;
      var playing = previewing === v.id;
      return '<div class="row" style="padding:8px 2px">' +
        '<button data-voice="' + v.id + '" style="flex:1;background:none;border:0;font-family:inherit;padding:0;text-align:right">' +
        '<span class="small" style="color:var(--ink)">' + esc(v.n) + '</span>' +
        '<span class="tiny muted" style="display:block;margin-top:2px">' + esc(v.s) + '</span></button>' +
        '<button class="chip" data-prev="' + v.id + '" style="min-width:40px;color:var(--goldd)">' + (playing ? '■' : '▶') + '</button>' +
        '<span class="tiny" style="width:16px;text-align:center;color:' + (on ? 'var(--okd)' : 'transparent') + '">✓</span></div>';
    }).join('');
}

function corrPanel() {
  return '<div class="tiny muted" style="line-height:1.85;padding:2px 2px 6px">تصحيح محلي بالمطابقة مع مسجدك. الصفر يعني حساب الطريقة كما هو.</div>' +
    FARD.map(function (k) {
      return '<div class="row" style="padding:6px 0">' +
        '<span class="small">' + nameOf(k) + '</span>' +
        '<span style="display:flex;align-items:center;gap:10px">' +
          '<button class="chip" data-off="' + k + '" data-d="-1" style="min-width:38px">−</button>' +
          '<b class="dgtm" style="min-width:34px;text-align:center">' + (offs[k] ? sgnText(offs[k]) : ard(0)) + '</b>' +
          '<button class="chip" data-off="' + k + '" data-d="1" style="min-width:38px">+</button>' +
        '</span></div>';
    }).join('') +
    (offsetsAny() ? '<button class="chip" id="corr-reset" style="margin-top:6px;color:var(--goldd)">رجّع كل التصحيح للصفر</button>' : '');
}

function iqPanel() {
  return '<div class="tiny muted" style="line-height:1.85;padding:2px 2px 6px">دقائق بين الأذان والإقامة، تظهر كعدّاد على شاشتك. مقفولة = مفيش عدّاد ومفيش تنبيه.</div>' +
    FARD.map(function (k) {
      return '<div class="row" style="padding:6px 0">' +
        '<span class="small">' + nameOf(k) + '</span>' +
        '<span style="display:flex;align-items:center;gap:10px">' +
          '<button class="chip" data-iq="' + k + '" data-d="-1" style="min-width:38px">−</button>' +
          '<b class="dgtm" style="min-width:44px;text-align:center">' + (iqama[k] > 0 ? ard(iqama[k]) : '—') + '</b>' +
          '<button class="chip" data-iq="' + k + '" data-d="1" style="min-width:38px">+</button>' +
        '</span></div>';
    }).join('');
}

function iqamaBanner() {
  var a = activeIqama();
  if (!a) return '';
  return '<div class="card" style="text-align:center">' +
    '<div class="small" style="color:var(--goldd)">إقامة صلاة ' + nameOf(a.k) + ' بعد</div>' +
    '<div class="post-h goldd dgtm" id="iq-left" style="font-size:26px;margin-top:4px">' + remainText(a.left) + '</div>' +
    '</div>';
}

function renderPrayer() {
  var np = nextPrayer();
  var t = timesFor(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate());
  var heroKey = selKey || np.key;
  /* unselected: the hero is the next prayer, which after العشاء is tomorrow's الفجر */
  var heroT = selKey ? (t[selKey] || null) : np.t;
  var left = selKey ? (heroT ? heroT.ms - Date.now() : 0) : np.ms;
  var rows = PRAYERS.map(function (p) {
    var on = (p.k === heroKey);
    var icon = (p.k === 'maghrib' || p.k === 'isha') ?
      '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/></svg>' :
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/></svg>';
    return '<button class="prow' + (on ? ' on' : '') + (p.k === selKey ? ' sel' : '') + '" data-prayer="' + p.k + '">' +
           '<div class="n">' + icon + p.n + '</div>' +
           '<div class="t">' + (t[p.k] ? t[p.k].t : '—') + '</div></button>';
  }).join('');

  el('prayer-body').innerHTML =
    '<div><h1>مواقيت الصلاة</h1>' +
    '<div class="row small muted" style="margin-top:2px"><span>' + esc(city.n) + '</span><span>' + dateLine() + '</span></div></div>' +

    '<div class="card hero" id="np-hero" data-k="' + heroKey + '" data-sel="' + (selKey ? 1 : 0) + '" data-past="' + (left < 0 ? 1 : 0) + '">' +
      '<div class="next"><div><div class="kicker" style="color:rgba(247,236,208,.66)">' + (selKey ? 'موعد الصلاة' : 'الصلاة القادمة') + '</div>' +
      '<div style="font-family:Kufi;font-size:22px;color:var(--goldl)">' + nameOf(heroKey) + (selKey ? '' : (np.today ? '' : ' غدًا')) + ' · ' + (heroT ? clock12(new Date(heroT.ms)) : '—') + '</div></div>' +
      '<div class="stat"><div class="l">' + (left < 0 ? 'مضى' : 'متبقي') + '</div><div class="v" id="cd">' + remainText(Math.abs(left)) + '</div></div></div>' +
    '</div>' +

    '<div class="card" style="padding:4px 10px">' + rows + '</div>' +
    (activeIqama() ? iqamaBanner() : '') +
    '<div class="center tiny muted" style="padding:0 8px 6px">' +
      (selKey ? 'عرض موعد ' + nameOf(selKey) + ' · اضغط الصلاة مرة أخرى للرجوع' : 'اضغط أي صلاة لعرض موعدها') +
    '</div>' +

    '<div class="card">' +
      '<div class="row"><span>تنبيه الأذان</span><span class="sw' + (adhanOn ? ' on' : '') + '" id="sw-adhan"><i></i></span></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>صوت الأذان</span><button class="chip" id="voice-btn" style="color:var(--goldd)">' + esc(voiceOf(adhanVoice).n) + '</button></div>' +
      (voiceOpen ? voicePanel() : '') +
      '<div class="rule2"></div>' +
      '<div class="row"><span>تنبيه قبل الصلاة</span><button class="chip" id="lead-btn" style="color:var(--goldd)">' + ard(leadMin) + ' دقائق</button></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>تصحيح المواقيت</span><button class="chip" id="corr-btn" style="color:var(--goldd)">' + esc(corrSummary()) + '</button></div>' +
      (corrOpen ? corrPanel() : '') +
      '<div class="rule2"></div>' +
      '<div class="row"><span>الإقامة بعد الأذان</span><button class="chip" id="iq-btn" style="color:var(--goldd)">' + esc(iqSummary()) + '</button></div>' +
      (iqOpen ? iqPanel() : '') +
    '</div>' +
    '<button class="center tiny muted" data-go="settings" style="background:none;border:0;width:100%;font-family:inherit;padding:6px">طريقة الحساب: ' + esc(methodName()) + ' · تغيير</button>' +
    (cityTimeNote() ? '<div class="center tiny muted" style="padding-bottom:4px">' + esc(cityTimeNote()) + '</div>' : '');

  var lb = el('lead-btn');
  if (lb) lb.onclick = function () {
    var opts = [5, 10, 15, 20];
    leadMin = opts[(opts.indexOf(leadMin) + 1) % opts.length];
    set('fd_lead', leadMin);
    if (B && B.setLead) { try { B.setLead(leadMin); } catch (e) {} }
    if (adhanOn) scheduleAdhan();
    render('prayer');
    toast('تنبيه قبل الصلاة: ' + ard(leadMin) + ' دقائق');
  };
  var vb = el('voice-btn');
  if (vb) vb.onclick = function () {
    voiceOpen = !voiceOpen;
    if (!voiceOpen) stopPreview();
    corrOpen = false; iqOpen = false; renderPrayer();
  };
  Array.prototype.forEach.call(el('prayer-body').querySelectorAll('[data-voice]'), function (b) {
    b.onclick = function () { setAdhanVoice(b.getAttribute('data-voice')); };
  });
  Array.prototype.forEach.call(el('prayer-body').querySelectorAll('[data-prev]'), function (b) {
    b.onclick = function (ev) { if (ev) ev.stopPropagation(); togglePreview(b.getAttribute('data-prev')); };
  });
  var cb = el('corr-btn');
  if (cb) cb.onclick = function () { corrOpen = !corrOpen; iqOpen = false; renderPrayer(); };
  var ib = el('iq-btn');
  if (ib) ib.onclick = function () { iqOpen = !iqOpen; corrOpen = false; renderPrayer(); };
  Array.prototype.forEach.call(el('prayer-body').querySelectorAll('[data-off]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-off'), d = parseInt(b.getAttribute('data-d'), 10);
      setOff(k, offs[k] + d);
    };
  });
  Array.prototype.forEach.call(el('prayer-body').querySelectorAll('[data-iq]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-iq'), d = parseInt(b.getAttribute('data-d'), 10);
      var steps = [0, 5, 10, 15, 20, 25, 30];
      var i = steps.indexOf(iqama[k]);
      if (i < 0) i = 0;
      var next = Math.max(0, Math.min(steps.length - 1, i + d));
      setIqama(k, steps[next]);
    };
  });
  var cr = el('corr-reset');
  if (cr) cr.onclick = function () {
    FARD.forEach(function (k) { offs[k] = 0; set('fd_off_' + k, 0); });
    timesCache = {}; pushCtx(); render('prayer');
    toast('التصحيح رجع للصفر');
  };
  Array.prototype.forEach.call(el('prayer-body').querySelectorAll('[data-prayer]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-prayer');
      selKey = (selKey === k) ? null : k;
      renderPrayer();
    };
  });
  var sw = el('sw-adhan');
  if (sw) sw.onclick = function () {
    adhanOn = !adhanOn; set('fd_adhan', adhanOn);
    sw.classList.toggle('on', adhanOn);
    if (adhanOn) scheduleAdhan(); else cancelAdhan();
    toast(adhanOn ? 'تم تشغيل تنبيه الأذان' : 'تم إيقاف تنبيه الأذان');
  };
}

function scheduleAdhan() {
  if (!B || !B.setAdhan) return;
  try {
    if (B.setLead) B.setLead(leadMin);
    pushCtx();
    var now = new Date(), list = [];
    for (var d = 0; d < 2; d++) {
      var day = new Date(now.getTime() + d * 86400000);
      var t = timesFor(day.getFullYear(), day.getMonth() + 1, day.getDate());
      FIVE.forEach(function (k) {
        if (notifOn[k] === false) return;
        if (t[k] && t[k].ms > now.getTime() + 60000) list.push({name: nameOf(k), ms: t[k].ms});
      });
    }
    B.setAdhan(JSON.stringify(list));
  } catch (e) {}
}
function cancelAdhan() { if (B && B.cancelAdhan) { try { B.cancelAdhan(); } catch (e) {} } }

/* ---------- qibla ---------- */
var qiblaBearing = null, compassOn = false, heading = null, headingAcc = 0;
/* manual heading, used only when the phone has no compass at all; the colour
   rule is the same one, so emerald means the same thing either way */
var qibManual = null, qibManualTimer = null;
var QIB_TOL = 3, QIB_EXIT = 5, QIB_HOLD = 400;
var qibAligned = false, qibSince = 0, qibArmed = true, qibRot = null;

function qiblaDeg() {
  if (qiblaBearing != null) return qiblaBearing;
  if (B && B.qibla) { try { qiblaBearing = B.qibla(city.la, city.lo); } catch (e) {} }
  if (qiblaBearing == null) qiblaBearing = stubTimes(2026,12,18).qibla;
  return qiblaBearing;
}
function norm180(a) { a = ((a + 180) % 360 + 360) % 360 - 180; return a; }
function kaabaKm() {
  var R = 6371, p = Math.PI / 180;
  var la1 = city.la * p, la2 = 21.4225 * p;
  var dla = (21.4225 - city.la) * p, dlo = (39.8262 - city.lo) * p;
  var h = Math.sin(dla / 2) * Math.sin(dla / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) * Math.sin(dlo / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
var AR_ROSE = ['شمال','شمال شرق','شرق','جنوب شرق','جنوب','جنوب غرب','غرب','شمال غرب'];
function bearingWords(deg) { return AR_ROSE[Math.round((((deg % 360) + 360) % 360) / 45) % 8]; }


/* الصورة تُقرأ مرة واحدة؛ إن فشلت يبقى الرسم المتجه مكانها */
var qKaba = null;
function qiblaPhoto() {
  if (qKaba !== null) return;
  var im = new Image();
  im.onload = function () {
    qKaba = true;
    var p = document.getElementById('qkabaimg'), v = document.getElementById('qkaba');
    if (p) p.style.opacity = '1';
    if (v) v.style.display = 'none';
    qiblaUpdate();
  };
  im.onerror = function () { qKaba = false; };
  im.src = 'img/kaaba_dial.jpg';
}

function renderQibla() {
  if (qibManualTimer) { clearInterval(qibManualTimer); qibManualTimer = null; }
  var q = qiblaDeg();
  qibAligned = false; qibSince = 0; qibArmed = true; qibRot = null;
  el('qibla-body').innerHTML =
    '<div class="center"><h1>القبلة</h1><div class="small dim" style="margin-top:2px">اتجاه الكعبة من ' + esc(city.n) + '</div></div>' +
    '<div class="qdial" id="qdial">' +
      '<svg viewBox="0 0 250 250">' +
        '<circle class="qglow" cx="125" cy="125" r="112"></circle>' +
        '<circle class="qring" cx="125" cy="125" r="112"></circle>' +
        '<circle class="qband" cx="125" cy="125" r="92"></circle>' +
        '<g id="qtick" style="opacity:0"><rect class="qt" x="121" y="8" width="8" height="26" rx="4"></rect>' +
          '<circle class="qdot" cx="125" cy="21" r="10"></circle></g>' +
        /* صورة الكعبة داخل القرص. الصورة لا تتلوّن، فاللون كله على الحلقة والهالة
           والقرص المحيط، ولذلك يظهر الرسم المتجه بديلًا إن لم تُقرأ الصورة. */
        '<defs><clipPath id="kabclip"><circle cx="125" cy="118" r="50"></circle></clipPath></defs>' +
        '<circle class="kab-photo-halo" cx="125" cy="118" r="57"></circle>' +
        '<image id="qkabaimg" x="75" y="68" width="100" height="100" preserveAspectRatio="xMidYMid slice" clip-path="url(#kabclip)" href="img/kaaba_dial.jpg" style="opacity:0"></image>' +
        '<circle class="kab-photo-ring" cx="125" cy="118" r="50"></circle>' +
        /* the Kaaba, drawn flat: base, kiswa, the gold hizam, the door, and the
           maqam stone in front. Shown only if the photograph cannot be read. */
        '<g id="qkaba" transform="translate(125,118)">' +
          '<ellipse class="kab-halo" cx="0" cy="6" rx="62" ry="52"></ellipse>' +
          '<path class="kab-base" d="M-40 40 L40 40 L34 50 L-34 50 Z"></path>' +
          '<rect class="kab-body" x="-38" y="-32" width="76" height="72" rx="3"></rect>' +
          '<rect class="kab-hizam" x="-38" y="-8" width="76" height="11"></rect>' +
          '<rect class="kab-door" x="-6" y="12" width="20" height="28" rx="2"></rect>' +
          '<path class="kab-roof" d="M-38 -32 L0 -44 L38 -32 Z"></path>' +
          '<circle class="kab-maqam" cx="0" cy="46" r="5"></circle>' +
        '</g>' +
        '<text class="qnum" x="125" y="212">' + arNum(q.toFixed(0)) + '° من الشمال</text>' +
      '</svg>' +
    '</div>' +
    '<div class="center"><div class="qstate" id="qstate">جارٍ تشغيل البوصلة…</div></div>' +
    '<div class="card" style="margin-top:12px;padding:2px 16px">' +
      '<div class="qrow"><span class="dim">المسافة إلى الكعبة</span><span class="gold" style="font-family:Kufi">' + arNum(kaabaKm()) + ' كم</span></div>' +
      '<div class="qrow"><span class="dim">معايرة البوصلة</span><span id="qcal">—</span></div>' +
      '<div class="qrow"><span class="dim">اتجاه الكعبة</span><span id="qdir">' + bearingWords(q) + '</span></div>' +
    '</div>' +
    '<div class="dim tiny" style="text-align:center;margin-top:10px" id="qibla-hint">حرّك الهاتف حتى تصل النقطة الذهبية إلى أعلى القرص</div>';

  qiblaPhoto();
  if (compassOn) startCompass();
  qiblaUpdate();
  setTimeout(function () {
    if (heading == null && el('qdial')) {
      compassOn = false;
      if (qibManual == null) qibManual = 0;
      qiblaUpdate();
      bindManualDial();
    }
  }, 3000);
}
/* the finger turns the dial when there is no sensor; the colour rule does not change */
function bindManualDial() {
  var dial = el('qdial');
  if (!dial || dial.getAttribute('data-manual')) return;
  dial.setAttribute('data-manual', '1');
  var move = function (ev) {
    if (qibManual == null) return;
    var r = dial.getBoundingClientRect();
    var t = ev.touches && ev.touches[0] ? ev.touches[0] : ev;
    if (!t || !r.width) return;
    var dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
    if (!dx && !dy) return;
    qibManual = ((Math.atan2(dx, -dy) * 180 / Math.PI) + 360) % 360;
    qiblaUpdate();
    if (ev.cancelable) ev.preventDefault();
  };
  /* the hold that proves alignment is time-based, so keep ticking while the dial
     is in the hand */
  if (qibManualTimer) clearInterval(qibManualTimer);
  qibManualTimer = setInterval(function () { if (qibManual != null) qiblaUpdate(); }, 120);
  dial.addEventListener('touchstart', move, {passive: false});
  dial.addEventListener('touchmove', move, {passive: false});
  dial.addEventListener('mousedown', function (e) {
    move(e);
    var up = function () { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
}

function startCompass() {
  if (!B || !B.startCompass) { compassOn = false; return; }
  try { B.startCompass(); compassOn = true; } catch (e) { compassOn = false; }
}
function stopCompass() {
  if (B && B.stopCompass) { try { B.stopCompass(); } catch (e) {} }
  compassOn = false;
}
function qiblaState() {
  if (!compassOn) {
    if (qibManual == null) return 'none';
    return qibAligned ? 'aligned' : 'manual';
  }
  if (heading == null) return 'waiting';
  if (headingAcc > 2) return 'weak';
  return qibAligned ? 'aligned' : 'off';
}
function qiblaHeading() { return heading != null ? heading : qibManual; }

function qiblaUpdate() {
  var q = qiblaDeg();
  var now = Date.now();
  var h = qiblaHeading();
  var d = (h == null) ? null : norm180(q - h);

  if (d == null) { qibAligned = false; qibSince = 0; qibArmed = true; }
  else {
    var a = Math.abs(d);
    if (qibAligned) {
      if (a > QIB_EXIT) { qibAligned = false; qibSince = 0; qibArmed = true; }
    } else if (a <= QIB_TOL) {
      if (!qibSince) qibSince = now;
      if (now - qibSince >= QIB_HOLD) {
        qibAligned = true;
        if (qibArmed) {
          qibArmed = false;
          if (B && B.vibrate) { try { B.vibrate(35); } catch (e) {} }
        }
      }
    } else { qibSince = 0; }
  }

  var st = qiblaState();
  var dial = el('qdial');
  if (!dial) return;
  dial.classList.toggle('aligned', st === 'aligned');
  dial.classList.toggle('fault', st === 'none' || st === 'weak');
  /* the Kaaba's colours are written straight onto the shapes: one source of truth
     for the state, no reliance on which rule wins */
  var on = (st === 'aligned');
  var kaba = [
    ['.kab-body', on ? '#0E6B47' : '#20293A', on ? '#F2D79A' : 'rgba(233,203,134,.35)'],
    ['.kab-hizam', on ? '#F2D79A' : 'rgba(233,203,134,.42)', null],
    ['.kab-door', on ? '#0A4B32' : 'rgba(233,203,134,.28)', null],
    ['.kab-roof', on ? '#0B5A3B' : '#161C29', on ? '#F2D79A' : 'rgba(233,203,134,.25)'],
    ['.kab-base', on ? '#0A4B32' : '#0F1420', null],
    ['.kab-maqam', on ? '#F2D79A' : 'rgba(233,203,134,.30)', null],
    ['.kab-halo', on ? 'rgba(46,160,110,.28)' : 'rgba(233,203,134,0)', null]
  ];
  kaba.forEach(function (k) {
    var n = dial.querySelector(k[0]);
    if (!n) return;
    n.setAttribute('fill', k[1]);
    if (k[2]) n.setAttribute('stroke', k[2]);
  });

  var pr = dial.querySelector('.kab-photo-ring');
  if (pr) {
    pr.setAttribute('stroke', on ? '#2EA06E' : 'rgba(233,203,134,.5)');
    pr.setAttribute('stroke-width', on ? '3' : '2');
  }
  var ph = dial.querySelector('.kab-photo-halo');
  if (ph) ph.setAttribute('fill', on ? 'rgba(46,160,110,.30)' : 'rgba(233,203,134,.06)');

  var tick = el('qtick');
  if (tick) {
    if (d == null) { tick.style.opacity = '0'; }
    else {
      tick.style.opacity = '1';
      if (qibRot == null) qibRot = d; else qibRot += norm180(d - qibRot);
      tick.style.transform = 'rotate(' + qibRot.toFixed(2) + 'deg)';
    }
  }

  var pill = el('qstate');
  if (pill) {
    pill.className = 'qstate' + (st === 'aligned' ? ' aligned' : (st === 'none' || st === 'weak') ? ' fault' : '');
    if (st === 'none') pill.textContent = 'البوصلة غير متاحة';
    else if (st === 'waiting') pill.textContent = 'جارٍ تشغيل البوصلة…';
    else if (st === 'weak') pill.textContent = 'المعايرة ضعيفة';
    else if (st === 'aligned') pill.textContent = 'على القبلة';
    else if (st === 'manual') pill.textContent = 'بوصلة يدوية · ' + (d > 0 ? 'لفّ يمينًا ' : 'لفّ يسارًا ') + arNum(Math.round(Math.abs(d))) + '°';
    else pill.textContent = (d > 0 ? 'لفّ يمينًا ' : 'لفّ يسارًا ') + arNum(Math.round(Math.abs(d))) + '°';
  }

  var cal = el('qcal');
  if (cal) {
    if (st === 'none') { cal.textContent = 'غير متاحة'; cal.style.color = 'rgba(247,236,208,.55)'; }
    else if (st === 'waiting') { cal.textContent = '—'; cal.style.color = 'rgba(247,236,208,.55)'; }
    else if (st === 'weak') { cal.textContent = 'ضعيفة'; cal.style.color = 'var(--goldl)'; }
    else if (qibManual != null) { cal.textContent = 'يدوية'; cal.style.color = 'var(--goldl)'; }
    else { cal.textContent = 'جيدة'; cal.style.color = 'var(--okll)'; }
  }

  var hint = el('qibla-hint');
  if (hint) {
    if (st === 'none') hint.textContent = 'استخدم الرقم أعلاه مع بوصلة عادية حتى تعمل بوصلة الهاتف';
    else if (st === 'manual') hint.textContent = 'بوصلة يدوية: لفّ القرص بإصبعك حتى يصبح السهم على القبلة';
    else if (st === 'waiting') hint.textContent = 'جارٍ تشغيل البوصلة…';
    else if (st === 'weak') hint.textContent = 'حرّك الهاتف على شكل رقم 8 لمعايرة البوصلة';
    else if (st === 'aligned') hint.textContent = 'أنت تواجه القبلة الآن';
    else hint.textContent = 'حرّك الهاتف حتى تصل النقطة الذهبية إلى أعلى القرص';
  }
}
window.onHeading = function (deg, acc) {
  if (deg != null) {
    qibManual = null;
    if (qibManualTimer) { clearInterval(qibManualTimer); qibManualTimer = null; }
  }
  heading = deg; headingAcc = acc || 0;
  qiblaUpdate();
};

/* ---------- quran ---------- */
function renderQuran() {
  var rows = QURAN.surahs.map(function (s, i) {
    return '<button class="lrow" data-surah="' + (i + 1) + '">' +
      '<div style="display:flex;align-items:center;gap:10px"><span class="dgt">' + ard(s.n) + '</span>' +
      '<div><div class="nm">' + esc(s.name) + '</div><div class="sub">' + s.rev + ' · ' + ard(s.ayahs) + ' آية</div></div></div>' +
      '<span style="color:rgba(11,33,72,.3)">›</span></button>';
  }).join('');
  el('quran-body').innerHTML =
    '<div class="head"><div><h1>المصحف</h1></div>' +
    '<div class="badge">' + ard(QURAN.surahs.length) + ' سورة</div></div>' +
    '<input class="search" id="qsearch" placeholder="ابحث باسم السورة">' +
    '<button class="card tight" data-surah="' + lastRead.s + '" style="text-align:right;background:linear-gradient(140deg,var(--g2),var(--g3));color:#F7ECD0;border:0">' +
      '<div class="kicker" style="color:rgba(247,236,208,.6)">أكمل من حيث توقفت</div>' +
      '<div class="row" style="margin-top:2px"><div style="font-family:Kufi;font-size:16px;color:var(--goldl)">سورة ' +
      esc(QURAN.surahs[lastRead.s - 1].name) + ' · ' + lastRead.a + '</div>' +
      '<span class="pill" style="color:var(--goldl)">متابعة</span></div></button>' +
    '<div class="card" style="padding:2px 10px">' + rows + '</div>';

  var s = el('qsearch');
  if (s) s.oninput = function () {
    var q = s.value.trim();
    Array.prototype.forEach.call(el('quran-body').querySelectorAll('[data-surah]'), function (b) {
      if (!b.classList.contains('lrow')) return;
      var n = +b.getAttribute('data-surah');
      b.style.display = (!q || QURAN.surahs[n - 1].name.indexOf(q) >= 0) ? '' : 'none';
    });
  };
}

function openSurah(n, ayah) {
  n = Math.max(1, Math.min(114, n | 0));
  curSurah = n;
  if (surahMode === 'pages' && SURAH_PAGE[n]) { openPage(SURAH_PAGE[n], n); return; }
  openSurahText(n, ayah);
}

function pad3(n) { return ('00' + n).slice(-3); }

/* the printed Madinah Mushaf pages, bundled in the app */
/* ---------- the printed-page reader ----------
   Full screen, the page drawn straight onto the cream canvas, two floating bars.
   Rokn's layout: swipe turns a page, tap hides the bars, pinch zooms, no arrows. */
var rdZoom = 1, rdPanX = 0, rdPanY = 0, rdBarsOn = true, rdNight = false;
var rdHead = 1, rdHot = [], rdLastTouch = 0, rdRepeat = false;
var curTafsir = null;
/* One 8x8 AVIF, inline. If the WebView cannot decode it, the printed pages cannot
   be shown either, and he gets a plain line saying so instead of a blank page. */
var RD_AVIF = null;
var RD_AVIF_PROBE = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAUAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAAIAAAACAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAcbWRhdAoFGAi/bAIyCx8AAABYAAAAAK/2';
function rdCanAvif() {
  if (RD_AVIF !== null) return RD_AVIF;
  var im = new Image();
  im.onload = function () { RD_AVIF = im.naturalWidth > 0; rdAvifKnown(); };
  im.onerror = function () { RD_AVIF = false; rdAvifKnown(); };
  im.src = RD_AVIF_PROBE;
  return true;
}
function rdAvifKnown() {
  var r = el('reader');
  if (r && r.classList.contains('on') && RD_AVIF === false) rdRender();
}

function rdClose() {
  var r = el('reader');
  if (r) r.classList.remove('on');
  document.body.classList.remove('rd-open');
  if (B && B.readerMode) { try { B.readerMode(false); } catch (e) {} }
}

function rdBars(show) {
  rdBarsOn = show;
  var t = el('rd-top'), b = el('rd-bottom');
  if (t) t.classList.toggle('hide', !show);
  if (b) b.classList.toggle('hide', !show);
}

function rdApplyTransform() {
  var pg = el('rd-page');
  if (pg) pg.style.transform = 'translate3d(' + rdPanX + 'px,' + rdPanY + 'px,0) scale(' + rdZoom + ')';
}

function rdClampPan() {
  if (rdZoom <= 1.001) { rdPanX = 0; rdPanY = 0; return; }
  var pg = el('rd-page');
  if (!pg) return;
  var mx = (pg.offsetWidth * (rdZoom - 1)) / 2, my = (pg.offsetHeight * (rdZoom - 1)) / 2;
  rdPanX = Math.max(-mx, Math.min(mx, rdPanX));
  rdPanY = Math.max(-my, Math.min(my, rdPanY));
}

function rdTopHTML() {
  var mk = curMark();
  var here = !!(mk && mk.k === 'p' && mk.p === pageNo);
  var other = !!(mk && !(mk.k === 'p' && mk.p === pageNo));
  var nm = QURAN.surahs[(rdHead || 1) - 1];
  return '<div class="rd-sura">' + esc(nm ? nm.name : '') + '</div>' +
    '<button class="rd-chip' + (here ? ' on' : '') + '" data-rd="mark">' + (here ? 'العلامة هنا' : 'حفظ علامة') + '</button>' +
    '<button class="rd-chip" data-rd="jump"' + (other ? '' : ' disabled') + '>موضعي</button>' +
    '<button class="rd-taf" data-rd="tafsir">تفسير</button>' +
    (RD_AVIF === false ? '<div class="rd-juz"></div>' :
      '<div class="rd-juz">الجزء ' + ard(juzOfPage(pageNo)) + '</div>' +
      '<div class="rd-pno">صفحة ' + ard(pageNo) + '</div>') +
    '<button class="rd-night" data-rd="night">' + (rdNight ? '\u2600' : '\u263E') + '</button>';
}

function rdBottomHTML() {
  var playing = !!(AUD_STATE && AUD_STATE.surah === rdHead && AUD_STATE.playing);
  return '<button data-rd="back">رجوع</button>' +
    '<button data-rd="index">الفهرس</button>' +
    '<button data-rd="reciter">القارئ</button>' +
    '<button class="fill" data-rd="play">' + (playing ? 'إيقاف' : 'تشغيل') + '</button>' +
    '<button class="' + (rdRepeat ? 'on' : '') + '" data-rd="repeat">تكرار</button>';
}

function rdGo(p) { if (p >= 1 && p <= 604) openPage(p); }

function rdRender() {
  var img = el('rd-img'), hot = el('rd-hot'), r = el('reader');
  rdCanAvif();
  var noAvif = (RD_AVIF === false);
  var note = el('rd-note');
  if (note) note.parentNode.removeChild(note);
  if (img) {
    img.style.display = noAvif ? 'none' : 'block';
    if (!noAvif) img.src = 'mushaf/p' + pad3(pageNo) + '.avif';
  }
  if (noAvif && hot) hot.innerHTML = '';
  if (noAvif) {
    var n = document.createElement('div');
    n.id = 'rd-note';
    n.className = 'rd-note';
    n.innerHTML = '<div>هاتفك لا يستطيع عرض صفحات المصحف المصوّرة.</div>' +
      '<button id="rd-toText">اقرأ المصحف بالخط</button>';
    el('rd-stage').appendChild(n);
    var b = el('rd-toText');
    if (b) b.onclick = function () { rdClose(); openSurahText(rdHead, 1); };
  }
  if (hot && !noAvif) {
    hot.innerHTML = rdHot.map(function (q) {
      return '<button data-s="' + q[0] + '" data-a="' + q[1] + '" style="left:' +
        (q[2] * 100).toFixed(3) + '%;top:' + (q[3] * 100).toFixed(3) + '%;width:' +
        ((q[4] - q[2]) * 100).toFixed(3) + '%;height:' + ((q[5] - q[3]) * 100).toFixed(3) + '%"></button>';
    }).join('');
    Array.prototype.forEach.call(hot.querySelectorAll('button'), function (b) {
      b.onclick = function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        openAyah(+b.getAttribute('data-s'), +b.getAttribute('data-a'));
      };
    });
  }
  el('rd-top').innerHTML = rdTopHTML();
  el('rd-bottom').innerHTML = rdBottomHTML();
  if (r) r.classList.toggle('night', rdNight);

  var t = el('rd-top');
  Array.prototype.forEach.call(t.querySelectorAll('[data-rd]'), function (b) {
    b.onclick = function (ev) {
      ev.stopPropagation();
      var k = b.getAttribute('data-rd');
      if (k === 'mark') {
        var cur = curMark();
        if (cur && cur.k === 'p' && cur.p === pageNo) { dropMark(); toast('أُزيلت العلامة'); }
        else { addMark({k: 'p', p: pageNo, s: rdHead}); toast('تم وضع العلامة على الصفحة ' + ard(pageNo)); }
        rdRender();
      } else if (k === 'jump') {
        var m = curMark();
        if (!m) return;
        var target = (m.k === 'p') ? m.p : (markPage(m) || 1);
        openPage(target, m.s);
      } else if (k === 'tafsir') {
        var q = rdHot[0];
        if (q) openAyah(q[0], q[1]); else toast('لا تفسير لهذه الصفحة');
      } else if (k === 'night') {
        rdNight = !rdNight;
        if (r) r.classList.toggle('night', rdNight);
        rdRender();
      }
    };
  });

  var btm = el('rd-bottom');
  Array.prototype.forEach.call(btm.querySelectorAll('[data-rd]'), function (b) {
    b.onclick = function (ev) {
      ev.stopPropagation();
      var k = b.getAttribute('data-rd');
      if (k === 'back') { rdClose(); go('quran'); }
      else if (k === 'index') { rdClose(); go('quran'); }
      else if (k === 'reciter') { rdClose(); go('listen'); }
      else if (k === 'play') {
        if (AUD_STATE && AUD_STATE.surah === rdHead && AUD_STATE.playing) {
          try { audioEl().pause(); } catch (e) {}
          AUD_STATE.playing = false;
        } else if (AUD_STATE && AUD_STATE.surah === rdHead && !AUD_STATE.playing && AUD_STATE.surah) {
          try { audioEl().play(); } catch (e) {}
          AUD_STATE.playing = true;
        } else {
          playSurah(rdHead);
        }
        updatePlayer();
        rdRender();
      } else if (k === 'repeat') {
        rdRepeat = !rdRepeat;
        toast(rdRepeat ? 'تكرار السورة: يعمل' : 'تكرار السورة: متوقف');
        rdRender();
      }
    };
  });
  rdApplyTransform();
}

function rdBindGestures() {
  var st = el('rd-stage');
  if (!st || st.getAttribute('data-bound')) return;
  st.setAttribute('data-bound', '1');
  var sx = 0, sy = 0, t0 = 0, moved = false, pinch0 = 0, zoom0 = 1, lastTap = 0, px = 0, py = 0;

  st.addEventListener('touchstart', function (e) {
    if (e.touches.length === 2) {
      var a = e.touches[0], b = e.touches[1];
      pinch0 = Math.sqrt(Math.pow(a.clientX - b.clientX, 2) + Math.pow(a.clientY - b.clientY, 2));
      zoom0 = rdZoom; moved = true;
      return;
    }
    var t = e.touches[0];
    sx = t.clientX; sy = t.clientY; t0 = Date.now(); moved = false;
    px = rdPanX; py = rdPanY;
  }, {passive: true});

  st.addEventListener('touchmove', function (e) {
    if (e.touches.length === 2 && pinch0) {
      var a = e.touches[0], b = e.touches[1];
      var d = Math.sqrt(Math.pow(a.clientX - b.clientX, 2) + Math.pow(a.clientY - b.clientY, 2));
      rdZoom = Math.max(1, Math.min(4, zoom0 * d / pinch0));
      rdClampPan(); rdApplyTransform();
      return;
    }
    var t = e.touches[0];
    if (!t) return;
    var dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) moved = true;
    if (rdZoom > 1.001) { rdPanX = px + dx; rdPanY = py + dy; rdClampPan(); rdApplyTransform(); }
  }, {passive: true});

  st.addEventListener('touchend', function (e) {
    rdLastTouch = Date.now();
    if (pinch0) {
      pinch0 = 0;
      if (rdZoom <= 1.02) { rdZoom = 1; rdPanX = 0; rdPanY = 0; rdApplyTransform(); }
      return;
    }
    var t = e.changedTouches[0];
    if (!t) return;
    var dx = t.clientX - sx, dy = t.clientY - sy, dt = Date.now() - t0;
    if (rdZoom > 1.001) return;
    if (Math.abs(dx) > 45 && Math.abs(dy) < Math.abs(dx) * 0.8) {
      if (dx < 0) rdGo(pageNo + 1); else rdGo(pageNo - 1);
      return;
    }
    if (moved || dt >= 400) return;
    var now = Date.now();
    if (now - lastTap < 300) {
      lastTap = 0;
      rdZoom = rdZoom > 1.1 ? 1 : 2.5;
      rdPanX = 0; rdPanY = 0; rdApplyTransform();
      return;
    }
    lastTap = now;
    var tg = e.target;
    if (tg && tg.closest && (tg.closest('#rd-hot') || tg.closest('#rd-top') || tg.closest('#rd-bottom'))) return;
    rdBars(!rdBarsOn);
  }, {passive: true});

  st.addEventListener('click', function (e) {
    if (Date.now() - rdLastTouch < 600) return;
    var tg = e.target;
    if (tg && tg.closest && (tg.closest('#rd-hot') || tg.closest('#rd-top') || tg.closest('#rd-bottom'))) return;
    rdBars(!rdBarsOn);
  });
}

/* the printed Madinah Mushaf pages, bundled in the app */
function openPage(p, n) {
  p = Math.max(1, Math.min(604, p | 0));
  pageNo = p; set('fd_page', p);
  khatmaMarkPage(p);
  if (n) curSurah = n;
  /* the header names the surah he came for when the page carries it (opening from
     the index), and the page's own first surah otherwise (turning pages) */
  var hots = (window.AYAH_HOT && window.AYAH_HOT[p]) || [];
  var head = 0;
  if (n) { for (var i = 0; i < hots.length; i++) if (hots[i][0] === n) { head = n; break; } }
  if (!head) head = hots.length ? hots[0][0] : (curSurah || 1);
  rdHead = head;
  rdHot = hots;
  curAyah = hots.length ? hots[0][1] : 1;
  lastRead = {s: head, a: curAyah};
  set('fd_last', lastRead);
  rdZoom = 1; rdPanX = 0; rdPanY = 0;
  rdRender();
  var r = el('reader');
  if (r) r.classList.add('on');
  document.body.classList.add('rd-open');
  rdBars(true);
  rdBindGestures();
  if (B && B.readerMode) { try { B.readerMode(true); } catch (e) {} }
  [-1, 1].forEach(function (d) {
    var q = p + d;
    if (q >= 1 && q <= 604) { var im = new Image(); im.src = 'mushaf/p' + pad3(q) + '.avif'; }
  });
}

var JUZ_START = [1,22,42,62,82,102,122,142,162,182,202,222,242,262,282,302,
                 322,342,362,382,402,422,442,462,482,502,522,542,562,582];
function juzOfPage(p) { var j = 1; for (var i = 0; i < JUZ_START.length; i++) if (p >= JUZ_START[i]) j = i + 1; return j; }
function pageAyahs(p) {
  var rows = (window.AYA_LOC && AYA_LOC[p]) || [], out = [];
  for (var i = 0; i < rows.length; i++) out.push({s: rows[i][2], a: rows[i][3]});
  return out;
}
function mushafPageHTML(p) {
  var ay = pageAyahs(p);
  if (!ay.length) return '';
  var html = '', curS = 0;
  for (var i = 0; i < ay.length; i++) {
    var s = ay[i].s, a = ay[i].a;
    if (s !== curS) {
      var su = QURAN.surahs[s - 1];
      html += '<div class="msura"><span class="mside">' + esc(su.rev || '') + '</span>' +
              '<span class="mtitle">سورة ' + esc(su.name) + '</span>' +
              '<span class="mside">' + ard(su.ayahs) + ' آية</span></div>';
      curS = s;
    }
    var t = QURAN.text[s - 1][a - 1];
    /* keep the last word with its marker so a medallion never starts a line */
    var cut = t.lastIndexOf(' ');
    var head = cut > 0 ? t.slice(0, cut + 1) : '';
    var tail = cut > 0 ? t.slice(cut + 1) : t;
    html += '<span class="mayah" data-s="' + s + '" data-a="' + a + '"><span>' + esc(head) + '</span>' +
            '<span class="nw">' + esc(tail) + '<span class="mnum">\u06DD' + ard(a) + '</span></span></span> ';
  }
  return html;
}
/* the reference's fitting loop: start from the box, step down half a pixel */
function fitMushafPage() {
  var box = el('mpage'); if (!box) return 0;
  var avail = box.clientHeight; if (!avail || avail < 40) return 0;
  var fill = avail / 15 / 2.02;
  var c = Math.min(40, fill * 2.25), guard = 0;
  box.style.fontSize = c + 'px';
  while (box.scrollHeight > avail + 1 && c > 12.5 && guard++ < 90) {
    c -= 0.5; box.style.fontSize = c + 'px';
  }
  return c;
}

function openSurahText(n, ayah) {
  n = Math.max(1, Math.min(114, n | 0));
  var s = QURAN.surahs[n - 1], arr = QURAN.text[n - 1];
  var bas = (QURAN.bas && QURAN.bas[n - 1]) || 0;
  curSurah = n;
  curAyah = Math.max(1, Math.min(s.ayahs, ayah || 1));

  var mk = curMark();
  var here = (mk && ((mk.k === 'a' && mk.s === n) || mk.k === 'p')) ? mk : null;
  var page = markPage({k: 'a', s: n, a: curAyah}) || SURAH_PAGE[n] || 1;
  var firstAyahOfPage = function (p) { var r = pageAyahs(p); return r.length ? r[0] : {s: n, a: 1}; };

  var body = arr.map(function (t, i) {
    var txt = (i === 0 && bas > 0) ? t.slice(bas) : t;
    var no = i + 1;
    return '<span class="vsp" data-v="' + no + '">' + esc(txt) + '</span> ' +
      '<span class="ay' + (no === curAyah ? ' cur' : '') + '" data-ay="' + no + '">' + ard(no) + '</span> ';
  }).join('');

  var ribbon = mk ? '<div class="ribbon" id="rb">' + ard(marks().length) + '<small>علامة</small></div>' : '';

  var foot = here
    ? '<div class="rfoot"><div>الوقوف عند <b>' + markLabelHTML(here) + '</b> · الصفحة <span class="dgt">' + ard(page) + '</span></div>' +
      '<button class="back" id="bm-here">عودة إلى العلامة ›</button></div>'
    : '<div class="rfoot"><div>اضغط على رقم الآية للتفسير أو للعلامة</div>' +
      '<span>الصفحة <span class="dgt">' + ard(page) + '</span></span></div>';

  el('surah-body').innerHTML =
    '<div class="head"><button class="back" id="sr-back">› المصحف</button>' +
      '<div class="center"><div style="font-family:Kufi;font-size:16px;color:var(--goldl)">سورة ' + esc(s.name) + '</div>' +
      '<div class="tiny muted">مصحف مرسوم بالخط · الصفحة <span class="dgt">' + ard(page) + '</span> / <span class="dgt">' + ard(604) + '</span></div></div>' +
      '<button class="back" id="sr-menu" style="width:52px;justify-content:flex-end">⋯</button></div>' +
    '<div class="seg"><button data-mode="text" class="on">نص</button>' + (PAGES_BUNDLED ? '<button data-mode="pages">صفحات</button>' : '') + '</div>' +
    '<div class="trow"><button class="tchip' + (showTafsir ? ' on' : '') + '" id="ts-on">' +
      (showTafsir ? 'إخفاء لوح التفسير' : 'لوح التفسير دائمًا') + '</button>' +
      '<span class="tiny muted">اضغط آية ليُفتح تفسيرها وحديثها تحتها</span></div>' +
    '<div class="mframe" id="mframe">' + ribbon +
      '<div class="mhead"><span class="mhs">سورة ' + esc(s.name) + '</span>' +
        '<span class="mhj">الجزء ' + ard(juzOfPage(page)) + '</span></div>' +
      '<div class="mpage" id="mpage">' + mushafPageHTML(page) + '</div>' +
      '<div class="mfoot"><span class="mbadge">' + ard(page) + '</span></div>' +
    '</div>' +
    '<div class="mnav">' +
      '<button class="mbtn" id="mn-prev">الصفحة التي قبل</button>' +
      '<span class="mcnt">' + ard(page) + ' / ' + ard(604) + '</span>' +
      '<button class="mbtn" id="mn-next">الصفحة التي بعد</button>' +
    '</div>' +
    '';

  el('surah-body').classList.add('txtmode');
  el('surah-body').classList.remove('pgmode');
  lastRead = {s: n, a: curAyah};
  set('fd_last', lastRead);
  go('surah');

  el('sr-back').onclick = function () { go('quran'); };
  el('sr-menu').onclick = openMenu;
  var bh = el('bm-here');
  if (bh) bh.onclick = function () { openMark(here); };
  var rb = el('rb');
  if (rb) rb.onclick = function () {
    toast(markLabel(curMark()) + ' · اضغط مطولًا لإزالتها');
  };

  el('mpage').addEventListener('click', function (e) {
    var ay = e.target.closest('[data-a]');
    if (ay) {
      curAyah = +ay.getAttribute('data-a');
      openVersePanel(+ay.getAttribute('data-s'), curAyah);
    }
  });
  setTimeout(fitMushafPage, 30);
  window.addEventListener('resize', fitMushafPage);
  el('mn-prev').onclick = function () { if (page > 1) { var r = firstAyahOfPage(page - 1); openSurahText(r.s, r.a); } };
  el('mn-next').onclick = function () { if (page < 604) { var r = firstAyahOfPage(page + 1); openSurahText(r.s, r.a); } };

  var tlm = el('tl-mark'), tlt = el('tl-tafsir'), tlg = el('tl-go');
  if (tlm) tlm.onclick = function () {
    addMark({k: 'a', s: n, a: curAyah});
    toast('تم وضع العلامة عند الآية ' + ard(curAyah));
    render('surah');
  };
  if (tlt) tlt.onclick = function () { openTafsir(n, curAyah); };
  if (tlg) tlg.onclick = function () { openGoAyah(n); };

  Array.prototype.forEach.call(el('surah-body').querySelectorAll('[data-mode]'), function (b) {
    b.onclick = function () {
      surahMode = b.getAttribute('data-mode');
      set('fd_surahmode', surahMode);
      if (surahMode === 'pages') openPage(page, n);
      else openSurahText(n, curAyah);
    };
  });

  var tson = el('ts-on');
  if (tson) tson.onclick = function () {
    showTafsir = !showTafsir; set('fd_showtafsir', showTafsir); openSurahText(n, curAyah);
  };

  if (ayah) {
    setTimeout(function () {
      var t = el('a' + ayah);
      if (t && t.scrollIntoView) t.scrollIntoView({block: 'center'});
    }, 60);
  }
  if (showTafsir) openVersePanel(n, curAyah, true);
}

/* ---------- لوح الآية: التفسير والحديث تحت الآية نفسها ---------- */
function panelHTML(s, a) {
  return '<div class="ap-h">سورة ' + esc(QURAN.surahs[s - 1].name) + ' · الآية <span class="dgt">' + ard(a) + '</span></div>' +
    '<div class="ap-taf"><div class="tiny muted">جارٍ تجهيز التفسير…</div></div>' +
    '<div class="ap-buk"></div>' +
    '<div class="ap-btns">' +
      '<button class="ap-b" data-act="full">التفسير كاملًا</button>' +
      '<button class="ap-b" data-act="card">شارك كبطاقة</button>' +
      '<button class="ap-b" data-act="mark">علامة</button>' +
    '</div>';
}

function fillPanel(host, s, a) {
  if (!host) return;
  var taf = host.querySelector('.ap-taf');
  if (taf) {
    if (!window.TAFSIR) {
      ensureTafsir(function () { fillPanel(host, s, a); });
    } else {
      var hit = tafsirFor(s, a);
      if (!hit) {
        taf.innerHTML = '<div class="ap-none">لا يوجد تفسير مدوّن لهذه الآية في هذه النسخة.</div>';
      } else {
        var body = String(hit.p[2] || '').replace(/\s+/g, ' ').trim();
        var short = body.length > 320 ? body.slice(0, 318).replace(/\s+\S*$/, '') + '…' : body;
        taf.innerHTML = '<div class="ap-t">' + esc(short) + '</div>' +
          (hit.exact ? '' : '<div class="tiny muted">المقطع يبدأ عند ' + rangeText(hit.p[0], hit.p[0]) + ' ويغطي ' + rangeText(hit.p[0], hit.p[1]) + '.</div>') +
          '<div class="tiny muted">' + esc((window.TAFSIR && TAFSIR.src) || '') + '</div>';
      }
    }
  }
  fillBukhari(host, s, a);

  var btns = host.querySelectorAll('[data-act]');
  Array.prototype.forEach.call(btns, function (b) {
    b.onclick = function () {
      var act = b.getAttribute('data-act');
      if (act === 'full') openTafsir(s, a);
      else if (act === 'card') shareAyahCard(s, a);
      else if (act === 'mark') {
        addMark({k: 'a', s: s, a: a});
        toast('تم وضع العلامة عند الآية ' + ard(a));
        render('surah');
      }
    };
  });
}

var __linksLoading = false, __linksQueue = [];
function ensureLinks(cb) {
  if (window.BUKHARI_LINKS) { cb(); return; }
  if (__linksLoading) { __linksQueue.push(cb); return; }
  __linksLoading = true; __linksQueue = [cb];
  var sc = document.createElement('script');
  sc.src = 'data/bukhari_links.js';
  sc.onload = function () {
    __linksLoading = false;
    var q = __linksQueue; __linksQueue = [];
    q.forEach(function (f) { try { f(); } catch (e) { showFail('أحاديث الآية', e); } });
  };
  sc.onerror = function () { __linksLoading = false; __linksQueue = []; };
  document.head.appendChild(sc);
}

function fillBukhari(host, s, a) {
  var box = host.querySelector('.ap-buk');
  if (!box) return;
  ensureLinks(function () {
    var L = (window.BUKHARI_LINKS && BUKHARI_LINKS.l) || {};
    var e = L[s + ':' + a];
    var hasH = e && e.h && e.h.length;
    var hasC = e && e.c && e.c.length;
    if (!hasH && !hasC) {
      box.innerHTML = '<div class="ap-none">لا يحيل حديث في صحيح البخاري إلى هذه الآية في هذه النسخة.</div>';
      return;
    }
    var html = '';
    if (hasH) {
      html += '<div class="ap-cap">من صحيح البخاري</div>';
      html += e.h.slice(0, 3).map(function (p) {
        return '<button class="ap-hd" data-bk-sec="' + p[1] + '" data-bk-num="' + p[0] + '">' +
          '<span class="ap-n">حديث <span class="dgt">' + ard(p[0]) + '</span> · ' + esc(p[2] || '') + '</span>' +
          '<span class="ap-s">' + esc(String(p[3] || '').slice(0, 130) + (String(p[3] || '').length > 130 ? '…' : '')) + '</span></button>';
      }).join('');
      if (e.h.length > 3) html += '<div class="tiny muted" style="margin:2px 0 6px">و' + ard(e.h.length - 3) + ' حديثًا آخر في الكتاب نفسه.</div>';
    }
    if (hasC) {
      html += '<div class="ap-cap">أبواب في البخاري تذكر هذه الآية</div>';
      html += e.c.slice(0, 3).map(function (c) {
        return '<button class="ap-ch" data-bk-sec="' + c[0] + '">' +
          '<span class="ap-s2">' + esc(c[1] || '') + '</span>' +
          '<span class="ap-s3">' + esc(c[2] || '') + '</span></button>';
      }).join('');
      if (e.c.length > 3) html += '<div class="tiny muted" style="margin:2px 0 6px">و' + ard(e.c.length - 3) + ' بابًا آخر.</div>';
    }
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('[data-bk-sec]'), function (b) {
      b.onclick = function () {
        openBukhariAt(+b.getAttribute('data-bk-sec'), b.getAttribute('data-bk-num'));
      };
    });
  });
}

/* فتح البخاري عند باب/حديث بعينه من لوح الآية */
function openBukhariAt(sec, num) {
  var goThere = function () {
    var bi = -1;
    for (var i = 0; i < LIB.length; i++) if (LIB[i].id === 'bukhari') { bi = i; break; }
    if (bi < 0) return;
    openBook('bukhari');
    openSection(sec);
    if (num) {
      setTimeout(function () {
        var t = el('h-' + num);
        if (t && t.scrollIntoView) t.scrollIntoView({block: 'center'});
        if (t) t.classList.add('hit');
      }, 80);
    }
  };
  if (window.LIBRARY) { LIB = window.LIBRARY; goThere(); return; }
  if (!libLoading) {
    libLoading = true;
    var sc = document.createElement('script');
    sc.src = 'data/library.js';
    sc.onload = function () { LIB = window.LIBRARY || []; goThere(); };
    document.head.appendChild(sc);
    return;
  }
  setTimeout(function () { if (window.LIBRARY) { LIB = window.LIBRARY; goThere(); } }, 400);
}

/* لوح واحد مفتوح تحت الآية */
function toggleAyahPanel(a) {
  var host = el('surah-body');
  if (!host) return;
  var old = host.querySelector('.aypanel');
  var same = old && +old.getAttribute('data-a') === a;
  if (old && old.parentNode) old.parentNode.removeChild(old);
  if (same) return;
  var badge = host.querySelector('.ay[data-ay="' + a + '"]');
  if (!badge) return;
  var d = document.createElement('div');
  d.className = 'aypanel';
  d.setAttribute('data-a', a);
  d.innerHTML = panelHTML(curSurah, a);
  badge.parentNode.insertBefore(d, badge.nextSibling);
  fillPanel(d, curSurah, a);
  setTimeout(function () {
    var top = d.offsetTop - 70;
    if (top > 0) host.scrollTop = top;
  }, 30);
}

/* لوح الآية: يُفتح تحت الصفحة التي يقرأ فيها، لا فوقها ولا مكانها */
function openVersePanel(s, a, quiet) {
  var body = el('surah-body');
  if (!body) return;
  var frame = body.querySelector('.mframe');
  if (!frame) return;
  var old = body.querySelector('.aypanel');
  if (old) old.parentNode.removeChild(old);
  var d = document.createElement('div');
  d.className = 'aypanel';
  d.setAttribute('data-s', s);
  d.setAttribute('data-a', a);
  d.innerHTML = panelHTML(s, a);
  frame.parentNode.insertBefore(d, frame.nextSibling);
  fillPanel(d, s, a);
  Array.prototype.forEach.call(body.querySelectorAll('.mayah.cur'), function (x) { x.classList.remove('cur'); });
  var hit = body.querySelector('.mayah[data-s="' + s + '"][data-a="' + a + '"]');
  if (hit) hit.classList.add('cur');
  if (!quiet) {
    setTimeout(function () {
      var top = d.offsetTop - 60;
      if (top > 0) body.scrollTop = top;
    }, 30);
  }
}
function closeVersePanel() {
  var body = el('surah-body');
  if (!body) return;
  var old = body.querySelector('.aypanel');
  if (old) old.parentNode.removeChild(old);
  Array.prototype.forEach.call(body.querySelectorAll('.mayah.cur'), function (x) { x.classList.remove('cur'); });
}

/* ---------- tafsir ---------- */
function tafsirSurah(s) {
  try { return (window.TAFSIR && TAFSIR.s && TAFSIR.s[String(s)]) || null; } catch (e) { return null; }
}
function tafsirFor(s, a) {
  var list = tafsirSurah(s);
  if (!list || !list.length) return null;
  for (var i = 0; i < list.length; i++) {
    if (a >= list[i][0] && a <= list[i][1]) return {p: list[i], exact: list[i][0] === a};
  }
  var best = null;
  for (var j = 0; j < list.length; j++) if (list[j][0] <= a) best = list[j];
  return best ? {p: best, exact: false, fallback: true} : null;
}
function rangeText(a, b) { return a === b ? ('الآية ' + arNum(a)) : ('الآيات ' + arNum(a) + '–' + arNum(b)); }
var __tafsirLoading = false, __tafsirQueue = [];
function ensureTafsir(cb) {
  if (window.TAFSIR) { cb(); return; }
  if (__tafsirLoading) { __tafsirQueue.push(cb); return; }
  __tafsirLoading = true;
  __tafsirQueue = [cb];
  var sc = document.createElement('script');
  sc.src = 'data/tafsir.js';
  sc.onload = function () {
    __tafsirLoading = false;
    var q = __tafsirQueue; __tafsirQueue = [];
    q.forEach(function (f) { try { f(); } catch (e) { showFail('التفسير', e); } });
  };
  sc.onerror = function () { __tafsirLoading = false; __tafsirQueue = []; toast('تعذّر تحميل التفسير'); };
  document.head.appendChild(sc);
}
function openTafsir(s, a) {
  curTafsir = {s: s, a: a};
  var tsb0 = el('tsheet-share'); if (tsb0) tsb0.style.display = 'block';
  if (!window.TAFSIR) {
    var hd0 = el('tsheet-h');
    if (hd0) {
      hd0.textContent = 'التفسير';
      el('tsheet-src').textContent = '';
      el('tsheet-body').innerHTML = '<div class="tsheet-note">جارٍ تجهيز التفسير…</div>';
      el('tsheet').classList.add('on');
    }
    ensureTafsir(function () { openTafsir(s, a); });
    return;
  }
  var hit = tafsirFor(s, a);
  var hd = el('tsheet-h'), src = el('tsheet-src'), body = el('tsheet-body');
  if (!hd) return;
  var surahName = (QURAN.surahs[s - 1] || {}).name || '';
  if (!hit) {
    hd.textContent = 'التفسير — سورة ' + surahName;
    src.textContent = (window.TAFSIR ? TAFSIR.src : '');
    body.innerHTML = '<div class="tsheet-note">لم يتيسر ربط تفسير هذه السورة في هذه النسخة من الكتاب. النص كامل في المصدر المذكور في شاشة المصادر.</div>';
  } else {
    var p = hit.p;
    hd.textContent = 'تفسير ' + rangeText(p[0], p[1]) + ' — سورة ' + surahName;
    src.textContent = (window.TAFSIR ? TAFSIR.src + ' · ' + TAFSIR.lic : '');
    var note = '';
    if (p[0] !== a) {
      note = '<div class="tsheet-note">لا يبدأ كلام ابن كثير على ' + rangeText(a, a) + ' مستقلاً في هذه النسخة؛ هذا المقطع يبدأ عند ' + rangeText(p[0], p[0]) + ' ويغطي ' + rangeText(p[0], p[1]) + '.</div>';
    }
    body.innerHTML = note + esc(p[2]);
  }
  el('tsheet').classList.add('on');
  arabize(el('tsheet'));
  body.scrollTop = 0;
}
function closeTafsir() { var t = el('tsheet'); if (t) t.classList.remove('on'); }
function pickAyah(hits) {
  var hd = el('tsheet-h'), src = el('tsheet-src'), body = el('tsheet-body');
  hd.textContent = 'آيات هذا السطر';
  src.textContent = 'اختر الآية لعرض تفسيرها';
  var list = hits.map(function (r) {
    return '<button data-tafsir="' + r[2] + ':' + r[3] + '">' + arNum(r[3]) + '</button>';
  }).join('');
  body.innerHTML = '<div class="ayahlist">' + list + '</div>';
  el('tsheet').classList.add('on');
}

/* ---------- listen / recitations ---------- */
var RECITERS = [
  {id:'ar.alafasy',            n:'مشاري العفاسي',      surah:true,  ayah:true},
  {id:'ar.abdulbasitmurattal', n:'عبد الباسط (مرتل)',  surah:true,  ayah:false},
  {id:'ar.abdullahbasfar',     n:'عبد الله بصفر',      surah:true,  ayah:false},
  {id:'ar.nasseralqatami',     n:'ناصر القطامي',       surah:true,  ayah:false},
  {id:'ar.yasseraldossari',    n:'ياسر الدوسري',       surah:true,  ayah:false},
  {id:'ar.husary',             n:'محمود الحصري',       surah:false, ayah:true},
  {id:'ar.minshawi',           n:'محمد المنشاوي',      surah:false, ayah:true},
  {id:'ar.mahermuaiqly',       n:'ماهر المعيقلي',      surah:false, ayah:true},
  {id:'ar.shaatree',           n:'أبو بكر الشاطري',    surah:false, ayah:true},
  {id:'ar.hudhaify',           n:'علي الحذيفي',        surah:false, ayah:true},
  {id:'ar.muhammadayyoub',     n:'محمد أيوب',          surah:false, ayah:true}
];
var CDN = 'https://cdn.islamic.network/quran/';
var reciter = get('fd_reciter', 'ar.alafasy');
var dlState = {};      /* name -> {done, total} */
var dlSet = {};        /* name -> bytes, downloaded files */
var AUD = null, AUD_STATE = {surah:0, playing:false};

function reciterObj(id) { for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i].id === id) return RECITERS[i]; return RECITERS[0]; }
function audioName(id, s) { return id.replace(/\./g, '_') + '_' + ('00' + s).slice(-3) + '.mp3'; }
function audioUrl(id, s) {
  var r = reciterObj(id);
  if (r.surah) return CDN + 'audio-surah/128/' + id + '/' + s + '.mp3';
  return '';
}
function refreshDownloads() {
  dlSet = {};
  try {
    if (B && B.dlList) {
      var o = JSON.parse(B.dlList() || '{}');
      for (var k in o) if (o.hasOwnProperty(k)) dlSet[k] = o[k];
    }
  } catch (e) {}
}
function isDownloaded(id, s) { return !!dlSet[audioName(id, s)]; }
function localPath(id, s) {
  try { if (B && B.dlPath) return B.dlPath(audioName(id, s)) || ''; } catch (e) {}
  return '';
}
function renderListen() {
  refreshDownloads();
  var r = reciterObj(reciter);
  var chips = RECITERS.map(function (x) {
    return '<button data-rec="' + x.id + '" class="' + (x.id === reciter ? 'on' : '') + '">' + esc(x.n) + '</button>';
  }).join('');
  var rows = QURAN.surahs.map(function (s, i) {
    var n = i + 1;
    var name = audioName(reciter, n);
    var st = dlState[name];
    var tag, cls = '';
    if (isDownloaded(reciter, n)) { tag = 'منزّلة'; cls = ' off'; }
    else if (st) { tag = st.total > 0 ? ard(Math.round(st.done / st.total * 100)) + '٪' : 'تنزيل…'; }
    else tag = 'غير منزّلة';
    var dlBtn = r.surah && !isDownloaded(reciter, n)
      ? '<button class="dl" data-dl="' + n + '">تنزيل</button>'
      : (isDownloaded(reciter, n) ? '<button class="dl" data-del="' + n + '">حذف</button>' : '');
    return '<div class="srow"><button class="pb" data-play="' + n + '">▶</button>' +
      '<div class="nm">' + esc(s.name) + '<div class="tiny muted">' + ard(s.ayahs) + ' آية</div></div>' +
      '<span class="tag' + cls + '">' + tag + '</span>' + dlBtn + '</div>';
  }).join('');
  el('listen-body').innerHTML =
    bheadHTML('listen') +
    '<div class="rec-chips">' + chips + '</div>' +
    (r.surah ? '' : '<div class="tiny muted" style="margin:4px 0 8px">هذا القارئ متاح آية بآية فقط على الشبكة، والتنزيل متاح للقراء الذين تظهر لهم علامة التنزيل.</div>') +
    '<div class="card" style="padding:2px 14px">' + rows + '</div>' +
    '<div class="tiny muted" style="margin-top:10px">مصدر التلاوات: cdn.islamic.network — Islamic Network، وشروطهم تسمح بالبث والتنزيل للاستعمال الشخصي والتعليمي.</div>';

  Array.prototype.forEach.call(el('listen-body').querySelectorAll('[data-rec]'), function (b) {
    b.onclick = function () { reciter = b.getAttribute('data-rec'); set('fd_reciter', reciter); renderListen(); };
  });
  Array.prototype.forEach.call(el('listen-body').querySelectorAll('[data-play]'), function (b) {
    b.onclick = function () { playSurah(+b.getAttribute('data-play')); };
  });
  Array.prototype.forEach.call(el('listen-body').querySelectorAll('[data-dl]'), function (b) {
    b.onclick = function () { startDownload(+b.getAttribute('data-dl')); };
  });
  Array.prototype.forEach.call(el('listen-body').querySelectorAll('[data-del]'), function (b) {
    b.onclick = function () {
      var n = +b.getAttribute('data-del');
      try { if (B && B.dlDelete) B.dlDelete(audioName(reciter, n)); } catch (e) {}
      refreshDownloads(); renderListen();
    };
  });
}
function startDownload(n) {
  var r = reciterObj(reciter);
  if (!r.surah) { toast('التنزيل متاح للسور الكاملة فقط'); return; }
  var name = audioName(reciter, n);
  if (!B || !B.dlStart) { toast('التنزيل غير متاح'); return; }
  dlState[name] = {done: 0, total: 0};
  try { B.dlStart(audioUrl(reciter, n), name); } catch (e) { toast('تعذّر بدء التنزيل'); }
  renderListen();
}
window.onDl = function (name, done, total) {
  dlState[name] = {done: done, total: total};
  var rows = el('listen-body');
  if (rows && document.getElementById('scr-listen').classList.contains('on')) {
    var idx = name.split('_').pop().replace('.mp3', '');
    var b = rows.querySelector('[data-dl="' + (+idx) + '"]');
    if (b) b.textContent = total > 0 ? ard(Math.round(done / total * 100)) + '٪' : 'تنزيل…';
  }
};
window.onDlDone = function (name) { delete dlState[name]; refreshDownloads(); if (el('listen-body')) renderListen(); toast('تم التنزيل'); };
window.onDlFail = function (name, msg) { delete dlState[name]; refreshDownloads(); if (el('listen-body')) renderListen(); toast('فشل التنزيل'); };
function audioEl() {
  if (!AUD) {
    AUD = document.getElementById('fdaudio');
    if (!AUD) {
      AUD = document.createElement('audio');
      AUD.id = 'fdaudio';
      AUD.preload = 'none';
      document.body.appendChild(AUD);
    }
  }
  return AUD;
}
function playSurah(n) {
  var a = audioEl();
  var local = localPath(reciter, n);
  var src = local || audioUrl(reciter, n);
  if (!src) { toast('لا يوجد ملف صوتي لهذا القارئ'); return; }
  try { a.pause(); } catch (e) {}
  a.src = src;
  /* يرجعلها من نفس المكان اللي وقف عنده، لو نفس السورة */
  var saved = audPos();
  if (saved && saved.s === n && saved.t > 5) {
    var once = function () {
      a.removeEventListener('loadedmetadata', once);
      try { if (a.duration && saved.t < a.duration - 3) a.currentTime = saved.t; } catch (e) {}
      updatePlayer();
    };
    a.addEventListener('loadedmetadata', once);
  }
  a.play().then(function () {
    AUD_STATE = {surah: n, playing: true};
    updatePlayer();
  }).catch(function () { toast('تعذّر التشغيل، تحقق من الاتصال'); });
  AUD_STATE = {surah: n, playing: true};
  updatePlayer();
  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: 'سورة ' + QURAN.surahs[n - 1].name,
        artist: reciterObj(reciter).n,
        album: 'فاهم دينك'
      });
      navigator.mediaSession.setActionHandler('play', function () { a.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { a.pause(); });
      navigator.mediaSession.setActionHandler('stop', function () { stopAudio(); });
    }
  } catch (e) {}
}
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  return ard(two(Math.floor(sec / 60)) + ':' + two(sec % 60));
}
function audPos() { return get('fd_aud_pos', null); }
function savePos() {
  try {
    var a = audioEl();
    if (!AUD_STATE.surah || !a.duration || !isFinite(a.duration)) return;
    set('fd_aud_pos', {s: AUD_STATE.surah, t: Math.floor(a.currentTime), r: reciter});
  } catch (e) {}
}
function updatePlayer() {
  var bar = el('fdplayer');
  if (!bar) return;
  var on = AUD_STATE.surah > 0;
  bar.classList.toggle('on', on);
  if (!on) return;
  el('fp-title').textContent = 'سورة ' + QURAN.surahs[AUD_STATE.surah - 1].name;
  var local = !!localPath(reciter, AUD_STATE.surah);
  el('fp-sub').textContent = reciterObj(reciter).n + ' · ' + (local ? 'من الجهاز' : 'بث من الشبكة');
  var a = audioEl(), tt = el('fp-time');
  if (tt) {
    tt.textContent = (a.duration && isFinite(a.duration))
      ? fmtTime(a.currentTime) + ' / ' + fmtTime(a.duration)
      : fmtTime(a.currentTime);
  }
  el('fp-toggle').textContent = AUD_STATE.playing ? '❚❚' : '▶';
}
function stopAudio() {
  savePos();
  try { var a = audioEl(); a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {}
  AUD_STATE = {surah: 0, playing: false};
  updatePlayer();
}
function bindPlayer() {
  var t = el('fp-toggle'), c = el('fp-close');
  if (t) t.onclick = function () {
    var a = audioEl();
    if (AUD_STATE.playing) { a.pause(); AUD_STATE.playing = false; }
    else { a.play(); AUD_STATE.playing = true; }
    updatePlayer();
  };
  if (c) c.onclick = stopAudio;
  var a = audioEl();
  var lastSave = 0;
  a.addEventListener('timeupdate', function () {
    var p = el('fp-progress');
    if (p && a.duration) p.style.width = (a.currentTime / a.duration * 100) + '%';
    var tt = el('fp-time');
    if (tt && a.duration && isFinite(a.duration)) tt.textContent = fmtTime(a.currentTime) + ' / ' + fmtTime(a.duration);
    var now = Date.now();
    if (now - lastSave > 5000) { lastSave = now; savePos(); }
  });
  a.addEventListener('loadedmetadata', function () { updatePlayer(); });
  /* الشريط: اضغط أو اسحب لأي مكان في السورة */
  var bar = el('fp-bar');
  if (bar) {
    var seekTo = function (ev) {
      if (!a.duration || !isFinite(a.duration)) return;
      var r = bar.getBoundingClientRect();
      var f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      try { a.currentTime = f * a.duration; } catch (e) {}
      var p = el('fp-progress');
      if (p) p.style.width = (f * 100) + '%';
      var tt = el('fp-time');
      if (tt) tt.textContent = fmtTime(a.currentTime) + ' / ' + fmtTime(a.duration);
    };
    bar.addEventListener('pointerdown', function (ev) {
      seekTo(ev);
      var move = function (e2) { seekTo(e2); };
      var up = function () {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
        savePos();
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
    });
  }
  a.addEventListener('ended', function () {
    var n = AUD_STATE.surah;
    if (rdRepeat && n) { playSurah(n); return; }
    if (n && n < 114) playSurah(n + 1); else stopAudio();
  });
  a.addEventListener('pause', function () { AUD_STATE.playing = false; savePos(); updatePlayer(); });
  a.addEventListener('play', function () { AUD_STATE.playing = true; updatePlayer(); });
}

/* ---------- adhkar ---------- */
var FEATURED = ['أذكار الصباح والمساء', 'أذكار النوم', 'أذكار الاستيقاظ من النوم', 'الأذكار بعد السلام من الصلاة'];
function chapterByTitle(t) {
  for (var i = 0; i < ADHKAR.length; i++) if (ADHKAR[i].t === t) return {i: i, d: ADHKAR[i]};
  return null;
}
function renderAdhkar() {
  var cards = FEATURED.map(function (title) {
    var c = chapterByTitle(title); if (!c) return '';
    var done = (progress[c.i] || []).length;
    return '<button class="cat" data-chapter="' + c.i + '">' +
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="4" r="1.9"/><circle cx="19" cy="8" r="1.9"/><circle cx="21" cy="15" r="1.9"/><circle cx="16" cy="21" r="1.9"/><circle cx="8" cy="21" r="1.9"/><circle cx="3" cy="15" r="1.9"/><circle cx="5" cy="8" r="1.9"/></svg>' +
      '<div class="ct">' + esc(title) + '</div>' +
      '<div class="cc">' + done + ' من ' + c.d.i.length + '</div></button>';
  }).join('');

  var all = ADHKAR.map(function (c, i) {
    return '<button class="lrow" data-chapter="' + i + '"><div><div class="nm">' + esc(c.t) + '</div>' +
      '<div class="sub">' + c.i.length + ' ذكر</div></div><span style="color:rgba(11,33,72,.3)">›</span></button>';
  }).join('');

  var wird = chapterByTitle('أذكار الصباح والمساء');
  var done = wird ? (progress[wird.i] || []).length : 0;
  var pct = wird ? Math.round(done / wird.d.i.length * 100) : 0;

  el('adhkar-body').innerHTML =
    bheadHTML('adhkar') +
    (wird ? '<div class="card hero"><div class="row"><div><div class="kicker" style="color:rgba(247,236,208,.6)">وردك اليوم</div>' +
      '<div style="font-family:Kufi;font-size:19px;color:var(--goldl)">أذكار الصباح والمساء</div>' +
      '<div class="small" style="color:rgba(247,236,208,.75)">' + done + ' من ' + wird.d.i.length + '</div></div>' +
      '<div class="badge" style="color:var(--goldl);border-color:rgba(233,203,134,.6)">' + ard(pct) + '٪</div></div></div>' : '') +
    '<button class="lrow" data-go="worship" style="margin-bottom:10px"><div><div class="nm">تذكير بالأذكار</div>'
    '<div class="sub">تنبيه لصباحك ومسائك ونومك</div></div><span style="color:rgba(11,33,72,.3)">›</span></button>' +
    '<div class="grid2">' + cards + '</div>' +
    '<h2 style="margin-top:6px">كل الأبواب</h2>' +
    '<div class="card" style="padding:2px 10px">' + all + '</div>';
}

function qb(t) { return String(t).replace(/\{/g, '\uFD3F').replace(/\}/g, '\uFD3E'); }
function openChapter(i) {
  var c = ADHKAR[i]; if (!c) return;
  var doneList = progress[i] || [];
  var items = c.i.map(function (it, j) {
    var done = doneList.indexOf(j) >= 0;
    return '<div class="card" id="dh' + j + '">' +
      '<div class="mushaf" style="font-size:19px;line-height:1.95;text-align:right">' + esc(qb(it.x)) + '</div>' +
      (it.f ? '<div class="tiny muted" style="margin-top:6px">' + esc(it.f) + '</div>' : '') +
      '<div class="row" style="margin-top:10px">' +
        (it.c > 1 ? '<span class="badge">' + it.c + ' مرات</span>' : '<span></span>') +
        '<button class="chip' + (done ? ' on' : '') + '" data-dh="' + j + '" data-c="' + it.c + '">' +
        (done ? '✓ تم' : 'تم') + '</button>' +
      '</div></div>';
  }).join('');

  el('chapter-body').innerHTML =
    '<div class="head"><button class="back" onclick="go(\'adhkar\')">› الأذكار</button>' +
    '<div class="center" style="font-family:Kufi;font-size:16px">' + esc(c.t) + '</div><div style="width:52px"></div></div>' +
    items;

  go('chapter');
  Array.prototype.forEach.call(el('chapter-body').querySelectorAll('[data-dh]'), function (b) {
    b.onclick = function () {
      var j = +b.getAttribute('data-dh');
      var list = progress[i] || (progress[i] = []);
      var at = list.indexOf(j);
      if (at >= 0) list.splice(at, 1); else list.push(j);
      set('fd_prog_' + todayKey(), progress);
      b.classList.toggle('on', at < 0);
      b.textContent = at < 0 ? '✓ تم' : 'تم';
      if (at < 0 && B && B.vibrate) { try { B.vibrate(18); } catch (e) {} }
    };
  });
}

/* ---------- tasbih ---------- */
var DHIKRS = ['سبحان الله', 'الحمد لله', 'الله أكبر', 'لا إله إلا الله', 'أستغفر الله'];
function renderTasbih() {
  var pct = Math.min(100, Math.round(tasbih.n / tasbih.target * 100));
  el('tasbih-body').innerHTML =
    '<div class="center"><h1>المسبحة</h1>' +
    '<div style="font-size:17px;color:var(--goldl);margin-top:2px">' + DHIKRS[tasbih.d] + '</div></div>' +
    '<div class="dial" id="dial" style="background:conic-gradient(var(--gold) 0deg ' + (pct * 3.6) + 'deg,rgba(201,162,74,.16) ' + (pct * 3.6) + 'deg 360deg)">' +
      '<div class="in"><div class="cnt" id="tcount">' + tasbih.n + '</div>' +
      '<div class="small dim" style="margin-top:4px">من ' + tasbih.target + '</div></div></div>' +
    '<div class="chips">' + DHIKRS.map(function (d, i) {
      return '<button class="chip' + (i === tasbih.d ? ' on' : '') + '" data-d="' + i + '">' + d + '</button>';
    }).join('') + '</div>' +
    '<div class="btns" style="margin-top:8px">' +
      '<button class="btn" id="treset">تصفير</button>' +
      '<button class="btn pri" id="ttarget">الهدف ' + tasbih.target + '</button></div>';

  var dial = el('dial');
  dial.onclick = function () {
    tasbih.n++; set('fd_tasbih', tasbih);
    el('tcount').textContent = tasbih.n;
    var p = Math.min(100, Math.round(tasbih.n / tasbih.target * 100));
    dial.style.background = 'conic-gradient(var(--gold) 0deg ' + (p * 3.6) + 'deg,rgba(201,162,74,.16) ' + (p * 3.6) + 'deg 360deg)';
    if (B && B.vibrate) { try { B.vibrate(12); } catch (e) {} }
    if (tasbih.n === tasbih.target) toast('تم الورد، تقبل الله');
  };
  el('treset').onclick = function () { tasbih.n = 0; set('fd_tasbih', tasbih); renderTasbih(); };
  el('ttarget').onclick = function () {
    var opts = [33, 100, 1000];
    tasbih.target = opts[(opts.indexOf(tasbih.target) + 1) % opts.length];
    tasbih.n = 0; set('fd_tasbih', tasbih); renderTasbih();
  };
  Array.prototype.forEach.call(el('tasbih-body').querySelectorAll('[data-d]'), function (b) {
    b.onclick = function () { tasbih.d = +b.getAttribute('data-d'); set('fd_tasbih', tasbih); renderTasbih(); };
  });
}

function doCopy(text) {
  if (B && B.copy) { try { B.copy(text); toast('تم النسخ'); return; } catch (e) {} }
  try {
    var ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); document.body.removeChild(ta); toast('تم النسخ');
  } catch (e) { toast('تعذّر النسخ'); }
}
function doShare(text) {
  if (B && B.share) { try { B.share(text); return; } catch (e) {} }
  doCopy(text);
}
/* بطاقة المشاركة: صورة من الجهة الأصلية؛ وإن تعذّرت رجعنا للنص */
function shareAyahCard(s, a) {
  shareCard(ayahText(s, a), QURAN.surahs[s - 1].name, a);
}
function shareCard(text, surahName, ayah) {
  if (B && B.shareCard) {
    try {
      var r = B.shareCard(text, surahName || '', ayah || 0);
      if (r === 'ok') return;
      if (r === 'empty') { toast('لا يوجد نص للمشاركة'); return; }
    } catch (e) {}
  }
  doShare('﴿' + text + '﴾\nسورة ' + (surahName || '') + ' · الآية ' + (ayah || ''));
}

/* ---------- about ---------- */
/* الموقع ليس جاهزًا بعد. عندما يصبح جاهزًا: ضع الرابط الحقيقي هنا، فيظهر سطر
   «الموقع» تحت حقوق التصميم. لا تُكتب أي عناوين مؤقتة. */
var SITE_URL = '';

function renderAbout() {
  el('about-body').innerHTML =
    '<div class="center" style="margin-top:8px">' +
      '<img src="img/logo.png" style="width:96px;height:96px;border-radius:50%;box-shadow:0 8px 22px rgba(2,16,47,.2)">' +
      '<div style="font-family:Kufi;font-size:22px;margin-top:8px">فاهم دينك</div>' +
      (B && B.version ? '<div class="tiny muted">الإصدار ' + B.version() + '</div>' : '') + '</div>' +

    '<div class="card" style="margin-top:10px">' +
      '<div class="tiny" style="color:var(--goldd);letter-spacing:.5px">حقوق التصميم</div>' +
      '<div style="font-family:Kufi;font-size:17px;margin-top:6px">أحمد جاد — مجرد عابر سبيل</div>' +
      (SITE_URL ? '<div class="small" style="margin-top:8px">الموقع: <a href="' + SITE_URL + '" style="color:var(--goldd)">' + SITE_URL.replace(/^https?:\/\//, '') + '</a></div>' : '') +
    '</div>' +

    '<div class="card"><div class="row"><b>مجاني بالكامل</b><span>✓</span></div>' +
      '<div class="small muted">بدون إعلانات وبدون حساب وبدون اشتراك.</div></div>' +
    '<div class="card"><div class="row"><b>يعمل بدون إنترنت</b><span>✓</span></div>' +
      '<div class="small muted">القرآن والتفسير والأذكار والمكتبة والمواقيت والقبلة محفوظة على جهازك وتعمل في وضع الطيران.</div>' +
      '<div class="small muted" style="margin-top:6px">الشيء الوحيد الذي يحتاج اتصالًا هو الابتهالات؛ أما التلاوات فتُنزَّل مرة ثم تُقرأ بدون إنترنت.</div></div>' +
    '<div class="card"><div class="row"><b>خصوصيتك محفوظة</b><span>✓</span></div>' +
      '<div class="small muted">لا حساب ولا إعلانات ولا تتبّع، ولا نجمع أي بيانات عن استخدامك.</div>' +
      '<div class="small muted" style="margin-top:6px">موقعك يُستخدم على الجهاز فقط لحساب المواقيت والقبلة، ولا يُرسل إلى أي جهة.</div>' +
      '<div class="small muted" style="margin-top:6px">الابتهالات تُبثّ من أرشيف الإنترنت العام (archive.org)، فخوادم الأرشيف ترى الطلب كما تراه أي جهة تفتح لها صفحة. والتلاوات تُنزَّل عند طلبها ثم تُقرأ بدون إنترنت.</div></div>' +

    '<h2 style="margin-top:4px">المصادر والرخص</h2>' +
    '<div class="card tiny muted" style="line-height:1.95">' +
      '<b style="color:var(--ink)">القرآن</b><br>' +
      'نص القرآن وفهرسه: مشروع تنزيل — tanzil.net — نص عثماني لا يُعدّل، برخصة <span data-noar>CC BY 3.0</span>.<br>' +
      'صفحات المصحف: مصحف المدينة النبوية، مجمع الملك فهد لطباعة المصحف الشريف، نسخة ١٤٤١هـ، رواية حفص، وإحداثيات الآيات من quran-svg برخصة <span data-noar>CC BY 4.0</span>.<br>' +
      'خط المصحف: مجمع الملك فهد لطباعة المصحف الشريف، رواية حفص. وخط العرض: Amiri Quran برخصة <span data-noar>SIL OFL 1.1</span>.<br><br>' +
      '<b style="color:var(--ink)">المواقيت والقبلة</b><br>' +
      'حساب المواقيت والقبلة: مكتبة Adhan (MIT)، ويُحسب على الجهاز من موقعك دون إنترنت.<br>' +
      'صوت الأذان: تسجيل من ويكيميديا كومنز برخصة <span data-noar>CC0</span>.<br><br>' +
      '<b style="color:var(--ink)">الحديث والتفسير</b><br>' +
      'كتب الحديث: hadith-api برخصة Unlicense، والنص أصله من المدونة الشاملة.<br>' +
      'رياض الصالحين وبلوغ المرام: OpenITI برخصة <span data-noar>CC BY-NC-SA 4.0</span> (غير تجاري، وبالمثل).<br>' +
      'تفسير ابن كثير: نسخة الشاملة ٨٤٧٣ عبر مشروع OpenITI برخصة <span data-noar>CC BY-NC-SA 4.0</span> (غير تجاري، وبالمثل).<br>' +
      'هاتان الرخصتان تشترطان أن يبقى التطبيق غير تجاري، ولذلك لا إعلانات ولا تبرعات ولا نسخة مدفوعة.<br><br>' +
      '<b style="color:var(--ink)">الصوت</b><br>' +
      'التلاوات: شبكة Islamic Network عبر cdn.islamic.network، وشروطهم تسمح بالبث والتنزيل للاستعمال الشخصي والتعليمي وتطلب حفظ الملفات على الجهاز. التلاوات تبقى ملك أصحابها، وإذا صار التطبيق تجاريًا فقد يطلب القراء إزالتها.<br>' +
      'الابتهالات: ١٥ تسجيلًا لستة منشدين من أرشيف الإنترنت (archive.org)، كل عنصر في مصدره موسوم صراحة بأنه ملك عام أو <span data-noar>CC0</span>، وتُبثّ من الأرشيف عند الطلب ولا تُحفظ على الجهاز.<br><br>' +
      '<b style="color:var(--ink)">الخطوط</b><br>' +
      'Noto (<span data-noar>SIL OFL 1.1</span>)، وAmiri Quran حقوق ٢٠١٠-٢٠٢٢ لمشروع أميري برخصة <span data-noar>SIL OFL 1.1</span>، ونص الرخصة في ملف OFL.txt داخل التطبيق.' +
    '</div>' +
    '<div class="center tiny muted" style="margin-top:auto;padding:10px 0">فاهم دينك · مجرد عابر سبيل</div>';
}

/* ---------- city ---------- */
function renderCityList() {
  el('citylist').innerHTML = CITIES.map(function (c, i) {
    return '<button data-city="' + i + '">' + esc(c.n) + '</button>';
  }).join('');
  Array.prototype.forEach.call(el('citylist').querySelectorAll('[data-city]'), function (b) {
    b.onclick = function () {
      var c = CITIES[+b.getAttribute('data-city')];
      city = {n: c.n, la: c.la, lo: c.lo};
      set('fd_city', city); timesCache = {}; qiblaBearing = null; pushCtx();
      if (adhanOn) setTimeout(scheduleAdhan, 50);
      closeCity(); render(current); toast('تم اختيار ' + c.n);
    };
  });
}

/* ---------- bridge events ---------- */
window.onLocation = function (json) {
  try {
    var o = JSON.parse(json);
    if (o && o.lat) {
      city = {n: 'موقعي الحالي', la: o.lat, lo: o.lon};
      set('fd_city', city); timesCache = {}; qiblaBearing = null; pushCtx();
      if (adhanOn) setTimeout(scheduleAdhan, 50);
      closeCity(); render(current); toast('تم استخدام موقعك');
    }
  } catch (e) {}
};
window.onLocationDenied = function () { toast('لم يُسمح بالموقع، اختر مدينتك من القائمة'); };







/* ayah counts: 1 آية · 2 آيتان · 3-10 آيات · 11+ آية */
function ayahCount(n) {
  if (n === 1) return 'آية واحدة';
  if (n === 2) return 'آيتان';
  if (n >= 3 && n <= 10) return ard(n) + ' آيات';
  return ard(n) + ' آية';
}


/* ---------- الأربعون النووية ---------- */
function renderArbain() {
  var list = window.ARBAIN || [];
  el('arbain-body').innerHTML = bheadHTML('arbain') +
    '<div class="center tiny muted" style="padding:2px 14px 8px;line-height:1.9">' +
      'متن الإمام يحيى بن شرف النووي رحمه الله، بأسانيده وتخريجه كما أثبته.' +
    '</div>' +
    list.map(function (h) {
      return '<div class="card" style="padding:12px 14px">' +
        '<div class="row" style="margin-bottom:6px"><div class="hnum dgtm">' + ard(h.n) + '</div>' +
        (h.s ? '<span class="chip dgtm" style="font-size:11.5px;color:var(--goldd)">' + esc(h.s) + '</span>' : '') + '</div>' +
        '<div class="htxt">' + esc(h.t) + '</div></div>';
    }).join('');
}

/* ---------- حفظ القرآن ---------- */
var HIFZ = get('fd_hifz', {});
function hifzTotals() {
  var done = 0, doing = 0, all = 0;
  QURAN.surahs.forEach(function (s, i) {
    var st = HIFZ[i + 1] || 0;
    all += s.ayahs;
    if (st === 2) done += s.ayahs; else if (st === 1) doing += s.ayahs;
  });
  return {done: done, doing: doing, all: all};
}

/* ---------- الختمة: a reading plan over the 604 printed pages ---------- */
/* الصفحة اللي بيقرأها فعلًا تدخل الختمة لوحدها — مرة واحدة في اليوم لكل صفحة،
   وبس لو فيه خطة ختمة قائمة، فمش بنخترع ختمة لحد ما يبدأها بنفسه */
var autoKhatma = get('fd_autokhatma', true);
function khatmaMarkPage(p) {
  if (!autoKhatma) return;
  var k = get('fd_khatma', null);
  if (!k) return;
  var today = todayKey();
  var day = get('fd_khatma_day', null);
  if (!day || day.d !== today || !day.pages) day = {d: today, pages: []};
  if (day.pages.indexOf(p) >= 0) return;
  day.pages.push(p);
  set('fd_khatma_day', day);
  k.read = Math.min(604, (k.read | 0) + 1);
  set('fd_khatma', k);
  if (current === 'khatma') renderKhatma();
}
function khatmaState() {
  var k = get('fd_khatma', null);
  if (!k) { k = {start: todayKey(), perDay: 20, read: 0}; set('fd_khatma', k); }
  return k;
}
function daysBetween(a, b) {
  var d1 = new Date(a + 'T00:00:00'), d2 = new Date(b + 'T00:00:00');
  return Math.round((d2 - d1) / 86400000);
}
function renderKhatma() {
  var k = khatmaState();
  var per = Math.max(1, k.perDay | 0);
  var days = Math.ceil(604 / per);
  var today = Math.max(0, daysBetween(k.start, todayKey()) + 1);
  var target = Math.min(604, today * per);
  var pct = Math.round(Math.min(k.read, 604) / 604 * 100);
  var behind = Math.max(0, target - k.read);
  var left = Math.max(0, 604 - k.read);
  var leftDays = Math.ceil(left / per);
  el('khatma-body').innerHTML = bheadHTML('khatma') +
    '<div class="card hero" style="padding:14px 16px">' +
      '<div class="kicker" style="color:rgba(247,236,208,.66)">تقدم الختمة</div>' +
      '<div class="dgtm" style="font-size:22px;color:var(--goldl)">' + ard(k.read) + ' من ' + ard(604) + ' صفحة</div>' +
      '<div style="height:8px;border-radius:6px;background:rgba(247,236,208,.18);overflow:hidden;margin-top:8px">' +
        '<div style="height:100%;width:' + pct + '%;background:var(--goldl)"></div></div>' +
      '<div class="tiny" style="color:rgba(247,236,208,.7);margin-top:6px">' + ard(pct) + '٪</div>' +
    '</div>' +
    '<div class="card" style="padding:4px 14px">' +
      '<div class="row"><span>الورد اليومي</span><span class="chip dgtm" id="kh-per">' + ard(per) + ' صفحة</span></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>اليوم</span><span class="dgtm">' + ard(today) + ' من ' + ard(days) + '</span></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>المطلوب اليوم</span><span class="dgtm">حتى الصفحة ' + ard(target) + '</span></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>المتبقي</span><span class="dgtm">' + ard(left) + ' صفحة · ' + ard(leftDays) + ' يوم</span></div>' +
    '</div>' +
    (behind > 0 && today > 1 ? '<div class="center tiny" style="color:var(--goldd);padding:2px 12px 6px">متأخر بـ ' + ard(behind) + ' صفحة عن الخطة</div>' : '') +
    '<div class="row" style="gap:8px;padding:0 4px">' +
      '<button class="chip" id="kh-add" style="flex:1;padding:11px">قرأت ' + ard(per) + ' صفحة</button>' +
      '<button class="chip" id="kh-reset" style="flex:1;padding:11px">ابدأ من جديد</button>' +
    '</div>' +
    '<div class="card"><div class="row"><div><div class="nm">تعليم الصفحة تلقائيًا</div>' +
      '<div class="tiny muted" style="margin-top:4px;line-height:1.8">لما تقلب صفحة في المصحف تتسجّل لوحدها في ختمتك.</div></div>' +
      '<span class="sw' + (autoKhatma ? ' on' : '') + '" id="kh-auto"><i></i></span></div></div>' +
    '<div class="center tiny muted" style="padding:10px 12px;line-height:1.9">الصفحات هي صفحات المصحف المطبوع، ٦٠٤ صفحة. تُحفظ خطتك على الجهاز.</div>';
  el('kh-per').onclick = function () {
    var opts = [5, 10, 15, 20, 30, 60];
    k.perDay = opts[(opts.indexOf(per) + 1) % opts.length];
    set('fd_khatma', k);
    renderKhatma();
  };
  el('kh-add').onclick = function () {
    k.read = Math.min(604, k.read + per);
    set('fd_khatma', k);
    toast('تم تسجيل ' + ard(per) + ' صفحة');
    renderKhatma();
  };
  el('kh-reset').onclick = function () {
    set('fd_khatma', {start: todayKey(), perDay: k.perDay, read: 0});
    set('fd_khatma_day', null);
    renderKhatma();
  };
  var ka = el('kh-auto');
  if (ka) ka.onclick = function () {
    autoKhatma = !autoKhatma; set('fd_autokhatma', autoKhatma);
    toast(autoKhatma ? 'الصفحات هتتسجل لوحدها' : 'التسجيل التلقائي مقفول');
    renderKhatma();
  };
}

/* ---------- قضاء الفوائت: what is owed and what has been made up ---------- */
function qadaState() {
  var q = get('fd_qada', null);
  if (!q) { q = {fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, witr: 0}; set('fd_qada', q); }
  return q;
}
function renderQada() {
  var q = qadaState();
  var keys = [['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء'], ['witr', 'الوتر']];
  var total = 0;
  keys.forEach(function (p) { total += q[p[0]] || 0; });
  var rows = keys.map(function (p) {
    var n = q[p[0]] || 0;
    return '<div class="row" style="padding:9px 0"><span>' + p[1] + '</span>' +
      '<span style="display:flex;align-items:center;gap:8px">' +
        '<button class="chip dgtm" data-qminus="' + p[0] + '" style="min-width:34px">−</button>' +
        '<span class="dgtm" style="min-width:26px;text-align:center">' + ard(n) + '</span>' +
        '<button class="chip dgtm" data-qplus="' + p[0] + '" style="min-width:34px">+</button>' +
      '</span></div>';
  }).join('');
  el('qada-body').innerHTML = bheadHTML('qada') +
    '<div class="card hero" style="padding:14px 16px">' +
      '<div class="kicker" style="color:rgba(247,236,208,.66)">الباقي عليك</div>' +
      '<div class="dgtm" style="font-size:22px;color:var(--goldl)">' + (total ? ard(total) + ' صلاة' : 'لا شيء') + '</div>' +
    '</div>' +
    '<div class="card" style="padding:4px 14px">' + rows + '</div>' +
    '<div class="center tiny muted" style="padding:10px 12px;line-height:1.9">سجّل ما فاتك، وامسح ما قضيته. السجل على الجهاز وحده.</div>';
  Array.prototype.forEach.call(el('qada-body').querySelectorAll('[data-qplus],[data-qminus]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-qplus') || b.getAttribute('data-qminus');
      var d = b.getAttribute('data-qplus') ? 1 : -1;
      q[k] = Math.max(0, (q[k] || 0) + d);
      set('fd_qada', q);
      renderQada();
    };
  });
}

/* ---------- حديث اليوم: one of the forty, by the day ---------- */
function renderHadithDay() {
  var list = window.ARBAIN || [];
  if (!list.length) { el('hadith-body').innerHTML = bheadHTML('hadith'); return; }
  var day = Math.floor((new Date(todayKey() + 'T00:00:00') - new Date('2026-01-01T00:00:00')) / 86400000);
  var idx = ((day % list.length) + list.length) % list.length;
  var h = list[idx];
  el('hadith-body').innerHTML = bheadHTML('hadith') +
    '<div class="card" style="padding:12px 14px">' +
      '<div class="row" style="margin-bottom:6px"><div class="hnum dgtm">' + ard(h.n) + '</div>' +
      (h.s ? '<span class="chip dgtm" style="font-size:11.5px;color:var(--goldd)">' + esc(h.s) + '</span>' : '') + '</div>' +
      '<div class="htxt">' + esc(h.t) + '</div></div>' +
    '<div class="center tiny muted" style="padding:2px 12px 8px">من الأربعين النووية · حديث ' + ard(h.n) + ' من ' + ard(list.length) + '</div>' +
    '<button class="chip" data-go="arbain" style="width:100%;padding:11px">الأربعون النووية كاملة</button>';
}

function renderHifz() {
  var t = hifzTotals();
  var pct = Math.round(t.done / t.all * 100);
  var rows = QURAN.surahs.map(function (s, i) {
    var st = HIFZ[i + 1] || 0;
    var label = st === 2 ? 'محفوظة' : (st === 1 ? 'قيد الحفظ' : 'لم تبدأ');
    return '<button class="lrow" data-hifz="' + (i + 1) + '">' +
      '<div><div class="nm">' + esc(s.name) + '</div>' +
      '<div class="sub dgtm" style="font-size:12.5px">' + ayahCount(s.ayahs) + '</div></div>' +
      '<span class="chip dgtm" style="font-size:12px;color:' + (st === 2 ? 'var(--okd)' : 'var(--goldd)') + '">' + label + '</span></button>';
  }).join('');
  el('hifz-body').innerHTML = bheadHTML('hifz') +
    '<div class="card hero" style="padding:14px 16px">' +
      '<div class="kicker" style="color:rgba(247,236,208,.66)">المحفوظ</div>' +
      '<div class="dgtm" style="font-size:22px;color:var(--goldl)">' + ard(t.done) + ' من ' + ard(t.all) + ' آية</div>' +
      '<div style="height:8px;border-radius:6px;background:rgba(247,236,208,.18);overflow:hidden;margin-top:8px">' +
        '<div style="height:100%;width:' + pct + '%;background:var(--goldl)"></div></div>' +
      '<div class="tiny" style="color:rgba(247,236,208,.7);margin-top:6px">' + ard(pct) + '٪' +
        (t.doing ? ' · قيد الحفظ ' + ayahCount(t.doing) : '') + '</div>' +
    '</div>' +
    '<div class="center tiny muted" style="padding:2px 12px 8px">اضغط السورة لتبديل حالتها: لم تبدأ ← قيد الحفظ ← محفوظة</div>' +
    '<div class="card" style="padding:4px 10px">' + rows + '</div>';
  Array.prototype.forEach.call(el('hifz-body').querySelectorAll('[data-hifz]'), function (b) {
    b.onclick = function () {
      var n = +b.getAttribute('data-hifz');
      HIFZ[n] = ((HIFZ[n] || 0) + 1) % 3;
      if (!HIFZ[n]) delete HIFZ[n];
      set('fd_hifz', HIFZ);
      render('hifz');
    };
  });
}

/* ---------- الورد ---------- */
var WIRD = get('fd_wird', {log: {}, target: 10});
var wirdTick = null, wirdStarted = 0;
function dayKey(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function wirdSeconds(k) { return Math.round((WIRD.log[k] || 0)); }
function wirdStreak() {
  var n = 0, d = new Date();
  if (wirdSeconds(dayKey(d)) < 60) d = new Date(d.getTime() - 86400000);
  while (wirdSeconds(dayKey(d)) >= 60) { n++; d = new Date(d.getTime() - 86400000); }
  return n;
}
function fmtClock(sec) {
  var m = Math.floor(sec / 60), s = sec % 60;
  return ard(m) + ':' + ('\u0660' + ard(s)).slice(-2);
}
function renderWird() {
  var k = dayKey(), secs = wirdSeconds(k), target = WIRD.target || 10;
  var pct = Math.min(100, Math.round(secs / (target * 60) * 100));
  var streak = wirdStreak();
  var week = '';
  for (var i = 6; i >= 0; i--) {
    var d = new Date(Date.now() - i * 86400000), s2 = wirdSeconds(dayKey(d));
    var h = Math.min(46, Math.round(s2 / (target * 60) * 46));
    week += '<div class="wbar"><div class="wfill" style="height:' + Math.max(2, h) + 'px"></div>' +
      '<div class="wday">' + ['أحد','اثن','ثلث','أرب','خمي','جمع','سبت'][d.getDay()] + '</div></div>';
  }
  el('wird-body').innerHTML = bheadHTML('wird') +
    '<div class="card hero" style="padding:16px">' +
      '<div class="kicker" style="color:rgba(247,236,208,.66)">ورد اليوم</div>' +
      '<div class="dgt" style="font-size:30px;color:var(--goldl);margin:2px 0 6px" id="wird-clock">' + fmtClock(secs) + '</div>' +
      '<div style="height:8px;border-radius:6px;background:rgba(247,236,208,.18);overflow:hidden">' +
        '<div style="height:100%;width:' + pct + '%;background:var(--goldl)"></div></div>' +
      '<div class="tiny" style="color:rgba(247,236,208,.7);margin-top:6px">الهدف ' + ard(target) + ' دقائق · ' + ard(pct) + '٪</div>' +
    '</div>' +
    '<button class="btn pri" id="wird-btn" style="width:100%;padding:13px;font-size:15px">' +
      (wirdTick ? 'إيقاف وحفظ' : 'ابدأ الورد') + '</button>' +
    '<div class="card"><div class="row"><span>الهدف اليومي</span>' +
      '<button class="chip" id="wird-target" style="color:var(--goldd)">' + ard(target) + ' دقائق</button></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>أيام متتابعة</span><b>' + (streak > 0 ? ard(streak) : 'لا شيء بعد') + '</b></div></div>' +
    '<div class="card"><div class="tiny muted" style="margin-bottom:8px">آخر سبعة أيام</div>' +
      '<div class="wrow">' + week + '</div></div>' +
    '<div class="center tiny muted" style="padding:8px 12px;line-height:1.9">الوقت يُحسب على الجهاز، والجلسة تُحفظ عند الإيقاف.</div>';
  var b = el('wird-btn');
  if (b) b.onclick = function () {
    if (wirdTick) { stopWird(); } else { startWird(); }
  };
  var t = el('wird-target');
  if (t) t.onclick = function () {
    var opts = [5, 10, 15, 20, 30];
    WIRD.target = opts[(opts.indexOf(WIRD.target) + 1) % opts.length];
    set('fd_wird', WIRD); render('wird');
  };
}
function startWird() {
  wirdStarted = Date.now();
  var k = dayKey(), base = wirdSeconds(k);
  if (wirdTick) clearInterval(wirdTick);
  wirdTick = setInterval(function () {
    var el2 = el('wird-clock');
    if (el2) el2.textContent = fmtClock(base + Math.round((Date.now() - wirdStarted) / 1000));
  }, 1000);
  render('wird');
  toast('بدأت الجلسة');
}
function stopWird() {
  if (wirdTick) { clearInterval(wirdTick); wirdTick = null; }
  var add = Math.max(0, Math.round((Date.now() - wirdStarted) / 1000));
  if (add >= 5) {
    var k = dayKey();
    WIRD.log[k] = wirdSeconds(k) + add;
    set('fd_wird', WIRD);
    toast('أُضيف ' + ard(Math.round(add / 60)) + ' دقيقة لورد اليوم');
  }
  render('wird');
}

/* ---------- الأيام الفاضلة ---------- */
var FADL = [
  [9, 1, 'أول رمضان', 'أوله رحمة وأوسطه مغفرة وآخره عتق من النار'],
  [9, 21, 'العشر الأواخر من رمضان', 'الليلة المرجوة فيها ليلة القدر، والعمل فيها أفضل'],
  [12, 1, 'عشر ذي الحجة', 'أيام العمل الصالح فيها أحب إلى الله، وأفضلها يوم عرفة'],
  [12, 9, 'يوم عرفة', 'صيامه يكفّر سنتين: الماضية والباقية'],
  [12, 10, 'عيد الأضحى', 'يوم الحج الأكبر، ويُسنّ فيه الأضحى'],
  [1, 10, 'يوم عاشوراء', 'صيامه يكفّر السنة الماضية']
];
function nextHijri(m, d, today) {
  /* walk forward day by day until the Hijri month and day match */
  for (var i = 0; i <= 400; i++) {
    var t = new Date(today.getTime() + i * 86400000);
    var h = hijriOf(t);
    if (h && h.m === m && h.d === d) return {date: t, days: i, y: h.y};
  }
  return null;
}
function renderFadl() {
  var today = new Date();
  var todayH = hijriOf(today);
  var rows = FADL.map(function (f) {
    var n = nextHijri(f[0], f[1], today);
    if (!n) return '';
    var when = n.days === 0 ? 'اليوم' : (n.days === 1 ? 'غدًا' : 'بعد ' + ard(n.days) + ' يومًا');
    return '<div class="card" style="padding:12px 14px">' +
      '<div class="row"><div><div class="nm" style="font-family:Kufi;font-size:16px">' + f[2] + '</div>' +
      '<div class="muted dgtm">' + ard(f[1]) + ' ' + HIJRI_MONTHS[f[0] - 1] + ' ' + ard(n.y) + 'هـ</div>' +
      '<div class="muted dgtm" style="opacity:.8">' + ard(n.date.getDate()) + ' ' + GREG_MONTHS[n.date.getMonth()] + ' ' + ard(n.date.getFullYear()) + 'م</div></div>' +
      '<div class="chip dgtm" style="color:var(--goldd)">' + when + '</div></div>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.8">' + f[3] + '</div></div>';
  }).join('');
  el('fadl-body').innerHTML = bheadHTML('fadl') +
    '<div class="card hero" style="padding:12px 16px"><div class="kicker" style="color:rgba(247,236,208,.66)">اليوم</div>' +
      '<div style="font-family:Kufi;font-size:20px;color:var(--goldl)">' + ard(todayH.d) + ' ' + HIJRI_MONTHS[todayH.m - 1] + ' ' + ard(todayH.y) + 'هـ</div></div>' +
    rows +
    '<div class="center tiny muted" style="padding:8px 12px;line-height:1.9">التواريخ محسوبة بتقويم أم القرى وقد تختلف يومًا عن رؤية الهلال في بلدك.</div>';
}

/* ---------- أسماء الله الحسنى ---------- */
function renderAsma() {
  var list = window.ASMA99 || [], mn = window.ASMA_MAANI || [];
  el('asma-body').innerHTML = bheadHTML('asma') +
    '<div class="card" style="padding:6px 10px 6px">' +
      list.map(function (n, i) {
        return '<button class="arow" data-asma="' + i + '">' +
          '<div class="arowtop"><span class="an">' + ard(i + 1) + '</span>' +
          '<span class="at">' + esc(n) + '</span>' +
          '<span class="acaret">\u2039</span></div>' +
          '<div class="am">' + esc(mn[i] || '') + '</div></button>';
      }).join('') +
    '</div>' +
    '<div class="center tiny muted" style="padding:8px 12px;line-height:1.9">' +
      'التسعة والتسعون اسمًا في رواية الترمذي عن أبي هريرة، وبعض أهل العلم يختلف في اشتقاق بعضها. ' +
      'والأسماء تُؤخذ من الكتاب والسنة، لا يُزاد عليها بالقياس.</div>' +
    '<div class="center tiny muted" style="padding:0 12px 14px">المعاني: ' +
      esc(window.ASMA_SRC || '') + '</div>';
}

/* ---------- المدينة ---------- */
function renderCityScreen() {
  var rows = CITIES.map(function (c, i) {
    var on = (city.n === c.n);
    return '<button class="lrow" data-citypick="' + i + '"><div><div class="nm">' + esc(c.n) + '</div>' +
      '<div class="sub">' + ard(c.la.toFixed(2)) + ' · ' + ard(c.lo.toFixed(2)) + '</div></div>' +
      '<span class="radio' + (on ? ' on' : '') + '"></span></button>';
  }).join('');
  el('city-body').innerHTML = bheadHTML('city') +
    '<div class="card" style="padding:6px 10px">' + rows + '</div>' +
    '<button class="chip" id="city-gps2" style="width:100%;text-align:center;padding:11px">استخدم موقعي الحالي</button>' +
    '<div class="center tiny muted" style="padding:10px 6px;line-height:1.9">المواقيت تُحسب على الجهاز من إحداثيات المدينة المختارة، ولا تُرسل إلى أي مكان.</div>';
  Array.prototype.forEach.call(el('city-body').querySelectorAll('[data-citypick]'), function (b) {
    b.onclick = function () {
      var c = CITIES[+b.getAttribute('data-citypick')];
      city = {n: c.n, la: c.la, lo: c.lo};
      set('fd_city', city); timesCache = {}; qiblaBearing = null; pushCtx();
      if (adhanOn) setTimeout(scheduleAdhan, 50);
      render('city'); toast('تم اختيار ' + c.n);
    };
  });
  var g = el('city-gps2');
  if (g) g.onclick = function () {
    if (B && B.requestLocation) B.requestLocation(); else toast('الموقع غير متاح على هذا الجهاز');
  };
}

/* ---------- حاسبة الزكاة ---------- */
var ZK = get('fd_zk', {cash: '', gold: '', price: ''});

/* the keyboard on an Arabic phone types ٠١٢٣, and some keyboards type ۰۱۲۳ or a
   comma for the decimal point; every one of those has to count as a number */
function zkNum(v) {
  if (v == null) return 0;
  var s = String(v)
    .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
    .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
    /* ٫ is the Arabic decimal point; ٬ and the commas are thousands separators */
    .replace(/\u066B/g, '.')
    .replace(/[\u066C\u060C,\s\u00A0]/g, '');
  var n = parseFloat(s);
  return isFinite(n) && n > 0 ? n : 0;
}

/* 85 grams of gold is the nisab, and the rate is 2.5% of the whole amount once it
   reaches it. Both figures are stated on the screen; nothing else is assumed. */
var ZK_GOLD_NISAB_G = 85, ZK_RATE = 0.025;

function zkCalc() {
  var price = zkNum(ZK.price), gold = zkNum(ZK.gold), cash = zkNum(ZK.cash);
  var nisab = ZK_GOLD_NISAB_G * price;
  var base = cash + gold * price;
  var reached = nisab > 0 && base >= nisab;
  return {price: price, gold: gold, cash: cash, nisab: nisab, base: base, due: reached ? base * ZK_RATE : 0, reached: reached};
}

function zkMoney(n) { return ard(Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')); }

function renderZakat() {
  var r = zkCalc();
  function field(k, label, hint) {
    return '<div class="row" style="padding:10px 2px"><div><div class="nm">' + label + '</div>' +
      (hint ? '<div class="tiny muted">' + hint + '</div>' : '') + '</div>' +
      '<input class="bkq" id="zk-' + k + '" inputmode="decimal" autocomplete="off" style="max-width:150px;margin:0;text-align:left" value="' + esc(ZK[k]) + '"></div>';
  }
  el('zakat-body').innerHTML = bheadHTML('zakat') +
    '<div class="card" style="padding:4px 12px">' +
      field('cash', 'النقود والأسهم', 'ما تملكه نقدًا أو في حسابك — وحده يكفي') +
      '<div class="rule2"></div>' + field('price', 'سعر جرام الذهب اليوم', 'به يُحسب النصاب، مطلوب دائمًا') +
      '<div class="rule2"></div>' + field('gold', 'الذهب', 'بالجرام — اتركه فارغًا إن لم يكن عندك ذهب') +
    '</div>' +
    '<div class="card">' +
      '<div class="row"><span>النصاب (٨٥ جرامًا ذهبًا)</span><b class="dgtm" id="zk-out-nisab">' + zkNisabText(r) + '</b></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span>المال الخاضع للزكاة</span><b class="dgtm" id="zk-out-base">' + zkBaseText(r) + '</b></div>' +
      '<div class="rule2"></div>' +
      '<div class="row"><span style="color:var(--goldd)">الزكاة المستحقة (٢٫٥٪)</span><b class="dgtm" id="zk-out-due" style="color:var(--goldd);font-size:19px">' + zkDueText(r) + '</b></div>' +
    '</div>' +
    '<div class="center tiny muted" id="zk-out-note" style="padding:6px 8px;line-height:1.9">' + zkNote(r) + '</div>' +
    '<div class="center tiny muted" style="padding:0 8px 10px;line-height:1.9">حاسبة تقديرية، وليست فتوى لحالتك.</div>';

  function refresh() {
    var v = zkCalc();
    var n = el('zk-out-nisab'), b = el('zk-out-base'), d = el('zk-out-due'), note = el('zk-out-note');
    if (n) n.textContent = zkNisabText(v);
    if (b) b.textContent = zkBaseText(v);
    if (d) d.textContent = zkDueText(v);
    if (note) note.textContent = zkNote(v);
  }
  /* typing updates the three figures in place: the field keeps its value, its focus
     and its caret, and nothing on the screen is rebuilt under the finger */
  ['cash', 'gold', 'price'].forEach(function (k) {
    var f = el('zk-' + k);
    if (!f) return;
    f.oninput = function () { ZK[k] = f.value; set('fd_zk', ZK); refresh(); };
    f.onchange = function () { ZK[k] = f.value; set('fd_zk', ZK); refresh(); };
  });
}

/* zero is the answer when the money is under the nisab; a dash reads as a fault */
function zkNisabText(r) { return r.price > 0 ? zkMoney(r.nisab) : 'أدخل سعر الذهب'; }

function zkBaseText(r) { return r.base > 0 ? zkMoney(r.base) : 'أدخل المال'; }

function zkDueText(r) {
  if (!r.price && r.base <= 0) return 'أدخل المال والسعر';
  /* بلا سعر ذهب لا نصاب، فلا يصح أن يُقال «لا تجب» — الجواب المجهول ليس جوابًا */
  if (!r.price) return 'أدخل سعر الذهب';
  /* ٠ is a single dot in Arabic-Indic and reads as a speck, so the below-nisab
     answer is stated in words rather than printed as a zero */
  if (!r.reached) return 'لا تجب';
  return zkMoney(r.due);
}

function zkNote(r) {
  if (!r.price) return 'أدخل سعر جرام الذهب اليوم ليُحسب النصاب.';
  if (r.base <= 0) return 'أدخل ما تملكه من نقد وذهب.';
  if (!r.reached) return 'المال أقل من النصاب، فلا زكاة فيه.';
  return 'بلغ مالك النصاب، والزكاة ٢٫٥٪ منه.';
}

/* ---------- التقويم الهجري ---------- */
var HIJRI_FMT = null;
function hijriOf(d) {
  try {
    if (!HIJRI_FMT) HIJRI_FMT = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {day: 'numeric', month: 'numeric', year: 'numeric'});
    var parts = HIJRI_FMT.formatToParts(d), o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return {d: +o.day, m: +o.month, y: +o.year};
  } catch (e) { return null; }
}
var HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
var GREG_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
var DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function renderHijri() {
  var today = new Date();
  var h = hijriOf(today);
  if (!h) { el('hijri-body').innerHTML = bheadHTML('hijri') + '<div class="card">التقويم الهجري غير متاح على هذا الجهاز.</div>'; return; }
  /* the days of this Hijri month, laid out by weekday */
  var first = null, days = [];
  for (var off = -35; off <= 35; off++) {
    var d = new Date(today.getTime() + off * 86400000);
    var hh = hijriOf(d);
    if (!hh) continue;
    if (hh.m === h.m && hh.y === h.y) days.push({d: hh.d, date: d});
  }
  days.sort(function (a, b) { return a.d - b.d; });
  var lead = days.length ? days[0].date.getDay() : 0;
  var cells = '';
  for (var i = 0; i < lead; i++) cells += '<div></div>';
  days.forEach(function (x) {
    var isToday = x.date.toDateString() === today.toDateString();
    cells += '<div class="hcell' + (isToday ? ' on' : '') + '">' + ard(x.d) + '</div>';
  });
  el('hijri-body').innerHTML = bheadHTML('hijri') +
    '<div class="card hero" style="padding:14px 16px">' +
      '<div class="kicker" style="color:rgba(247,236,208,.66)">اليوم</div>' +
      '<div style="font-family:Kufi;font-size:22px;color:var(--goldl)">' + DAY_NAMES[today.getDay()] + ' · ' + ard(h.d) + ' ' + HIJRI_MONTHS[h.m - 1] + ' ' + ard(h.y) + 'هـ</div>' +
      '<div class="tiny dgt" style="color:rgba(247,236,208,.7);margin-top:4px">' + ard(today.getDate()) + ' ' + GREG_MONTHS[today.getMonth()] + ' ' + ard(today.getFullYear()) + 'م</div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="center" style="font-family:Kufi;font-size:16px;padding:2px 0 8px">' + HIJRI_MONTHS[h.m - 1] + ' ' + ard(h.y) + 'هـ</div>' +
      '<div class="hgrid">' + ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'].map(function (n) { return '<div class="hh">' + n + '</div>'; }).join('') + cells + '</div>' +
    '</div>' +
    '<div class="center tiny muted" style="padding:6px 10px;line-height:1.9">التقويم الهجري هنا تقويم أم القرى المحسوب، وقد يختلف يومًا عن رؤية الهلال في بلدك.</div>';
}

/* ---------- boot ---------- */
/* walk up to a matching ancestor without relying on Element.closest,
   which is missing on some WebViews for SVG nodes */
function upTo(node, sel) {
  while (node && node !== document) {
    if (node.nodeType === 1) {
      if (node.matches && node.matches(sel)) return node;
      if (node.msMatchesSelector && node.msMatchesSelector(sel)) return node;
    }
    node = node.parentNode;
  }
  return null;
}
function bindGlobal() {
  /* One tap, one action. The touch path handles taps itself so a WebView that
     never synthesises a click still works. The single click the browser may
     emit right after is swallowed once, and only when we already acted, so
     native click handlers keep working everywhere else. */
  var tsx = 0, tsy = 0, tst = 0, swallowClick = 0;
  document.addEventListener('touchstart', function (e) {
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    tsx = t.clientX; tsy = t.clientY; tst = Date.now();
    swallowClick = 0;
  }, {passive: true});
  document.addEventListener('touchend', function (e) {
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    if (Math.abs(t.clientX - tsx) > 14 || Math.abs(t.clientY - tsy) > 14) return;
    if (Date.now() - tst > 800) return;
    var node = document.elementFromPoint(t.clientX, t.clientY);
    if (!node) return;
    var act = upTo(node, '[data-go],[data-chapter],[data-surah],[data-track],[data-lesson],[data-method],[data-unfav],[data-open],[data-fav],[data-tafsir],[data-ay]');
    if (act) {
      swallowClick = 1;
      try { onBodyClick({target: node}); } catch (err) { showFail('\u0627\u0644\u062a\u0646\u0642\u0644', err); }
      return;
    }
    var own = node;
    while (own && own !== document && !(own.onclick && typeof own.onclick === 'function')) own = own.parentNode;
    if (own && own !== document) {
      swallowClick = 1;
      try {
        own.onclick.call(own, {target: node, clientX: t.clientX, clientY: t.clientY,
          preventDefault: function () {}, stopPropagation: function () {}});
      } catch (err) { showFail('\u0644\u0645\u0633\u0629', err); }
      return;
    }
    swallowClick = 0;
  }, {passive: true});
  /* exactly one synthetic click is swallowed after a tap we handled ourselves */
  document.addEventListener('click', function (e) {
    if (swallowClick) { swallowClick = 0; e.stopPropagation(); e.preventDefault(); }
  }, true);

  document.body.addEventListener('click', function (e) {
    try { onBodyClick(e); } catch (err) { showFail('التنقل', err); }
  });
  el('btn-city').onclick = function () { closeSheet(); openCity(); };
  el('btn-gps').onclick = function () {
    if (B && B.requestLocation) B.requestLocation();
    else toast('الموقع غير متاح');
  };
  el('sheet').onclick = function (e) { if (e.target === el('sheet')) closeSheet(); };
  var tsb = el('tsheet-share');
  if (tsb) tsb.onclick = function () {
    if (!curTafsir) return;
    var nm = (QURAN.surahs[curTafsir.s - 1] || {}).name || '';
    shareCard(ayahText(curTafsir.s, curTafsir.a), nm, curTafsir.a);
  };
  var mc = el('menu-close');
  if (mc) mc.onclick = closeMenu;
  var ma = el('menu-about');
  if (ma) ma.onclick = function () { closeMenu(); go('about'); };
  var mci = el('menu-city');
  if (mci) mci.onclick = function () { closeMenu(); openCity(); };
  var ay = el('aysheet');
  if (ay) ay.onclick = function (e) { if (e.target === ay) closeAyah(); };
  el('citysheet').onclick = function (e) { if (e.target === el('citysheet')) closeCity(); };
}
function onBodyClick(e) {
    var soon = upTo(e.target, '[data-soon]');
    if (soon) { toast('قيد الإعداد'); return; }
    var t = upTo(e.target, '[data-go]');
    if (t) {
      var g = t.getAttribute('data-go');
      if (g === 'more') { go('more'); return; }
      go(g); return;
    }
    var ch = upTo(e.target, '[data-chapter]');
    if (ch) { openChapter(+ch.getAttribute('data-chapter')); return; }
    var su = upTo(e.target, '[data-surah]');
    if (su) { openSurah(+su.getAttribute('data-surah')); return; }
    var td = upTo(e.target, '[data-tday]');
    if (td) {
      var dn = +td.getAttribute('data-tday');
      if (dn === 0) { trackDayKey = ''; render(current); } else trackShift(dn);
      return;
    }
    var tr = upTo(e.target, '[data-track]');
    if (tr) { trackToggle(tr.getAttribute('data-track')); return; }
    var as = upTo(e.target, '[data-asma]');
    if (as) { as.classList.toggle('on'); return; }
    var lz = upTo(e.target, '[data-lesson]');
    if (lz) { openLesson(+lz.getAttribute('data-lesson')); return; }
    var mt = upTo(e.target, '[data-method]');
    if (mt) { setMethod(mt.getAttribute('data-method')); return; }
    var mh = upTo(e.target, '[data-madhhab]');
    if (mh) { setMadhhab(mh.getAttribute('data-madhhab')); return; }
    var un = upTo(e.target, '[data-unfav]');
    if (un) { var pu = un.getAttribute('data-unfav').split(':'); toggleFav(+pu[0], +pu[1]); return; }
    var op = upTo(e.target, '[data-open]');
    if (op) { var po = op.getAttribute('data-open').split(':'); openSurah(+po[0], +po[1]); return; }
    var fv = upTo(e.target, '[data-fav]');
    if (fv) { var pf = fv.getAttribute('data-fav').split(':'); toggleFav(+pf[0], +pf[1]); return; }
    var tf = upTo(e.target, '[data-tafsir]');
    if (tf) { var pt = tf.getAttribute('data-tafsir').split(':'); openTafsir(+pt[0], +pt[1]); return; }
    var ayb = upTo(e.target, '[data-ay]');
    if (ayb) { toggleAyahPanel(+ayb.getAttribute('data-ay')); return; }
}
/* ---------- the twelve sections ---------- */
var MENU_SETS = [
  ['القرآن والذكر', [
    ['المصحف', 'قراءة وتفسير وعلامة الوقوف', '◫', 'quran'],
    ['مواقيت الصلاة', 'الأذان والتنبيه', '◷', 'prayer'],
    ['القبلة', 'اتجاه الكعبة', '✥', 'qibla'],
    ['الأذكار', 'حصن المسلم', '✦', 'adhkar'],
    ['المسبحة', 'عدّ التسبيح', '❋', 'tasbih'],
    ['الاستماع للقرآن', 'تلاوات وتنزيل', '◍', 'listen']
  ]],
  ['العلم والمكتبة', [
    ['المكتبة', 'البخاري ومسلم والرياض', '▤', 'library'],
    ['الابتهالات', 'قسم جديد', '✧', 'ibtihal'],
    ['تعلّم', 'تجويد وسيرة', '✎', 'learn'],
    ['الآيات المفضلة', 'آيات محفوظة', '★', 'fav'],
    ['تتبع الصلوات', 'سجل الصلوات', '▦', 'track'],
    ['الإعدادات', 'المدينة وطريقة الحساب', '⚙', 'settings']
  ]]
];
function renderMenu() {
  MENU_SETS.forEach(function (g, gi) {
    var host = el('mgrid-' + (gi + 1));
    if (!host) return;
    host.innerHTML = g[1].map(function (x) {
      return '<button class="mtile" data-go="' + x[3] + '"><span class="i">' + x[2] + '</span>' +
        '<span><span class="t">' + esc(x[0]) + '</span><span class="s">' + esc(x[1]) + '</span></span></button>';
    }).join('');
  });
}
function openMenu() {
  renderMenu();
  arabize(el('menu'));
  el('menu').classList.add('on');
  Array.prototype.forEach.call(el('menu').querySelectorAll('[data-go]'), function (b) {
    b.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      var g = b.getAttribute('data-go');
      if (g === 'more') { openMenu(); return; }
      closeMenu();
      go(g);
    };
  });
}
function closeMenu() { el('menu').classList.remove('on'); }
function openSheet() { openMenu(); }
function closeSheet() { closeMenu(); el('sheet').classList.remove('on'); }

/* ---------- bookmark: an ayah or a page, kept across restarts ---------- */
function marks() { return get('fd_marks', []); }
function saveMarks(a) { set('fd_marks', a); }
function curMark() { var a = marks(); return a.length ? a[0] : null; }
function addMark(m) {
  m.t = Date.now();
  var a = marks();
  a.unshift(m);
  if (a.length > 30) a.length = 30;
  saveMarks(a);
}
function dropMark() { var a = marks(); a.shift(); saveMarks(a); }
function markLabelHTML(m) {
  if (!m) return '';
  if (m.k === 'p') return '\u0627\u0644\u0635\u0641\u062d\u0629 <span class="dgt">' + ard(m.p) + '</span>';
  var nm = QURAN.surahs[m.s - 1] ? QURAN.surahs[m.s - 1].name : '';
  return '\u0633\u0648\u0631\u0629 ' + esc(nm) + ' \u00b7 \u0627\u0644\u0622\u064a\u0629 <span class="dgt">' + ard(m.a) + '</span>';
}
function markLabel(m) {
  if (!m) return '';
  if (m.k === 'p') return 'الصفحة ' + ard(m.p);
  var nm = QURAN.surahs[m.s - 1] ? QURAN.surahs[m.s - 1].name : '';
  return 'سورة ' + nm + ' · الآية ' + ard(m.a);
}
/* the printed page an ayah sits on, built once from the line index */
var __pgOf = null;
function markPage(m) {
  if (!m) return 0;
  if (m.k === 'p') return m.p;
  if (__pgOf === null) {
    __pgOf = {};
    try {
      for (var pg in window.AYA_LOC) {
        var rows = AYA_LOC[pg] || [];
        for (var i = 0; i < rows.length; i++) {
          var k = rows[i][2] + ':' + rows[i][3];
          if (!__pgOf[k]) __pgOf[k] = +pg;
        }
      }
    } catch (e) { __pgOf = {}; }
  }
  return __pgOf[m.s + ':' + m.a] || SURAH_PAGE[m.s] || 1;
}

/* ---------- ayah sheet: tafsir or a mark, from one tap ---------- */
var ayS = 0, ayA = 0;
function openAyah(s, a) {
  ayS = s; ayA = a;
  var txt = ayahText(s, a);
  if (txt.length > 260) txt = txt.slice(0, 258) + '\u2026';
  el('aysheet').querySelector('.sheet').innerHTML =
    '<div class="sheet-h">\u0633\u0648\u0631\u0629 ' + esc(QURAN.surahs[s - 1].name) + ' \u00b7 \u0627\u0644\u0622\u064a\u0629 <span class="dgt">' + ard(a) + '</span></div>' +
    '<div class="mushaf" style="padding:0 6px 10px;color:var(--ink);font-size:19px;line-height:2.1">' + esc(txt) + '</div>' +
    '<div class="aytaf" id="ay-taf"><div class="tiny muted">\u062c\u0627\u0631\u064d \u062a\u062c\u0647\u064a\u0632 \u0627\u0644\u062a\u0641\u0633\u064a\u0631\u2026</div></div>' +
    '<div class="ap-buk" id="ay-had"></div>' +
    '<button class="sheet-i" id="ay-tafsir">\u0627\u0644\u062a\u0641\u0633\u064a\u0631 \u0643\u0627\u0645\u0644\u064b\u0627</button>' +
    '<button class="sheet-i" id="ay-mark">\u0636\u0639 \u0639\u0644\u0627\u0645\u0629 \u0639\u0646\u062f \u0647\u0630\u0647 \u0627\u0644\u0622\u064a\u0629</button>' +
    '<button class="sheet-c" id="ay-close">\u0625\u063a\u0644\u0627\u0642</button>';
  el('aysheet').classList.add('on');
  el('ay-tafsir').onclick = function () { closeAyah(); openTafsir(s, a); };
  el('ay-mark').onclick = function () {
    addMark({k: 'a', s: s, a: a});
    closeAyah();
    toast('\u062a\u0645 \u0648\u0636\u0639 \u0627\u0644\u0639\u0644\u0627\u0645\u0629 \u0639\u0646\u062f \u0627\u0644\u0622\u064a\u0629 ' + ard(a));
    render(current);
  };
  el('ay-close').onclick = closeAyah;
  fillAyahTafsir(s, a);
  fillBukhari(el('aysheet').querySelector('.sheet'), s, a);
}
/* the passage itself, in the sheet, so it is never a bare label */
function fillAyahTafsir(s, a) {
  var host = el('ay-taf');
  if (!host) return;
  if (!window.TAFSIR) { ensureTafsir(function () { fillAyahTafsir(s, a); }); return; }
  var hit = tafsirFor(s, a);
  if (!hit) {
    host.innerHTML = '<div class="tiny muted">\u0644\u0627 \u064a\u0648\u062c\u062f \u062a\u0641\u0633\u064a\u0631 \u0645\u062f\u0648\u0646 \u0644\u0647\u0630\u0647 \u0627\u0644\u0622\u064a\u0629 \u0641\u064a \u0647\u0630\u0647 \u0627\u0644\u0646\u0633\u062e\u0629.</div>';
    return;
  }
  var body = String(hit.p[2] || '').replace(/\s+/g, ' ').trim();
  var short = body.length > 230 ? body.slice(0, 228).replace(/\s+\S*$/, '') + '\u2026' : body;
  host.innerHTML = '<div class="aytaf-t">' + esc(short) + '</div>' +
    '<div class="tiny muted" style="margin-top:6px">' + esc((window.TAFSIR && TAFSIR.src) || '') + '</div>';
}
function closeAyah() { el('aysheet').classList.remove('on'); }

/* jump to an ayah by number */
function openGoAyah(s) {
  el('aysheet').querySelector('.sheet').innerHTML =
    '<div class="sheet-h">انتقال إلى آية</div>' +
    '<div class="tiny muted" style="padding:0 4px 10px">سورة ' + esc(QURAN.surahs[s - 1].name) +
    ' · ' + ard(QURAN.surahs[s - 1].ayahs) + ' آية</div>' +
    '<input class="ayes" id="ay-num" inputmode="numeric" placeholder="رقم الآية">' +
    '<button class="sheet-i" id="ay-go">انتقال</button>' +
    '<button class="sheet-c" id="ay-close2">إغلاق</button>';
  el('aysheet').classList.add('on');
  el('ay-go').onclick = function () {
    var v = parseInt((el('ay-num').value || '').replace(/[^\d]/g, ''), 10);
    if (!v || v < 1 || v > QURAN.surahs[s - 1].ayahs) { toast('رقم غير صحيح'); return; }
    closeAyah();
    openSurahText(s, v);
  };
  el('ay-close2').onclick = closeAyah;
}
function openCity() { renderCityList(); arabize(el('citysheet')); el('citysheet').classList.add('on'); }
function closeCity() { el('citysheet').classList.remove('on'); }

window.go = go;
/* a worship reminder opens the chapter it is about, matched by title */
window.openAdhkarChapter = function (title) {
  var c = chapterByTitle(title);
  if (c) { openChapter(c.i); return; }
  go('adhkar');
};
window.openTafsir = openTafsir;
window.closeTafsir = closeTafsir;
window.openChapter = openChapter;
window.openSurah = openSurah;
window.closeSheet = closeSheet;
window.closeCity = closeCity;
window.openMenu = openMenu;
window.closeMenu = closeMenu;
window.openAyah = openAyah;
window.closeAyah = closeAyah;
window.openGoAyah = openGoAyah;
window.openPage = openPage;
window.rdClose = rdClose;
window.addMark = addMark;
window.render = render;


/* ---------- prayer tracking ---------- */
var track = get('fd_track', {});
/* اليوم اللي بنسجّل عليه: فاضي = النهاردة. بيتصفّر مع كل فتح للتطبيق،
   فالنهاردة هي الافتراضي دايمًا. */
var trackDayKey = '';
function dkey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function keyDate(k) { var p = String(k).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function dayStart(d) { var x = new Date(d.getTime()); x.setHours(0, 0, 0, 0); return x.getTime(); }
function trackDate() { return trackDayKey ? keyDate(trackDayKey) : new Date(); }
function trackGet(k) { return track[k] || []; }
/* التنقل بين الأيام: مفيش تسجيل في يوم جاي */
function trackShift(n) {
  var d = trackDate();
  d.setDate(d.getDate() + n);
  if (dayStart(d) > dayStart(new Date())) return;
  var k = dkey(d);
  trackDayKey = (k === todayKey()) ? '' : k;
  render(current);
}
function trackToggle(k) {
  var d = trackDate();
  if (dayStart(d) > dayStart(new Date())) return;
  var dk = dkey(d), a = track[dk] || (track[dk] = []);
  var i = a.indexOf(k);
  if (i >= 0) a.splice(i, 1); else a.push(k);
  if (!a.length) delete track[dk];
  set('fd_track', track); render(current);
}
function renderTrack() {
  var d = trackDate(), dk = dkey(d), now = new Date();
  var isToday = dk === todayKey();
  var yd = new Date(); yd.setDate(yd.getDate() - 1);
  var isYest = dk === dkey(yd);
  var dayLabel = isToday ? 'اليوم' : (isYest ? 'أمس' : AR_DAYS[d.getDay()]);
  var dayLine = dateLine(d) + (d.getFullYear() === now.getFullYear() ? '' : ' ' + ard(d.getFullYear()));
  var done = trackGet(dk);
  var t = timesFor(d.getFullYear(), d.getMonth() + 1, d.getDate());
  var rows = FIVE.map(function (k) {
    var on = done.indexOf(k) >= 0;
    return '<button class="trow" data-track="' + k + '"><div class="n">' + nameOf(k) + '</div>' +
      '<div class="row" style="gap:10px"><span class="tiny muted">' + (t[k] ? t[k].t : '') + '</span>' +
      '<span class="chip' + (on ? ' on' : '') + '">' + (on ? '✓ تمت' : 'سجّل') + '</span></div></button>';
  }).join('');
  var week = '', total = 0;
  for (var i = 6; i >= 0; i--) {
    var wd = new Date(Date.now() - i * 86400000), a = trackGet(dkey(wd));
    total += a.length;
    week += '<div class="wrow"><span class="tiny' + (i === 0 ? ' goldd' : (dkey(wd) === dk ? ' goldd' : ' muted')) + '">' + (i === 0 ? 'اليوم' : AR_DAYS[wd.getDay()]) + '</span>' +
      '<span class="tdots">' + FIVE.map(function (p) { return '<i class="tdot' + (a.indexOf(p) >= 0 ? ' on' : '') + '"></i>'; }).join('') + '</span></div>';
  }
  el('track-body').innerHTML =
    bheadHTML('track', dateLine(d) + ' · ' + esc(city.n)) +
    '<div class="card"><div class="row" style="align-items:center;gap:8px">' +
      '<button class="chip" data-tday="-1">‹ السابق</button>' +
      '<div style="flex:1;text-align:center">' +
        (isToday || isYest ? '<div class="post-h goldd">' + dayLabel + '</div>' : '') +
        '<div class="post-h goldd">' + dayLine + '</div>' +
      '</div>' +
      '<button class="chip" data-tday="1"' + (isToday ? ' style="opacity:.35"' : '') + '>التالي ›</button>' +
    '</div>' +
    (isToday ? '' : '<button class="chip" data-tday="0" style="margin-top:10px;color:var(--goldd)">رجوع إلى اليوم</button>') +
    '</div>' +
    '<div class="card"><div class="row"><div class="post-h goldd">' + (isToday ? 'صلوات اليوم' : 'صلوات ' + dayLabel) + '</div>' +
      '<span class="badge">' + ard(done.length) + ' من ٥</span></div>' +
    '<div style="margin-top:4px">' + rows + '</div>' +
    (isToday ? '' : '<div class="tiny muted" style="margin-top:6px">بتسجّل على ' + dayLine + ' — التعديل بيتحفظ على اليوم ده لوحده.</div>') +
    '</div>' +
    '<div class="card"><div class="post-h goldd" style="margin-bottom:4px">آخر سبعة أيام</div>' + week +
    '<div class="tiny muted" style="margin-top:8px">' + ard(total) + ' صلاة مسجّلة في الأسبوع</div></div>' +
    '<div class="center tiny muted">التسجيل يُحفظ على جهازك فقط، ولا يُرسل إلى أي مكان.</div>';
}

/* ---------- quran favourites ---------- */
var favs = get('fd_favs', []);
function favIdx(s, a) { for (var i = 0; i < favs.length; i++) if (favs[i].s === s && favs[i].a === a) return i; return -1; }
function toggleFav(s, a) {
  var i = favIdx(s, a);
  if (i >= 0) favs.splice(i, 1); else favs.unshift({s: s, a: a});
  set('fd_favs', favs); render(current);
}
function renderFav() {
  var list = favs.map(function (f) {
    var su = QURAN.surahs[f.s - 1], txt = ayahText(f.s, f.a);
    if (txt.length > 80) txt = txt.slice(0, 80) + '…';
    return '<div class="card tight"><div class="row"><div class="tiny goldd">سورة ' + esc(su.name) + ' · الآية ' + f.a + '</div>' +
      '<button class="chip" data-unfav="' + f.s + ':' + f.a + '">إزالة</button></div>' +
      '<button class="favrow" data-open="' + f.s + ':' + f.a + '"><div class="mushaf" style="font-size:18px;line-height:1.9;margin-top:4px">' + esc(txt) + '</div></button></div>';
  }).join('');
  el('fav-body').innerHTML =
    bheadHTML('fav') +
    (favs.length ? list :
      '<div class="card center"><div class="post-h goldd">لا توجد آيات محفوظة بعد</div>' +
      '<div class="tiny muted" style="margin-top:6px">افتح المصحف واضغط النجمة بجانب الآية.</div>' +
      '<button class="chip" data-go="quran" style="margin-top:12px;color:var(--goldd)">إلى المصحف</button></div>');
}

/* ---------- learn ---------- */
/* The lessons are original text but their fiqh wording has not been reviewed by a
   scholar yet. The shipped build keeps them closed; only the preview harness opens
   them (window.FD_LESSONS_REVIEWED = true), never the APK. */
function lessonsOpen() { return window.FD_LESSONS_REVIEWED === true; }
function renderLearn() {
  var open = lessonsOpen();
  var cards = LEARN.map(function (l, i) {
    var inner = '<div><div class="nm">' + esc(l.t) + '</div>' +
      '<div class="sub">' + esc(l.s) + ' · ' + l.min + ' دقائق</div></div>' +
      (open ? '<span style="color:rgba(11,33,72,.3)">›</span>'
            : '<span class="tiny goldd" style="border:1px solid rgba(201,162,74,.55);border-radius:999px;padding:2px 8px">قيد المراجعة</span>');
    return open
      ? '<button class="lrow" data-lesson="' + i + '">' + inner + '</button>'
      : '<div class="lrow" style="opacity:.85">' + inner + '</div>';
  }).join('');
  el('learn-body').innerHTML =
    bheadHTML('learn') +
    (open ? '' : '<div class="card tight"><div class="tiny">الدروس مكتوبة ومراجعتها العلمية جارية. هتُفتح بعد اعتمادها، والآيات من نص تنزيل نفسه.</div></div>') +
    '<div class="card" style="padding:4px 10px">' + cards + '</div>' +
    '<div class="center tiny muted">المحتوى مكتوب لهذا التطبيق، والآيات من نص تنزيل نفسه.</div>';
}
function openLesson(i) {
  if (!lessonsOpen()) return;
  var l = LEARN[i]; if (!l) return;
  var verses = (l.q || []).map(function (r) {
    var txt = ayahText(r[0], r[1]), su = QURAN.surahs[r[0] - 1];
    return '<div class="card" style="background:var(--cream2);border-color:rgba(201,162,74,.55)">' +
      '<div class="verse" style="margin:0">\uFD3E' + esc(txt) + '\uFD3F</div>' +
      '<div class="center tiny goldd">سورة ' + esc(su.name) + ' · الآية ' + r[1] + '</div></div>';
  }).join('');
  var body = l.parts.map(function (p) {
    return '<div class="card"><div class="post-h goldd">' + esc(p.h) + '</div><div style="margin-top:6px">' + esc(p.p) + '</div></div>';
  }).join('');
  el('lesson-body').innerHTML =
    '<div class="head"><button class="back" style="white-space:nowrap;flex:0 0 auto" onclick="go(\'learn\')">› تعلّم</button>' +
    '<div class="center" style="flex:1;min-width:0;font-family:Kufi;font-size:15px">' + esc(l.t) + '</div><div style="flex:0 0 52px"></div></div>' +
    verses + body + '<div class="center tiny muted">المصادر: ' + esc(l.src) + '</div>';
  go('lesson');
}



/* ---------- ibtihalat: streamed from archive.org, never stored on the phone ---------- */
var MUNSHIDS = [];
var IB = window.IBTIHAL || [];
var ibCur = -1, ibState = 'idle', ibErr = '', ibA = null;

function ibAudio() {
  if (!ibA) {
    ibA = document.createElement('audio');
    ibA.id = 'fdibt';
    ibA.preload = 'none';
    document.body.appendChild(ibA);
  }
  return ibA;
}
function ibStop() {
  ibCur = -1; ibState = 'idle'; ibErr = '';
  if (!ibA) return;
  try { ibA.pause(); ibA.removeAttribute('src'); ibA.load(); } catch (e) {}
}
function fmtDur(sec) {
  var m = Math.floor(sec / 60), r = Math.round(sec % 60);
  if (r === 60) { m += 1; r = 0; }
  return arNum(m) + ':' + (r < 10 ? '٠' : '') + arNum(r);
}
function ibPlay(i) {
  var it = IB[i];
  if (!it) return;
  var a = ibAudio();

  if (ibCur === i && ibState === 'playing') { try { a.pause(); } catch (e) {} ibState = 'paused'; renderIbtihal(); return; }
  if (ibCur === i && ibState === 'paused' && a.getAttribute('src')) {
    ibState = 'loading'; renderIbtihal();
    a.play().then(function () { ibState = 'playing'; renderIbtihal(); })
            .catch(function () { ibState = 'error'; ibErr = 'تعذر التشغيل — تحقق من الاتصال'; renderIbtihal(); });
    return;
  }
  if (navigator.onLine === false) {
    ibCur = i; ibState = 'error'; ibErr = 'لا يوجد اتصال بالإنترنت الآن'; renderIbtihal(); return;
  }
  ibCur = i; ibState = 'loading'; ibErr = ''; renderIbtihal();
  try { a.pause(); } catch (e) {}
  a.onended = function () { ibState = 'idle'; renderIbtihal(); };
  a.onerror = function () { if (ibCur === i) { ibState = 'error'; ibErr = 'تعذر التشغيل — تحقق من الاتصال'; renderIbtihal(); } };
  a.src = it.u;
  a.play().then(function () { ibState = 'playing'; renderIbtihal(); })
          .catch(function () { ibState = 'error'; ibErr = 'تعذر التشغيل — تحقق من الاتصال'; renderIbtihal(); });
}

function munshidCount() {
  var seen = {}, n = 0;
  IB.forEach(function (x) { if (!seen[x.r]) { seen[x.r] = 1; n++; } });
  return n;
}
function ibCountLine() {
  var n = IB.length, r = munshidCount();
  var rec = n === 1 ? 'تسجيل واحد' : (n === 2 ? 'تسجيلان' : (n <= 10 ? ard(n) + ' تسجيلات' : ard(n) + ' تسجيلًا'));
  var men = r === 1 ? 'منشد واحد' : (r === 2 ? 'منشدين' : (r <= 10 ? ard(r) + ' منشدين' : ard(r) + ' منشدًا'));
  return rec + ' · ' + men;
}

function renderIbtihal() {
  var offline = (navigator.onLine === false);
  var rows = IB.map(function (it, i) {
    var on = ibCur === i;
    var label = !on ? '▶ تشغيل'
      : (ibState === 'playing' ? '⏸ إيقاف'
        : (ibState === 'loading' ? '… جارٍ' : '▶ إعادة المحاولة'));
    var err = (on && ibState === 'error')
      ? '<div class="tiny" style="color:var(--bad);margin-top:8px">' + esc(ibErr) + '</div>' : '';
    var border = on && ibState === 'playing' ? ';border-color:var(--gold)' : '';
    return '<div class="card" style="padding:12px' + border + '">' +
      '<div class="row" style="align-items:center;gap:10px">' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-family:Kufi;font-size:15px;color:var(--ink)">' + esc(it.t) + '</div>' +
          '<div class="tiny muted" style="margin-top:3px">' + esc(it.r) + ' · ' + fmtDur(it.d) + '</div>' +
        '</div>' +
        '<button class="btn' + (on && ibState === 'playing' ? ' pri' : '') + '" data-ib="' + i + '" style="flex:0 0 auto">' + label + '</button>' +
      '</div>' + err +
    '</div>';
  }).join('');

  el('ibtihal-body').innerHTML =
    bheadHTML('ibtihal') +
    '<div class="card" style="border-color:rgba(var(--gold-rgb),.55)">' +
      '<div class="row"><b>يحتاج اتصالًا بالإنترنت</b><span style="color:var(--goldd);font-size:15px">⇅</span></div>' +
      '<div class="small muted" style="margin-top:4px;line-height:1.85">الابتهالات تُبثّ من أرشيف الإنترنت ولا تُحفظ على جهازك؛ شغّلها وأنت متصل.</div>' +
      '<div class="tiny muted" style="margin-top:6px">' + ibCountLine() + '</div>' +
      (offline ? '<div class="tiny" style="color:var(--bad);margin-top:6px">لا يوجد اتصال بالإنترنت الآن. القرآن والأذكار والمكتبة تعمل بدونه.</div>' : '') +
    '</div>' +
    (IB.length ? rows : '<div class="card small muted">لا توجد تسجيلات متاحة الآن.</div>') +
    '<div class="tiny muted" style="line-height:1.9;padding:8px 4px 18px">' +
      'المصدر: أرشيف الإنترنت (archive.org) — تسجيلات موسومة في مصدرها بأنها ملك عام أو <span data-noar>CC0</span>. التسجيلات تبقى لأصحابها.' +
    '</div>';

  Array.prototype.forEach.call(el('ibtihal-body').querySelectorAll('[data-ib]'), function (b) {
    b.onclick = function () { ibPlay(+b.getAttribute('data-ib')); };
  });
}





/* ---------- تنبيهات الصلاة: أي صلاة تُنبّه، وقبلها بكم ---------- */
function renderNotif() {
  var st = null;
  if (B && B.adhanStatus) { try { st = JSON.parse(B.adhanStatus()); } catch (e) { st = null; } }

  var statusHtml;
  if (!st) {
    statusHtml = '<div class="tiny muted" style="line-height:1.9">حالة أذونات الجهاز تُقرأ على الموبايل.</div>';
  } else {
    statusHtml = ADHAN_ROWS.map(function (r) {
      var ok = !!st[r[0]];
      return '<div class="astat"><div class="n">' + r[1] + '</div>' +
        (ok ? '<div class="v ok">✓</div>' : '<button class="fix" data-nfix="' + r[0] + '">السماح</button>') + '</div>';
    }).join('') +
      (st.ready ? '<div class="tiny" style="color:var(--okd);margin-top:8px">كل شيء مضبوط.</div>'
                : '<div class="tiny muted" style="margin-top:8px;line-height:1.8">ما دام أي بند ناقصًا قد لا يصل التنبيه. اضغط «السماح» بجانبه.</div>');
  }

  el('notif-body').innerHTML =
    bheadHTML('notif') +
    '<div class="card">' +
      '<div class="row"><b>أي صلاة تُنبّه</b><span class="tiny muted">' + nOn() + '</span></div>' +
      PRAYERS.filter(function (p) { return p.k !== 'sunrise'; }).map(function (p) {
        var md = notifMode[p.k];
        return '<div class="astat" style="margin-top:8px"><div class="n">' + p.n + '</div>' +
          '<button class="chip' + (md !== 'off' ? ' on' : '') + '" data-notif="' + p.k + '">' + notifWord(p.k) + '</button></div>';
      }).join('') +
      '<div class="tiny muted" style="margin-top:10px;line-height:1.9">اضغط للمرور بين ثلاث حالات: «أذان» بصوت، «صامت» تنبيه من غير صوت، «إيقاف» من غير تنبيه. ولا واحدة منها تمنع الصلاة ولا المواقيت.</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="row"><b>تنبيه قبل الصلاة</b><button class="chip" id="notif-lead">' + ard(leadMin) + ' دقائق</button></div>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.9">إشعار صامت قبل الوقت، منفصل عن صوت الأذان. اضغط الرقم لتغييره.</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="row"><b>حالة التنبيهات على الجهاز</b></div>' +
      '<div id="nstat" style="margin-top:6px">' + statusHtml + '</div>' +
    '</div>' +

    '<button class="btn" id="notif-to-prayer" style="width:100%">صوت الأذان واختباره من شاشة المواقيت ›</button>';

  Array.prototype.forEach.call(el('notif-body').querySelectorAll('[data-notif]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-notif');
      var next = notifMode[k] === 'adhan' ? 'silent' : (notifMode[k] === 'silent' ? 'off' : 'adhan');
      setNotifMode(k, next);
      pushSkip();
      if (adhanOn) scheduleAdhan();
      render('notif');
      toast(nameOf(k) + ': ' + notifWord(k));
    };
  });
  Array.prototype.forEach.call(el('notif-body').querySelectorAll('[data-nfix]'), function (b) {
    b.onclick = function () {
      if (B && B.adhanFix) { try { B.adhanFix(b.getAttribute('data-nfix')); } catch (e) {} }
    };
  });
  el('notif-lead').onclick = function () {
    var opts = [5, 10, 15, 20];
    leadMin = opts[(opts.indexOf(leadMin) + 1) % opts.length];
    set('fd_lead', leadMin);
    if (B && B.setLead) { try { B.setLead(leadMin); } catch (e) {} }
    if (adhanOn) scheduleAdhan();
    render('notif');
  };
  el('notif-to-prayer').onclick = function () { go('prayer'); };
}

/* ---------- تنبيهات العبادات: أذكار الصباح والمساء والنوم، وتذكير الورد ----------
   الصباح والمساء مربوطان بمواقيت الصلاة المحسوبة على الجهاز، لا بساعة ثابتة، لأن
   وقتهما هو ما بين الفجر والعصر. الحالة كلها في fd_worship وتُدفع للطبقة الأصلية. */
var worship = get('fd_worship', {morning:true, evening:true, sleep:true, wird:false, kahf:false, bayd:false, off:20, sleepAt:1320, wirdAt:1200, kahfAt:540, baydAt:180});
var WORSHIP_OFFS = [10, 20, 30, 45, 60];
var SLEEP_TIMES = [21 * 60, 21 * 60 + 30, 22 * 60, 22 * 60 + 30, 23 * 60, 23 * 60 + 30, 0];
var WIRD_TIMES = [18 * 60, 19 * 60, 20 * 60, 21 * 60, 22 * 60];
/* سورة الكهف: الجمعة، والوقت المختار صباحًا افتراضيًا */
var KAHF_TIMES = [6 * 60, 8 * 60, 9 * 60, 10 * 60, 11 * 60, 13 * 60, 15 * 60];
/* ليالي البيض: تذكير قبل السحور، فالأوقات في آخر الليل */
var BAYD_TIMES = [0, 1 * 60, 2 * 60, 3 * 60, 4 * 60];
var WORSHIP_IDS = ['morning', 'evening', 'sleep', 'wird'];

function pushWorship(ask) {
  if (!B || !B.worshipSet) return;
  try {
    B.worshipSet(JSON.stringify({
      morning: !!worship.morning, evening: !!worship.evening,
      sleep: !!worship.sleep, wird: !!worship.wird, kahf: !!worship.kahf, bayd: !!worship.bayd,
      off: worship.off, sleepAt: worship.sleepAt, wirdAt: worship.wirdAt,
      kahfAt: worship.kahfAt, baydAt: worship.baydAt
    }), !!ask);
  } catch (e) {}
}
function wStatus() {
  if (B && B.worshipStatus) { try { return JSON.parse(B.worshipStatus()); } catch (e) {} }
  return null;
}
function minLabel(m) { return ard(two(Math.floor(m / 60)) + ':' + two(m % 60)); }
function wSwRow(id, name, sub) {
  var on = !!worship[id];
  return '<div class="row" style="margin-top:10px"><div><div style="font-weight:600">' + esc(name) + '</div>' +
    '<div class="tiny muted" style="margin-top:2px">' + esc(sub) + '</div></div>' +
    '<span class="sw' + (on ? ' on' : '') + '" data-wsw="' + id + '"><i></i></span></div>';
}

function renderWorship() {
  var st = wStatus();
  var nextLine;
  if (!st) {
    nextLine = '<div class="tiny muted" style="line-height:1.9">حالة التنبيه تُقرأ على الموبايل.</div>';
  } else if (!st.nextAt) {
    nextLine = '<div class="tiny muted" style="line-height:1.9">مفيش تنبيه مشغّل دلوقتي.</div>';
  } else {
    var d = new Date(st.nextAt);
    var same = d.toDateString() === new Date().toDateString();
    nextLine = '<div class="tiny muted" style="line-height:1.9">أقرب تنبيه: ' +
      '<b style="color:var(--ink)">' + esc(st.nextName || '') + '</b> · ' +
      (same ? 'النهارده' : 'غدًا') + ' ' + clock12(d) + '</div>';
  }

  var statusRows = '';
  if (st) {
    var rows = [
      ['notif', 'الإشعارات مسموحة للتطبيق'],
      ['exact', 'التنبيهات الدقيقة مسموحة'],
      ['battery', 'التطبيق مستثنى من توفير الطاقة'],
      ['channel', 'قناة تنبيهات العبادات مفتوحة']
    ];
    statusRows = rows.map(function (r) {
      var ok = !!st[r[0]];
      return '<div class="astat"><div class="n">' + r[1] + '</div>' +
        (ok ? '<div class="v ok">✓</div>'
            : '<button class="fix" data-wfix="' + (r[0] === 'channel' ? 'app' : r[0]) + '">السماح</button>') + '</div>';
    }).join('') +
      (st.exact ? '' : '<div class="tiny muted" style="margin-top:8px;line-height:1.9">النظام مش سامح بتنبيهات دقيقة، فممكن يتأخر التنبيه دقائق.</div>');
  } else {
    statusRows = '<div class="tiny muted">تُقرأ حالة الجهاز على الموبايل.</div>';
  }

  el('worship-body').innerHTML =
    bheadHTML('worship') +
    '<div class="card">' +
      wSwRow('morning', 'أذكار الصباح', 'تنبيه بعد الفجر') +
      (worship.morning ? '<div class="row" style="margin-top:8px"><span class="tiny muted">الوقت</span>' +
        '<button class="chip" data-woff="1" style="color:var(--goldd)">بعد الفجر بـ ' + ard(worship.off) + ' دقيقة</button></div>' : '') +
      '<div class="rule2"></div>' +
      wSwRow('evening', 'أذكار المساء', 'تنبيه بعد العصر') +
      (worship.evening ? '<div class="row" style="margin-top:8px"><span class="tiny muted">الوقت</span>' +
        '<button class="chip" data-woff="1" style="color:var(--goldd)">بعد العصر بـ ' + ard(worship.off) + ' دقيقة</button></div>' : '') +
      '<div class="rule2"></div>' +
      wSwRow('sleep', 'أذكار النوم', 'تنبيه قبل النوم') +
      (worship.sleep ? '<div class="row" style="margin-top:8px"><span class="tiny muted">الوقت</span>' +
        '<button class="chip" data-wtime="sleep" style="color:var(--goldd)">' + minLabel(worship.sleepAt) + '</button></div>' : '') +
    '</div>' +
    '<div class="card">' +
      wSwRow('wird', 'تذكير بالورد', 'جلسة قراءة كل يوم') +
      (worship.wird ? '<div class="row" style="margin-top:8px"><span class="tiny muted">الوقت</span>' +
        '<button class="chip" data-wtime="wird" style="color:var(--goldd)">' + minLabel(worship.wirdAt) + '</button></div>' : '') +
    '</div>' +
    '<div class="card">' +
      wSwRow('kahf', 'سورة الكهف', 'تذكير كل جمعة') +
      (worship.kahf ? '<div class="row" style="margin-top:8px"><span class="tiny muted">الوقت</span>' +
        '<button class="chip" data-wtime="kahf" style="color:var(--goldd)">' + minLabel(worship.kahfAt) + '</button></div>' : '') +
      '<div class="rule2"></div>' +
      wSwRow('bayd', 'ليالي البيض', 'تذكير قبل السحور في ١٣ و١٤ و١٥ من الشهر الهجري') +
      (worship.bayd ? '<div class="row" style="margin-top:8px"><span class="tiny muted">الوقت</span>' +
        '<button class="chip" data-wtime="bayd" style="color:var(--goldd)">' + minLabel(worship.baydAt) + '</button></div>' : '') +
    '</div>' +
    '<div class="card">' +
      '<div class="row"><b>أقرب تنبيه</b></div>' + nextLine +
      '<div style="margin-top:10px">' + statusRows + '</div>' +
      '<button class="chip" id="w-test" style="margin-top:12px;width:100%;text-align:center">جرّب تنبيهًا بعد ١٠ ثوانٍ</button>' +
      '<div class="tiny muted" id="w-testnote" style="margin-top:8px;line-height:1.8">التجربة تمرّ بنفس طريق التنبيه الحقيقي: المنبّه ثم الإشعار. اقفل الشاشة بعد الضغط.</div>' +
    '</div>' +
    '<div class="card"><div class="tiny muted" style="line-height:1.9">التنبيه بيوصل حتى لو التطبيق مقفول، وصوته صوت الإشعار العادي مش رنة أذان، وتقدر تسكّته من إعدادات النظام. وقت الصباح والمساء بيتحسب على مواقيت ' + esc(city.n) + '.</div></div>';

  Array.prototype.forEach.call(el('worship-body').querySelectorAll('[data-wsw]'), function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-wsw');
      worship[id] = !worship[id];
      set('fd_worship', worship);
      pushWorship(true);
      render('worship');
      toast(worship[id] ? 'تم تشغيل ' + wName(id) : 'تم إيقاف ' + wName(id));
    };
  });
  Array.prototype.forEach.call(el('worship-body').querySelectorAll('[data-woff]'), function (b) {
    b.onclick = function () {
      worship.off = WORSHIP_OFFS[(WORSHIP_OFFS.indexOf(worship.off) + 1) % WORSHIP_OFFS.length];
      set('fd_worship', worship);
      pushWorship(false);
      render('worship');
    };
  });
  Array.prototype.forEach.call(el('worship-body').querySelectorAll('[data-wtime]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-wtime');
      var list = k === 'sleep' ? SLEEP_TIMES : (k === 'kahf' ? KAHF_TIMES : (k === 'bayd' ? BAYD_TIMES : WIRD_TIMES));
      var cur = k === 'sleep' ? worship.sleepAt : (k === 'kahf' ? worship.kahfAt : (k === 'bayd' ? worship.baydAt : worship.wirdAt));
      var at = list.indexOf(cur);
      var v = list[(at + 1) % list.length];
      if (k === 'sleep') worship.sleepAt = v;
      else if (k === 'kahf') worship.kahfAt = v;
      else if (k === 'bayd') worship.baydAt = v;
      else worship.wirdAt = v;
      set('fd_worship', worship);
      pushWorship(false);
      render('worship');
    };
  });
  Array.prototype.forEach.call(el('worship-body').querySelectorAll('[data-wfix]'), function (b) {
    b.onclick = function () {
      if (B && B.adhanFix) { try { B.adhanFix(b.getAttribute('data-wfix')); } catch (e) {} }
    };
  });
  var tb = el('w-test');
  if (tb) tb.onclick = function () {
    if (!B || !B.worshipTest) { toast('التجربة تعمل على الموبايل'); return; }
    var idx = 0;
    for (var i = 0; i < WORSHIP_IDS.length; i++) if (worship[WORSHIP_IDS[i]]) { idx = i; break; }
    try { B.worshipTest(idx); } catch (e) { toast('تعذّر ضبط التجربة'); return; }
    var note = el('w-testnote');
    if (note) note.textContent = 'التجربة مضبوطة. اقفل الشاشة وانتظر عشر ثوانٍ.';
    toast('بعد عشر ثوانٍ');
  };
}

/* ---------- إذاعة القرآن: بثّ حي في خدمة أمامية ----------
   الصوت في الجافا لا في الصفحة، فالشاشة تعرض الحالة وتأمر فقط. كل محطة هنا مُتحقَّق
   منها: HTTPS بلا تحويل، وتعيد صوتًا الآن، وكلها ١٢٨ ك.ب/ث إلا الكويتية ٦٤. */
var RADIO = [
  {g:'إذاعات', items:[
    {id:'tarateel', n:'ترتيل', s:'تلاوات متتابعة لقرّاء كثيرين', u:'https://backup.qurango.net/radio/tarateel'},
    {id:'tafseer', n:'تفسير', s:'برامج تفسير القرآن', u:'https://backup.qurango.net/radio/tafseer'},
    {id:'adhkar-sabah', n:'أذكار الصباح', s:'أذكار الصباح مسموعة', u:'https://backup.qurango.net/radio/athkar_sabah'},
    {id:'adhkar-masa', n:'أذكار المساء', s:'أذكار المساء مسموعة', u:'https://backup.qurango.net/radio/athkar_masa'},
    {id:'baqarah', n:'سورة البقرة', s:'البقرة متتابعة بأصوات متعددة', u:'https://backup.qurango.net/radio/albaqarah'},
    {id:'ruqyah', n:'الرقية الشرعية', s:'الرقية من الكتاب والسنة', u:'https://backup.qurango.net/radio/roqiah'},
    {id:'seerah', n:'في ظلال السيرة', s:'حلقات متصلة في سيرة النبي ﷺ', u:'https://backup.qurango.net/radio/fi_zilal_alsiyra'},
    {id:'kuwait', n:'إذاعة القرآن — الكويت', s:'تلاوات، ونصف استهلاك البيانات', u:'https://radio.mp3islam.com/listen/quran_radio/radio.mp3', mb:'٢٨'}
  ]},
  {g:'قراء', items:[
    {id:'minshawi', n:'المنشاوي', s:'المرتّل', u:'https://backup.qurango.net/radio/mohammed_siddiq_alminshawi'},
    {id:'hussary', n:'الحصري', s:'المرتّل', u:'https://backup.qurango.net/radio/mahmoud_khalil_alhussary'},
    {id:'abdulbasit', n:'عبدالباسط عبدالصمد', s:'المرتّل', u:'https://backup.qurango.net/radio/abdulbasit_abdulsamad'},
    {id:'mustafa', n:'مصطفى إسماعيل', s:'تلاوة الإذاعة المصرية', u:'https://backup.qurango.net/radio/mustafa_ismail'}
  ]}
];
var radioPoll = null;

function radioAll() {
  var out = [];
  RADIO.forEach(function (g) { g.items.forEach(function (x) { out.push(x); }); });
  return out;
}
function radioStatus() {
  if (B && B.radioState) { try { return JSON.parse(B.radioState()); } catch (e) {} }
  return null;
}
function radioText(st) {
  if (!st || !st.state || st.state === 'idle') return '';
  if (st.state === 'connecting') return 'جارٍ الاتصال…';
  if (st.state === 'retry') return st.err === 'focus' ? 'موقوفة مؤقتًا، وهترجع لوحدها' : 'جارٍ إعادة الاتصال…';
  if (st.state === 'error') return 'انقطع البث. جرّب محطة تانية أو جرّب بعد شوية.';
  return 'شغّالة الآن';
}

function renderRadio() {
  var st = radioStatus();
  var cur = st && st.station ? st.station : '';
  var now = radioText(st);

  var groups = RADIO.map(function (g) {
    var rows = g.items.map(function (x) {
      var on = cur === x.id && st.state !== 'idle';
      return '<button class="lrow" data-st="' + x.id + '"><div><div class="nm">' + esc(x.n) + '</div>' +
        '<div class="sub">' + esc(x.s) + (x.mb ? ' · حوالي ' + x.mb + ' م.ب في الساعة' : '') + '</div></div>' +
        '<span class="chip' + (on ? ' on' : '') + '" style="color:var(--goldd)">' + (on ? 'إيقاف' : 'شغّل') + '</span></button>';
    }).join('');
    return '<h2 style="margin-top:14px">' + esc(g.g) + '</h2>' +
      '<div class="card" style="padding:2px 10px">' + rows + '</div>';
  }).join('');

  el('radio-body').innerHTML =
    bheadHTML('radio') +
    (now ? '<div class="card"><div style="font-weight:600;font-size:15px">' + esc(st.name || '') + '</div>' +
      '<div class="tiny" id="rd-state" style="color:var(--goldd);margin-top:6px">' + esc(now) + '</div></div>' : '') +
    '<div class="card"><div class="tiny muted" style="line-height:1.95">البثّ يحتاج إنترنت، ويشتغل والتطبيق في الخلفية أو الشاشة مقفولة، ومعاه إشعار فيه زر إيقاف. لو انقطع يرجع لوحده، ولو المكالمة أو الأذان أخد الصوت يوقف ويرجع بعدها. كل إذاعة هنا ١٢٨ ك.ب/ث ≈ ٥٧ م.ب في الساعة إلا الكويتية.</div></div>' +
    groups +
    '<h2 style="margin-top:14px">القاهرة</h2>' +
    '<div class="card"><div style="font-weight:600;font-size:15px">إذاعة القرآن الكريم من القاهرة</div>' +
      '<div class="tiny muted" style="margin-top:4px;line-height:1.9">مفيش بثّ مباشر ليها جوه التطبيق: بثّهم الرسمي مشفّر ولا يُشغَّل خارج موقعهم. الاتنين دول يفتحوا في المتصفح.</div>' +
      '<div class="row" style="margin-top:10px;gap:8px">' +
        '<button class="chip" id="rd-site" style="color:var(--goldd);flex:1">موقع الإذاعة</button>' +
        '<button class="chip" id="rd-yt" style="color:var(--goldd);flex:1">قناتها على يوتيوب</button>' +
      '</div></div>' +
    '<div class="card"><div class="tiny muted" style="line-height:1.9">المحطات من Qurango ومحطة القرآن الكويتية، وكلها HTTPS بلا تحويل.</div></div>';

  Array.prototype.forEach.call(el('radio-body').querySelectorAll('[data-st]'), function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-st');
      var cur2 = radioStatus();
      if (cur2 && cur2.station === id && cur2.state !== 'idle') {
        try { B.radioStop(); } catch (e) {}
        toast('اتقفلت الإذاعة');
        setTimeout(function () { render('radio'); }, 150);
        return;
      }
      var x = null;
      radioAll().forEach(function (y) { if (y.id === id) x = y; });
      if (!x || !B || !B.radioPlay) { toast('الإذاعة تعمل على الموبايل'); return; }
      try { B.radioPlay(x.id, x.n, x.u); } catch (e) { toast('تعذّر تشغيل الإذاعة'); return; }
      toast('جارٍ الاتصال بـ' + x.n);
      setTimeout(function () { render('radio'); }, 200);
    };
  });
  var site = el('rd-site');
  if (site) site.onclick = function () {
    if (!B || !B.openUrl) { toast('يفتح على الموبايل'); return; }
    try { B.openUrl('https://misrquran.gov.eg'); } catch (e) {}
  };
  var yt = el('rd-yt');
  if (yt) yt.onclick = function () {
    if (!B || !B.openUrl) { toast('يفتح على الموبايل'); return; }
    try { B.openUrl('https://www.youtube.com/@Quran_Radio_EG/live'); } catch (e) {}
  };

  if (radioPoll) { clearInterval(radioPoll); radioPoll = null; }
  radioPoll = setInterval(function () {
    if (current !== 'radio') { clearInterval(radioPoll); radioPoll = null; return; }
    var s2 = radioStatus();
    var e2 = el('rd-state');
    var txt = radioText(s2);
    if (e2 && txt) { e2.textContent = txt; }
    else if (txt && !e2) { render('radio'); }
  }, 1500);
}

function wName(id) {
  return id === 'morning' ? 'تنبيه الصباح' : id === 'evening' ? 'تنبيه المساء'
    : id === 'sleep' ? 'تنبيه النوم' : 'تذكير الورد';
}

function nOn() {
  var n = 0;
  PRAYERS.forEach(function (p) { if (p.k !== 'sunrise' && notifOn[p.k] !== false) n++; });
  return n === 5 ? 'الخمس كلها' : (n === 0 ? 'كلها صامتة' : ard(n) + ' من ٥');
}


/* ---------- خطوات الوضوء وخطوات الصلاة ---------- */
function verseCard(s, a, from, to) {
  var t = (window.QURAN && QURAN.text[s - 1] && QURAN.text[s - 1][a - 1]) || '';
  if (!t) return '';
  /* الدليل كاملًا قد يطول؛ يُقتصر على شطره المتعلق بالخطوات */
  if (from) { var i = t.indexOf(from); if (i > 0) t = '… ' + t.slice(i); }
  if (to) { var j = t.indexOf(to); if (j > 0) t = t.slice(0, j + to.length) + ' …'; }
  var nm = (QURAN.surahs[s - 1] || {}).name || '';
  return '<div class="card" style="text-align:center">' +
    '<div class="mushaf" style="font-size:18px;line-height:2.2">\uFD3F' + esc(t) + '\uFD3F</div>' +
    '<div class="tiny muted" style="margin-top:6px">سورة ' + esc(nm) + ' · الآية ' + ard(a) + '</div>' +
  '</div>';
}

function renderSteps(kind) {
  var w = (kind === 'wudu');
  var list = (w ? window.WUDU_STEPS : window.SALAH_STEPS) || [];
  var title = w ? 'الوضوء' : 'الصلاة';

  el(kind + '-body').innerHTML =
    bheadHTML(kind) +
    (w ? verseCard(5, 6, 'إِذَا قُمْتُمْ إِلَى ٱلصَّلَوٰةِ', 'إِلَى ٱلْكَعْبَيْنِ')
       : verseCard(2, 238, 'حَٰفِظُوا۟ عَلَى ٱلصَّلَوَٰتِ', 'وَٱلصَّلَوٰةِ ٱلْوُسْطَىٰ')) +
    '<div class="card tiny muted" style="line-height:1.9">هذه خطوات ' + title + ' المتفق عليها، مرتبة كما تُفعل. ولم يُذكر فيها ما يختلف فيه الفقهاء.</div>' +
    list.map(function (st, i) {
      var art = (w && window.WUDU_ART && window.WUDU_ART[i]) ? window.WUDU_ART[i] : '';
      return '<div class="card" style="padding:12px">' +
        (art ? '<div class="stepart">' + art + '</div>' : '') +
        '<div class="row" style="align-items:flex-start;gap:10px">' +
          '<div class="dgtm" style="flex:0 0 28px;height:28px;border-radius:50%;border:1px solid var(--gold);color:var(--goldd);display:flex;align-items:center;justify-content:center;font-size:15.5px">' + ard(i + 1) + '</div>' +
          '<div style="flex:1;min-width:0">' +
            '<div style="font-family:Kufi;font-size:15px;color:var(--ink)">' + esc(st.h) + '</div>' +
            '<div class="small" style="margin-top:4px;line-height:1.95;color:var(--ink2)">' + esc(st.p) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('') +
    '<div class="card tiny muted" style="line-height:1.9">' +
      'الخطوات مكتوبة بصيغة مشتركة، ولا تفتي في الاختلاف بين المذاهب. وما دقّ منها فمرجعه إلى من تثق بعلمه.' +
    '</div>';
}

/* ---------- الصيام: سجل على الجهاز وعدّاد للقضاء، بلا أحكام ---------- */
var fasts = get('fd_fasts', {});
var qadaDays = get('fd_qada', 0);

function fastDayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function fastsInMonth(y, m) {
  var out = [];
  for (var k in fasts) {
    if (!fasts.hasOwnProperty(k) || !fasts[k]) continue;
    var p = k.split('-');
    if (+p[0] === y && (+p[1] - 1) === m) out.push(+p[2]);
  }
  return out.sort(function (a, b) { return a - b; });
}
function fastsInHijriMonth() {
  var today = new Date(), h = hijriOf(today);
  if (!h) return 0;
  var n = 0;
  for (var k in fasts) {
    if (!fasts.hasOwnProperty(k) || !fasts[k]) continue;
    var p = k.split('-');
    var hh = hijriOf(new Date(+p[0], +p[1] - 1, +p[2]));
    if (hh && hh.m === h.m && hh.y === h.y) n++;
  }
  return n;
}

function renderFast() {
  var today = new Date();
  var h = hijriOf(today);
  var tk = fastDayKey(today);
  var on = !!fasts[tk];
  var monthDays = fastsInMonth(today.getFullYear(), today.getMonth());
  var total = 0;
  for (var k in fasts) if (fasts.hasOwnProperty(k) && fasts[k]) total++;

  /* أقرب اثنين وخميس قادمين، للتنبيه فقط */
  var next = [];
  for (var i = 0; i < 8 && next.length < 2; i++) {
    var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    var w = d.getDay();
    if (w === 1 || w === 4) next.push({d: d, w: w === 1 ? 'الاثنين' : 'الخميس'});
  }

  el('fast-body').innerHTML =
    bheadHTML('fast') +
    '<div class="card">' +
      '<div class="tiny" style="color:var(--goldd)">اليوم</div>' +
      '<div style="font-family:Kufi;font-size:17px;margin-top:4px">' + ard(today.getDate()) + ' ' + GMONTHS[today.getMonth()] + ' ' + ard(today.getFullYear()) + '</div>' +
      (h ? '<div class="small muted" style="margin-top:2px">' + ard(h.d) + ' ' + HIJRI_MONTHS[h.m - 1] + ' ' + ard(h.y) + 'هـ</div>' : '') +
      '<button class="btn' + (on ? ' pri' : '') + '" id="fast-today" style="width:100%;margin-top:12px">' +
        (on ? '✓ مسجّل صيام اليوم — اضغط للتراجع' : 'سجّل صيام اليوم') + '</button>' +
    '</div>' +

    '<div class="card">' +
      '<div class="row"><b>هذا الشهر</b><span class="small muted">' + nDaysWord(monthDays.length) + '</span></div>' +
      (monthDays.length
        ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' + monthDays.map(function (d) {
            return '<span class="badge dgtm" style="font-size:14px">' + ard(d) + '</span>';
          }).join('') + '</div>'
        : '<div class="small muted" style="margin-top:6px">لم تُسجّل أي يوم هذا الشهر.</div>') +
      '<div class="rule2"></div>' +
      '<div class="row"><span class="small muted">في الشهر الهجري الحالي</span><span class="small">' + nDaysWord(fastsInHijriMonth()) + '</span></div>' +
      '<div class="row"><span class="small muted">الإجمالي المسجّل</span><span class="small">' + nDaysWord(total) + '</span></div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="row"><b>أيام القضاء</b>' +
        (qadaDays
          ? '<span class="dgtm" style="font-family:Kufi;font-size:22px;color:var(--goldd)">' + ard(qadaDays) + '</span>'
          : '<span class="small muted">لا شيء</span>') + '</div>' +
      '<div class="btns" style="margin-top:10px">' +
        '<button class="btn" id="qada-minus">− يوم</button>' +
        '<button class="btn" id="qada-plus">+ يوم</button>' +
      '</div>' +
      '<div class="tiny muted" style="margin-top:8px;line-height:1.9">عدّاد تكتبه بنفسك لتعرف ما بقي عليك. التطبيق لا يحدد حكمًا ولا يفتي، وما تكتبه يبقى على جهازك.</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="small muted">أقرب أيام الاثنين والخميس:</div>' +
      '<div class="row" style="margin-top:6px">' + next.map(function (x) {
        return '<span class="small">' + x.w + ' ' + ard(x.d.getDate()) + ' ' + GMONTHS[x.d.getMonth()] + '</span>';
      }).join('') + '</div>' +
      '<div class="tiny muted" style="margin-top:8px">التواريخ للعِلم فقط، والتطبيق لا يفتي في الصيام.</div>' +
    '</div>';

  el('fast-today').onclick = function () {
    if (fasts[tk]) delete fasts[tk]; else fasts[tk] = true;
    set('fd_fasts', fasts);
    render('fast');
    toast(fasts[tk] ? 'تم تسجيل صيام اليوم' : 'تم التراجع عن تسجيل اليوم');
  };
  el('qada-plus').onclick = function () { qadaDays = Math.min(999, qadaDays + 1); set('fd_qada', qadaDays); render('fast'); };
  el('qada-minus').onclick = function () { qadaDays = Math.max(0, qadaDays - 1); set('fd_qada', qadaDays); render('fast'); };
}

function nDaysWord(n) {
  if (!n) return 'لم تُسجّل بعد';
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومان';
  if (n <= 10) return ard(n) + ' أيام';
  return ard(n) + ' يومًا';
}

/* ---------- التقويم الميلادي: شبكة الشهر بالهجري ومواقيت كل يوم ---------- */
var calY = null, calM = null, calSel = null;
var DOW_AR = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
var GMONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/* الشهر الميلادي يمتد على شهرين هجريين، فالسطر يقول من أوله إلى آخره */
function calHijriSpan() {
  var a = hijriOf(new Date(calY, calM, 1));
  var nDays = new Date(calY, calM + 1, 0).getDate();
  var b = hijriOf(new Date(calY, calM, nDays));
  if (!a || !b) return '';
  var left = HIJRI_MONTHS[a.m - 1] + ' ' + ard(a.y) + 'هـ';
  var right = HIJRI_MONTHS[b.m - 1] + ' ' + ard(b.y) + 'هـ';
  return a.m === b.m ? left : left + ' — ' + right;
}

function renderCal() {
  var now = new Date();
  if (calY === null) { calY = now.getFullYear(); calM = now.getMonth(); }
  if (calSel === null) calSel = {y: now.getFullYear(), m: now.getMonth(), d: now.getDate()};

  var first = new Date(calY, calM, 1);
  var nDays = new Date(calY, calM + 1, 0).getDate();
  var pad = (first.getDay() + 1) % 7;   /* الأسبوع يبدأ بالسبت */

  var cells = '';
  for (var i = 0; i < pad; i++) cells += '<div></div>';
  for (var d = 1; d <= nDays; d++) {
    var dt = new Date(calY, calM, d);
    var h = hijriOf(dt);
    var isToday = (d === now.getDate() && calM === now.getMonth() && calY === now.getFullYear());
    var isSel = (calSel.y === calY && calSel.m === calM && calSel.d === d);
    cells += '<button data-day="' + d + '" style="border:1px solid ' + (isSel ? 'var(--gold)' : 'transparent') +
      ';background:' + (isSel ? 'rgba(var(--gold-rgb),.14)' : 'transparent') +
      ';border-radius:12px;padding:6px 2px 4px;font-family:inherit">' +
      '<div class="dgtm" style="font-size:15.5px;line-height:1.25;color:' + (isToday ? 'var(--goldd)' : 'var(--ink)') + '">' + ard(d) + '</div>' +
      '<div class="dgtm" style="font-size:13px;line-height:1.3;color:var(--muted2)">' + (h ? ard(h.d) : '') + '</div>' +
      '</button>';
  }

  var sd = new Date(calSel.y, calSel.m, calSel.d);
  var sh = hijriOf(sd);
  var st = timesFor(calSel.y, calSel.m + 1, calSel.d);

  el('cal-body').innerHTML =
    bheadHTML('cal') +
    '<div class="row" style="align-items:center">' +
      '<button class="chip" id="cal-prev">›</button>' +
      '<div style="flex:1;text-align:center;font-family:Kufi;font-size:17px">' + GMONTHS[calM] + ' ' + ard(calY) + '</div>' +
      '<button class="chip" id="cal-next">‹</button>' +
    '</div>' +
    '<div class="tiny muted center" style="padding:2px 0 8px">' + calHijriSpan() + '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:6px">' +
      DOW_AR.map(function (w) { return '<div class="tiny muted center">' + w + '</div>'; }).join('') +
    '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">' + cells + '</div>' +
    '<div class="row" style="margin-top:10px"><button class="chip" id="cal-today">اليوم</button>' +
      '<span class="tiny muted">الميلادي فوق، والهجري تحته</span></div>' +

    '<div class="card" style="margin-top:10px">' +
      '<div class="tiny" style="color:var(--goldd)">' + DOW_AR[(sd.getDay() + 1) % 7] + '</div>' +
      '<div style="font-family:Kufi;font-size:17px;margin-top:4px">' + ard(calSel.d) + ' ' + GMONTHS[calSel.m] + ' ' + ard(calSel.y) + '</div>' +
      (sh ? '<div class="small muted" style="margin-top:2px">' + ard(sh.d) + ' ' + HIJRI_MONTHS[sh.m - 1] + ' ' + ard(sh.y) + 'هـ</div>' : '') +
      '<div class="rule2"></div>' +
      PRAYERS.map(function (p) {
        return '<div class="row"><span class="small">' + p.n + '</span><span class="small dgtm">' + (st[p.k] ? st[p.k].t : '—') + '</span></div>';
      }).join('') +
    '</div>';

  el('cal-prev').onclick = function () { calM--; if (calM < 0) { calM = 11; calY--; } render('cal'); };
  el('cal-next').onclick = function () { calM++; if (calM > 11) { calM = 0; calY++; } render('cal'); };
  el('cal-today').onclick = function () {
    var n2 = new Date(); calY = n2.getFullYear(); calM = n2.getMonth();
    calSel = {y: n2.getFullYear(), m: n2.getMonth(), d: n2.getDate()};
    render('cal');
  };
  Array.prototype.forEach.call(el('cal-body').querySelectorAll('[data-day]'), function (b) {
    b.onclick = function () { calSel = {y: calY, m: calM, d: +b.getAttribute('data-day')}; render('cal'); };
  });
}

/* ---------- بحث واحد في كل الأقسام ---------- */
var SRCH_Q = '', srchTimer = null, QN = null;

/* نفس التطبيع المستخدم في المكتبة: النص مشكول، فالبحث بلا تشكيل */
function normMap(t) {
  var out = '', map = [];
  for (var i = 0; i < t.length; i++) {
    var ch = t.charAt(i), rep;
    if (/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED\u0610-\u061A]/.test(ch)) continue;
    if (/[\u0623\u0625\u0622\u0671]/.test(ch)) rep = '\u0627';
    else if (ch === '\u0649') rep = '\u064A';
    else if (ch === '\u0624') rep = '\u0648';
    else if (ch === '\u0626') rep = '\u064A';
    else if (/\s/.test(ch)) rep = ' ';
    else rep = ch;
    if (rep === ' ' && out.charAt(out.length - 1) === ' ') continue;
    out += rep; map.push(i);
  }
  return {n: out, map: map};
}

function quranIndex() {
  if (QN) return QN;
  QN = [];
  var t = (window.QURAN && QURAN.text) || [];
  for (var s = 0; s < t.length; s++) {
    var row = t[s] || [];
    for (var a = 0; a < row.length; a++) QN.push([s + 1, a + 1, normMap(row[a]).n]);
  }
  return QN;
}

function srchSnippet(text, nq) {
  var m = normMap(text);
  var idx = m.n.indexOf(nq);
  if (idx < 0) return esc(text.length > 150 ? text.slice(0, 150) + '…' : text);
  var from = Math.max(0, idx - 45), to = Math.min(m.n.length, idx + nq.length + 60);
  var oFrom = m.map[from] === undefined ? 0 : m.map[from];
  var oTo = m.map[to - 1] === undefined ? text.length : m.map[to - 1] + 1;
  var head = oFrom > 0 ? '…' : '', tail = oTo < text.length ? '…' : '';
  var before = esc(text.slice(oFrom, m.map[idx]));
  var hit = esc(text.slice(m.map[idx], m.map[idx + nq.length - 1] + 1));
  var after = esc(text.slice(m.map[idx + nq.length - 1] + 1, oTo));
  return head + before + '<b style="color:var(--goldd)">' + hit + '</b>' + after + tail;
}

function searchAll(q) {
  var nq = normMap(q).n.trim();
  if (nq.length < 2) return {q: q, groups: [], total: 0};
  var groups = [], total = 0;

  var hits = [], all = quranIndex(), seen = 0;
  for (var i = 0; i < all.length; i++) {
    if (all[i][2].indexOf(nq) >= 0) {
      seen++;
      if (hits.length < 25) hits.push({k: 'quran', s: all[i][0], a: all[i][1], x: QURAN.text[all[i][0] - 1][all[i][1] - 1]});
    }
  }
  if (seen) {
    total += seen;
    groups.push({t: 'القرآن الكريم', n: seen, rows: hits.map(function (h) {
      return {lbl: 'سورة ' + (QURAN.surahs[h.s - 1] || {}).name + ' · الآية ' + ard(h.a), x: srchSnippet(h.x, nq), mf: true, go: function () { openSurah(h.s, h.a); }};
    })});
  }

  var dh = [], dhN = 0;
  (window.ADHKAR || []).forEach(function (c, ci) {
    c.i.forEach(function (it) {
      if (normMap(it.x).n.indexOf(nq) >= 0) {
        dhN++;
        if (dh.length < 12) dh.push({lbl: c.t, x: srchSnippet(it.x, nq), go: function () { openChapter(ci); go('chapter'); }});
      }
    });
  });
  if (dhN) { total += dhN; groups.push({t: 'الأذكار والأدعية', n: dhN, rows: dh}); }

  var ar = [], arN = 0;
  (window.ARBAIN || []).forEach(function (h, hi) {
    if (normMap(h.t).n.indexOf(nq) >= 0) {
      arN++;
      if (ar.length < 10) ar.push({lbl: 'الحديث ' + ard(h.n), x: srchSnippet(h.t, nq), go: function () { go('arbain'); }});
    }
  });
  if (arN) { total += arN; groups.push({t: 'الأربعون النووية', n: arN, rows: ar}); }

  var nm = [], nmN = 0;
  (window.ASMA99 || []).forEach(function (x) {
    if (normMap(x).n.indexOf(nq) >= 0) {
      nmN++;
      if (nm.length < 10) nm.push({lbl: 'أسماء الله الحسنى', x: srchSnippet(x, nq), go: function () { go('asma'); }});
    }
  });
  if (nmN) { total += nmN; groups.push({t: 'أسماء الله الحسنى', n: nmN, rows: nm}); }

  var ln = [], lnN = 0;
  (window.LEARN || []).forEach(function (l, li) {
    var body = l.t + ' ' + (l.parts || []).map(function (p) { return p.h + ' ' + p.p; }).join(' ');
    if (normMap(body).n.indexOf(nq) >= 0) {
      lnN++;
      if (ln.length < 10) ln.push({lbl: l.t, x: srchSnippet(body, nq), go: function () { openLesson(li); }});
    }
  });
  if (lnN) { total += lnN; groups.push({t: 'تعلّم', n: lnN, rows: ln}); }

  return {q: q, groups: groups, total: total, lib: !!window.LIBRARY};
}

/* Arabic counts read wrong without this: ١ قسم، ٢ قسمين، ٣-١٠ أقسام، ١١ قسمًا */
function nRes(n) { return n === 1 ? 'نتيجة واحدة' : (n === 2 ? 'نتيجتان' : (n <= 10 ? ard(n) + ' نتائج' : ard(n) + ' نتيجة')); }
function nSec(n) { return n === 1 ? 'قسم واحد' : (n === 2 ? 'قسمين' : (n <= 10 ? ard(n) + ' أقسام' : ard(n) + ' قسمًا')); }

function renderSearch() {
  el('search-body').innerHTML =
    bheadHTML('search') +
    '<input class="field" id="q-search" placeholder="اكتب كلمة أو جزء آية…" value="' + esc(SRCH_Q) + '" autocomplete="off">' +
    '<div id="search-res"></div>';

  var inp = el('q-search');
  inp.oninput = function () {
    SRCH_Q = inp.value;
    if (srchTimer) clearTimeout(srchTimer);
    srchTimer = setTimeout(function () { drawResults(); }, 160);
  };
  drawResults();
}

function drawResults() {
  var box = el('search-res');
  if (!box) return;
  var q = (SRCH_Q || '').trim();
  if (normMap(q).n.trim().length < 2) {
    box.innerHTML = '<div class="card tiny muted" style="line-height:1.95">' +
      'يبحث في: القرآن الكريم · الأذكار والأدعية · الأربعون النووية · أسماء الله الحسنى · تعلّم.<br>' +
      'اكتب حرفين على الأقل. البحث يتجاهل التشكيل وأشكال الألف، فيجد «الرحمن» و«الرَّحْمَٰن» سواء.' +
      '</div>';
    return;
  }
  var res = searchAll(q);
  if (!res.total) {
    box.innerHTML = '<div class="card small muted">لا نتيجة لـ «' + esc(q) + '». جرّب كلمة أقصر أو بلا همزات.</div>';
    return;
  }
  box.innerHTML = '<div class="tiny muted" style="padding:2px 4px 8px">' + nRes(res.total) + ' في ' + nSec(res.groups.length) + '</div>' +
    res.groups.map(function (g, gi) {
      return '<div class="tiny" style="color:var(--goldd);padding:10px 4px 6px">' + esc(g.t) + ' · ' + ard(g.n) +
        (g.n > g.rows.length ? ' (أول ' + ard(g.rows.length) + ')' : '') + '</div>' +
        g.rows.map(function (r, ri) {
          return '<button class="card" data-g="' + gi + '" data-r="' + ri + '" style="display:block;width:100%;text-align:right;padding:12px">' +
            '<div class="tiny muted" style="margin-bottom:4px">' + esc(r.lbl) + '</div>' +
            '<div class="' + (r.mf ? 'mushaf' : 'small') + '" style="' + (r.mf ? 'font-size:17px;line-height:2.15' : 'line-height:1.95') + ';color:var(--ink)">' + r.x + '</div>' +
          '</button>';
        }).join('');
    }).join('') +
    (res.lib ? '' : '<div class="tiny muted" style="padding:12px 4px 18px">المكتبة (البخاري ومسلم والرياض) تُبحث بعد فتحها مرة من قسمها.</div>');

  Array.prototype.forEach.call(box.querySelectorAll('[data-g]'), function (b) {
    var g = res.groups[+b.getAttribute('data-g')], r = g && g.rows[+b.getAttribute('data-r')];
    b.onclick = function () { if (r && r.go) r.go(); };
  });
}

/* ---------- library: hadith collections, offline ---------- */
var LIB = window.LIBRARY || [];
var curBook = null, curSection = -1, bookShown = 0, bookQuery = '', bkTimer = null;


/* search normalisation: the texts are fully vowelised, so a plain query never matches */
function arNorm(t) {
  return (t || '')
    .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED\u0610-\u061A]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ');
}


function arNum(n) { return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }
function bookGroups() {
  var out = [], byName = {};
  curBook.s.forEach(function (sec, i) {
    var bk = sec.bk || 'كتاب';
    if (!byName[bk]) { byName[bk] = {bk: bk, i: i, ch: 0, h: 0}; out.push(byName[bk]); }
    byName[bk].ch += 1; byName[bk].h += sec.h.length;
  });
  return out;
}
function bookSections(startIdx) {
  var out = [], bk = curBook.s[startIdx] && curBook.s[startIdx].bk;
  curBook.s.forEach(function (sec, i) {
    if (sec.bk === bk) out.push({i: i, t: sec.t, n: sec.h.length});
  });
  return out;
}
function libUnit(b) { return b.k === 't' ? ' مقطعًا نصيًا' : ' حديثًا'; }
function libCount(b) { var n = 0; b.s.forEach(function (x) { n += x.h.length; }); return n; }

var libLoading = false;
function renderLibrary() {
  if (!window.LIBRARY) {
    el('library-body').innerHTML = '<div class="center" style="padding:40px 0"><div class="tiny muted">جاري تحميل الكتب…</div></div>';
    if (!libLoading) {
      libLoading = true;
      var sc = document.createElement('script');
      sc.src = 'data/library.js';
      sc.onload = function () { LIB = window.LIBRARY || []; render('library'); };
      document.head.appendChild(sc);
    }
    return;
  }
  LIB = window.LIBRARY || LIB;
  el('library-body').innerHTML =
    bheadHTML('library') +
    LIB.map(function (b) {
      return '<button class="lrow" data-book="' + b.id + '"><div><div class="nm">' + esc(b.n) + '</div>' +
        '<div class="sub">' + esc(b.a) + ' · ' + arNum(libCount(b)) + libUnit(b) + '</div></div><span style="color:var(--goldd)">›</span></button>';
    }).join('') +
    '<div class="card tiny muted" style="line-height:1.9">' +
      'البخاري ومسلم والأربعون النووية: النص من مستودع hadith-api برخصة Unlicense، وأصله من المدونة الشاملة.<br>' +
      'كتب البخاري وأبوابه (٩٧ كتابًا و٣٦٠٠ باب) وعناوين كتب مسلم: من طبعة مصطفى ديب البغا عبر مشروع OpenITI برخصة <span data-noar>CC BY-NC-SA 4.0</span>.<br>' +
      'الأحاديث التي تُعرض تحت الآية هي التي يحيل إليها متن البخاري نفسه إلى تلك الآية، لا اجتهادًا منّا.<br>' +
      'رياض الصالحين وبلوغ المرام: من OpenITI برخصة <span data-noar>CC BY-NC-SA 4.0</span>، والنص من مطبوعات مذكورة في ترويسة كل ملف.<br>' +
      'هذه النصوص تُعرض كما هي بدون تعديل.' +
    '</div>';
  Array.prototype.forEach.call(el('library-body').querySelectorAll('[data-book]'), function (b) {
    b.onclick = function () { openBook(b.getAttribute('data-book')); };
  });
}

var bookPick = null;   /* البخاري: الكتاب المفتوح داخل الصحيح */
function openBook(id) {
  for (var i = 0; i < LIB.length; i++) if (LIB[i].id === id) { curBook = LIB[i]; break; }
  if (!curBook) return;
  curSection = -1; bookShown = 0; bookQuery = ''; bookPick = null;
  renderBook();
  go('book');
}

function bookItems() {
  /* flat list of [sectionName, number, text] */
  var out = [];
  curBook.s.forEach(function (sec) {
    var label = sec.bk ? (sec.bk + (sec.t ? ' · ' + sec.t : '')) : sec.t;
    sec.h.forEach(function (it) { out.push([String(label || '').slice(0, 80), it[0], it[1]]); });
  });
  return out;
}

function renderBook() {
  if (!curBook) { go('library'); return; }
  var multi = curBook.s.length > 1;
  var body = '<div class="head"><button class="back" id="bk-back">› المكتبة</button>' +
    '<div class="center"><div style="font-family:Kufi;font-size:18px">' + esc(curBook.n) + '</div>' +
    '<div class="tiny muted">' + esc(curBook.a) + '</div></div><div style="width:52px"></div></div>' +
    '<input id="bk-q" class="bkq" type="search" placeholder="ابحث في الكتاب" value="' + esc(bookQuery) + '">';

  if (bookQuery) {
    var q = arNorm(bookQuery.trim());
    var hits = [], all = bookItems();
    for (var i = 0; i < all.length && hits.length < 200; i++) {
      if (arNorm(all[i][2]).indexOf(q) >= 0) hits.push(all[i]);
    }
    body += '<div class="tiny muted" style="margin:6px 2px">' + hits.length + (hits.length >= 200 ? '+' : '') + ' نتيجة</div>';
    body += hits.map(function (h) {
      return '<div class="card" style="padding:12px"><div class="tiny muted">' + esc(h[0]) +
        (h[1] ? ' · ' + h[1] : '') + '</div><div class="hbody">' + esc(h[2]) + '</div></div>';
    }).join('') || '<div class="center tiny muted" style="padding:20px">لا نتائج</div>';
  } else if (multi && curBook.s[0] && curBook.s[0].bk && bookPick === null) {
    var groups = bookGroups();
    body += groups.map(function (g) {
      return '<button class="lrow" data-grp="' + g.i + '"><div><div class="nm">' + esc(g.bk) + '</div>' +
        '<div class="sub">' + arNum(g.ch) + ' بابًا · ' + arNum(g.h) + libUnit(curBook) + '</div></div>' +
        '<span style="color:var(--goldd)">›</span></button>';
    }).join('');
  } else if (multi && curBook.s[0] && curBook.s[0].bk) {
    var mine = bookSections(bookPick);
    body += '<button class="back" id="bk-up" style="margin:2px 0 8px">› كتب ' + esc(curBook.n) + '</button>';
    body += mine.map(function (x) {
      return '<button class="lrow" data-sec="' + x.i + '"><div><div class="nm">' +
        esc((x.t || 'باب').slice(0, 90)) + '</div>' +
        '<div class="sub">' + arNum(x.n) + libUnit(curBook) + '</div></div><span style="color:var(--goldd)">›</span></button>';
    }).join('');
  } else if (multi) {
    body += curBook.s.map(function (sec, i) {
      return '<button class="lrow" data-sec="' + i + '"><div><div class="nm">' + esc(sec.t) + '</div>' +
        '<div class="sub">' + arNum(sec.h.length) + libUnit(curBook) + '</div></div><span style="color:var(--goldd)">›</span></button>';
    }).join('');
  } else {
    var items = curBook.s[0].h, show = bookShown || 60;
    body += items.slice(0, show).map(function (it) {
      return '<div class="card" style="padding:12px">' + (it[0] ? '<div class="tiny muted">' + it[0] + '</div>' : '') +
        '<div class="hbody">' + esc(it[1]) + '</div></div>';
    }).join('');
    if (items.length > show) {
      body += '<button class="chip" id="bk-more" style="align-self:center;margin:10px auto">المزيد (' + (items.length - show) + ')</button>';
    }
  }
  el('book-body').innerHTML = body;
  el('bk-back').onclick = function () { go('library'); };
  var q = el('bk-q');
  /* rebuild after the typing settles: rebuilding on every character can swallow
     keystrokes while the keyboard is composing */
  q.oninput = function () {
    bookQuery = q.value;
    if (bkTimer) clearTimeout(bkTimer);
    bkTimer = setTimeout(function () {
      var pos = q.selectionStart;
      renderBook();
      var nq = el('bk-q'); if (nq) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch (e) {} }
    }, 160);
  };
  var more = el('bk-more');
  if (more) more.onclick = function () { bookShown = (bookShown || 60) + 60; renderBook(); };
  Array.prototype.forEach.call(el('book-body').querySelectorAll('[data-sec]'), function (b) {
    b.onclick = function () { openSection(+b.getAttribute('data-sec')); };
  });
  Array.prototype.forEach.call(el('book-body').querySelectorAll('[data-grp]'), function (b) {
    b.onclick = function () { bookPick = +b.getAttribute('data-grp'); renderBook(); el('book-body').scrollTop = 0; };
  });
  var up = el('bk-up');
  if (up) up.onclick = function () { bookPick = null; renderBook(); el('book-body').scrollTop = 0; };
}

function openSection(i) {
  var sec = curBook.s[i];
  el('book-body').innerHTML =
    '<div class="head"><button class="back" id="bk-back2">› ' + esc(curBook.n) + '</button>' +
    '<div class="center"><div style="font-family:Kufi;font-size:15px">' + esc((sec.t || 'باب').slice(0, 80)) + '</div>' +
    '<div class="tiny muted">' + esc(sec.bk || '') + ' · ' + arNum(sec.h.length) + libUnit(curBook) + '</div></div><div style="width:52px"></div></div>' +
    sec.h.map(function (it) {
      return '<div class="card hcard" id="h-' + it[0] + '" style="padding:12px">' + (it[0] ? '<div class="no goldd">' + it[0] + '</div>' : '') +
        '<div class="hbody">' + esc(it[1]) + '</div></div>';
    }).join('');
  el('bk-back2').onclick = function () { renderBook(); };
  el('book-body').scrollTop = 0;
}

/* ---------- settings ---------- */
/* ---------- النسخة الاحتياطية ----------
   كل حالة التطبيق في مفاتيح fd_* داخل localStorage. التصدير نص واحد، والاستعادة
   بتتحقق الأول وبتحفظ الحالة الحالية في fd_undo قبل أي كتابة، فغلطة استعادة
   واحدة يمكن الرجوع عنها من داخل التطبيق. */
var backupOpen = false, backupMsg = '', backupErr = '';
function backupKeys() {
  var out = [];
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('fd_') === 0 && k !== 'fd_undo') out.push(k);
    }
  } catch (e) {}
  return out.sort();
}
function backupText() {
  var keys = {}, n = 0;
  backupKeys().forEach(function (k) {
    try { keys[k] = JSON.parse(localStorage.getItem(k)); n++; } catch (e) {}
  });
  return JSON.stringify({
    app: 'faham-deenak', kind: 'backup', v: 1,
    at: new Date().toISOString(),
    version: (B && B.version) ? B.version() : '',
    count: n, keys: keys
  });
}
function restoreCheck(raw) {
  var o = null;
  try { o = JSON.parse(raw); } catch (e) { return {err: 'النص مش نسخة احتياطية صالحة.'}; }
  if (!o || o.kind !== 'backup' || !o.keys || typeof o.keys !== 'object') {
    return {err: 'النص مش نسخة احتياطية صالحة.'};
  }
  var ks = [], all = Object.keys(o.keys);
  for (var i = 0; i < all.length; i++) {
    var k = all[i];
    if (k.indexOf('fd_') !== 0 || k === 'fd_undo') continue;
    /* any JSON value is restorable: most of our keys are plain strings, numbers or
       booleans (fd_method, fd_adhan, fd_page), not objects */
    if (!Object.prototype.hasOwnProperty.call(o.keys, k)) continue;
    ks.push(k);
  }
  if (!ks.length) return {err: 'النسخة فاضية — مفيش حاجة تستعاد.'};
  return {ok: true, keys: ks, data: o.keys, at: o.at || '', version: o.version || ''};
}
function restoreApply(raw) {
  var r = restoreCheck(raw);
  if (!r.ok) return r;
  try { localStorage.setItem('fd_undo', backupText()); } catch (e) {}
  for (var i = 0; i < r.keys.length; i++) {
    try { localStorage.setItem(r.keys[i], JSON.stringify(r.data[r.keys[i]])); } catch (e) {}
  }
  return r;
}
function renderSettings() {
  var rows = METHODS.map(function (m) {
    return '<button class="lrow" data-method="' + m.k + '"><div><div class="nm">' + m.n + '</div>' +
      '<div class="sub">' + m.s + '</div></div><span class="radio' + (m.k === method ? ' on' : '') + '"></span></button>';
  }).join('');
  el('settings-body').innerHTML =
    bheadHTML('settings') +
    '<div class="card" style="padding:4px 10px"><div class="post-h goldd" style="padding:8px 2px 0">طريقة حساب المواقيت</div>' + rows + '</div>' +
    '<div class="card"><div class="row"><div><div class="post-h goldd">المدينة</div>' +
    '<div class="tiny muted">' + esc(city.n) + '</div></div>' +
    '<button class="chip" id="btn-city2" style="color:var(--goldd)">تغيير</button></div></div>' +
    '<div class="card"><div class="post-h goldd">مذهب العصر</div>' +
    '<div class="row" style="gap:8px;margin-top:8px">' +
      '<button class="chip' + (madhhab === 'shafi' ? ' on' : '') + '" data-madhhab="shafi" style="flex:1;padding:10px">الجمهور</button>' +
      '<button class="chip' + (madhhab === 'hanafi' ? ' on' : '') + '" data-madhhab="hanafi" style="flex:1;padding:10px">الحنفي</button>' +
    '</div>' +
    '<div class="tiny muted" style="margin-top:8px;line-height:1.8">يفرق في وقت العصر وحده: الحنفي يجعله متأخرًا. باقي المواقيت زي ما هي.</div></div>' +
    '<div class="card"><div class="post-h goldd">النسخة الاحتياطية</div>' +
    '<div class="tiny muted" style="margin-top:6px;line-height:1.85">تحفظ تقدمك كله — الختمة، الورد، القضاء، المفضلة، المذكرة، المسبحة، الحفظ، الصيام، والإعدادات — في نص واحد. مفيش حساب ولا سيرفر.</div>' +
    '<div class="row" style="gap:8px;margin-top:10px">' +
      '<button class="chip" id="bk-copy" style="flex:1;padding:11px">انسخ النسخة</button>' +
      '<button class="chip" id="bk-share" style="flex:1;padding:11px">شارك</button>' +
    '</div>' +
    '<button class="chip" id="bk-open" style="width:100%;padding:11px;margin-top:8px">' + (backupOpen ? 'إغلاق الاستعادة' : 'استعادة من نص') + '</button>' +
    (backupOpen ? '<textarea id="bk-text" class="bktext" rows="5" placeholder="الصق نص النسخة الاحتياطية هنا…"></textarea>' +
      '<button class="btn" id="bk-apply" style="margin-top:8px">استعادة</button>' +
      (get('fd_undo', null) ? '<button class="chip" id="bk-undo" style="width:100%;padding:11px;margin-top:8px">رجّع اللي قبل آخر استعادة</button>' : '') : '') +
    (backupMsg ? '<div class="tiny" style="color:var(--okd);margin-top:8px">' + esc(backupMsg) + '</div>' : '') +
    (backupErr ? '<div class="tiny" style="color:#b3261e;margin-top:8px">' + esc(backupErr) + '</div>' : '') +
    '</div>' +
    '<div class="card"><button class="lrow" data-go="update" style="padding:0"><div><div class="nm">تحديث التطبيق</div>' +
    '<div class="sub" id="upd-sub">' + (upd.state === 'found'
        ? 'نسخة جديدة متاحة <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--goldd);margin-right:6px"></span>'
        : 'افحص إن فيه نسخة أحدث') + '</div></div><span style="color:rgba(11,33,72,.3)">›</span></button></div>' +
    '<div class="card"><div class="row"><span>تنبيه الأذان</span><span class="sw' + (adhanOn ? ' on' : '') + '" id="sw-adhan2"><i></i></span></div>' +
    '<div class="tiny muted" style="margin-top:6px">يشغّل صوت الأذان كامل عند دخول وقت كل صلاة، حتى لو الجهاز صامت.</div>' +
    '<div id="astat" style="margin-top:8px"></div>' +
    '<div class="row" style="margin-top:12px"><span>اقلب الموبايل يسكّت الأذان</span><span class="sw' + (flipMute ? ' on' : '') + '" id="sw-flip"><i></i></span></div>' +
    '<div class="tiny muted" style="margin-top:6px">لما تقلب الموبايل على وشه والصوت شغّال، الأذان يقف والإشعار يتمسح. مش بيتفعّل بأي حركة، ولا لو كان على وشه من الأول.</div>' +
    '<button class="chip" id="btn-test-adhan" style="margin-top:12px;width:100%;text-align:center">جرّب الأذان دلوقتي (بعد ١٠ ثوانٍ)</button>' +
    '<div class="tiny muted" id="atest" style="margin-top:8px;line-height:1.8">التجربة تمرّ بنفس الطريق الذي يمرّ به أذان الفجر: المنبّه، ثم التنبيه، ثم الصوت.</div></div>' +
    '<div class="card"><button class="lrow" data-go="worship" style="padding:0"><div><div class="nm">تنبيهات العبادات</div>'
    '<div class="sub">أذكار الصباح والمساء والنوم، وتذكير بالورد</div></div><span style="color:rgba(11,33,72,.3)">›</span></button></div>' +
    '<div class="center tiny muted">' + esc(methodName()) + ' · ' + esc(city.n) + '</div>';
  var sw = el('sw-adhan2');
  if (sw) sw.onclick = function () {
    adhanOn = !adhanOn; set('fd_adhan', adhanOn);
    if (adhanOn) scheduleAdhan(); else cancelAdhan();
    render('settings');
  };
  var swf = el('sw-flip');
  if (swf) swf.onclick = function () {
    flipMute = !flipMute; set('fd_flip', flipMute); pushFlip();
    toast(flipMute ? 'قلب الموبايل هيسكّت الأذان' : 'قلب الموبايل مش هيسكّت الأذان');
    render('settings');
  };
  el('btn-city2').onclick = openCity;
  var bkc = el('bk-copy');
  if (bkc) bkc.onclick = function () {
    var t = backupText();
    var n = backupKeys().length;
    backupMsg = ''; backupErr = '';
    if (B && B.copy) { try { B.copy(t); backupMsg = 'اتنسخت نسخة فيها ' + ard(n) + ' مفاتيح. احفظها في ملاحظة آمنة.'; } catch (e) { backupErr = 'مقدرناش ننسخ.'; } }
    else backupErr = 'النسخ يعمل على الموبايل.';
    render('settings');
  };
  var bks = el('bk-share');
  if (bks) bks.onclick = function () {
    backupMsg = ''; backupErr = '';
    if (B && B.share) { try { B.share(backupText()); backupMsg = 'اختار تطبيق تحفظ فيه النص.'; } catch (e) { backupErr = 'تعذّرت المشاركة.'; } }
    else backupErr = 'المشاركة تعمل على الموبايل.';
    render('settings');
  };
  var bko = el('bk-open');
  if (bko) bko.onclick = function () { backupOpen = !backupOpen; backupMsg = ''; backupErr = ''; render('settings'); };
  var bka = el('bk-apply');
  if (bka) bka.onclick = function () {
    var ta = el('bk-text');
    var raw = ta ? (ta.value || '') : '';
    var r = restoreApply(raw);
    if (!r.ok) { backupErr = r.err; backupMsg = ''; render('settings'); return; }
    backupErr = ''; backupMsg = 'تمت الاستعادة — ' + ard(r.keys.length) + ' مفتاح. التطبيق هيفتح من جديد.';
    render('settings');
    setTimeout(function () { try { location.reload(); } catch (e) {} }, 900);
  };
  var bku = el('bk-undo');
  if (bku) bku.onclick = function () {
    var prev = get('fd_undo', null);
    if (!prev) { backupErr = 'مفيش نسخة قبل الاستعادة.'; render('settings'); return; }
    var r2 = restoreApply(JSON.stringify(prev));
    try { localStorage.removeItem('fd_undo'); } catch (e) {}
    if (!r2.ok) { backupErr = r2.err; render('settings'); return; }
    backupMsg = 'رجعت الحالة اللي قبل الاستعادة.';
    render('settings');
    setTimeout(function () { try { location.reload(); } catch (e) {} }, 900);
  };
  var tb = el('btn-test-adhan');
  if (tb) tb.onclick = function () {
    if (!B || !B.adhanTest10) { toast('التجربة تعمل على الموبايل'); return; }
    try { B.adhanTest10(); } catch (e) { toast('تعذّر ضبط التجربة'); return; }
    var left = 10;
    var note = el('atest');
    if (note) note.textContent = 'التجربة مضبوطة. اقفل الشاشة الآن وانتظر عشر ثوانٍ.';
    toast('بعد عشر ثوانٍ');
    var iv = setInterval(function () {
      left--;
      if (left > 0) { if (note) note.textContent = 'باقي ' + ard(left) + ' ثوانٍ… اقفل الشاشة الآن.'; return; }
      clearInterval(iv);
      if (note) note.textContent = 'حان وقت التجربة. إن لم تسمع شيئًا فالمشكلة في أحد البنود أعلاه.';
    }, 1000);
  };
  renderAdhanStatus();
}

/* ---------- what the phone is holding back, one row each ---------- */
var ADHAN_ROWS = [
  ['notif', 'الإشعارات مسموحة للتطبيق'],
  ['exact', 'المنبّهات الدقيقة مسموحة'],
  ['battery', 'التطبيق مستثنى من توفير الطاقة'],
  ['fullScreen', 'الشاشة الكاملة مسموحة للتنبيه'],
  ['channel', 'قناة تنبيه الأذان مفتوحة']
];
var adhanState = null;
function renderAdhanStatus() {
  var host = el('astat');
  if (!host) return;
  var st = adhanState;
  if (!st) {
    if (B && B.adhanStatus) { try { st = JSON.parse(B.adhanStatus()); } catch (e) { st = null; } }
  }
  if (!st) { host.innerHTML = '<div class="tiny muted">تُقرأ حالة الجهاز على الموبايل.</div>'; return; }
  host.innerHTML = ADHAN_ROWS.map(function (r) {
    var ok = !!st[r[0]];
    return '<div class="astat"><div class="n">' + r[1] + '</div>' +
      (ok ? '<div class="v ok">✓</div>'
          : '<button class="fix" data-fix="' + r[0] + '">السماح</button>') + '</div>';
  }).join('') +
    (st.ready ? '<div class="tiny" style="color:var(--okd);margin-top:8px">كل شيء مضبوط. الأذان يعمل حتى لو كان التطبيق مغلقًا.</div>'
              : '<div class="tiny muted" style="margin-top:8px;line-height:1.8">ما دام أي بند ناقصًا قد لا تسمع الأذان. اضغط «السماح» بجانبه.</div>');
  Array.prototype.forEach.call(host.querySelectorAll('[data-fix]'), function (b) {
    b.onclick = function () {
      var what = b.getAttribute('data-fix');
      if (B && B.adhanFix) { try { B.adhanFix(what); } catch (e) {} }
    };
  });
}

window.onAdhanStatus = function (st) {
  adhanState = st;
  renderAdhanStatus();
};

function boot() {
  bindGlobal();
  try { bindPlayer(); refreshDownloads(); } catch (e) {}
  renderCityList();
  var qs = (location.search || '').replace(/^\?/, '');
  var params = {};
  qs.split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
  if (params.screen) {
    if (params.screen === 'surah') { openSurah(+params.s || 2); }
    else if (params.screen === 'lesson') { openLesson(+params.l || 0); }
    else if (params.screen === 'chapter') { var ci = +params.c || 0; openChapter(ci); if (!ADHKAR[ci]) openChapter(0); go('chapter'); }
    else { go(params.screen); }
  } else {
    go('home');
  }
  pushCtx();
  pushSkip();
  pushWorship(false);
  pushFlip();
  pushAdhanVoiceOnce();
  setInterval(tick, 1000);
  if (adhanOn) setTimeout(scheduleAdhan, 2500);
  setTimeout(function () { try { if (B && B.updAuto) B.updAuto(); } catch (e) {} }, 2500);
  setTimeout(function () { try { updKnownPrompt(); } catch (e) {} }, 1600);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { timesCache = {}; render(current); }
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

/* ---------- تحديث التطبيق ----------
   الفحص والتنزيل والتحقق كلها في الجهة الأصلية (Updater.java). هنا الواجهة فقط.
   لا نافذة تُفتح من نفسها: الفحص التلقائي يترك نقطة صغيرة على صف الإعدادات. */
var upd = { state: 'idle', info: null, pct: -1, err: '', result: '', at: 0 };
/* a prompt already shown in this run of the page: «بعدين» silences it until the app
   is opened again, which is what «يرجع في الفحص اللي بعده» means in practice */
var updPrompted = false;

function updVerText() {
  try { if (B && B.updVersion) { var v = JSON.parse(B.updVersion()); upd.at = v.code || 0; return v; } } catch (e) {}
  return { code: 0, name: '', canInstall: true, result: '', resultAt: 0 };
}
function updMB(n) { return n > 0 ? (Math.round(n / 1048576 * 10) / 10) + ' م.ب' : ''; }
function updErrText(e) {
  if (e === 'net') return 'تعذّر الوصول إلى الخادم. تأكد من الاتصال وجرّب تاني.';
  if (e === 'http') return 'الخادم ردّ بخطأ. جرّب تاني بعد شوية.';
  if (e === 'shape') return 'ملف التحديث على الموقع شكله غير متوقع. ما نزّلنا حاجة.';
  if (e === 'size' || e === 'hash') return 'الملف اللي نزل مش مطابق للبصمة. اتمسح، وما اتثبتش.';
  if (e === 'signature') return 'الملف اللي نزل توقيعه مختلف عن توقيع التطبيق. اتمسح، وما اتثبتش.';
  if (e === 'package') return 'الملف اللي نزل لتطبيق تاني. اتمسح.';
  if (e === 'downgrade') return 'الملف أقدم من النسخة المثبتة. اتمسح.';
  if (e === 'unknown') return 'التثبيت من هذا التطبيق مش مسموح لسه.';
  if (e === 'nofile') return 'مفيش ملف متحقَّق منه. نزّل التحديث الأول.';
  return 'حصل خطأ. جرّب تاني.';
}
function updResultText(r) {
  if (r === 'ok') return 'تم التثبيت. افتح التطبيق من جديد.';
  if (r === 'pending') return 'التثبيت مستني موافقتك من شاشة أندرويد.';
  if (r === 'aborted') return 'التثبيت اتلغى.';
  if (r === 'blocked') return 'التثبيت اتمنع.';
  if (r === 'conflict') return 'التثبيت اتعارض مع نسخة موجودة.';
  return '';
}

function renderUpdate() {
  var v = updVerText();
  /* the stored download state is only a starting point. Once this screen has a result of
     its own — a check that came back, a download started here — the stored state must not
     overwrite it: a finished download from an earlier session used to pin this screen on
     «الملف جاهز» so the «أنت على أحدث نسخة» line could never appear again. */
  if (B && B.updDownloadState && upd.state === 'idle') {
    try {
      var bg = JSON.parse(B.updDownloadState());
      if (bg && bg.state === 'running') { upd.state = 'downloading'; upd.pct = bg.pct; updStartPoll(); }
      else if (bg && bg.state === 'ready') { upd.state = 'ready'; }
      else if (bg && bg.state === 'error') { upd.state = 'error'; upd.err = updErrText(bg.error); }
    } catch (e) {}
  }
  var cur = 'النسخة المثبتة ' + (v.name ? ardName(v.name) : ard(v.code));
  var body = bheadHTML('update') + '<div class="card"><div class="row"><span>' + cur + '</span>' +
    '<span class="badge">' + ard(v.code) + '</span></div></div>';
  var i = upd.info;

  if (upd.state === 'checking') {
    body += '<div class="card center"><div class="post-h goldd">جارٍ الفحص…</div>' +
      '<div class="tiny muted" style="margin-top:6px">نسأل موقع التطبيق عن آخر نسخة.</div></div>';
  } else if (upd.state === 'found' && i) {
    body += '<div class="card"><div class="row"><div><div class="post-h goldd">نسخة ' + esc(ardName(i.remoteName || ard(i.remote))) + ' متاحة</div>' +
      '<div class="tiny muted" style="margin-top:4px">' + (i.size ? updMB(i.size) : '') + (i.notes ? ' · ' + esc(i.notes) : '') + '</div></div></div>' +
      '<button class="btn" id="upd-dl" style="margin-top:10px">نزّل التحديث</button>' +
      '<div class="tiny muted" style="margin-top:8px;line-height:1.8">التنزيل من GitHub، والحجم حوالي ' + (i.size ? updMB(i.size) : '٤٤ م.ب') + '. ما يتثبتش قبل ما نتأكد من بصمته وتوقيعه.</div></div>';
  } else if (upd.state === 'downloading') {
    var p = upd.pct < 0 ? 0 : upd.pct;
    body += '<div class="card"><div class="row"><span class="post-h goldd">جارٍ التنزيل</span><span class="badge" id="upd-pct">' + ard(p) + '٪</span></div>' +
      '<div class="pbar"><i style="width:' + p + '%"></i></div>' +
      '<div class="tiny muted" style="margin-top:8px">سيب التطبيق مفتوح لحد ما يخلص.</div></div>';
  } else if (upd.state === 'verifying') {
    body += '<div class="card center"><div class="post-h goldd">جارٍ التحقق…</div>' +
      '<div class="tiny muted" style="margin-top:6px">بنقارن البصمة والتوقيع بالنسخة المثبتة.</div></div>';
  } else if (upd.state === 'installing') {
    body += '<div class="card center"><div class="post-h goldd">بيجهّز التثبيت…</div>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.85">بننسخ الملف ونفتح شاشة أندرويد. لو ما ظهرتش في ثانية، اقفل التطبيق وافتحه — هتلاقيها في التنبيهات.</div></div>';
  } else if (upd.state === 'ready') {
    body += '<div class="card"><div class="post-h goldd">الملف جاهز</div>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.85">نزّلناه وتأكدنا إن توقيعه نفس توقيع التطبيق اللي على جهازك.</div>' +
      '<button class="btn" id="upd-inst" style="margin-top:10px">ثبّت التحديث</button></div>';
  } else if (upd.state === 'needperm') {
    body += '<div class="card"><div class="post-h goldd">لسه محتاج إذن</div>' +
      '<div class="small" style="margin-top:6px;line-height:1.9">أندرويد ما يسمحش لتطبيق يثبّت تطبيق تاني إلا لو أنت سمحت له. الخطوات:</div>' +
      '<div class="tiny" style="margin-top:8px;line-height:2">١. اضغط الزر تحت.<br>٢. اختار «فاهم دينك» من القائمة.<br>٣. فعّل «السماح من هذا المصدر».<br>٤. ارجع هنا واضغط «ثبّت التحديث».</div>' +
      '<button class="btn" id="upd-perm" style="margin-top:10px">افتح إعدادات التثبيت</button></div>';
  } else if (upd.state === 'current' && i) {
    var when = '';
    try { if (upd.checkedAt) when = clock12(new Date(upd.checkedAt)); } catch (e) { when = ''; }
    body += '<div class="card center"><div class="post-h goldd">أنت على أحدث نسخة</div>' +
      '<div class="small" style="margin-top:6px;line-height:1.95">' +
        'اللي عندك: <b>' + esc(ardName(i.installedName || '') || ard(i.installed || 0)) + '</b>' +
        ' (كود ' + ard(i.installed || 0) + ')<br>' +
        'آخر نسخة على الموقع: <b>' + esc(ardName(i.remoteName || ard(i.remote))) + '</b>' +
        ' (كود ' + ard(i.remote) + ')</div>' +
      (when ? '<div class="tiny muted" style="margin-top:6px">اتفحص الساعة ' + esc(when) + '</div>' : '') +
      '</div>';
  } else if (upd.state === 'error') {
    body += '<div class="card center"><div class="post-h goldd">ما تمّش</div>' +
      '<div class="small" style="margin-top:6px;line-height:1.9">' + esc(upd.err) + '</div></div>';
  } else {
    body += '<div class="card center"><div class="post-h goldd">لم يُفحص بعد</div>' +
      '<div class="tiny muted" style="margin-top:6px">الفحص بيقرأ ملف صغير من موقع التطبيق، وما بيبعتش حاجة عنك.</div></div>';
  }

  var canCheck = (upd.state !== 'checking' && upd.state !== 'downloading');
  if (canCheck) {
    body += '<div class="center" style="padding:4px 0 10px"><button class="chip" id="upd-check" style="color:var(--goldd)">' +
      (upd.state === 'idle' ? 'افحص التحديث' : 'افحص تاني') + '</button></div>';
  }

  var res = upd.result || (v.result || '');
  if (res) {
    var rt = updResultText(res);
    if (rt) body += '<div class="card center tiny muted">' + esc(rt) + '</div>';
  }

  body += '<div class="card tiny muted" style="line-height:1.95">التحديث يُنزّل من GitHub، وما يُثبَّت إلا لو بصمته وتوقيعه مطابقين. ' +
    'لو التوقيع مختلف يُمسح الملف ولا يُثبَّت.</div>';

  el('update-body').innerHTML = body;

  var c = el('upd-check');
  if (c) c.onclick = function () { upd.state = 'checking'; renderUpdate(); try { B.updCheck(); } catch (e) { upd.state = 'error'; upd.err = updErrText('net'); renderUpdate(); } };
  var d = el('upd-dl');
  if (d) d.onclick = function () {
    var i2 = upd.info; if (!i2) return;
    upd.state = 'downloading'; upd.pct = 0; renderUpdate();
    try { B.updDownload(i2.url, i2.sha256 || '', i2.size || 0); updStartPoll(); }
    catch (e) { upd.state = 'error'; upd.err = updErrText('net'); renderUpdate(); }
  };
  var n = el('upd-inst');
  if (n) n.onclick = function () {
    var can = true;
    try { can = B.updCanInstall(); } catch (e) {}
    if (!can) { upd.state = 'needperm'; renderUpdate(); return; }
    /* the copy takes a few seconds: say so before handing over, or the tap looks dead */
    upd.state = 'installing'; renderUpdate();
    try { B.updInstall(); }
    catch (e) { upd.state = 'error'; upd.err = updErrText('install'); renderUpdate(); }
  };
  var pm = el('upd-perm');
  if (pm) pm.onclick = function () { try { B.updOpenSettings(); } catch (e) {} };
}

/* ---------- إعلان التحديث: ورقة تُفتح من نفسها ----------
   الأب طلب إن النسخة الجديدة تعلن نفسها بدل النقطة الصامتة. الورقة لا تحجب التطبيق:
   «بعدين» يقفلها ويترك النقطة على صف الإعدادات، وترجع في أول فتحة جاية. */
function updPrompt(info) {
  if (!info || !info.remote) return;
  var h = el('upd-prompt-h'), b = el('upd-prompt-b'), gob = el('upd-prompt-go'), later = el('upd-prompt-later');
  if (!h || !b || !gob || !later) return;

  upd.info = info;
  upd.state = 'found';

  var can = true;
  try { can = (B && B.updCanInstall) ? !!B.updCanInstall() : true; } catch (e) { can = true; }

  var name = ardName(info.remoteName || ard(info.remote));
  var lines = ['نسخة ' + name + ' نزلت على الموقع' + (info.size ? '، حجمها حوالي ' + updMB(info.size) : '') + '.'];
  if (info.notes) lines.push(String(info.notes));
  if (!can) lines.push('أندرويد لسه ما سمحش للتطبيق إنه يثبّت تحديث. لازم تسمح لـ«فاهم دينك» من إعدادات التثبيت الأول، وبعدها التنزيل يكمل عادي.');
  lines.push('التنزيل من GitHub، وما يتثبتش قبل ما نتأكد من بصمته وتوقيعه.');

  h.textContent = 'فيه نسخة جديدة: ' + name;
  b.innerHTML = lines.map(function (t) { return '<div style="margin-top:6px">' + esc(t) + '</div>'; }).join('');
  /* الأرقام عربية هندية في كل ما يراه المستخدم، والورقة ليست شاشة فلا يمرّ عليها render */
  arabize(b);
  gob.textContent = can ? 'نزّل التحديث' : 'افتح إعدادات التثبيت';

  gob.onclick = function () {
    updPromptHide();
    if (!can) {
      try { B.updOpenSettings(); } catch (e) {}
      go('update');
      upd.state = 'needperm'; renderUpdate();
      return;
    }
    upd.state = 'downloading'; upd.pct = 0;
    go('update');
    try { B.updDownload(info.url, info.sha256 || '', info.size || 0); updStartPoll(); }
    catch (e) { upd.state = 'error'; upd.err = updErrText('net'); renderUpdate(); }
  };
  later.onclick = function () { updPromptHide(); toast('تمام، هنفكرك تاني لما تفتح التطبيق'); };

  el('upd-prompt').classList.add('on');
  updPrompted = true;
}

function updPromptHide() {
  var w = el('upd-prompt');
  if (w) w.classList.remove('on');
}

/* a known pending update, announced at a cold start without a network call */
function updKnownPrompt() {
  if (updPrompted) return;
  var v = updVerText();
  var k = v && v.known;
  if (k && k.remote > (v.code || 0)) updPrompt(k);
}

function ardName(s) { return String(s).replace(/[0-9]/g, function (d) { return AR_D[+d]; }); }

window.onUpdCheck = function (r) {
  if (!r || !r.ok) {
    upd.state = 'error'; upd.err = updErrText(r && r.error); renderUpdate(); return;
  }
  upd.info = r;
  upd.checkedAt = Date.now();
  upd.state = r.newer ? 'found' : 'current';
  if (current === 'update') renderUpdate(); else render(current);
  /* the check that finds a new version announces it; waiting for the next cold start
     meant an update could sit unnoticed for a day */
  if (r.newer && !updPrompted) updPrompt(r);
};
window.onUpdAuto = function (r) {
  if (!r || r.skipped) return;
  if (r.ok && r.newer) {
    upd.info = r; upd.state = 'found';
    render(current);
    updPrompt(r);
  }
};
window.onUpdProgress = function (pct, done, total) {
  if (upd.state !== 'downloading') return;
  upd.pct = pct;
  if (current === 'update') {
    var b = document.querySelector('#update-body .pbar i'), t = el('upd-pct');
    if (b) b.style.width = (pct < 0 ? 0 : pct) + '%';
    if (t) t.textContent = ard(pct < 0 ? 0 : pct) + '٪';
  }
};
var updPoll = null;
function updStartPoll() {
  if (updPoll) clearInterval(updPoll);
  updPoll = setInterval(function () {
    if (!B || !B.updDownloadState) return;
    var st = null;
    try { st = JSON.parse(B.updDownloadState()); } catch (e) { return; }
    if (!st) return;
    if (st.state === 'running') {
      upd.state = 'downloading';
      upd.pct = st.pct;
      if (current === 'update') {
        var b = document.querySelector('#update-body .pbar i'), t = el('upd-pct');
        if (b) b.style.width = (st.pct < 0 ? 0 : st.pct) + '%';
        if (t) t.textContent = ard(st.pct < 0 ? 0 : st.pct) + '٪';
      }
    } else if (st.state === 'ready') {
      clearInterval(updPoll); updPoll = null;
      if (upd.state !== 'installing') upd.state = 'ready';
      if (current === 'update') renderUpdate();
    } else if (st.state === 'error') {
      clearInterval(updPoll); updPoll = null;
      upd.state = 'error'; upd.err = updErrText(st.error);
      if (current === 'update') renderUpdate();
    }
  }, 700);
}
window.onUpdDownload = function (r) {
  if (!r || !r.ok) {
    upd.state = 'error'; upd.err = updErrText(r && r.error); renderUpdate(); return;
  }
  upd.state = 'ready';
  renderUpdate();
};
window.onUpdInstall = function (r) {
  if (!r || !r.ok) {
    if (r && r.error === 'unknown') { upd.state = 'needperm'; renderUpdate(); return; }
    upd.state = 'error'; upd.err = updErrText(r && r.error); renderUpdate(); return;
  }
  /* the session is committed and the dialog is the system's now; stay on
     «بيجهّز التثبيت» rather than dropping back to the idle screen */
  upd.state = 'installing';
  renderUpdate();
};

})();
