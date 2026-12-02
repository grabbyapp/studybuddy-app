// ============================================================
// Data layer. Same functions work in two modes:
//   • Supabase mode (real app, all users in one database the admin can see)
//   • Demo mode (no setup — data saved in this browser only, for trying the app)
// ============================================================
import { CONFIG, DEMO } from './config.js';
import { makeCards } from './brain.js';

export { DEMO };

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now());
const now = () => new Date().toISOString();
const code6 = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

// Privacy consent is versioned so an admin can see exactly which notice a student agreed to.
export const CONSENT_VERSION = '2026-11-30';
const CONSENT_TEXT = 'Study Buddy collects name, email, school and study activity to run the app and let the admin keep it working. Data is never sold. Rights under RA 10173: access, correction and deletion via the app or the privacy contact.';
export async function consentHash() {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(CONSENT_TEXT));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch { return 'unavailable'; }
}

export const PROFILE_DEFAULTS = {
  first_name: '', middle_initial: '', last_name: '',
  role: 'student', tep_track: null, major: null, let_date: null, school: '', year_level: '',
  study_window_start: '18:00', study_window_end: '21:00', study_days: [0, 1, 2, 3, 4, 5, 6],
  blocked_times: [], alarms_per_day: 1, alarm_intensity: 'normal', alarm_peek: false,
  daily_goal: 20, streak: 0, best_streak: 0, streak_freezes: 1, last_study_date: null,
  is_minor: false, guardian_consent: false, consent_at: null, consent_version: null,
  consent_text_hash: null, guardian_consent_at: null, guardian_email: null,
  ai_opt_in: false, is_disabled: false, xp: 0,
};

// ---------------------------------------------------------------- DEMO STORE
const KEY = 'studybuddy_demo_db';
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}
let mem = load() || { users: [], profiles: {}, decks: [], cards: [], sessions: [], alarms: [], activity: [], lessons: [], journal: [] };
function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* storage full or blocked */ } }
function demoUid() { try { return localStorage.getItem('studybuddy_demo_uid'); } catch { return null; } }
function setDemoUid(v) { try { v ? localStorage.setItem('studybuddy_demo_uid', v) : localStorage.removeItem('studybuddy_demo_uid'); } catch { } }
async function hash(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- SUPABASE
let sb = null, sbTries = 0;
async function client() {
  if (!sb) {
    sbTries++;
    const { createClient } = sbTries === 1
      ? await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
      : await import(/* a failed load is remembered by the browser, so retry with a fresh URL */ 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm?r=' + Date.now());
    sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  }
  return sb;
}
function check({ data, error }) { if (error) throw new Error(error.message); return data; }

// ---------------------------------------------------------------- OFFLINE
// Everything the student has is also kept on the phone. With no internet the app reads that copy,
// changes are saved on the phone right away and wait in a queue (the "outbox"), and the queue is
// sent to the server in the same order as soon as the internet is back.
export class OfflineError extends Error { constructor() { super("You're offline."); this.offline = true; } }
const isOffline = () => navigator.onLine === false;
const netErr = e => isOffline() || /failed to fetch|fetch failed|networkerror|network request|load failed|timed? ?out|offline|err_|dynamically imported|importing a module/i.test(String(e?.message || e));
const authErr = e => /jwt|not authenticated|invalid refresh|refresh token|401|session/i.test(String(e?.message || e));
const transientErr = e => e?.status >= 500 || e?.status === 429 || /50[0234]|429|too many requests|service unavailable|bad gateway|gateway timeout|internal server/i.test(String(e?.message || e));
async function online(fn, ms = 15000) {
  if (isOffline()) throw new OfflineError();
  let t;
  try {
    const c = await client();
    const r = await Promise.race([fn(c), new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); })]);
    // a Supabase answer: {data, error, status}. Its network errors come back here, not thrown
    if (r && typeof r === 'object' && 'error' in r && 'status' in r) {
      if (r.error) { const err = new Error(r.error.message || 'Server error'); err.status = r.status; throw err; }
      return r.data;
    }
    return r;
  } catch (e) { if (netErr(e)) throw new OfflineError(); throw e; }
  finally { clearTimeout(t); }
}
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};
const ck = k => `sb_off_${k}_${currentUserId}`;            // per-user keys, so two accounts on one phone never mix
const cache = { get: (k, d) => LS.get(ck(k), d), set: (k, v) => LS.set(ck(k), v) };
const outbox = { list: () => LS.get(ck('outbox'), []), save: l => LS.set(ck('outbox'), l) };
function enqueue(op) {
  const l = outbox.list();
  if (op.t === 'event' && l.filter(x => x.t === 'event').length > 200) return; // don't let tracking fill the phone
  l.push({ ...op, at: now() }); outbox.save(l);
  emit();
}
function emit(extra = {}) { try { dispatchEvent(new CustomEvent('sb-sync', { detail: { pending: outbox.list().length, offline: isOffline(), ...extra } })); } catch { } }

// one queued change → one server call (inserts use ids made on the phone, so sending twice is harmless)
const RUN = {
  deck_add: (c, a) => c.from('decks').upsert(a.row, { onConflict: 'id', ignoreDuplicates: true }),
  deck_upd: (c, a) => c.from('decks').update(a.patch).eq('id', a.id),
  deck_del: (c, a) => c.from('decks').delete().eq('id', a.id),
  cards_add: (c, a) => c.from('cards').upsert(a.rows, { onConflict: 'id', ignoreDuplicates: true }),
  card_upd: (c, a) => c.from('cards').update(a.patch).eq('id', a.id),
  card_del: (c, a) => c.from('cards').delete().eq('id', a.id),
  prof_upd: (c, a) => c.from('profiles').update(a.patch).eq('id', a.uid),
  session: (c, a) => c.from('study_sessions').upsert(a.row, { onConflict: 'id', ignoreDuplicates: true }),
  alarm: (c, a) => c.from('alarm_events').upsert(a.row, { onConflict: 'id', ignoreDuplicates: true }),
  event: (c, a) => c.from('activity_log').insert(a.row),
};
let flushing = null;
async function flush() {
  if (DEMO || !currentUserId) return 0;
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    const rejected = [];
    for (;;) {
      const l = outbox.list(); if (!l.length) break;
      const op = l[0];
      try { await online(c => RUN[op.t](c, op)); sent++; }
      catch (e) {
        if (e.offline || authErr(e) || transientErr(e)) break;     // try again later without losing data
        // A permanent refusal must not vanish: keep it in a dead-letter list for retry/inspection.
        console.warn('Study Buddy: a saved change was refused by the server', op, e);
        rejected.push({ ...op, error: String(e?.message || e), at: now() });
      }
      outbox.save(outbox.list().slice(1));
    }
    if (rejected.length) {
      const dead = LS.get(ck('dead'), []).concat(rejected).slice(-100);
      LS.set(ck('dead'), dead);
    }
    if (sent || rejected.length) emit({ sent, dropped: rejected.length });
    return sent;
  })();
  try { return await flushing; } finally { flushing = null; }
}
// a change: do it on the server now, or (offline / queue busy) save it on the phone and queue it
async function change(op, applyLocal) {
  if (outbox.list().length) await flush();                        // keep the order of changes
  if (!outbox.list().length) {
    try { await online(c => RUN[op.t](c, op)); applyLocal(); return; }
    catch (e) { if (!e.offline) throw e; }
  }
  applyLocal(); enqueue(op);
}
// a read: the server's copy when online (saved to the phone), the phone's copy when offline
async function read(key, fetcher, fallback) {
  await flush();
  if (outbox.list().length) return cache.get(key, fallback);      // unsynced changes: the phone's copy is the newest
  try { const d = await online(fetcher); cache.set(key, d); return d; }
  catch (e) { if (e.offline) { const c = cache.get(key); if (c != null) return c; } throw e; }
}
async function allRows(c, table, col) {                            // more than 1000 rows come in pages
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await c.from(table).select('*').eq(col, currentUserId).order('created_at').range(from, from + 999));
    out.push(...rows); if (rows.length < 1000) return out;
  }
}
if (typeof window !== 'undefined') {
  addEventListener('online', () => { flush(); emit(); });
  addEventListener('offline', () => emit());
  setInterval(() => { if (outbox.list().length && !isOffline()) flush(); }, 45000);
}
const offlineMsg = what => new Error(`You're offline. Connect to the internet to ${what}.`);

let currentUserId = null;

export const db = {
  demo: DEMO,

  // ---------- auth ----------
  async init() {
    if (DEMO) { currentUserId = demoUid(); return currentUserId; }
    const last = LS.get('sb_last_uid', null);
    if (isOffline() && last) { currentUserId = last; return last; }      // offline: open the phone's copy
    try {
      const s = await client();
      const { data, error } = await s.auth.getSession();
      currentUserId = data?.session?.user?.id || null;
      // the login is kept on the phone, but refreshing it needs internet: keep the last user
      if (!currentUserId && last && error && netErr(error)) { currentUserId = last; return last; }
    } catch (e) {
      if (netErr(e) && last) { currentUserId = last; return last; }
      throw e;
    }
    if (!currentUserId && last && isOffline()) currentUserId = last;
    if (currentUserId) LS.set('sb_last_uid', currentUserId);
    flush();
    return currentUserId;
  },
  userId() { return currentUserId; },
  // offline status for the app's banner
  pending() { return DEMO || !currentUserId ? 0 : outbox.list().length; },
  isOffline,
  sync: () => flush(),

  // Changes the server refused permanently (RLS/validation) are kept here instead of vanishing.
  deadLetters() { return DEMO || !currentUserId ? [] : LS.get(ck('dead'), []); },
  async retryDeadLetters() {
    if (DEMO || !currentUserId) return 0;
    const dead = LS.get(ck('dead'), []);
    if (!dead.length) return 0;
    LS.set(ck('dead'), []);
    dead.forEach(op => enqueue(op));
    return await flush();
  },

  // AI is opt-in per student and checked again by the Edge Function.
  async setAiOptIn(on) {
    const value = !!on;
    const prefs = LS.get('sb_prefs', {});
    LS.set('sb_prefs', { ...prefs, ai: value });
    if (DEMO) return;
    await online(c => c.rpc('set_ai_opt_in', { value }));
  },

  // Admin announcements/controls are stored in Supabase and read by every student.
  async adminConfig() {
    if (DEMO) return {};
    const rows = await online(c => c.from('app_config').select('key,value'), 8000);
    return Object.fromEntries((rows || []).map(r => [r.key, r.value]));
  },
  async adminSetConfig(key, value) {
    if (DEMO) return;
    await online(c => c.rpc('app_config_set', { key, value }));
  },

  async signUp({ email, password, full_name, first_name = '', last_name = '', middle_initial = '', school, year_level = '', major = '' }) {
    email = email.trim().toLowerCase();
    year_level = String(year_level || '').trim() || null;
    major = String(major || '').trim() || null;
    first_name = String(first_name || '').trim();
    last_name = String(last_name || '').trim();
    middle_initial = String(middle_initial || '').trim();
    if (!full_name) {
      const mi = middle_initial ? middle_initial.replace(/\.+$/, '') + '.' : '';
      full_name = [first_name, mi, last_name].filter(Boolean).join(' ').replace(/\s+/g, ' ');
    }
    const consent_version = CONSENT_VERSION;
    const consent_text_hash = await consentHash();
    if (DEMO) {
      if (mem.users.find(u => u.email === email)) throw new Error('That email already has an account.');
      const id = uid();
      mem.users.push({ id, email, pw: await hash(password) });
      mem.profiles[id] = { ...PROFILE_DEFAULTS, id, email, full_name, first_name, last_name, middle_initial, school, year_level, major, is_minor: false, guardian_consent: false, guardian_email: null, consent_at: now(), consent_version, consent_text_hash, guardian_consent_at: null, created_at: now(), last_seen_at: now() };
      // The first account in demo mode is the admin, so you can try the dashboard.
      if (mem.users.length === 1) mem.profiles[id].role = 'admin';
      save(); setDemoUid(id); currentUserId = id;
      await this.logEvent('signed_up', { consent_version });
      return id;
    }
    if (isOffline()) throw offlineMsg('create your account');
    const s = await client();
    const data = check(await s.auth.signUp({
      email, password,
      options: { data: {
        full_name, first_name, last_name, middle_initial, school, year_level, major,
        is_minor: false, guardian_consent: false, guardian_email: null,
        consent: true, consent_version, consent_text_hash,
      }, emailRedirectTo: location.origin + location.pathname },
    }));
    // No email code needed: when the project doesn't ask for confirmation, sign-up already returns a session.
    // If it didn't, log straight in with the same email and password (works once accounts are auto-confirmed).
    let session = data.session;
    if (!session) {
      const r = await s.auth.signInWithPassword({ email, password });
      session = r.data?.session || null;
      if (!session) throw new Error('Your account was made, but the server still asks for email confirmation. Ask the developer to turn it off, or tap the link in your email once.');
    }
    currentUserId = session.user.id; LS.set('sb_last_uid', currentUserId);
    // Ensure year_level and major are saved even if the database trigger hasn't been updated yet
    if (year_level || major) {
      try { await s.from('profiles').update({ year_level, major }).eq('id', currentUserId); } catch { }
    }
    return currentUserId;
  },

  async signIn(email, password) {
    email = email.trim().toLowerCase();
    if (DEMO) {
      const u = mem.users.find(x => x.email === email);
      if (!u || u.pw !== await hash(password)) throw new Error('Wrong email or password.');
      setDemoUid(u.id); currentUserId = u.id;
    } else {
      if (isOffline()) throw offlineMsg('log in');
      const s = await client();
      const data = check(await s.auth.signInWithPassword({ email, password }));
      currentUserId = data.user.id; LS.set('sb_last_uid', currentUserId);
    }
    await this.logEvent('logged_in');
    return currentUserId;
  },

  async resetPassword(email) {
    if (isOffline()) throw offlineMsg('reset your password');
    const s = await client();
    check(await s.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: location.origin + location.pathname }));
  },
  async setPassword(password) {
    if (DEMO) { const u = mem.users.find(x => x.id === currentUserId); u.pw = await hash(password); save(); return; }
    if (isOffline()) throw offlineMsg('change your password');
    check(await (await client()).auth.updateUser({ password }));
    await this.logEvent('password_changed');
  },

  async signOut() {
    if (DEMO) setDemoUid(null);
    else {
      await flush().catch(() => { });
      LS.del('sb_last_uid');
      try { if (!isOffline()) await (await client()).auth.signOut(); else (await client()).auth.signOut({ scope: 'local' }).catch(() => { }); } catch { }
    }
    currentUserId = null;
  },

  // ---------- profile ----------
  async profile() {
    if (DEMO) return { ...PROFILE_DEFAULTS, ...mem.profiles[currentUserId] };
    const p = await read('profile', async c => check(await c.from('profiles').select('*').eq('id', currentUserId).single()), null);
    return { ...PROFILE_DEFAULTS, ...p };
  },
  async updateProfile(patch) {
    if (DEMO) { Object.assign(mem.profiles[currentUserId], patch); save(); return; }
    const { xp, ...rest } = patch; // xp is kept on the device only
    if (xp !== undefined) try { localStorage.setItem('studybuddy_xp_' + currentUserId, xp); } catch { }
    if (Object.keys(rest).length) await change({ t: 'prof_upd', uid: currentUserId, patch: rest }, () => cache.set('profile', { ...cache.get('profile', {}), ...rest }));
  },
  async touch() {
    if (!currentUserId) return;
    if (DEMO) { mem.profiles[currentUserId].last_seen_at = now(); save(); return; }
    if (isOffline()) return;
    try { await online(c => c.from('profiles').update({ last_seen_at: now() }).eq('id', currentUserId)); await flush(); } catch { }
  },
  localXp() { try { return +localStorage.getItem('studybuddy_xp_' + currentUserId) || 0; } catch { return 0; } },

  // ---------- decks & cards ----------
  async decks() {
    if (DEMO) return mem.decks.filter(d => d.owner_id === currentUserId).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const list = await read('decks', async c => check(await c.from('decks').select('*').eq('owner_id', currentUserId).order('created_at', { ascending: false })), []);
    return [...list].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  },
  async createDeck({ title, subject, let_component }) {
    const row = { owner_id: currentUserId, title, subject: subject || null, let_component: let_component || null };
    if (DEMO) { const d = { ...row, id: uid(), is_shared: false, share_code: null, created_at: now() }; mem.decks.push(d); save(); return d; }
    const d = { ...row, id: uid(), created_at: now() };                // the id is made here, so it works offline too
    await change({ t: 'deck_add', row: d }, () => cache.set('decks', [{ ...d, is_shared: false, share_code: null }, ...cache.get('decks', [])]));
    return { ...d, is_shared: false, share_code: null };
  },
  async updateDeck(id, patch) {
    if (DEMO) { Object.assign(mem.decks.find(d => d.id === id) || {}, patch); save(); return; }
    await change({ t: 'deck_upd', id, patch }, () => cache.set('decks', cache.get('decks', []).map(d => d.id === id ? { ...d, ...patch } : d)));
  },
  // Everything this user has, as one JSON file (Data Privacy Act: right to a copy of your data)
  async exportMyData() {
    const [profile, decks, cards, sessions, lessons, journal] = await Promise.all([
      this.profile(), this.decks(), this.cards(), this.sessions(3650), this.lessons().catch(() => []), this.journal().catch(() => [])]);
    return { exported_at: now(), profile, decks, cards, study_sessions: sessions, lesson_plans: lessons, journal_entries: journal };
  },
  async deleteDeck(id) {
    if (DEMO) { mem.decks = mem.decks.filter(d => d.id !== id); mem.cards = mem.cards.filter(c => c.deck_id !== id); save(); return; }
    await change({ t: 'deck_del', id }, () => { cache.set('decks', cache.get('decks', []).filter(d => d.id !== id)); cache.set('cards', cache.get('cards', []).filter(c => c.deck_id !== id)); });
  },
  async shareDeck(id) {
    if (DEMO) {
      const d = mem.decks.find(x => x.id === id);
      if (!d.share_code) d.share_code = code6();
      d.is_shared = true; save(); return d.share_code;
    }
    await flush();
    if (isOffline() || outbox.list().length) throw offlineMsg('share a deck');
    try {
      // The database generates the code and retries collisions under a unique constraint.
      const code = await online(c => c.rpc('allocate_share_code', { deck: id }));
      cache.set('decks', cache.get('decks', []).map(x => x.id === id ? { ...x, is_shared: true, share_code: code } : x));
      return code;
    } catch (e) { if (e.offline) throw offlineMsg('share a deck'); throw e; }
  },
  async importDeck(code) {
    code = code.trim().toUpperCase();
    if (DEMO) {
      const src = mem.decks.find(d => d.share_code === code && d.is_shared);
      if (!src) throw new Error('No shared deck with that code.');
      const d = await this.createDeck(src);
      d.imported_from = src.id;
      await this.addCards(d.id, mem.cards.filter(c => c.deck_id === src.id));
      await this.logEvent('deck_imported', { title: src.title, code });
      return d.id;
    }
    await flush();
    try { const id = await online(c => c.rpc('import_deck', { code })); cache.set('decks', null); cache.set('cards', null); await this.decks().catch(() => { }); await this.cards().catch(() => { }); return id; }
    catch (e) { if (e.offline) throw offlineMsg('add a shared deck'); throw e; }
  },
  async cards(deckId) {
    if (DEMO) return mem.cards.filter(c => c.owner_id === currentUserId && (!deckId || c.deck_id === deckId));
    const all = await read('cards', c => allRows(c, 'cards', 'owner_id'), []);
    return deckId ? all.filter(c => c.deck_id === deckId) : all;
  },
  async addCards(deckId, list) {
    const rows = list.map(c => ({ deck_id: deckId, owner_id: currentUserId, front: c.front, back: c.back }));
    if (!rows.length) return [];
    if (DEMO) {
      const out = rows.map(r => ({ ...r, id: uid(), ease: 2.5, interval_days: 0, reps: 0, lapses: 0, due_at: now(), created_at: now() }));
      mem.cards.push(...out); save(); return out;
    }
    const ids = rows.map(r => ({ ...r, id: uid() }));
    const full = ids.map(r => ({ ...r, ease: 2.5, interval_days: 0, reps: 0, lapses: 0, due_at: now(), created_at: now() }));
    for (let i = 0; i < ids.length; i += 500) {                       // big imports go in parts
      const part = ids.slice(i, i + 500), partFull = full.slice(i, i + 500);
      await change({ t: 'cards_add', rows: part }, () => cache.set('cards', [...cache.get('cards', []), ...partFull]));
    }
    return full;
  },
  async saveCard(card) {
    const { id, front, back, ease, interval_days, reps, lapses, due_at } = card;
    const patch = { front, back, ease, interval_days, reps, lapses, due_at };
    if (DEMO) { Object.assign(mem.cards.find(c => c.id === id) || {}, patch); save(); return; }
    await change({ t: 'card_upd', id, patch }, () => cache.set('cards', cache.get('cards', []).map(c => c.id === id ? { ...c, ...patch } : c)));
  },
  async deleteCard(id) {
    if (DEMO) { mem.cards = mem.cards.filter(c => c.id !== id); save(); return; }
    await change({ t: 'card_del', id }, () => cache.set('cards', cache.get('cards', []).filter(c => c.id !== id)));
  },

  // ---------- tracking (this is what the admin sees) ----------
  async logSession(s) {
    const row = {
      user_id: currentUserId, kind: s.kind, started_at: s.started_at || now(), ended_at: now(),
      minutes: Math.round((s.minutes || 0) * 10) / 10, cards_reviewed: s.cards_reviewed || 0,
      correct: s.correct || 0, total: s.total || 0, focus_leaves: s.focus_leaves || 0, meta: s.meta || {},
    };
    if (DEMO) { mem.sessions.push({ ...row, id: uid() }); save(); return; }
    const r = { ...row, id: uid() };
    await change({ t: 'session', row: r }, () => cache.set('sessions', [...cache.get('sessions', []), r].slice(-3000)));
  },
  async sessions(days = 60) {
    const since = new Date(Date.now() - days * 864e5).toISOString();
    if (DEMO) return mem.sessions.filter(s => s.user_id === currentUserId && s.started_at > since);
    if (days > 400 && !isOffline()) { try { return await online(c => c.from('study_sessions').select('*').eq('user_id', currentUserId).gte('started_at', since)); } catch { } }
    const all = await read('sessions', async c => {
      const keep = new Date(Date.now() - Math.max(days, 400) * 864e5).toISOString();
      return check(await c.from('study_sessions').select('*').eq('user_id', currentUserId).gte('started_at', keep).order('started_at').limit(3000));
    }, []);
    return all.filter(s => s.started_at > since);
  },
  async logAlarm(a) {
    const row = { user_id: currentUserId, ...a };
    if (DEMO) { mem.alarms.push({ ...row, id: uid() }); save(); return; }
    await change({ t: 'alarm', row: { ...row, id: uid() } }, () => { });
  },
  async logEvent(event, detail = {}) {
    if (!currentUserId) return;
    const row = { user_id: currentUserId, event, detail, created_at: now() };
    try {
      if (DEMO) { mem.activity.push({ ...row, id: mem.activity.length + 1 }); save(); return; }
      await change({ t: 'event', row: { user_id: currentUserId, event, detail } }, () => { });
    } catch { /* tracking should never break the app */ }
  },

  // ---------- old lesson plans + journal (kept only for "Download my data") ----------
  async lessons() {
    if (DEMO) return mem.lessons.filter(l => l.user_id === currentUserId);
    return check(await (await client()).from('lesson_plans').select('*').eq('user_id', currentUserId).order('updated_at', { ascending: false }));
  },
  async saveLesson(l) {
    const row = { user_id: currentUserId, title: l.title, subject: l.subject, grade_level: l.grade_level, content: l.content, updated_at: now() };
    if (DEMO) {
      const ex = l.id && mem.lessons.find(x => x.id === l.id);
      if (ex) Object.assign(ex, row); else mem.lessons.push({ ...row, id: uid(), created_at: now() });
      save(); return;
    }
    const s = await client();
    if (l.id) check(await s.from('lesson_plans').update(row).eq('id', l.id));
    else check(await s.from('lesson_plans').insert(row));
  },
  async journal() {
    if (DEMO) return mem.journal.filter(j => j.user_id === currentUserId).sort((a, b) => b.entry_date.localeCompare(a.entry_date));
    return check(await (await client()).from('journal_entries').select('*').eq('user_id', currentUserId).order('entry_date', { ascending: false }));
  },
  async saveJournal(j) {
    const row = { user_id: currentUserId, kind: j.kind, entry_date: j.entry_date, title: j.title, body: j.body, ppst_domain: j.ppst_domain || null };
    if (DEMO) { mem.journal.push({ ...row, id: uid(), created_at: now() }); save(); return; }
    check(await (await client()).from('journal_entries').insert(row));
  },

  // ---------- AI cards ----------
  // AI (free Gemini through the generate-cards function) when it's switched on and online;
  // otherwise — or if the AI is busy / over its free limit — Grabby's built-in brain (brain.js).
  // maker: 'auto' (AI, or Grabby's brain when offline) · 'ai' (AI only) · 'brain' (on the phone) · 'both' (AI + brain together)
  // When the AI can't answer, the result says why (failed: 'busy' | 'offline') and still carries the brain's cards,
  // so the screen can offer "Retry" or "Use Grabby's brain".
  async generateCards(text, language = 'auto', maker = 'auto') {
    const brain = () => simpleCards(text);
    // AI is off by default: the student opts in, an admin can kill-switch it globally,
    // and the Edge Function re-checks opt-in + quota on the server.
    const globalAi = (() => { try { return JSON.parse(localStorage.getItem('sb_admin_controls') || '{}').aiEnabled !== false; } catch { return true; } })();
    const aiOn = !DEMO && CONFIG.AI_CARDS && globalAi && prefsAI() === true;
    if (maker === 'brain' || !aiOn) return { cards: brain(), ai: false, by: 'brain' };
    if (navigator.onLine === false) return { cards: brain(), ai: false, by: 'brain', failed: 'offline' };
    let failed = 'busy';
    try {
      const s = await client();
      const call = s.functions.invoke('generate-cards', { body: { text, language } });
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 50000));
      const { data, error } = await Promise.race([call, timeout]);
      if (!error && data?.cards?.length) {
        if (maker !== 'both') return { cards: data.cards, ai: true, by: 'ai' };
        // both: AI cards first, then the brain's cards the AI didn't already ask
        const key = c => String(c.front || '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();
        const seen = new Set(data.cards.map(key));
        const extra = brain().filter(c => !seen.has(key(c)) && !data.cards.some(a => String(a.back).toLowerCase() === String(c.back).toLowerCase()));
        return { cards: data.cards.concat(extra), ai: true, by: 'both', extra: extra.length };
      }
      if (error && (netErr(error) || /fetch|network/i.test(error.name || ''))) failed = 'offline';
    } catch (e) { if (netErr(e)) failed = 'offline'; }
    return { cards: brain(), ai: false, by: 'brain', failed };
  },

  // ---------- ADMIN ----------
  async adminUsers() {
    if (DEMO) return Object.values(mem.profiles).map(p => overview(p));
    return check(await (await client()).from('admin_user_overview').select('*').order('last_seen_at', { ascending: false }));
  },
  async adminUserDetail(id) {
    if (DEMO) {
      return {
        sessions: mem.sessions.filter(s => s.user_id === id).sort((a, b) => b.started_at.localeCompare(a.started_at)).slice(0, 50),
        alarms: mem.alarms.filter(a => a.user_id === id).slice(-30).reverse(),
        decks: mem.decks.filter(d => d.owner_id === id),
        lessons: mem.lessons.filter(l => l.user_id === id).length,
        journal: mem.journal.filter(j => j.user_id === id).length,
      };
    }
    const s = await client();
    const [ss, al, dk, ls, jn] = await Promise.all([
      s.from('study_sessions').select('*').eq('user_id', id).order('started_at', { ascending: false }).limit(50),
      s.from('alarm_events').select('*').eq('user_id', id).order('scheduled_for', { ascending: false }).limit(30),
      s.from('decks').select('id,title,subject,let_component,created_at').eq('owner_id', id),
      s.from('lesson_plans').select('id', { count: 'exact', head: true }).eq('user_id', id),
      s.from('journal_entries').select('id', { count: 'exact', head: true }).eq('user_id', id),
    ]);
    return { sessions: check(ss), alarms: check(al), decks: check(dk), lessons: ls.count || 0, journal: jn.count || 0 };
  },
  async adminActivity(limit = 100) {
    if (DEMO) {
      return mem.activity.slice(-limit).reverse().map(a => ({ ...a, profiles: { full_name: mem.profiles[a.user_id]?.full_name } }));
    }
    return check(await (await client()).from('activity_log').select('*, profiles(full_name)').order('created_at', { ascending: false }).limit(limit));
  },
  async adminSetUser(id, patch) {
    if (DEMO) { Object.assign(mem.profiles[id], patch); save(); return; }
    await online(c => c.rpc('admin_update_user', { target: id, patch }));
  },
};

// Demo version of the admin_user_overview view
function overview(p) {
  const wk = Date.now() - 7 * 864e5;
  const ss = mem.sessions.filter(s => s.user_id === p.id);
  const s7 = ss.filter(s => new Date(s.started_at) > wk);
  const quiz = ss.filter(s => s.kind === 'quiz');
  const qt = quiz.reduce((a, s) => a + s.total, 0);
  const mock = ss.filter(s => s.kind === 'mock_let').sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const al = mem.alarms.filter(a => a.user_id === p.id);
  return {
    ...p,
    minutes_7d: Math.round(s7.reduce((a, s) => a + +s.minutes, 0)),
    sessions_7d: s7.length,
    cards_reviewed_total: ss.reduce((a, s) => a + s.cards_reviewed, 0),
    avg_quiz_pct: qt ? Math.round(100 * quiz.reduce((a, s) => a + s.correct, 0) / qt) : null,
    last_mock_let_pct: mock && mock.total ? Math.round(100 * mock.correct / mock.total) : null,
    decks: mem.decks.filter(d => d.owner_id === p.id).length,
    alarms_total: al.length,
    alarms_studied: al.filter(a => a.outcome === 'studied').length,
  };
}

// The free card maker now lives in brain.js (smarter: 15+ question patterns, key-term scoring, de-duplication).
export function simpleCards(text) { return makeCards(text); }
function prefsAI() { try { return JSON.parse(localStorage.getItem('sb_prefs') || '{}').ai; } catch { return undefined; } }
