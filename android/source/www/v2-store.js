// ============================================================
// StudyBuddy V2 — Unified Offline-First Store & Progression Engine
// Models: Levels, Coins, Reward History, Buddy Evolution, Weekly Challenges,
//         Achievements (16+, 4 rarities), Tasks/Planner, Rich Notes,
//         Study Rescue Plans, Buddy Room, Dream Journal, Social (Local Demo)
// ============================================================
import { db, DEMO } from './data.js';

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const uidKey = (ns, uid) => `sb_v2_${ns}_${uid || 'anon'}`;

// ---------- 1. LEVELS, COINS & BUDDY EVOLUTION ----------
export function levelFromXp(xp) {
  const total = Math.max(0, Number(xp) || 0);
  // Smooth curve: Lv1=0, Lv2=100, Lv3=250, Lv4=450, Lv5=700 ...
  let lv = 1, need = 100, floor = 0;
  while (total >= floor + need && lv < 50) {
    floor += need;
    lv++;
    need = 100 + (lv - 1) * 50;
  }
  const into = total - floor;
  const pct = Math.min(100, Math.round((into / need) * 100));
  return { level: lv, into, need, pct, total };
}

export const EVOLUTION_PATHS = [
  { id: 'scholar',  name: 'Scholar',  emoji: '📚', desc: 'Master of notes, flashcards & crisp recall' },
  { id: 'dreamer',  name: 'Dreamer',  emoji: '🌙', desc: 'Calm consistency, deep focus & reflection' },
  { id: 'explorer', name: 'Explorer', emoji: '🪐', desc: 'Conquers every subject across the Galaxy' },
  { id: 'genius',   name: 'Genius',   emoji: '⚡', desc: 'Speed blitzes, top quiz scores & mastery' },
];

export function evolutionStage(level) {
  if (level >= 10) return { stage: 4, title: 'Evolved Grabby',  badge: '🌟', nextAt: null };
  if (level >= 6)  return { stage: 3, title: 'Advanced Grabby', badge: '🎓', nextAt: 10 };
  if (level >= 3)  return { stage: 2, title: 'Growing Grabby',  badge: '🌱', nextAt: 6 };
  return { stage: 1, title: 'Baby Grabby', badge: '🐣', nextAt: 3 };
}

export function getProgression(uid) {
  const def = { coins: 50, path: 'scholar', lastLevel: 1, history: [], ghostSessions: 0, nightSessions: 0, rescueDone: 0, dreamCount: 0 };
  const raw = lsGet(uidKey('prog', uid), def);
  return { ...def, ...raw, history: Array.isArray(raw?.history) ? raw.history : [] };
}

export function setEvolutionPath(uid, pathId) {
  if (!EVOLUTION_PATHS.some(p => p.id === pathId)) return;
  const p = getProgression(uid);
  p.path = pathId;
  lsSet(uidKey('prog', uid), p);
  return p;
}

export function awardCoins(uid, amount, reason = 'Study reward') {
  const amt = Math.round(Number(amount) || 0);
  if (!amt) return getProgression(uid);
  const p = getProgression(uid);
  p.coins = Math.max(0, (p.coins || 0) + amt);
  p.history.unshift({ at: new Date().toISOString(), coins: amt, reason });
  p.history = p.history.slice(0, 40);
  lsSet(uidKey('prog', uid), p);
  return p;
}

export function spendCoins(uid, amount, reason = 'Unlocked item') {
  const amt = Math.max(0, Math.round(Number(amount) || 0));
  const p = getProgression(uid);
  if (p.coins < amt) throw new Error(`You need ${amt - p.coins} more coins.`);
  p.coins -= amt;
  p.history.unshift({ at: new Date().toISOString(), coins: -amt, reason });
  p.history = p.history.slice(0, 40);
  lsSet(uidKey('prog', uid), p);
  return p;
}

export function bumpStat(uid, field, delta = 1) {
  const p = getProgression(uid);
  p[field] = (Number(p[field]) || 0) + delta;
  lsSet(uidKey('prog', uid), p);
  return p;
}

export function checkLevelUp(uid, totalXp) {
  const p = getProgression(uid);
  const info = levelFromXp(totalXp);
  if (info.level > (p.lastLevel || 1)) {
    const gainedLevels = info.level - (p.lastLevel || 1);
    const bonusCoins = gainedLevels * 30;
    p.lastLevel = info.level;
    p.coins = (p.coins || 0) + bonusCoins;
    p.history.unshift({ at: new Date().toISOString(), coins: bonusCoins, reason: `Reached Level ${info.level}! 🎉` });
    p.history = p.history.slice(0, 40);
    lsSet(uidKey('prog', uid), p);
    return { leveledUp: true, level: info.level, bonusCoins, stage: evolutionStage(info.level) };
  }
  return { leveledUp: false, level: info.level, bonusCoins: 0, stage: evolutionStage(info.level) };
}

// ---------- 2. WEEKLY CHALLENGES ----------
function weekId(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function getWeeklyChallenges(uid, sessions7d = [], tasks = []) {
  const wk = weekId();
  const key = uidKey(`wk_${wk}`, uid);
  const st = lsGet(key, { claimed: [] });
  const claimed = Array.isArray(st.claimed) ? st.claimed : [];
  const mins = Math.round(sessions7d.reduce((a, s) => a + (+s.minutes || 0), 0));
  const cards = sessions7d.reduce((a, s) => a + (+s.cards_reviewed || 0), 0);
  const sessionsCount = sessions7d.length;
  const tasksDone = tasks.filter(t => t.status === 'completed' && t.completedAt && t.completedAt.slice(0, 10) >= wk).length;

  const list = [
    { id: 'wk_min',   emoji: '⏱️', title: 'Study 90 minutes this week',  cur: Math.min(90, mins),          target: 90, xp: 60, coins: 40 },
    { id: 'wk_cards', emoji: '🃏', title: 'Review 60 flashcards',        cur: Math.min(60, cards),         target: 60, xp: 50, coins: 35 },
    { id: 'wk_ses',   emoji: '🔥', title: 'Complete 5 study sessions',   cur: Math.min(5, sessionsCount),  target: 5,  xp: 50, coins: 35 },
    { id: 'wk_tasks', emoji: '✅', title: 'Finish 3 planner tasks',      cur: Math.min(3, tasksDone),      target: 3,  xp: 45, coins: 30 },
  ].map(c => ({ ...c, done: c.cur >= c.target, claimed: claimed.includes(c.id) }));
  return { week: wk, list };
}

export function claimWeeklyChallenge(uid, id, sessions7d = [], tasks = []) {
  const wk = weekId();
  const info = getWeeklyChallenges(uid, sessions7d, tasks);
  const c = info.list.find(x => x.id === id);
  if (!c || !c.done || c.claimed) return null;
  const key = uidKey(`wk_${wk}`, uid);
  const st = lsGet(key, { claimed: [] });
  st.claimed = [...new Set([...(st.claimed || []), id])];
  lsSet(key, st);
  awardCoins(uid, c.coins, `Weekly challenge: ${c.title}`);
  return { xp: c.xp, coins: c.coins };
}

// ---------- 3. EXPANDED ACHIEVEMENTS (16 ACHIEVEMENTS, 4 RARITIES, CLAIMABLE) ----------
export function getAchievements(uid, { profile, decks = [], cards = [], sessions = [], tasks = [], notes = [] }) {
  const prog = getProgression(uid);
  const claimed = new Set(lsGet(uidKey('ach_claimed', uid), []));
  const reviewed = sessions.reduce((a, s) => a + (+s.cards_reviewed || 0), 0);
  const totalMin = Math.round(sessions.reduce((a, s) => a + (+s.minutes || 0), 0));
  const qz = sessions.filter(s => s.kind === 'quiz');
  const timers = sessions.filter(s => s.kind === 'timer');
  const completedTasks = tasks.filter(t => t.status === 'completed').length;
  const subjects = new Set([...decks.map(d => d.subject), ...notes.map(n => n.subject)].filter(Boolean)).size;
  const mastered = cards.filter(c => (c.interval_days || 0) >= 14).length;
  const roomOwned = getRoom(uid).owned.length;

  const defs = [
    { id: 'first_deck',   cat: 'Study',       rarity: 'Common',    icon: '📝', name: 'First Deck',      desc: 'Create your first flashcard deck',         cur: Math.min(1, decks.length),     target: 1,   xp: 20, coins: 15 },
    { id: 'first_focus',  cat: 'Focus',       rarity: 'Common',    icon: '🍅', name: 'First Steps',     desc: 'Complete your first focus session',        cur: Math.min(1, timers.length),    target: 1,   xp: 25, coins: 20 },
    { id: 'note_keeper',  cat: 'Learning',    rarity: 'Common',    icon: '📓', name: 'Note Keeper',     desc: 'Write 3 study notes in Brain Vault',       cur: Math.min(3, notes.length),     target: 3,   xp: 25, coins: 20 },
    { id: 'task_crusher', cat: 'Study',       rarity: 'Common',    icon: '✅', name: 'Task Crusher',    desc: 'Complete 5 tasks in Study Planner',        cur: Math.min(5, completedTasks),   target: 5,   xp: 35, coins: 25 },
    { id: 'streak_3',     cat: 'Consistency', rarity: 'Common',    icon: '🔥', name: '3-Day Spark',     desc: 'Reach a 3-day study streak',               cur: Math.min(3, profile?.best_streak || 0), target: 3, xp: 35, coins: 25 },
    { id: 'quiz_ace',     cat: 'Learning',    rarity: 'Rare',      icon: '🎯', name: 'Perfect Recall',  desc: 'Score 100% on any Quiz',                   cur: qz.some(s => s.total && s.correct === s.total) ? 1 : 0, target: 1, xp: 50, coins: 40 },
    { id: 'brain_100',    cat: 'Learning',    rarity: 'Rare',      icon: '🧠', name: 'Brain Builder',   desc: 'Review 100 flashcards total',              cur: Math.min(100, reviewed),       target: 100, xp: 60, coins: 45 },
    { id: 'silent_hero',  cat: 'Focus',       rarity: 'Rare',      icon: '👻', name: 'Silent Hero',     desc: 'Complete a distraction-free Ghost session',cur: Math.min(1, prog.ghostSessions || 0), target: 1, xp: 50, coins: 40 },
    { id: 'rescue_hero',  cat: 'Focus',       rarity: 'Rare',      icon: '🛟', name: 'Calm & Collected',desc: 'Complete a Study Rescue breakdown',        cur: Math.min(1, prog.rescueDone || 0), target: 1, xp: 45, coins: 35 },
    { id: 'night_owl',    cat: 'Consistency', rarity: 'Rare',      icon: '🌙', name: 'Dream Reflector', desc: 'Complete 3 Dream Mode recaps',             cur: Math.min(3, prog.dreamCount || 0), target: 3, xp: 50, coins: 40 },
    { id: 'alarm_hero',   cat: 'Consistency', rarity: 'Rare',      icon: '⏰', name: 'Alarm Hero',      desc: 'Beat a Surprise Study Alarm',              cur: sessions.some(s => s.kind === 'alarm') ? 1 : 0, target: 1, xp: 45, coins: 35 },
    { id: 'galaxy_3',     cat: 'Exploration', rarity: 'Epic',      icon: '🪐', name: 'Galaxy Explorer', desc: 'Study across 3 different subjects',        cur: Math.min(3, subjects),         target: 3,   xp: 75, coins: 60 },
    { id: 'decorator',    cat: 'Collection',  rarity: 'Epic',      icon: '🛋️', name: 'Cozy Designer',   desc: 'Unlock 4 items in Grabby’s Room',          cur: Math.min(4, roomOwned),        target: 4,   xp: 70, coins: 50 },
    { id: 'streak_7',     cat: 'Consistency', rarity: 'Epic',      icon: '🏆', name: 'Unstoppable',     desc: 'Reach a 7-day study streak',               cur: Math.min(7, profile?.best_streak || 0), target: 7, xp: 100, coins: 80 },
    { id: 'deep_300',     cat: 'Focus',       rarity: 'Legendary', icon: '⏳', name: 'Time Master',     desc: 'Log 300 total study minutes',              cur: Math.min(300, totalMin),       target: 300, xp: 150, coins: 120 },
    { id: 'master_50',    cat: 'Learning',    rarity: 'Legendary', icon: '👑', name: 'Grand Scholar',   desc: 'Master 50 flashcards (14+ day interval)',  cur: Math.min(50, mastered),        target: 50,  xp: 200, coins: 150 },
  ];

  return defs.map(a => ({ ...a, unlocked: a.cur >= a.target, claimed: claimed.has(a.id) }));
}

export function claimAchievement(uid, achId, ctx) {
  const list = getAchievements(uid, ctx);
  const a = list.find(x => x.id === achId);
  if (!a || !a.unlocked || a.claimed) return null;
  const arr = lsGet(uidKey('ach_claimed', uid), []);
  arr.push(achId);
  lsSet(uidKey('ach_claimed', uid), [...new Set(arr)]);
  awardCoins(uid, a.coins, `Achievement: ${a.name}`);
  return { xp: a.xp, coins: a.coins, name: a.name };
}

// ---------- 4. SMART STUDY PLANNER (TASKS) ----------
export function getTasks(uid) {
  const raw = lsGet(uidKey('tasks', uid), []);
  return Array.isArray(raw) ? raw : [];
}
export function saveTask(uid, task) {
  const list = getTasks(uid);
  const id = task.id || ('tk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
  const row = {
    id,
    title: String(task.title || '').trim().slice(0, 100),
    desc: String(task.desc || '').trim().slice(0, 400),
    subject: String(task.subject || '').trim().slice(0, 40),
    due: String(task.due || '').slice(0, 10),
    priority: ['low', 'med', 'high'].includes(task.priority) ? task.priority : 'med',
    minutes: Math.max(5, Math.min(300, Number(task.minutes) || 25)),
    status: ['todo', 'doing', 'completed'].includes(task.status) ? task.status : 'todo',
    subtasks: Array.isArray(task.subtasks) ? task.subtasks.filter(s => s && s.text).map(s => ({ text: String(s.text).trim().slice(0, 100), done: !!s.done })) : [],
    createdAt: task.createdAt || new Date().toISOString(),
    completedAt: task.completedAt || null,
    rewarded: !!task.rewarded,
  };
  const i = list.findIndex(x => x.id === id);
  if (i >= 0) list[i] = row; else list.unshift(row);
  lsSet(uidKey('tasks', uid), list);
  return row;
}
export function deleteTask(uid, id) {
  lsSet(uidKey('tasks', uid), getTasks(uid).filter(t => t.id !== id));
}
export function toggleTaskComplete(uid, id) {
  const list = getTasks(uid);
  const t = list.find(x => x.id === id);
  if (!t) return null;
  let firstReward = false;
  if (t.status === 'completed') {
    t.status = 'todo'; t.completedAt = null;
  } else {
    t.status = 'completed'; t.completedAt = new Date().toISOString();
    if (!t.rewarded) { t.rewarded = true; firstReward = true; awardCoins(uid, 15, `Completed task: ${t.title}`); }
  }
  lsSet(uidKey('tasks', uid), list);
  return { task: t, firstReward, xp: firstReward ? 20 : 0, coins: firstReward ? 15 : 0 };
}

// ---------- 5. STUDY RESCUE (LOCAL SMART TASK BREAKDOWN) ----------
export function buildRescuePlan({ title, subject, minutes = 30, difficulty = 'medium', due = '' }) {
  const total = Math.max(10, Math.min(180, Number(minutes) || 30));
  const s1 = Math.max(3, Math.round(total * 0.15));
  const s4 = Math.max(3, Math.round(total * 0.15));
  const mid = Math.max(4, total - s1 - s4);
  const s2 = Math.max(2, Math.round(mid * (difficulty === 'hard' ? 0.4 : 0.5)));
  const s3 = Math.max(2, mid - s2);
  const steps = [
    { title: 'Gather materials & read instructions', minutes: s1, tip: 'Clear your desk, open only what you need, and scan the requirements.', done: false },
    { title: difficulty === 'hard' ? 'Knock out the easiest 2 parts first' : 'Complete the first half steadily', minutes: s2, tip: 'Start with quick wins to build momentum — perfection comes later!', done: false },
    { title: difficulty === 'hard' ? 'Tackle the toughest section in chunks' : 'Finish the remaining parts', minutes: s3, tip: 'If stuck for >2 min, mark it and keep moving so you don’t stall.', done: false },
    { title: 'Quick review, polish & double-check', minutes: s4, tip: 'Check names, formatting, and save/submit your work cleanly.', done: false },
  ];
  return { id: 'rs_' + Date.now(), title: title.trim() || 'Study Task', subject: (subject || '').trim(), due, difficulty, total, steps, createdAt: new Date().toISOString() };
}
export function getRescuePlans(uid) { return lsGet(uidKey('rescue', uid), []); }
export function saveRescuePlan(uid, plan) {
  const list = getRescuePlans(uid);
  const i = list.findIndex(x => x.id === plan.id);
  if (i >= 0) list[i] = plan; else list.unshift(plan);
  lsSet(uidKey('rescue', uid), list.slice(0, 15));
  return plan;
}
export function deleteRescuePlan(uid, id) {
  lsSet(uidKey('rescue', uid), getRescuePlans(uid).filter(x => x.id !== id));
}

// ---------- 6. RICH PERSONAL NOTES (NOTEBOOKS) ----------
export function getNotes(uid) {
  const raw = lsGet(uidKey('notes', uid), []);
  return Array.isArray(raw) ? raw : [];
}
export function saveNote(uid, note) {
  const list = getNotes(uid);
  const id = note.id || ('nt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
  const now = new Date().toISOString();
  const row = {
    id,
    title: String(note.title || 'Untitled Note').trim().slice(0, 100),
    content: String(note.content || ''),
    subject: String(note.subject || '').trim().slice(0, 40),
    tags: Array.isArray(note.tags) ? note.tags : String(note.tags || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 8),
    pinned: !!note.pinned,
    fav: !!note.fav,
    createdAt: note.createdAt || now,
    updatedAt: now,
  };
  const i = list.findIndex(x => x.id === id);
  if (i >= 0) list[i] = row; else list.unshift(row);
  lsSet(uidKey('notes', uid), list);
  return row;
}
export function deleteNote(uid, id) {
  lsSet(uidKey('notes', uid), getNotes(uid).filter(n => n.id !== id));
}
export function summarizeNoteLocal(text) {
  const lines = String(text || '').split(/\n+/).map(l => l.trim()).filter(l => l.length > 12);
  if (!lines.length) return ['Add more text to summarize this note.'];
  const scored = lines.map((l, idx) => {
    let sc = 0;
    if (/[:–—-]|is defined as|refers to|means|=/i.test(l)) sc += 3;
    if (/\d{4}|%|\b(first|main|key|important|summary|law|formula)\b/i.test(l)) sc += 2;
    if (l.length >= 30 && l.length <= 160) sc += 1.5;
    if (idx === 0) sc += 1;
    return { l, sc, idx };
  });
  return scored.sort((a, b) => b.sc - a.sc).slice(0, 5).sort((a, b) => a.idx - b.idx).map(x => x.l);
}

// ---------- 7. BUDDY ROOM (CUSTOMIZABLE COZY STUDY ROOM) ----------
export const ROOM_CATALOG = [
  // Wallpaper
  { id: 'wp_sky',     cat: 'wallpaper', name: 'Sky Clouds',    emoji: '☁️', cost: 0 },
  { id: 'wp_stars',   cat: 'wallpaper', name: 'Starry Study',  emoji: '✨', cost: 40 },
  { id: 'wp_mint',    cat: 'wallpaper', name: 'Soft Stripes',  emoji: '🩵', cost: 60 },
  // Desk / Lamp
  { id: 'lamp_classic', cat: 'lamp',    name: 'Classic Lamp',  emoji: '💡', cost: 0 },
  { id: 'lamp_moon',    cat: 'lamp',    name: 'Moon Glow',     emoji: '🌙', cost: 50 },
  { id: 'lamp_star',    cat: 'lamp',    name: 'Star Lantern',  emoji: '⭐', cost: 80 },
  // Plant / Decor
  { id: 'pl_none',    cat: 'plant',     name: 'Clean Desk',    emoji: '🧼', cost: 0 },
  { id: 'pl_sprout',  cat: 'plant',     name: 'Desk Sprout',   emoji: '🌱', cost: 35 },
  { id: 'pl_cactus',  cat: 'plant',     name: 'Study Cactus',  emoji: '🌵', cost: 55 },
  // Bookshelf / Poster
  { id: 'po_none',    cat: 'poster',    name: 'Minimal Wall',  emoji: '🖼️', cost: 0 },
  { id: 'po_goal',    cat: 'poster',    name: 'Goal Board',    emoji: '🎯', cost: 45 },
  { id: 'po_galaxy',  cat: 'poster',    name: 'Galaxy Map',    emoji: '🪐', cost: 75 },
  // Window scenery
  { id: 'win_day',    cat: 'window',    name: 'Sunny Sky',     emoji: '☀️', cost: 0 },
  { id: 'win_rain',   cat: 'window',    name: 'Cozy Rain',     emoji: '🌧️', cost: 50 },
  { id: 'win_night',  cat: 'window',    name: 'Starry Night',  emoji: '🌌', cost: 70 },
];

export function getRoom(uid) {
  const def = {
    owned: ['wp_sky', 'lamp_classic', 'pl_none', 'po_none', 'win_day'],
    equipped: { wallpaper: 'wp_sky', lamp: 'lamp_classic', plant: 'pl_none', poster: 'po_none', window: 'win_day' },
  };
  const raw = lsGet(uidKey('room', uid), def);
  return {
    owned: [...new Set([...def.owned, ...(Array.isArray(raw?.owned) ? raw.owned : [])])],
    equipped: { ...def.equipped, ...(raw?.equipped || {}) },
  };
}

export function buyOrEquipRoomItem(uid, itemId) {
  const item = ROOM_CATALOG.find(i => i.id === itemId);
  if (!item) throw new Error('Item not found.');
  const r = getRoom(uid);
  let bought = false;
  if (!r.owned.includes(itemId)) {
    if (item.cost > 0) spendCoins(uid, item.cost, `Buddy Room: ${item.name}`);
    r.owned.push(itemId);
    bought = true;
  }
  r.equipped[item.cat] = itemId;
  lsSet(uidKey('room', uid), r);
  return { room: r, bought, item };
}

// ---------- 8. DREAM MODE REFLECTIONS ----------
export function getDreams(uid) { return lsGet(uidKey('dreams', uid), []); }
export function saveDream(uid, entry) {
  const list = getDreams(uid);
  const row = {
    id: 'dr_' + Date.now(),
    date: entry.date,
    learned: String(entry.learned || '').trim().slice(0, 400),
    tricky: String(entry.tricky || '').trim().slice(0, 400),
    proud: String(entry.proud || '').trim().slice(0, 400),
    createdAt: new Date().toISOString(),
  };
  list.unshift(row);
  lsSet(uidKey('dreams', uid), list.slice(0, 30));
  bumpStat(uid, 'dreamCount', 1);
  return row;
}

// ---------- 9. FRIENDS & LOCAL DEMO SOCIAL ----------
export function myFriendCode(uid) {
  const s = String(uid || 'guest').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return 'SB-' + (s.slice(0, 6).padEnd(6, '7'));
}
export function getFriends(uid) {
  const def = [
    { id: 'demo_1', name: 'Alex (Demo Buddy)', code: 'SB-DEMO01', streak: 6, status: 'Studying Science · Demo', demo: true },
    { id: 'demo_2', name: 'Sam (Demo Buddy)',  code: 'SB-DEMO02', streak: 4, status: 'In Pomodoro Focus · Demo', demo: true },
  ];
  return lsGet(uidKey('friends', uid), def);
}
export function addFriendLocal(uid, name, code) {
  const list = getFriends(uid);
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) throw new Error('Enter a friend code.');
  if (list.some(f => f.code === cleanCode)) throw new Error('Already in your friends list.');
  list.unshift({ id: 'fr_' + Date.now(), name: String(name || cleanCode).trim().slice(0, 40), code: cleanCode, streak: 1, status: 'Added locally', demo: false });
  lsSet(uidKey('friends', uid), list);
  return list;
}
export function removeFriendLocal(uid, id) {
  const next = getFriends(uid).filter(f => f.id !== id);
  lsSet(uidKey('friends', uid), next);
  return next;
}

// ---------- 10. ADMIN ANNOUNCEMENTS & APP CONTROLS (SUPABASE + LOCAL CACHE) ----------
// The getters stay synchronous for rendering; refreshAdminConfig() pulls the server copy
// after login, and every admin write is pushed to app_config so students see it too.
const DEFAULT_CONTROLS = { maintenance: false, notice: '', aiEnabled: true, socialEnabled: true };
function pushConfig(key, value) {
  if (DEMO || !db.userId()) return;
  db.adminSetConfig(key, value).catch(() => { });
}
export async function refreshAdminConfig() {
  if (DEMO || !db.userId()) return;
  try {
    const cfg = await db.adminConfig();
    if (Array.isArray(cfg.announcements)) lsSet('sb_admin_announcements', cfg.announcements.slice(0, 20));
    if (cfg.controls && typeof cfg.controls === 'object') lsSet('sb_admin_controls', { ...DEFAULT_CONTROLS, ...cfg.controls });
  } catch { /* offline: keep the cached copy */ }
}
export function getAnnouncements() { return lsGet('sb_admin_announcements', []); }
export function saveAnnouncement(ann) {
  const list = getAnnouncements();
  const row = {
    id: 'an_' + Date.now(),
    title: String(ann.title || '').trim().slice(0, 80),
    body: String(ann.body || '').trim().slice(0, 320),
    audience: ann.audience || 'all',
    active: ann.active !== false,
    createdAt: new Date().toISOString(),
  };
  const next = [row, ...list].slice(0, 20);
  lsSet('sb_admin_announcements', next);
  pushConfig('announcements', next);
  return row;
}
export function toggleAnnouncement(id) {
  const list = getAnnouncements().map(a => a.id === id ? { ...a, active: !a.active } : a);
  lsSet('sb_admin_announcements', list);
  pushConfig('announcements', list);
  return list;
}
export function deleteAnnouncement(id) {
  const list = getAnnouncements().filter(a => a.id !== id);
  lsSet('sb_admin_announcements', list);
  pushConfig('announcements', list);
  return list;
}
export function getAppControls() {
  return { ...DEFAULT_CONTROLS, ...lsGet('sb_admin_controls', {}) };
}
export function saveAppControls(patch) {
  const next = { ...getAppControls(), ...patch };
  lsSet('sb_admin_controls', next);
  pushConfig('controls', next);
  return next;
}
