// ============================================================
// Surprise Study Alarm
// Picks random times inside the student's study window each day,
// skipping blocked times (classes, work, sleep). The same day always
// gives the same times (seeded), so a reload doesn't reshuffle.
// ============================================================
import { ymd, daysBetween, prefs } from './ui.js';

export function isAlarmEnabled() { return prefs.alarmEnabled !== false; }

function seeded(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
const toMin = t => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };

// Returns Date objects for the alarms on a given day.
export function alarmsFor(profile, userId, date = new Date()) {
  if (!isAlarmEnabled()) return [];
  const day = date.getDay();
  const today = ymd(date);
  if (!(profile.study_days || []).includes(day)) return [];

  const count = profile.alarms_per_day || 1;

  const start = toMin(profile.study_window_start || '18:00');
  const end = toMin(profile.study_window_end || '21:00');
  if (end - start < 15) return [];

  const blocked = (profile.blocked_times || [])
    .filter(b => !b.days || !b.days.length || b.days.includes(day))
    .map(b => [toMin(b.start), toMin(b.end)]);
  const free = [];
  for (let m = start; m <= end - 5; m += 5) if (!blocked.some(([a, z]) => m >= a && m < z)) free.push(m);
  if (!free.length) return [];

  const rnd = seeded(userId + today);
  const picked = [];
  let tries = 0;
  while (picked.length < count && tries++ < 200) {
    const m = free[Math.floor(rnd() * free.length)];
    if (picked.every(p => Math.abs(p - m) >= 30)) picked.push(m);
  }
  return picked.sort((a, b) => a - b).map(m => {
    const d = new Date(date); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d;
  });
}

// Next alarm in the coming 7 days (for the home screen and phone notifications)
export function nextAlarm(profile, userId) {
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now); d.setDate(d.getDate() + i);
    const hit = alarmsFor(profile, userId, d).find(t => t > now && !isHandled(t));
    if (hit) return hit;
  }
  return null;
}
export function upcoming(profile, userId, days = 7) {
  const out = [], now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(now); d.setDate(d.getDate() + i);
    out.push(...alarmsFor(profile, userId, d).filter(t => t > now));
  }
  return out;
}

const key = t => 'sb_alarm_' + t.getTime();
export function isHandled(t) { try { return !!localStorage.getItem(key(t)); } catch { return false; } }
export function markHandled(t) { try { localStorage.setItem(key(t), '1'); } catch { } }

// Immediately push (or cancel) scheduled native alarms after a Settings toggle
export function refreshAlarmSchedule(profile, userId) {
  if (!isAlarmEnabled()) { snoozeUntil = snoozeFor = null; }
  if (window.AndroidApp && typeof window.AndroidApp.scheduleAlarms === 'function') {
    try {
      const list = isAlarmEnabled() && profile
        ? JSON.stringify(upcoming(profile, userId, 7).filter(t => !isHandled(t)).map(t => t.getTime()))
        : '[]';
      window.__sbAlarms = list;
      window.AndroidApp.scheduleAlarms(list);
    } catch { }
  }
}

// Watches the clock while the app is open and calls onFire(time) when an alarm is due.
let watch = null, snoozeUntil = null, snoozeFor = null;
export function startAlarmWatch(getProfile, userId, onFire) {
  clearInterval(watch);
  const tick = () => {
    const p = getProfile(); if (!p) return;
    if (!isAlarmEnabled()) {
      snoozeUntil = snoozeFor = null;
      if (window.AndroidApp && window.__sbAlarms !== '[]') {
        try { window.__sbAlarms = '[]'; window.AndroidApp.scheduleAlarms('[]'); } catch { }
      }
      return;
    }
    // Android app: give the phone the upcoming alarm times, so they ring even when the app is closed
    if (window.AndroidApp) {
      try {
        const list = JSON.stringify(upcoming(p, userId, 7).filter(t => !isHandled(t)).map(t => t.getTime()));
        if (list !== window.__sbAlarms) { window.__sbAlarms = list; window.AndroidApp.scheduleAlarms(list); }
      } catch (e) { }
      if (typeof window.AndroidApp.startAlarm === 'function') { // the phone rings by itself (lock screen, loud)
        if (snoozeUntil && new Date() >= snoozeUntil) { const t = snoozeFor; snoozeUntil = snoozeFor = null; onFire(t, true); }
        return;
      }
    }
    if (document.querySelector('.alarm-screen')) return;
    const now = new Date();
    if (snoozeUntil && now >= snoozeUntil) { const t = snoozeFor; snoozeUntil = snoozeFor = null; onFire(t, true); return; }
    // fire if due and not older than 15 minutes (if the app was closed longer, it counts as missed)
    const due = alarmsFor(p, userId, now).find(t => t <= now && now - t < 15 * 60000 && !isHandled(t));
    if (due) onFire(due, false);
  };
  tick();
  watch = setInterval(tick, 15000);
}
export function snooze(t, minutes = 15) { snoozeFor = t; snoozeUntil = new Date(Date.now() + minutes * 60000); }

// Show a system notification through the service worker (works when the tab is in the background)
export async function notify(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: 'icon.svg', badge: 'icon.svg', tag: 'study-alarm', renotify: true, requireInteraction: true });
    else new Notification(title, { body });
  } catch { }
}

// Backup questions so an alarm can always be answered (new students with no cards yet)
export function fallbackQuestions(n = 10) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = 3 + Math.floor(Math.random() * 10), b = 3 + Math.floor(Math.random() * 10);
    const kind = i % 3, ans = kind === 0 ? a * b : kind === 1 ? a + b * 2 : a * b - a;
    const q = kind === 0 ? `${a} × ${b} = ?` : kind === 1 ? `${a} + ${b} × 2 = ?` : `${a} × ${b} − ${a} = ?`;
    const opts = new Set([ans]);
    while (opts.size < 4) opts.add(ans + (Math.floor(Math.random() * 9) - 4 || 5));
    const list = [...opts].sort(() => Math.random() - .5);
    out.push({ q: '🧮 Wake-up math: ' + q, opts: list.map(String), ans: list.indexOf(ans) });
  }
  return out;
}
