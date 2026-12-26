/* سطر واحد يقول بصراحة ما لا يعمل في نسخة الويب: الأذان والإشعارات والودجت.
   يُضاف إلى شاشات التنبيهات والتذكير والإعدادات، ولا يمسّ أي ملف من أندرويد. */
(function () {
  'use strict';
  var NOTE = 'نسخة الويب: الأذان يشتغل والتطبيق مفتوح فقط، وما فيه إشعارات مواقيت ' +
             'ولا ودجت على الشاشة الرئيسية. التذكير الكامل في تطبيق أندرويد.';
  var HOSTS = ['notif-body', 'worship-body', 'settings-body'];

  function inject(host) {
    if (!host || host.querySelector('.webnote')) return;
    var d = document.createElement('div');
    d.className = 'webnote';
    d.style.cssText = 'margin:0 0 10px;padding:10px 12px;border-radius:12px;' +
      'background:rgba(201,162,39,.10);border:1px solid rgba(201,162,39,.35);' +
      'color:#6B6250;font-family:Cairo,sans-serif;font-size:12.5px;line-height:1.8;text-align:right';
    d.textContent = NOTE;
    /* تحت رأس الشاشة لا فوقه */
    var head = host.querySelector('.bhead');
    if (head) {
      if (head.nextSibling) host.insertBefore(d, head.nextSibling);
      else host.appendChild(d);
    } else host.insertBefore(d, host.firstChild);
  }

  function start() {
    HOSTS.forEach(function (id) {
      var host = document.getElementById(id);
      if (!host) return;
      inject(host);
      /* الشاشة يُعاد رسمها عند كل دخول، فنُراقب المحتوى ونُعيد السطر */
      new MutationObserver(function () { inject(host); })
        .observe(host, { childList: true });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
