// Study Buddy Android app helpers.
// Lets the app (stored inside the APK) use the phone: notifications, alarms that ring
// when the app is closed, vibration, the share sheet and saving files to Downloads.
(function () {
  // Supabase library is bundled in the APK (vendor/supabase.js)
  window.__loadSupabase = function () {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = 'vendor/supabase.js';
      s.onload = function () { ok(window.supabase); };
      s.onerror = function () { bad(new Error('Could not load the app. Please reinstall Study Buddy.')); };
      document.head.appendChild(s);
    });
  };

  var A = window.AndroidApp;
  if (!A) return;

  // Files are already on the phone, so no service worker is needed.
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function () { return Promise.reject(new Error('Not needed in the app')); };
      navigator.serviceWorker.getRegistration = function () { return Promise.resolve(undefined); };
    }
  } catch (e) { }

  // Phone notifications
  function AppNotification(title, opts) {
    try { A.showNotification(String(title || ''), String((opts && opts.body) || '')); } catch (e) { }
  }
  Object.defineProperty(AppNotification, 'permission', {
    get: function () { try { return A.notificationPermission(); } catch (e) { return 'default'; } }
  });
  var waiting = [];
  AppNotification.requestPermission = function (cb) {
    return new Promise(function (res) {
      waiting.push(function (s) { res(s); if (typeof cb === 'function') cb(s); });
      A.requestNotificationPermission();
    });
  };
  window.__notifPermResult = function (s) { var w = waiting; waiting = []; w.forEach(function (f) { f(s); }); };
  try { Object.defineProperty(window, 'Notification', { value: AppNotification, configurable: true, writable: true }); }
  catch (e) { window.Notification = AppNotification; }

  // Vibration and share sheet
  try {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: function (p) { try { A.vibrate(JSON.stringify(p === undefined ? 0 : p)); } catch (e) { } return true; }
    });
  } catch (e) { }
  try {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: function (d) { d = d || {}; A.share(String(d.title || ''), String(d.text || ''), String(d.url || '')); return Promise.resolve(); }
    });
  } catch (e) { }

  // "Download" buttons save into the phone's Downloads folder
  var revoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = function (u) { setTimeout(function () { revoke(u); }, 60000); };
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var a = this;
    if (a.download && /^(blob|data):/.test(a.href)) {
      fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) {
        var fr = new FileReader();
        fr.onload = function () { A.saveFile(a.download, b.type || 'application/octet-stream', String(fr.result).split(',')[1] || ''); };
        fr.readAsDataURL(b);
      }).catch(function () { });
      return;
    }
    return click.call(a);
  };
})();
