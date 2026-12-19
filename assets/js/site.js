/* يقرأ الإعدادات من config.js ويضبط حالة التحميل والبيانات المعروضة. */
(function () {
  var cfg = window.FAHAM_CONFIG || {};
  var isLive = cfg.releaseState === "live" && !!cfg.apkUrl;

  // أزرار التحميل
  var buttons = document.querySelectorAll("[data-download]");
  for (var i = 0; i < buttons.length; i++) {
    var btn = buttons[i];
    if (isLive) {
      btn.setAttribute("href", cfg.apkUrl);
      btn.removeAttribute("aria-disabled");
      btn.classList.remove("is-disabled");
      if (btn.getAttribute("data-label-live") && btn.getAttribute("data-static-label") !== "true") {
        btn.textContent = btn.getAttribute("data-label-live");
      }
    } else {
      btn.setAttribute("href", "download.html");
      btn.setAttribute("aria-disabled", "true");
      btn.classList.add("is-disabled");
      if (btn.getAttribute("data-static-label") !== "true") {
        btn.textContent = "النسخة قيد المراجعة";
      }
      btn.setAttribute("title", "التحميل يُفتح بعد اعتماد النسخة");
    }
  }

  // بيانات النسخة
  var fields = {
    version: cfg.version,
    apkName: cfg.apkName,
    apkSize: cfg.apkSize,
    minAndroid: cfg.minAndroid,
    releaseDate: cfg.releaseDate,
    sha256: cfg.sha256
  };
  var cells = document.querySelectorAll("[data-field]");
  for (var j = 0; j < cells.length; j++) {
    var cell = cells[j];
    var key = cell.getAttribute("data-field");
    var value = fields[key];
    if (value) {
      cell.textContent = value;
      cell.classList.remove("is-pending");
    } else {
      cell.textContent = cell.getAttribute("data-fallback") || "يُعلن عند الاعتماد";
      cell.classList.add("is-pending");
    }
  }

  // نص الحالة
  var notes = document.querySelectorAll('[data-role="release-note"]');
  var noteText = isLive ? (cfg.liveNote || "النسخة متاحة للتحميل الآن.")
                        : (cfg.pendingNote || "النسخة قيد المراجعة.");
  for (var k = 0; k < notes.length; k++) { notes[k].textContent = noteText; }

  // لينك صفحة الإصدارات
  var rel = document.querySelectorAll("[data-releases-link]");
  for (var r = 0; r < rel.length; r++) {
    if (cfg.releasesUrl) {
      rel[r].setAttribute("href", cfg.releasesUrl);
      rel[r].hidden = false;
    } else {
      rel[r].hidden = true;
    }
  }

  // لو صورة شاشة ناقصة، الإطار يظهر بحالة «في انتظار الصورة» بدل صورة مكسورة
  var shots = document.querySelectorAll(".phone img.shot");
  for (var m = 0; m < shots.length; m++) {
    (function (img) {
      var frame = img.closest(".phone");
      var fail = function () { if (frame) frame.classList.add("is-empty"); };
      img.addEventListener("error", fail);
      if (img.complete && img.naturalWidth === 0) fail();
    })(shots[m]);
  }

  // السنة في الفوتر
  var year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();
})();

/* لايت بوكس صور الأقسام */
(function () {
  var lb = document.getElementById("lightbox");
  if (!lb) return;
  var cards = Array.prototype.slice.call(document.querySelectorAll(".sec-btn"));
  if (!cards.length) return;
  var img = lb.querySelector(".lb-img");
  var title = lb.querySelector(".lb-title");
  var desc = lb.querySelector(".lb-desc");
  var closeBtn = lb.querySelector(".lb-close");
  var idx = -1;
  var lastFocus = null;

  function show(i) {
    idx = (i + cards.length) % cards.length;
    var c = cards[idx];
    var name = c.getAttribute("data-name") || "";
    var text = c.getAttribute("data-desc") || "";
    var full = c.getAttribute("data-full") || "";
    title.textContent = name;
    if (text) { desc.textContent = text; desc.hidden = false; } else { desc.textContent = ""; desc.hidden = true; }
    if (full) { img.hidden = false; img.alt = "شاشة قسم " + name; img.src = full; }
    else { img.hidden = true; img.removeAttribute("src"); }
    lb.hidden = false;
    document.body.classList.add("lb-open");
    if (closeBtn) closeBtn.focus();
  }

  function hide() {
    lb.hidden = true;
    document.body.classList.remove("lb-open");
    img.removeAttribute("src");
    if (lastFocus) lastFocus.focus();
  }

  cards.forEach(function (c, i) {
    c.addEventListener("click", function () { lastFocus = c; show(i); });
  });

  lb.addEventListener("click", function (e) {
    if (e.target.closest("[data-lb-close]")) { hide(); return; }
    if (e.target.closest(".lb-prev")) { show(idx - 1); return; }
    if (e.target.closest(".lb-next")) { show(idx + 1); }
  });

  document.addEventListener("keydown", function (e) {
    if (lb.hidden) return;
    if (e.key === "Escape") hide();
    else if (e.key === "ArrowLeft") show(idx + 1);
    else if (e.key === "ArrowRight") show(idx - 1);
  });
})();
