// ============================================================
// Study Buddy Extras:
//  1. Grabby Wardrobe (spend earned XP on Grabby SVG accessories)
//  2. Exam Countdown + Auto Daily Pacing
//  3. Weak Spots Drill filter
//  4. 12-Week Study Heatmap data builder
//  5. Hands-Free Commute Audio (Web Speech API + native Android TTS)
// ============================================================

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

// ---------- 1. GRABBY WARDROBE ----------
export const WARDROBE_ITEMS = [
  { id: 'cap',        name: 'Grad Cap',    emoji: '🎓', cost: 0,   desc: 'Grabby’s classic scholar look' },
  { id: 'shades',     name: 'Cool Shades', emoji: '🕶️', cost: 50,  desc: 'Too cool for cramming' },
  { id: 'headphones', name: 'Headphones',  emoji: '🎧', cost: 100, desc: 'Locked in for focus mode' },
  { id: 'bowtie',     name: 'Bowtie',      emoji: '🎀', cost: 150, desc: 'Dressed sharp for exam day' },
  { id: 'glasses',    name: 'Glasses',     emoji: '👓', cost: 200, desc: 'Instant topnotcher energy' },
  { id: 'crown',      name: 'Honor Crown', emoji: '👑', cost: 350, desc: 'Dean’s lister royalty' },
  { id: 'coffee',     name: 'Study Coffee',emoji: '☕', cost: 450, desc: 'Fuel for late-night review' },
  { id: 'halo',       name: 'Golden Halo', emoji: '✨', cost: 600, desc: 'Pure 100% recall aura' },
];

const wKey = uid => `sb_wardrobe_${uid || 'anon'}`;
export function getWardrobe(uid) {
  const def = { owned: ['cap'], equipped: 'cap', spent: 0 };
  const raw = lsGet(wKey(uid), def);
  const owned = Array.isArray(raw?.owned) ? [...new Set(['cap', ...raw.owned])] : ['cap'];
  const equipped = WARDROBE_ITEMS.some(i => i.id === raw?.equipped) && owned.includes(raw.equipped) ? raw.equipped : 'cap';
  const spent = Math.max(0, Number(raw?.spent) || 0);
  return { owned, equipped, spent };
}
export function availableXp(uid, totalXp) {
  const w = getWardrobe(uid);
  return Math.max(0, (Number(totalXp) || 0) - w.spent);
}
export function equipAccessory(uid, id) {
  const w = getWardrobe(uid);
  if (!w.owned.includes(id)) return w;
  w.equipped = id;
  lsSet(wKey(uid), w);
  return w;
}
export function buyAccessory(uid, id, totalXp) {
  const item = WARDROBE_ITEMS.find(i => i.id === id);
  if (!item) throw new Error('Accessory not found.');
  const w = getWardrobe(uid);
  if (w.owned.includes(id)) return equipAccessory(uid, id);
  const avail = Math.max(0, (Number(totalXp) || 0) - w.spent);
  if (avail < item.cost) throw new Error(`You need ${item.cost - avail} more XP to unlock ${item.name}.`);
  w.owned.push(id);
  w.spent += item.cost;
  w.equipped = id;
  lsSet(wKey(uid), w);
  return w;
}

// ---------- 2. EXAM COUNTDOWN + AUTO DAILY PACING ----------
const eKey = uid => `sb_exams_${uid || 'anon'}`;
export function getExams(uid) {
  const list = lsGet(eKey(uid), []);
  return Array.isArray(list) ? list.filter(e => e && e.id && e.title && e.date).sort((a, b) => a.date.localeCompare(b.date)) : [];
}
export function saveExam(uid, exam) {
  const list = getExams(uid);
  const id = exam.id || ('ex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
  const row = {
    id,
    title: String(exam.title || '').trim().slice(0, 60),
    date: String(exam.date || '').slice(0, 10),
    deckIds: Array.isArray(exam.deckIds) ? exam.deckIds.filter(Boolean) : [],
  };
  const idx = list.findIndex(x => x.id === id);
  if (idx >= 0) list[idx] = row; else list.push(row);
  list.sort((a, b) => a.date.localeCompare(b.date));
  lsSet(eKey(uid), list);
  return row;
}
export function deleteExam(uid, id) {
  lsSet(eKey(uid), getExams(uid).filter(e => e.id !== id));
}
export function examStats(exam, cards, todayYmd) {
  const t0 = new Date(todayYmd + 'T00:00:00');
  const t1 = new Date(exam.date + 'T00:00:00');
  const daysLeft = Math.round((t1 - t0) / 86400000);
  const pool = exam.deckIds?.length ? cards.filter(c => exam.deckIds.includes(c.deck_id)) : cards;
  const totalCards = pool.length;
  const mastered = pool.filter(c => (c.interval_days || 0) >= 7).length;
  const remaining = Math.max(0, totalCards - mastered);
  const studyDays = Math.max(1, daysLeft > 1 ? daysLeft - 1 : 1);
  const dailyPace = remaining > 0 ? Math.ceil(remaining / studyDays) : 0;
  return { ...exam, daysLeft, totalCards, mastered, remaining, dailyPace };
}
export function nextExamInfo(uid, cards, todayYmd) {
  const all = getExams(uid).map(e => examStats(e, cards, todayYmd));
  const upcoming = all.filter(e => e.daysLeft >= 0);
  return { next: upcoming[0] || all[all.length - 1] || null, all };
}

// ---------- 3. WEAK SPOTS FILTER ----------
export function weakCardsOf(cards) {
  return (cards || [])
    .filter(c => (c.lapses || 0) > 0 || (Number(c.ease) || 2.5) < 2.35)
    .sort((a, b) => ((b.lapses || 0) - (a.lapses || 0)) || ((Number(a.ease) || 2.5) - (Number(b.ease) || 2.5)));
}

// ---------- 4. 12-WEEK STUDY HEATMAP ----------
export function buildHeatmap(sessions, ymdFn) {
  const byDay = {};
  for (const s of sessions || []) {
    const k = ymdFn(new Date(s.started_at));
    if (!byDay[k]) byDay[k] = { minutes: 0, cards: 0 };
    byDay[k].minutes += Number(s.minutes) || 0;
    byDay[k].cards += (Number(s.cards_reviewed) || 0) + (s.kind === 'quiz' || s.kind === 'mock_let' ? (Number(s.total) || 0) : 0);
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = ymdFn(today);
  // Align end to Sunday of current week, start 12 weeks earlier on Monday (84 cells)
  const monOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - monOffset - 11 * 7);

  const cells = [];
  let activeDays = 0;
  for (let i = 0; i < 84; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = ymdFn(d);
    const future = d > today;
    const rec = byDay[key] || { minutes: 0, cards: 0 };
    const mins = Math.round(rec.minutes);
    const score = mins + Math.round(rec.cards * 0.5);
    let level = 0;
    if (!future && (mins > 0 || rec.cards > 0)) {
      activeDays++;
      level = score >= 45 ? 4 : score >= 25 ? 3 : score >= 10 ? 2 : 1;
    }
    cells.push({
      date: key,
      label: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
      minutes: mins,
      cards: rec.cards,
      level,
      future,
      isToday: key === todayKey,
    });
  }
  return { cells, activeDays };
}

// ---------- 5. HANDS-FREE COMMUTE AUDIO ENGINE ----------
let ttsCallback = null;
let fallbackTimer = null;

if (typeof window !== 'undefined') {
  window.__ttsDone = () => {
    const cb = ttsCallback;
    ttsCallback = null;
    if (cb) cb();
  };
}

export function speechSupported() {
  if (typeof window === 'undefined') return false;
  return !!(window.AndroidApp && typeof window.AndroidApp.speak === 'function') || ('speechSynthesis' in window);
}

export function stopSpeech() {
  ttsCallback = null;
  clearTimeout(fallbackTimer);
  fallbackTimer = null;
  try { if (window.AndroidApp?.stopSpeak) window.AndroidApp.stopSpeak(); } catch { }
  try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch { }
}

export function speakText(text, rate = 1, onDone = () => { }) {
  stopSpeech();
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) { onDone(); return; }

  // 1) Native Android TextToSpeech (works offline inside APK)
  if (window.AndroidApp && typeof window.AndroidApp.speak === 'function') {
    ttsCallback = onDone;
    try {
      window.AndroidApp.speak(clean, Number(rate) || 1);
      // Safety net in case Android TTS engine is disabled on device
      const maxMs = Math.max(4000, Math.min(25000, clean.length * 110 / (Number(rate) || 1)));
      fallbackTimer = setTimeout(() => { if (ttsCallback === onDone) { ttsCallback = null; onDone(); } }, maxMs);
      return;
    } catch {
      ttsCallback = null;
    }
  }

  // 2) Web Speech API (Desktop Electron + Web browsers)
  if ('speechSynthesis' in window) {
    try {
      const u = new SpeechSynthesisUtterance(clean);
      u.rate = Math.max(0.6, Math.min(1.6, Number(rate) || 1));
      let finished = false;
      const done = () => { if (finished) return; finished = true; clearTimeout(fallbackTimer); onDone(); };
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
      const maxMs = Math.max(4500, Math.min(30000, clean.length * 120 / u.rate));
      fallbackTimer = setTimeout(done, maxMs);
      return;
    } catch { }
  }

  // 3) Silent reading timer fallback if TTS is unavailable
  fallbackTimer = setTimeout(onDone, Math.max(2500, Math.min(8000, clean.length * 60)));
}

// ---------- 6. STARRED / BOOKMARKED CARDS ----------
const sKey = uid => `sb_stars_${uid || 'anon'}`;
export function getStars(uid) {
  const raw = lsGet(sKey(uid), []);
  return new Set(Array.isArray(raw) ? raw : []);
}
export function isStarred(uid, cardId) { return getStars(uid).has(cardId); }
export function toggleStar(uid, cardId) {
  const s = getStars(uid);
  const on = !s.has(cardId);
  if (on) s.add(cardId); else s.delete(cardId);
  lsSet(sKey(uid), [...s]);
  return on;
}
export function starredCardsOf(uid, cards) {
  const s = getStars(uid);
  return (cards || []).filter(c => s.has(c.id));
}

// ---------- 7. TYPE-THE-ANSWER FUZZY MATCHER (LEVENSHTEIN) ----------
const normAns = s => String(s || '').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

export function checkTypedAnswer(input, expected) {
  const a = normAns(input), b = normAns(expected);
  if (!a || !b) return { ok: false, exact: false, close: false };
  if (a === b) return { ok: true, exact: true, close: false };
  // Also accept matching the main core part before parentheses or punctuation
  const bShort = normAns(String(expected || '').replace(/\([^)]*\)/g, ''));
  if (bShort && a === bShort) return { ok: true, exact: true, close: false };
  const target = bShort && bShort.length >= 3 && Math.abs(a.length - bShort.length) < Math.abs(a.length - b.length) ? bShort : b;
  const dist = levenshtein(a, target);
  const maxTypos = target.length <= 4 ? 1 : target.length <= 10 ? 2 : Math.max(2, Math.floor(target.length * 0.22));
  if (dist <= maxTypos) return { ok: true, exact: false, close: true };
  // For multi-word answers, accept when >= 75% of meaningful words match
  const aw = a.split(' ').filter(w => w.length > 2);
  const bw = target.split(' ').filter(w => w.length > 2);
  if (bw.length >= 3 && aw.length >= 2) {
    const hits = bw.filter(w => aw.some(x => x === w || (w.length > 4 && levenshtein(x, w) <= 1))).length;
    if (hits / bw.length >= 0.75) return { ok: true, exact: false, close: true };
  }
  return { ok: false, exact: false, close: false };
}

export function makeHint(expected) {
  const words = String(expected || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return words.map(w => w.length <= 2 ? w[0] + '•' : w[0] + '•'.repeat(Math.min(7, w.length - 1))).join(' ');
}

// ---------- 8. 60-SECOND BLITZ (TRUE / FALSE SURVIVAL) ----------
const bKey = uid => `sb_blitz_best_${uid || 'anon'}`;
export function getBlitzBest(uid) { return Number(lsGet(bKey(uid), 0)) || 0; }
export function setBlitzBest(uid, score) {
  const best = Math.max(getBlitzBest(uid), Number(score) || 0);
  lsSet(bKey(uid), best);
  return best;
}
export function buildBlitzItem(cards, prevId = null) {
  const valid = (cards || []).filter(c => c && c.front && c.back);
  if (!valid.length) return null;
  const pickPool = valid.length > 1 && prevId ? valid.filter(c => c.id !== prevId) : valid;
  const card = pickPool[Math.floor(Math.random() * pickPool.length)];
  const others = valid.filter(c => c.id !== card.id && normAns(c.back) !== normAns(card.back));
  const wantTrue = !others.length || Math.random() < 0.5;
  const shown = wantTrue ? card.back : others[Math.floor(Math.random() * others.length)].back;
  return { id: card.id, q: card.front, shown, isTrue: wantTrue, real: card.back };
}

// ---------- 9. WEAK-CARD-FIRST ALARM POOL ----------
export function alarmCardPool(cards, prioritizeWeak = true) {
  const all = cards || [];
  if (!all.length) return [];
  const now = new Date();
  const due = all.filter(c => new Date(c.due_at) <= now);
  if (!prioritizeWeak) return due.length >= 4 ? [...due, ...all] : all;
  const weak = weakCardsOf(all);
  const seen = new Set();
  const out = [];
  for (const list of [weak, due, all]) {
    for (const c of list) {
      if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
    }
  }
  return out;
}

// ---------- 10. DECK EXPORT (CSV + PRINTABLE REVIEWER SHEET) ----------
export function exportDeckCsv(deck, cards) {
  const cell = v => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ['Question,Answer', ...(cards || []).map(c => `${cell(c.front)},${cell(c.back)}`)];
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const slug = String(deck?.title || 'studybuddy-deck').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${slug}-cards.csv`;
  a.click();
}

export function printDeckSheet(deck, cards, escFn) {
  document.getElementById('sb-print-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'sb-print-sheet';
  sheet.innerHTML = `
    <h1>${escFn(deck?.title || 'Study Sheet')}</h1>
    <p class="ps-sub">${escFn(deck?.subject || 'Study Buddy Reviewer')} · ${(cards || []).length} cards</p>
    <table><thead><tr><th>#</th><th>Question</th><th>Answer</th></tr></thead>
    <tbody>${(cards || []).map((c, i) => `<tr><td>${i + 1}</td><td>${escFn(c.front)}</td><td>${escFn(c.back)}</td></tr>`).join('')}</tbody></table>`;
  document.body.appendChild(sheet);
  const cleanup = () => sheet.remove();
  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(() => { window.print(); setTimeout(cleanup, 1500); }, 80);
}

// ---------- 11. DAILY QUESTS + TREASURE CHEST ----------
function seededHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0);
}
const qKey = (uid, day) => `sb_quests_${uid || 'anon'}_${day}`;

export function bumpQuest(uid, day, field, delta = 1) {
  const st = lsGet(qKey(uid, day), { cards: 0, right: 0, mode: 0, claimed: [], chest: false });
  st[field] = (Number(st[field]) || 0) + (Number(delta) || 0);
  lsSet(qKey(uid, day), st);
  return st;
}

export function getDailyQuests(uid, day, sessionsToday = []) {
  const st = lsGet(qKey(uid, day), { cards: 0, right: 0, mode: 0, claimed: [], chest: false });
  const sesCards = sessionsToday.reduce((a, s) => a + (Number(s.cards_reviewed) || 0) + (s.kind === 'quiz' ? (Number(s.total) || 0) : 0), 0);
  const sesRight = sessionsToday.reduce((a, s) => a + (Number(s.correct) || 0), 0);
  const sesModes = sessionsToday.filter(s => ['quiz', 'timer', 'alarm', 'mock_let'].includes(s.kind) || s.meta?.game || s.meta?.mode).length;

  const h = seededHash((uid || 'anon') + ':' + day);
  const cardTarget = [8, 10, 12, 15][h % 4];
  const rightTarget = [5, 6, 8, 10][(h >> 3) % 4];
  const modeLabel = ['Play 1 Blitz, Audio, or Timer', 'Finish 1 Quiz, Write, or Blitz', 'Complete 1 study challenge'][(h >> 6) % 3];

  const cardsCur = Math.max(st.cards || 0, sesCards);
  const rightCur = Math.max(st.right || 0, sesRight);
  const modeCur = Math.max(st.mode || 0, sesModes);
  const claimed = Array.isArray(st.claimed) ? st.claimed : [];

  const list = [
    { id: 'q_cards', emoji: '🃏', title: `Review ${cardTarget} cards`, cur: Math.min(cardTarget, cardsCur), target: cardTarget, xp: 20, claimed: claimed.includes('q_cards') },
    { id: 'q_right', emoji: '🎯', title: `Get ${rightTarget} answers right`, cur: Math.min(rightTarget, rightCur), target: rightTarget, xp: 25, claimed: claimed.includes('q_right') },
    { id: 'q_mode',  emoji: '⚡', title: modeLabel, cur: Math.min(1, modeCur), target: 1, xp: 25, claimed: claimed.includes('q_mode') },
  ].map(q => ({ ...q, done: q.cur >= q.target }));

  const allDone = list.every(q => q.done);
  return { list, allDone, chestClaimed: !!st.chest, chestXp: 50 };
}

export function claimQuestReward(uid, day, questId, sessionsToday = []) {
  const info = getDailyQuests(uid, day, sessionsToday);
  const q = info.list.find(x => x.id === questId);
  if (!q || !q.done || q.claimed) return 0;
  const st = lsGet(qKey(uid, day), { cards: 0, right: 0, mode: 0, claimed: [], chest: false });
  st.claimed = [...new Set([...(st.claimed || []), questId])];
  lsSet(qKey(uid, day), st);
  return q.xp;
}

export function claimDailyChest(uid, day, sessionsToday = []) {
  const info = getDailyQuests(uid, day, sessionsToday);
  if (!info.allDone || info.chestClaimed) return 0;
  const st = lsGet(qKey(uid, day), { cards: 0, right: 0, mode: 0, claimed: [], chest: false });
  st.chest = true;
  lsSet(qKey(uid, day), st);
  return info.chestXp;
}

// ---------- 12. GRABBY ENERGY BAR ----------
export function grabbyEnergy(doneCards, dailyGoal, minsToday, daysSinceStudy) {
  const goal = Math.max(5, Number(dailyGoal) || 20);
  const fromCards = Math.min(1, (Number(doneCards) || 0) / goal) * 85;
  const fromMins = Math.min(1, (Number(minsToday) || 0) / 10) * 15;
  let pct = Math.round(Math.min(100, fromCards + fromMins));
  if (pct === 0 && daysSinceStudy <= 1) pct = 20;
  const status = pct >= 100
    ? 'Supercharged! ✨'
    : pct >= 70
    ? 'Energized! ⚡'
    : pct >= 35
    ? 'Warming up! 💪'
    : daysSinceStudy > 1
    ? 'Sleepy — feed me 5 cards! 🥺'
    : 'Ready to learn! 💙';
  return { pct, status };
}

// ---------- 13. DECK MEMORY-STRENGTH BAR ----------
export function deckStrength(deckCards) {
  const list = deckCards || [];
  if (!list.length) return { pct: 0, label: 'Empty', tone: 'low' };
  const now = Date.now();
  let sum = 0;
  for (const c of list) {
    const reps = Number(c.reps) || 0;
    const iv = Math.max(1, Number(c.interval_days) || 0);
    const lapses = Number(c.lapses) || 0;
    const dueMs = c.due_at ? new Date(c.due_at).getTime() : now;
    if (reps === 0 && lapses === 0) { sum += 0.35; continue; }
    if (dueMs > now) {
      // Fresh card: higher strength for longer intervals and fewer lapses
      const base = Math.min(1, 0.72 + Math.min(0.28, iv * 0.03));
      sum += Math.max(0.45, base - Math.min(0.25, lapses * 0.06));
    } else {
      // Overdue card: decays over days overdue
      const overdueDays = Math.max(0, (now - dueMs) / 86400000);
      const decay = Math.exp(-overdueDays / Math.max(3, iv * 1.5));
      sum += Math.max(0.15, Math.min(0.7, 0.7 * decay - Math.min(0.2, lapses * 0.05)));
    }
  }
  const pct = Math.round((sum / list.length) * 100);
  const tone = pct >= 75 ? 'good' : pct >= 45 ? 'warn' : 'low';
  const label = pct >= 75 ? 'Fresh' : pct >= 45 ? 'Fading' : 'Recharge!';
  return { pct, label, tone };
}

// ---------- 14. BEDTIME 2-MINUTE RECAP PICKER ----------
export function bedtimeCardsOf(cards) {
  const all = cards || [];
  if (!all.length) return [];
  const weak = weakCardsOf(all);
  const due = all.filter(c => new Date(c.due_at) <= new Date());
  const seen = new Set();
  const out = [];
  for (const group of [weak, due, all]) {
    for (const c of group) {
      if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
      if (out.length >= 7) return out;
    }
  }
  return out;
}

// ---------- 15. SHAREABLE STUDY STATS CARD PNG (OFFLINE CANVAS) ----------
export async function renderStatsCardPng({ name, mascotSvg, streak, bestStreak, mastered, totalMin, quizPct, activeDays, xp }) {
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  // Cartoon blue-and-white Study Buddy gradient background
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#dbeafe');
  bg.addColorStop(0.55, '#eff6ff');
  bg.addColorStop(1, '#ffffff');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Subtle cartoon dots
  g.fillStyle = 'rgba(37, 99, 235, 0.08)';
  for (let y = 40; y < H; y += 64) {
    for (let x = 40; x < W; x += 64) {
      g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    }
  }

  const rrect = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  };

  // Header badge
  rrect(280, 64, 520, 74, 37);
  g.fillStyle = '#2563eb'; g.fill();
  g.lineWidth = 6; g.strokeStyle = '#1e3a8a'; g.stroke();
  g.fillStyle = '#ffffff';
  g.font = '700 34px "Fredoka", "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('STUDY BUDDY · STATS CARD', W / 2, 102);

  // Main white cartoon card
  rrect(70, 178, W - 140, 1020, 44);
  g.fillStyle = '#b9cdf5'; g.fill();
  rrect(70, 166, W - 140, 1020, 44);
  g.fillStyle = '#ffffff'; g.fill();
  g.lineWidth = 7; g.strokeStyle = '#1e40af'; g.stroke();

  // Draw Grabby SVG (including equipped wardrobe outfit!)
  try {
    const svg64 = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(mascotSvg)));
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = svg64; });
    g.drawImage(img, W / 2 - 145, 200, 290, 290);
  } catch { }

  // Student name & streak headline
  g.fillStyle = '#0f2a6b';
  g.font = '700 54px "Fredoka", "Segoe UI", system-ui, sans-serif';
  g.fillText(String(name || 'Student').slice(0, 22), W / 2, 534);

  rrect(260, 574, 560, 88, 44);
  g.fillStyle = '#dbeafe'; g.fill();
  g.lineWidth = 5; g.strokeStyle = '#2563eb'; g.stroke();
  g.fillStyle = '#1e3a8a';
  g.font = '700 40px "Fredoka", "Segoe UI", system-ui, sans-serif';
  g.fillText(`🔥 ${streak || 0}-Day Study Streak`, W / 2, 620);

  // 4 Stat boxes (2x2 grid)
  const hm = m => m >= 60 ? `${Math.round(m / 6) / 10}h` : `${Math.round(m || 0)}m`;
  const stats = [
    ['⭐ Total XP', `${xp || 0}`],
    ['🃏 Cards Mastered', `${mastered || 0}`],
    ['⏱️ Study Time', hm(totalMin)],
    ['🎯 Quiz Average', quizPct != null ? `${quizPct}%` : `${activeDays || 0}d active`],
  ];
  stats.forEach(([label, val], idx) => {
    const col = idx % 2, row = Math.floor(idx / 2);
    const x = 122 + col * 432, y = 708 + row * 212, w = 404, h = 182;
    rrect(x, y + 10, w, h, 30); g.fillStyle = '#c7d9fa'; g.fill();
    rrect(x, y, w, h, 30); g.fillStyle = '#eff6ff'; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#1e40af'; g.stroke();
    g.fillStyle = '#1e3a8a';
    g.font = '700 58px "Fredoka", "Segoe UI", system-ui, sans-serif';
    g.fillText(val, x + w / 2, y + 76);
    g.fillStyle = '#5b6b9a';
    g.font = '600 28px "Fredoka", "Segoe UI", system-ui, sans-serif';
    g.fillText(label, x + w / 2, y + 138);
  });

  // Footer
  g.fillStyle = '#5b6b9a';
  g.font = '600 28px "Fredoka", "Segoe UI", system-ui, sans-serif';
  g.fillText(`Best streak: ${bestStreak || 0} days  ·  Study smarter with Grabby 🎓`, W / 2, 1264);

  return cv.toDataURL('image/png');
}

// ---------- 16. CLASSMATE CHALLENGE PARSER ----------
export function parseChallengeHash(args) {
  // #challenge/<CODE>/<SCORE>/<TOTAL>/<NAME>
  const [code, score, total, ...nameParts] = args || [];
  return {
    code: String(code || '').trim().toUpperCase(),
    score: Math.max(0, Number(score) || 0),
    total: Math.max(1, Number(total) || 10),
    challenger: decodeURIComponent(nameParts.join('/') || 'Your classmate').slice(0, 32),
  };
}
