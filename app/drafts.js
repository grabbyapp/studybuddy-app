// ============================================================
// Drafts, unfinished work and study reminders
// - Scan drafts (typed/scanned text, unsaved cards) are saved as you go
// - Unfinished flashcard and quiz sessions are remembered
// - Reminders: the phone app notifies every few hours about drafts,
//   unfinished work, due cards, the daily goal and the streak.
//   In the browser Grabby nudges you while the app is open.
// ============================================================
import { prefs, ymd, daysBetween, toast, native, nativeHas } from './ui.js';

const KD = uid => 'sb_drafts_' + uid;
const KS = uid => 'sb_sessions_' + uid;
const read = k => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

// ---------- drafts (scan text, unsaved cards) ----------
export function getDrafts(uid) { return read(KD(uid)).sort((a, b) => b.updated - a.updated); }
export function getDraft(uid, id) { return getDrafts(uid).find(d => d.id === id) || null; }
export function saveDraft(uid, draft) {
  const list = read(KD(uid)).filter(d => d.id !== draft.id);
  list.push({ ...draft, updated: Date.now() });
  write(KD(uid), list.slice(-8));
}
export function removeDraft(uid, id) { write(KD(uid), read(KD(uid)).filter(d => d.id !== id)); }

// ---------- unfinished sessions (flashcards, quiz) ----------
export function getSessions(uid) {
  const week = Date.now() - 7 * 864e5;
  return read(KS(uid)).filter(s => s.updated > week).sort((a, b) => b.updated - a.updated);
}
export function saveSession(uid, s) {
  const list = read(KS(uid)).filter(x => x.key !== s.key);
  list.push({ ...s, updated: Date.now() });
  write(KS(uid), list.slice(-6));
}
export function clearSession(uid, key) { write(KS(uid), read(KS(uid)).filter(x => x.key !== key)); }

// ---------- "continue where you left off" list for Home ----------
export function unfinished(uid) {
  const out = [];
  for (const d of getDrafts(uid)) {
    if (d.kind === 'scan_review' && d.cards?.length) out.push({ id: d.id, icon: '📝', title: `${d.cards.length} unsaved cards`, sub: d.title || 'From your notes', go: 'scan/review', draft: d.id, cta: 'Save them' });
    else if (d.kind === 'scan_text' && (d.text || '').trim().length > 20) out.push({ id: d.id, icon: '✏️', title: 'Notes draft', sub: d.title || (d.text.trim().slice(0, 40) + '…'), go: 'scan/text', draft: d.id, cta: 'Make cards' });
  }
  for (const s of getSessions(uid)) {
    if (s.kind === 'study' && s.left > 0) out.push({ id: s.key, icon: '🃏', title: `${s.left} card${s.left > 1 ? 's' : ''} left`, sub: s.title || 'Flashcards', go: s.deckId ? 'study/' + s.deckId : 'study', cta: 'Finish' });
    if (s.kind === 'quiz' && s.left > 0) out.push({ id: s.key, icon: '❓', title: `Quiz stopped at ${s.done}/${s.total}`, sub: s.title || 'Quiz', go: s.deckId ? 'quiz/' + s.deckId : 'quiz', cta: 'Retry' });
  }
  return out;
}

// ---------- reminder messages (most important first) ----------
export function reminderItems({ uid, name, cards = [], doneToday = 0, goal = 20, streak = 0, lastStudy = null }) {
  const items = [], today = ymd(), endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
  const until = endOfDay.getTime();
  for (const u of unfinished(uid)) {
    if (u.draft) items.push({ p: 9, title: u.icon + ' ' + (u.title.includes('unsaved') ? `You have ${u.title}!` : 'Your notes draft is waiting'), body: `Finish "${u.sub}" before you forget. Tap to continue.`, route: u.go + '?draft=' + u.draft, until: 0 });
    else items.push({ p: 8, title: `${u.icon} Unfinished: ${u.sub}`, body: `${u.title}. Finish it in a few minutes!`, route: u.go, until: 0 });
  }
  const due = cards.filter(c => new Date(c.due_at) <= new Date()).length;
  if (due) items.push({ p: 7, title: `⏰ ${due} card${due > 1 ? 's are' : ' is'} due`, body: 'A quick review now keeps them in your memory.', route: 'study', until: 0 });
  const left = Math.max(0, goal - doneToday);
  if (left > 0 && doneToday > 0) items.push({ p: 6, title: `🎯 Only ${left} cards to today's goal`, body: `You're ${Math.round(100 * doneToday / goal)}% there, ${name}! Finish strong.`, route: 'study', until });
  if (streak > 0 && lastStudy && daysBetween(lastStudy, today) === 1) items.push({ p: 6, title: `🔥 Save your ${streak}-day streak!`, body: 'Study just one card today to keep it going.', route: 'study', until });
  if (!doneToday) items.push({ p: 4, title: `📚 Study time, ${name}!`, body: 'Grabby saved you a spot. 5 minutes is enough to start.', route: 'study', until });
  items.push({ p: 1, title: '💙 Grabby misses you!', body: cards.length ? 'Quick quiz? You can do it in 2 minutes.' : 'Scan your notes and I will turn them into flashcards.', route: cards.length ? 'quiz' : 'scan', until: 0 });
  return items.sort((a, b) => b.p - a.p);
}

// ---------- send reminders to the phone / nudge in the browser ----------
let lastPush = '';
export function pushReminders(items) {
  const settings = { everyHours: +prefs.remindEvery || 0, quietFrom: prefs.quietFrom || '21:30', quietTo: prefs.quietTo || '07:00' };
  if (nativeHas('setReminders')) {
    const json = JSON.stringify(items), cfg = JSON.stringify(settings);
    if (json + cfg !== lastPush) { lastPush = json + cfg; try { window.AndroidApp.setReminders(json, cfg); } catch { } }
  }
}
const inQuiet = () => {
  const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
  const toM = t => { const [h, mm] = String(t).split(':').map(Number); return h * 60 + mm; };
  const a = toM(prefs.quietFrom || '21:30'), b = toM(prefs.quietTo || '07:00');
  return a > b ? (m >= a || m < b) : (m >= a && m < b);
};
// Browser only: while the app is open, Grabby nudges you on the same schedule
let nudgeTimer = null;
export function startNudges(getItems, onNudge) {
  clearInterval(nudgeTimer);
  if (native()) return; // the phone does real notifications
  const KEY = 'sb_last_nudge';
  nudgeTimer = setInterval(async () => {
    const every = +prefs.remindEvery || 0;
    if (!every || inQuiet() || document.querySelector('.alarm-screen, .tour')) return;
    const last = +localStorage.getItem(KEY) || 0;
    if (Date.now() - last < every * 3600e3) return;
    const items = await getItems();
    const it = items[0]; if (!it) return;
    localStorage.setItem(KEY, String(Date.now()));
    onNudge ? onNudge(it) : toast(it.title);
    try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(it.title, { body: it.body, icon: 'icon.svg', tag: 'sb-nudge' }); } catch { }
  }, 60000);
}
