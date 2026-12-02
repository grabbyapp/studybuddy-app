// ============================================================
// Study Buddy — student app (screens, study logic, alarm)
// ============================================================
import { CONFIG } from './config.js';
import { db, simpleCards } from './data.js';
import { buildQuiz, parseBulkNotes } from './brain.js';
import { ACCEPT, extractFromFiles, kindOf } from './importer.js';
import { alarmsFor, nextAlarm, startAlarmWatch, markHandled, isHandled, notify, fallbackQuestions, isAlarmEnabled, refreshAlarmSchedule } from './alarm.js';
import { getDraft, saveDraft, removeDraft, saveSession, clearSession, unfinished, reminderItems, pushReminders, startNudges } from './drafts.js';
import { mainTour, maybeTip, tourDone, tourRunning, resetTips } from './tutorial.js';
import {
  esc, $, $$, mascot, icon, flame, ring, animateRings, confetti, floatText, toast, modal, busy, saving, saveBar,
  sfx, alarmSound, ambient, SOUNDSCAPES, setAmbientVolume, ymd, daysBetween, fmtTime, shuffle, startMascotLife, react, say, burst, buddy,
  prefs, setPref, applyPrefs, buzz, RINGTONES, playRingtone, stopRingtone, native, nativeHas, openLink, copyText,
  setMascotAccessory,
} from './ui.js';
import { SCHOOLS } from './schools.js';
import { startUpdateWatch, checkNow, getHomeUpdateState, dismissHomeUpdate, triggerUpdateAction } from './updates.js';
import {
  WARDROBE_ITEMS, getWardrobe, availableXp, buyAccessory, equipAccessory,
  getExams, saveExam, deleteExam, nextExamInfo, weakCardsOf, buildHeatmap,
  speakText, stopSpeech, speechSupported,
  getStars, isStarred, toggleStar, starredCardsOf,
  checkTypedAnswer, makeHint, getBlitzBest, setBlitzBest, buildBlitzItem,
  alarmCardPool, exportDeckCsv, printDeckSheet,
  bumpQuest, getDailyQuests, claimQuestReward, claimDailyChest,
  grabbyEnergy, deckStrength, bedtimeCardsOf, renderStatsCardPng, parseChallengeHash,
} from './extras.js';
import {
  levelFromXp, evolutionStage, getProgression, awardCoins, checkLevelUp,
  getWeeklyChallenges, claimWeeklyChallenge, getTasks, getAnnouncements, getAppControls, refreshAdminConfig,
} from './v2-store.js';
import { plannerScreen, rescueScreen, stopRescueTimer, dreamScreen } from './v2-planner.js';
import { notebooksScreen, vaultScreen, revivalScreen } from './v2-learn.js';
import { universeScreen, roomScreen, achievementsScreen, ghostScreen, stopGhostTimer, friendsScreen } from './v2-world.js';

const M = CONFIG.MASCOT_NAME;
const app = $('#app');
const navEl = $('#nav');
let P = null; // current user's profile
// AI is opt-in and can be kill-switched by an admin.
const aiReady = () => CONFIG.AI_CARDS && prefs.ai === true && getAppControls().aiEnabled !== false;


// ============================================================ LAYOUT
function view({ title = '', back = null, showNav = true, body = '', right = '', buddyOn = false, header = '' }) {
  // little Grabby in the top bar that cheers during flashcards and quizzes (never covers the content)
  document.querySelectorAll('body > .buddy-corner').forEach(c => c.remove());
  const corner = buddyOn ? `<div class="buddy-corner" aria-hidden="true">${mascot('happy', 46)}</div>` : '';
  app.innerHTML = `
    ${header || (title ? `<header class="topbar">
      ${back ? `<button class="icon-btn" data-go="${back}" aria-label="Back">${icon('back')}</button>` : '<span class="spacer"></span>'}
      <h1>${esc(title)}</h1>${right || corner || '<span class="spacer"></span>'}</header>` : '')}
    <main class="screen">${body}</main>`;
  navEl.classList.toggle('hidden', !showNav);
  if (showNav) renderNav();
  $$('[data-go]', app).forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  animateRings(app);
  window.scrollTo(0, 0);
}
function renderNav() {
  const r = route()[0];
  const item = (to, ic, label) => `<a href="#${to}" class="${r === to ? 'on' : ''}">${icon(ic, 24)}<span>${label}</span></a>`;
  navEl.innerHTML = `<div class="nav-in">
    ${item('home', 'home', 'Home')}${item('notes', 'notes', 'My Notes')}
    <a href="#scan" class="fab" aria-label="Scan notes">${icon('camera', 28)}</a>
    ${item('progress', 'chart', 'Progress')}${item('profile', 'user', 'Profile')}</div>`;
  if (r === 'settings') navEl.querySelector('a[href="#profile"]')?.classList.add('on');
}
const route = () => (location.hash.slice(1).split('?')[0] || 'home').split('/');
const query = () => new URLSearchParams(location.hash.split('?')[1] || '');
function go(r) { if (location.hash === '#' + r) render(); else location.hash = r; }
function loading(msg = 'Loading…') { app.innerHTML = `<div class="loader">${mascot('think', 90)}<b>${esc(msg)}</b></div>`; }

// ============================================================ ROUTER
const v2Ctx = () => ({ view, go, db, P, M, addXp, recordStudy, loadScanText: t => { scanState.text = t; scanState.textDraft = null; } });
const SCREENS = {
  home, notes, deck, scan, study, quiz, mock, timer, progress, profile, settings, match, share,
  import: importScreen, onboarding, audio: audioStudy, wardrobe: wardrobeScreen, write: writeStudy, blitz: blitzGame,
  bedtime: bedtimeRecap, challenge: challengeScreen,
  planner: () => plannerScreen(v2Ctx()),
  rescue: () => rescueScreen(v2Ctx()),
  dream: () => dreamScreen(v2Ctx()),
  notebooks: () => notebooksScreen(v2Ctx()),
  vault: () => vaultScreen(v2Ctx()),
  revival: () => revivalScreen(v2Ctx()),
  universe: () => universeScreen(v2Ctx()),
  room: () => roomScreen(v2Ctx()),
  achievements: () => achievementsScreen(v2Ctx()),
  ghost: () => ghostScreen(v2Ctx()),
  friends: () => friendsScreen(v2Ctx()),
};
async function render() {
  if (!db.userId()) return authScreen();
  if (!P) P = await db.profile();
  if (P.is_disabled) { await db.signOut(); P = null; toast('This account has been disabled. Please contact your admin.', 'error'); return authScreen(); }
  const [name, ...args] = route();
  const pending = sessionStorage.getItem('sb_import');
  if (pending && name !== 'import') { sessionStorage.removeItem('sb_import'); return go('import/' + pending); }
  const pendingCh = sessionStorage.getItem('sb_challenge');
  if (pendingCh && name !== 'challenge') { sessionStorage.removeItem('sb_challenge'); return go('challenge/' + pendingCh); }
  if (!onboarded() && name !== 'onboarding') return go('onboarding');
  if (['tep', 'lesson', 'journal', 'rehearse'].includes(name)) return go('mock'); // old LET pages were replaced by Mock Exam
  try { await (SCREENS[name] || home)(...args); }
  catch (e) {
    console.error(e);
    const off = navigator.onLine === false || /offline/i.test(e.message || '');
    if (document.querySelector('#app > .loader') || !document.querySelector('#app main')) {
      view({
        title: off ? "You're offline" : 'Oops', back: 'home',
        body: `<div class="card center">${mascot(off ? 'sleepy' : 'think', 100)}<h2>${off ? 'This part needs the internet' : 'Something went wrong'}</h2>
          <p class="muted">${esc(e.message || 'Please try again.')}</p>
          <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" id="retry">Try again</button></div>
          <p class="muted small" style="margin-bottom:0">Still stuck? <a href="#" data-report="bug">Report it</a></p></div>`,
      });
      const r = document.getElementById('retry'); if (r) r.onclick = () => render();
    } else toast(e.message || 'Something went wrong', 'error');
  }
  // Grabby's first-visit tip for this screen
  const sub = ['text', 'review', 'file'].includes(args[0]) ? '/' + args[0] : '';
  maybeTip(name + (sub === '/file' ? '' : sub), db.userId());
}
// unsaved changes: ask before leaving a screen that has them
let guard = null, curHash = location.hash, skipHash = false;
function onHash() {
  if (skipHash) { skipHash = false; return; }
  if (guard?.dirty()) {
    const to = location.hash, g = guard;
    skipHash = true; location.hash = curHash;          // stay for now
    setTimeout(() => {
      const m = modal(`<div class="center">${mascot('think', 80)}<h2>Save your changes?</h2><p class="muted">You changed some things on this screen.</p></div>
        <button class="btn block" id="gs">${icon('check', 18)} Save changes</button>
        <div class="grid2" style="margin-top:10px"><button class="btn white" id="gd">Don't save</button><button class="btn ghost" data-close>Keep editing</button></div>`);
      const leave = () => { guard = null; g.remove?.(); m.close(); location.hash = to; };
      $('#gs', m.el).onclick = () => saving($('#gs', m.el), () => g.save(), { doneLabel: '' }).then(leave).catch(() => { });
      $('#gd', m.el).onclick = leave;
    }, 30);
    return;
  }
  guard = null; curHash = location.hash; stopAudioStudy(); stopBlitz(); stopLiveCam(); stopRescueTimer(); stopGhostTimer(); render();
}
window.addEventListener('hashchange', onHash);
const onboarded = () => { try { return localStorage.getItem('sb_onboarded_' + db.userId()) === '1'; } catch { return true; } };

const YEAR_LEVELS = ['', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11 (SHS)', 'Grade 12 (SHS)',
  '1st Year College', '2nd Year College', '3rd Year College', '4th Year College', '5th Year / Graduate', 'Board Exam Reviewee', 'Other'];
const COURSE_LIST = ['BSIT', 'BSCS', 'BSN (Nursing)', 'BSED', 'BEED', 'BSA (Accountancy)', 'BSBA', 'BSCE (Civil Eng)',
  'BS Criminology', 'BS Psychology', 'BSHM', 'BSTM', 'STEM (SHS)', 'ABM (SHS)', 'HUMSS (SHS)', 'GAS (SHS)', 'TVL (SHS)', 'Junior High'];
const courseDatalist = () => `<datalist id="sb-courses">${COURSE_LIST.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;

// ============================================================ AUTH (sign up with privacy consent)
function authScreen(mode = 'login') {
  navEl.classList.add('hidden');
  const signup = mode === 'signup';
  app.innerHTML = `<main class="screen">
    <div class="auth-hero"><div id="authMascot">${mascot('wink', 130, 'big-hello')}</div>
      <div class="logo-txt">Study<br>Buddy</div>
      <div class="tagline">Study smarter. Remember better.</div></div>
    ${db.demo ? `<div class="card sky center" style="font-size:14px">🧪 <b>Demo mode</b> — data is saved on this device only. The first account you create becomes the admin.</div>` : ''}
    <div class="card pop">
      <div class="seg" style="margin-bottom:6px"><button type="button" class="${!signup ? 'on' : ''}" data-m="login">Log in</button><button type="button" class="${signup ? 'on' : ''}" data-m="signup">Sign up</button></div>
      <form id="f" autocomplete="on">
        ${signup ? `<div class="grid2"><div><label for="fn1">First name</label><input type="text" id="fn1" name="first_name" required autocomplete="given-name" placeholder="First name"></div><div><label for="ln1">Last name</label><input type="text" id="ln1" name="last_name" required autocomplete="family-name" placeholder="Last name"></div></div>
        <label for="mi1">Middle initial <small class="muted">(optional)</small></label><input type="text" id="mi1" name="middle_initial" maxlength="4" placeholder="M.I." style="max-width:120px">
        <label for="sch">School</label>${schoolField('sch', '')}
        <div class="grid2">
          <div><label for="mj">Course / Strand</label><input type="text" id="mj" name="major" list="sb-courses" placeholder="e.g. BSIT, STEM" required></div>
          <div><label for="yl">Year level</label><select id="yl" name="year_level" required>${YEAR_LEVELS.map(y => `<option value="${esc(y)}">${esc(y || 'Select level')}</option>`).join('')}</select></div>
        </div>${courseDatalist()}` : ''}
        <label for="em">Email</label><input type="email" id="em" name="email" required autocomplete="email" placeholder="Enter your email">
        <label for="pw">Password</label>
        <div class="pw-wrap"><input type="password" id="pw" name="password" required minlength="6" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="${signup ? 'At least 6 characters' : 'Enter your password'}">
          <button type="button" class="pw-eye" id="eye" aria-label="Show password" title="Show password">${icon('eye', 20)}</button></div>
        ${signup ? `<label for="pw2">Confirm password</label>
        <div class="pw-wrap"><input type="password" id="pw2" required minlength="6" autocomplete="new-password" placeholder="Type your password again">
          <button type="button" class="pw-eye" id="eye2" aria-label="Show password" title="Show password">${icon('eye', 20)}</button></div>` : `
        <div style="text-align:right"><button type="button" class="link-btn" id="forgot">Forgot password?</button></div>`}
        ${signup ? `
        <label>Privacy notice</label>
        <div class="privacy">
          <b>What we collect:</b> your name, email, school, and how you use ${esc(CONFIG.APP_NAME)} (study time, cards reviewed, quiz scores, alarm responses, and what you create).<br>
          <b>Why:</b> to run your study plan, streaks and alarms, and so the app admin can see who uses the app and keep it working well.<br>
          <b>Who sees it:</b> you and the app admin. We never sell it.<br>
          <b>Your rights:</b> under the Data Privacy Act of 2012 (RA 10173) you can ask to see, correct, or delete your data. Contact: ${esc(CONFIG.PRIVACY_CONTACT)}.
        </div>
        <label class="check"><input type="checkbox" name="consent" required> I have read the privacy notice and agree.</label>` : ''}
        <button class="btn block" style="margin-top:14px">${signup ? 'Create my account' : 'Log in'} ${icon('play', 16)}</button>
      </form>
    </div>
    <p class="credit">Made with <span class="heart">💙</span> by <b>${esc(CONFIG.CREATOR)}</b><br>${esc(CONFIG.CREATOR_ROLE)}</p>
    </main>`;
  $$('[data-m]').forEach(b => b.onclick = () => authScreen(b.dataset.m));
  if (signup) bindSchool('sch');

  // Grabby covers his eyes while you type your password, and peeks when you show it
  const setMood = m => { const box = $('#authMascot'); if (box && !box.querySelector(`.mood-${m}`)) box.innerHTML = mascot(m, 130); };
  let shown = false;
  const pwFields = $$('#pw, #pw2');
  pwFields.forEach(p => {
    p.addEventListener('focus', () => setMood(shown ? 'peek' : 'shy'));
    p.addEventListener('blur', () => setTimeout(() => { if (!pwFields.includes(document.activeElement)) setMood('wink'); }, 60));
  });
  $$('#f input[type=text], #f input[type=email]').forEach(i => {
    i.addEventListener('focus', () => setMood('happy'));
    i.addEventListener('input', () => { const m = $('#authMascot .mascot'); if (m && Math.random() < 0.25) react(m, 'r-nod'); });
  });
  $$('.pw-eye').forEach(btn => btn.onclick = () => {
    shown = !shown;
    pwFields.forEach(p => p.type = shown ? 'text' : 'password');
    $$('.pw-eye').forEach(b => { b.innerHTML = icon(shown ? 'eyeOff' : 'eye', 20); b.setAttribute('aria-label', shown ? 'Hide password' : 'Show password'); b.title = b.getAttribute('aria-label'); });
    setMood(shown ? 'peek' : 'shy');
    btn.previousElementSibling.focus();
  });

  const forgot = $('#forgot');
  if (forgot) forgot.onclick = () => forgotPassword($('#em').value);

  $('#f').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (signup) {
      if (f.password !== $('#pw2').value) { setMood('think'); return toast("The passwords don't match.", 'error'); }
      if (!f.school?.trim()) { setMood('think'); return toast('Please choose your school.', 'error'); }
      if (!f.year_level?.trim()) { setMood('think'); return toast('Please select your grade or year level.', 'error'); }
    }
    const btn = e.target.querySelector('button.btn'); btn.disabled = true;
    const label = btn.innerHTML; btn.innerHTML = `<span class="spin" aria-hidden="true"></span> ${signup ? 'Creating your account…' : 'Logging in…'}`;
    try {
      if (signup) {
        const mi = (f.middle_initial || '').trim();
        const full_name = joinName(f.first_name, mi, f.last_name);
        await db.signUp({ email: f.email, password: f.password, full_name, first_name: f.first_name.trim(), last_name: f.last_name.trim(), middle_initial: mi, school: f.school.trim(), year_level: f.year_level.trim(), major: (f.major || '').trim() });
      }
      else await db.signIn(f.email, f.password);
      setMood('love');
      P = null; await afterLogin();
    } catch (err) {
      setMood(/confirm/i.test(err.message) ? 'think' : 'sad'); toast(err.message, /confirm/i.test(err.message) ? 'info' : 'error'); btn.disabled = false; btn.innerHTML = label;
      if (/confirm your account/i.test(err.message)) setTimeout(() => authScreen('login'), 1800);
    }
  };
}

// ---------- Forgot password ----------
function forgotPassword(prefill = '') {
  if (db.demo) return toast('Password reset works once the app is connected to the database.', 'error');
  const m = modal(`<div class="center">${mascot('happy', 80)}<h2>Forgot your password?</h2><p class="muted">Enter your email and we'll send you a link to make a new one.</p></div>
    <label for="fe">Email</label><input type="email" id="fe" placeholder="Enter your email" value="${esc(prefill)}">
    <button class="btn block" id="send" style="margin-top:14px">Send reset link</button>`);
  $('#send', m.el).onclick = async () => {
    const email = $('#fe', m.el).value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter a valid email.', 'error');
    try { await saving($('#send', m.el), () => db.resetPassword(email), { label: 'Sending…', doneLabel: 'Sent ✓' }); m.close(); toast('Check your email for the reset link 📧'); }
    catch (e) { toast(e.message, 'error'); }
  };
}
function newPasswordForm() {
  const m = modal(`<div class="center">${mascot('happy', 80)}<h2>Make a new password</h2></div>
    <label for="np">New password</label><div class="pw-wrap"><input type="password" id="np" minlength="6" placeholder="At least 6 characters">
    <button type="button" class="pw-eye" id="npe" aria-label="Show password">${icon('eye', 20)}</button></div>
    <button class="btn block" id="save" style="margin-top:14px">Save new password</button>`);
  $('#npe', m.el).onclick = () => { const i = $('#np', m.el); i.type = i.type === 'password' ? 'text' : 'password'; $('#npe', m.el).innerHTML = icon(i.type === 'password' ? 'eye' : 'eyeOff', 20); };
  $('#save', m.el).onclick = async () => {
    const pw = $('#np', m.el).value;
    if (pw.length < 6) return toast('Use at least 6 characters.', 'error');
    try { await saving($('#save', m.el), () => db.setPassword(pw)); m.close(); confetti(); toast('Password changed! 🎉'); } catch (e) { toast(e.message, 'error'); }
  };
}

// ---------- School picker (search + groups + "Other") ----------
function schoolField(id, value) {
  return `<div class="school-pick" id="${id}-box"><span class="icon-in">${icon('search', 18)}</span>
    <input type="text" id="${id}" name="school" autocomplete="off" placeholder="Search your school" value="${esc(value || '')}" role="combobox" aria-expanded="false" aria-controls="${id}-list">
    <div class="school-list hidden" id="${id}-list" role="listbox"></div></div>
    <div class="hint">Not on the list? Choose “Other” and type your school.</div>`;
}
function bindSchool(id) {
  const input = $('#' + id), list = $('#' + id + '-list');
  let kb = -1;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    let html = '';
    for (const [grp, names] of Object.entries(SCHOOLS)) {
      const hits = names.filter(n => !q || n.toLowerCase().includes(q));
      if (hits.length) html += `<div class="grp">${esc(grp)}</div>` + hits.map(n => `<button type="button" role="option" data-v="${esc(n)}">${esc(n)}</button>`).join('');
    }
    if (!html) html = `<div class="none">No match found.</div>`;
    html += `<button type="button" class="other" data-other="1">➕ Other: ${q ? `use “${esc(input.value.trim())}”` : 'type my school'}</button>`;
    list.innerHTML = html; kb = -1;
    $$('button', list).forEach(b => b.onmousedown = e => {
      e.preventDefault();
      if (b.dataset.other) { close(); input.focus(); if (!q) { input.placeholder = 'Type the name of your school'; } return; }
      input.value = b.dataset.v; close(); react($('#authMascot .mascot'), 'r-happy');
    });
  };
  const open = () => { draw(); list.classList.remove('hidden'); input.setAttribute('aria-expanded', 'true'); };
  const close = () => { list.classList.add('hidden'); input.setAttribute('aria-expanded', 'false'); };
  input.addEventListener('focus', open);
  input.addEventListener('input', open);
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', e => {
    const opts = $$('button', list);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); kb = Math.max(0, Math.min(opts.length - 1, kb + (e.key === 'ArrowDown' ? 1 : -1)));
      opts.forEach((o, i) => o.classList.toggle('kb', i === kb)); opts[kb]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && kb >= 0 && !list.classList.contains('hidden')) {
      e.preventDefault(); opts[kb].dispatchEvent(new MouseEvent('mousedown'));
    } else if (e.key === 'Escape') close();
  });
}

// ---------- offline banner + sync messages ----------
function offlineUI(detail = {}) {
  const off = navigator.onLine === false, n = db.pending();
  let el = document.getElementById('netbar');
  if (!off && !n) { el?.remove(); document.body.classList.remove('has-netbar'); }
  else {
    if (!el) { el = document.createElement('div'); el.id = 'netbar'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.className = off ? 'off' : 'syncing';
    el.innerHTML = off
      ? `📴 <b>Offline</b><span>Everything still works.${db.demo ? '' : ` ${n ? `${n} change${n === 1 ? '' : 's'} saved on this phone` : 'Changes save on this phone'} and sync later.`}</span>`
      : `🔄 <b>Syncing</b><span>${n} change${n === 1 ? '' : 's'} waiting to upload · tap to retry</span>`;
    el.onclick = off ? null : () => db.sync?.();
    document.body.classList.add('has-netbar');
  }
  if (detail.sent) toast(`Back online! ${detail.sent} change${detail.sent === 1 ? '' : 's'} synced ✓`);
  if (detail.dropped) toast(`${detail.dropped} change${detail.dropped === 1 ? '' : 's'} couldn't be saved on the server.`, 'error');
}
addEventListener('sb-sync', e => offlineUI(e.detail || {}));
addEventListener('online', () => { offlineUI(); setTimeout(() => db.sync?.(), 800); });
addEventListener('offline', () => offlineUI());

async function afterLogin() {
  P = await db.profile();
  setMascotAccessory(getWardrobe(db.userId()).equipped);
  db.touch();
  await refreshAdminConfig(); // announcements & controls now come from Supabase
  offlineUI();
  // website: keep the PDF / PowerPoint readers ready for offline use (the phone app already has them inside)
  if (!native() && navigator.onLine !== false) setTimeout(() => ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js']
    .forEach(u => fetch(u, { mode: 'cors' }).catch(() => { })), 8000);
  startAlarmWatch(() => P, db.userId(), fireAlarm);
  await syncNativeAlarms();
  logMissedAlarms();
  startNudges(reminderList, it => { const m = $('.hello .mascot, .stage-mascot'); if (m) { react(m, 'r-jump'); say(m, it.title, 4000); } else toast(it.title); });
  render();
}

// ============================================================ ONBOARDING
async function onboarding(step = '1') {
  const s = +step;
  const steps = `<div class="steps">${[1, 2, 3].map(i => `<i class="${i <= s ? 'on' : ''}"></i>`).join('')}</div>`;
  const next = n => go('onboarding/' + n);
  if (s === 1) {
    view({ showNav: false, body: `${steps}<div class="center">${mascot('happy', 110, 'big-hello')}<h2>Hi ${esc(first())}! I'm ${esc(M)}.</h2><p class="muted">I'm your study buddy. Let's set things up in 3 quick steps.</p></div>
      <div class="card list flat">
        <div class="lrow"><span class="lic">📸</span><span class="grow"><b>Scan or import notes</b><small>Photos, PDF, PowerPoint, Word, Excel</small></span></div>
        <div class="lrow"><span class="lic">🃏</span><span class="grow"><b>Get flashcards and quizzes</b><small>Made for you in your language</small></span></div>
        <div class="lrow"><span class="lic">⏰</span><span class="grow"><b>Surprise study alarm</b><small>Answer a question to stop it</small></span></div>
      </div>
      <button class="btn block" id="nx">Let's go!</button>` });
    $('#nx').onclick = async () => {
      next(2);
    };
  } else if (s === 2) {
    view({ showNav: false, body: `${steps}<div class="center">${mascot('alarm', 100)}<h2>Surprise Study Alarm</h2>
      <p class="muted">Pick a time window. ${esc(M)} will ring at a <b>random</b> time inside it, and you can't stop it until you answer correctly!</p></div>
      <div class="card">${alarmFields()}</div>
      <button class="btn white block" id="perm" style="margin-bottom:12px">${icon('bell', 18)} Allow notifications</button>
      <button class="btn block" id="nx">Next</button>` });
    bindAlarmFields();
    $('#perm').onclick = askNotify;
    $('#nx').onclick = () => saving($('#nx'), saveAlarmFields, { doneLabel: '' }).then(() => next(3)).catch(e => { if (e.message !== 'bad window') toast(e.message, 'error'); });
  } else {
    view({ showNav: false, body: `${steps}<div class="center">${mascot('cheer', 110)}<h2>Daily goal</h2><p class="muted">How many cards a day?</p></div>
      <div class="pick stagger">${[[10, '🐢 Chill'], [20, '🚶 Steady'], [40, '🏃 Serious'], [60, '🚀 Exam mode']].map(([n, l]) =>
        `<button data-g="${n}" class="${P.daily_goal === n ? 'on' : ''}"><span>${l.split(' ')[0]}</span><div><b>${l.split(' ')[1]}</b><br><small class="muted">${n} cards a day</small></div></button>`).join('')}</div>` });
    $$('[data-g]').forEach(b => b.onclick = async () => {
      if ($('.pick').dataset.busy) return; $('.pick').dataset.busy = '1'; b.classList.add('on');
      const bz = busy('Getting things ready…');
      try { await db.updateProfile({ daily_goal: +b.dataset.g }); } catch (e) { await bz.done(false); delete $('.pick').dataset.busy; return toast(e.message, 'error'); }
      await bz.done(); P.daily_goal = +b.dataset.g;
      try { localStorage.setItem('sb_onboarded_' + db.userId(), '1'); } catch { }
      db.logEvent('onboarded', { role: P.role });
      confetti(); sfx.done(); go('home');
    });
  }
}
const first = () => (P?.full_name || 'there').split(' ')[0];

// Split name fields for old profiles that only stored a full name.
function nameParts(p = P) {
  let first_name = p?.first_name || '';
  let last_name = p?.last_name || '';
  let middle_initial = p?.middle_initial || '';
  if (!first_name && !last_name && p?.full_name) {
    const bits = String(p.full_name).trim().split(/\s+/);
    first_name = bits.shift() || '';
    if (bits.length) last_name = bits.pop();
    middle_initial = bits.join(' ').replace(/\./g, '').trim();
  }
  return { first_name, last_name, middle_initial };
}
function joinName(first_name, middle_initial, last_name) {
  const mi = String(middle_initial || '').trim().replace(/\.+$/, '');
  return [String(first_name || '').trim(), mi ? mi + '.' : '', String(last_name || '').trim()]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}
async function askNotify() {
  if (!('Notification' in window)) return toast('This browser does not support notifications.');
  const r = await Notification.requestPermission();
  toast(r === 'granted' ? 'Notifications on!' : 'Notifications are off. Alarms still ring while the app is open.');
}

// ---------- alarm settings fields (used in onboarding + profile) ----------
function alarmFields() {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `
    <div class="grid2"><div><label>From</label><input type="time" id="aws" value="${esc(String(P.study_window_start).slice(0, 5))}"></div>
    <div><label>To</label><input type="time" id="awe" value="${esc(String(P.study_window_end).slice(0, 5))}"></div></div>
    <label>Days</label><div class="row" style="flex-wrap:wrap;gap:6px" id="adays">${days.map((d, i) => `<button type="button" class="chip ${P.study_days.includes(i) ? 'on' : ''}" data-d="${i}">${d}</button>`).join('')}</div>
    <label>Alarms per day</label><div class="seg" id="aper">${[1, 2, 3].map(n => `<button type="button" data-v="${n}" class="${P.alarms_per_day === n ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label>Intensity</label><div class="seg" id="aint">${[['gentle', '😌 Gentle'], ['normal', '⏰ Normal'], ['hardcore', '🔥 Hardcore']].map(([v, l]) => `<button type="button" data-v="${v}" class="${P.alarm_intensity === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <small class="muted" id="aintd"></small>
    <label>Blocked times (classes, work, sleep)</label>
    <div id="blk"></div>
    <div class="blk-add"><input type="time" id="bs" value="19:00" aria-label="Blocked from"><input type="time" id="be" value="20:00" aria-label="Blocked until"><button type="button" class="btn small" id="badd" aria-label="Add blocked time">${icon('plus', 16)}</button></div>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="apeek" ${P.alarm_peek ? 'checked' : ''}> Show me the alarm time in advance (no surprise)</label>`;
}
let blockedDraft = [];
function bindAlarmFields() {
  blockedDraft = [...(P.blocked_times || [])];
  const desc = { gentle: 'Rings softly. Answer 1 card correctly to stop it.', normal: 'Rings loud. Answer 3 cards correctly to stop it.', hardcore: 'Rings LOUD until you answer 5 cards correctly. 😈' };
  const seg = id => $$(`#${id} button`).forEach(b => b.onclick = () => { $$(`#${id} button`).forEach(x => x.classList.remove('on')); b.classList.add('on'); if (id === 'aint') $('#aintd').textContent = desc[b.dataset.v]; });
  seg('aper'); seg('aint');
  $('#aintd').textContent = desc[P.alarm_intensity];
  $$('#adays .chip').forEach(c => c.onclick = () => c.classList.toggle('on'));
  const drawBlk = () => {
    $('#blk').innerHTML = blockedDraft.map((b, i) => `<div class="row between setting" style="padding:8px 12px"><span>🚫 ${esc(b.start)}–${esc(b.end)}</span><button type="button" class="icon-btn" data-x="${i}" style="width:34px;height:34px">${icon('trash', 16)}</button></div>`).join('');
    $$('#blk [data-x]').forEach(x => x.onclick = () => { blockedDraft.splice(+x.dataset.x, 1); drawBlk(); });
    $('#blk').dispatchEvent(new Event('change', { bubbles: true }));
  };
  drawBlk();
  $('#badd').onclick = () => { const s = $('#bs').value, e = $('#be').value; if (s && e && e > s) { blockedDraft.push({ start: s, end: e, days: [] }); drawBlk(); } else toast('End time must be after start time.', 'error'); };
}
async function saveAlarmFields() {
  const patch = {
    study_window_start: $('#aws').value || '18:00', study_window_end: $('#awe').value || '21:00',
    study_days: $$('#adays .chip.on').map(c => +c.dataset.d),
    alarms_per_day: +($('#aper .on')?.dataset.v || 1), alarm_intensity: $('#aint .on')?.dataset.v || 'normal',
    blocked_times: blockedDraft, alarm_peek: $('#apeek').checked,
  };
  if (patch.study_window_end <= patch.study_window_start) { toast('The window must end after it starts.', 'error'); throw new Error('bad window'); }
  await db.updateProfile(patch); Object.assign(P, patch);
  db.logEvent('alarm_settings_changed', { window: patch.study_window_start + '-' + patch.study_window_end, per_day: patch.alarms_per_day, intensity: patch.alarm_intensity });
}

// ============================================================ HOME
async function home() {
  const [sessions, cards, decks] = await Promise.all([db.sessions(1), db.cards(), db.decks()]);
  const today = ymd();
  const ts = sessions.filter(s => ymd(new Date(s.started_at)) === today);
  const doneCards = ts.reduce((a, s) => a + (s.cards_reviewed || 0) + (s.kind === 'quiz' ? s.total : 0), 0);
  const mins = Math.round(ts.reduce((a, s) => a + +s.minutes, 0));
  const due = cards.filter(c => new Date(c.due_at) <= new Date()).length;
  const weakList = weakCardsOf(cards);
  const starredList = starredCardsOf(db.userId(), cards);
  const alarmOn = isAlarmEnabled();
  const examInfo = nextExamInfo(db.userId(), cards, today);
  const ex = examInfo.next;
  const pct = Math.min(1, doneCards / (P.daily_goal || 20));
  const xp = db.demo ? (P.xp || 0) : db.localXp();
  const lv = levelFromXp(xp);
  const prog = getProgression(db.userId());
  const openTasks = getTasks(db.userId()).filter(t => t.status !== 'completed').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const activeAnns = getAnnouncements().filter(a => a.active);
  const appCtrl = getAppControls();
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const na = nextAlarm(P, db.userId());
  const todo = unfinished(db.userId());
  const mood = pct >= 1 ? 'cheer' : (P.last_study_date && daysBetween(P.last_study_date, today) > 1 ? 'sleepy' : todo.length ? 'point' : 'happy');
  const sinceStudy = P.last_study_date ? daysBetween(P.last_study_date, today) : 0;
  const energy = grabbyEnergy(doneCards, P.daily_goal || 20, mins, sinceStudy);
  const quests = getDailyQuests(db.userId(), today, ts);
  const line = pct >= 1 ? "Goal done! You're amazing! 🎉" : mood === 'sleepy' ? "Welcome back! Ready for one small win today? 💙" : todo.length ? `You have ${todo.length} unfinished thing${todo.length > 1 ? 's' : ''}. Let's finish ${todo.length > 1 ? 'them' : 'it'}!` : mins >= 15 ? `You've already studied ${mins} min today. Keep going!` : due ? `${due} card${due > 1 ? 's are' : ' is'} waiting for you.` : cards.length ? `${greet}! Let's make today count.` : 'Scan or import your notes to begin!';
  const hm = m => m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  const win = `${fmtTime(new Date('2000-01-01T' + String(P.study_window_start).slice(0, 5)))}–${fmtTime(new Date('2000-01-01T' + String(P.study_window_end).slice(0, 5)))}`;
  const alarmTxt = !alarmOn ? 'Turned off in Settings' : !na ? 'No alarms set' : P.alarm_peek ? `${na.toDateString() === new Date().toDateString() ? 'Today' : na.toLocaleDateString([], { weekday: 'long' })} at ${fmtTime(na)}` : `Random time, ${win} 🎲`;
  const tiles = [['scan', 'camera', 'Scan', 't-blue'], ['scan/file', 'file', 'Import', 't-mint'], ['quiz', 'quiz', 'Quiz', 't-peach'], ['match', 'grid', 'Match', 't-lilac'],
    ['timer', 'timer', 'Timer', 't-sun'], ['notes', 'notes', 'Notes', 't-sky'], ['progress', 'chart', 'Progress', 't-pink'], ['settings', 'gear', 'Settings', 't-gray']];
  const extraTiles = [['write', 'edit', 'Write', 't-blue'], ['blitz', 'bolt', 'Blitz', 't-peach'], ['audio', 'headphones', 'Audio', 't-mint'], ['wardrobe', 'sparkle', 'Wardrobe', 't-lilac']];
  const v2Tiles = [['planner', 'calendar', 'Planner', 't-sky'], ['vault', 'search', 'Vault', 't-mint'], ['universe', 'star', 'Universe', 't-sun'], ['room', 'home', 'Room', 't-pink']];
  const annBanner = (appCtrl.maintenance && appCtrl.notice ? `<section class="card sky" style="padding:12px 14px"><b>📢 Notice</b><div class="small" style="margin-top:2px">${esc(appCtrl.notice)}</div></section>` : '') +
    (activeAnns.length ? `<section class="card sky" style="padding:12px 14px"><b>📣 ${esc(activeAnns[0].title)}</b>${activeAnns[0].body ? `<div class="muted small" style="margin-top:2px">${esc(activeAnns[0].body)}</div>` : ''}</section>` : '');
  const tasksCard = openTasks.length ? `<section class="card" style="padding:14px 16px">
        <div class="row between" style="margin-bottom:6px"><b>📋 Upcoming tasks</b><button class="btn small ghost" data-go="planner">See all (${openTasks.length})</button></div>
        ${openTasks.slice(0, 3).map(t => `<div class="row between" style="padding:5px 0;border-bottom:1.5px dashed #dbe7fb;font-size:14px"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${t.priority === 'high' ? '🔴 ' : t.priority === 'med' ? '🟡 ' : '🟢 '}${esc(t.title)}</span><small class="muted">${esc(t.due || 'Soon')}</small></div>`).join('')}
      </section>` : '';
  const examCard = ex ? `<section class="card exam-card">
        <div class="row">
          <div class="ex-days"><b>${ex.daysLeft <= 0 ? (ex.daysLeft === 0 ? '🎯' : '✓') : ex.daysLeft}</b><small>${ex.daysLeft === 0 ? 'Today!' : ex.daysLeft < 0 ? 'Done' : ex.daysLeft === 1 ? 'day left' : 'days left'}</small></div>
          <div class="grow">
            <b>${esc(ex.title)}</b>
            <div class="ex-meta">${ex.daysLeft < 0 ? 'Exam date passed — add your next one!' : ex.totalCards === 0 ? 'Add cards to calculate daily pace' : ex.dailyPace === 0 ? 'All target cards mastered! 🎉' : `Review ~<b>${ex.dailyPace}</b> cards/day · ${ex.mastered}/${ex.totalCards} mastered`}</div>
            <div class="row" style="margin-top:8px;gap:8px">
              <button class="btn small" data-go="study${ex.deckIds?.length === 1 ? '/' + ex.deckIds[0] : ''}">Study</button>
              <button class="btn small ghost" id="manageExams">Manage</button>
            </div>
          </div>
        </div>
      </section>` : '';
  const questsHtml = qInfo => `<div class="row between" style="margin-bottom:6px"><b>🎁 Daily Quests</b><span class="pill">${qInfo.list.filter(x => x.done).length}/3 done</span></div>
    ${qInfo.list.map(q => `<div class="quest-row ${q.done ? 'done' : ''}">
      <span class="q-em">${q.emoji}</span>
      <div class="grow"><b style="font-size:14.5px">${esc(q.title)}</b><small class="muted" style="margin-left:6px">${q.cur}/${q.target}</small>
        <div class="q-bar"><div class="q-fill" style="width:${Math.round(100 * q.cur / q.target)}%"></div></div></div>
      ${q.claimed ? '<span class="pill">✓ Done</span>' : q.done ? `<button class="btn small" data-qclaim="${q.id}">+${q.xp} XP</button>` : `<span class="muted small">+${q.xp} XP</span>`}
    </div>`).join('')}
    <div class="chest-row"><span class="small"><b>🎁 Daily Chest</b> · Finish all 3 for +${qInfo.chestXp} XP</span>
      ${qInfo.chestClaimed ? '<span class="pill">Opened ✓</span>' : `<button class="btn small" id="claimChest" ${qInfo.allDone ? '' : 'disabled'}>${qInfo.allDone ? 'Open 🎁' : 'Locked 🔒'}</button>`}</div>`;
  view({
    header: `<header class="home-top">
      <div><small class="muted">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</small><h1>Hi, ${esc(first())} <span class="wave-hand">👋</span></h1></div>
      <button class="icon-btn" data-go="settings" data-tour="settings" aria-label="Settings">${icon('gear')}</button>
    </header>`,
    body: `
    <div id="homeUpdateSlot"></div>
    ${annBanner}
    <section class="stage">
      <div class="stage-buddy">${mascot(mood, 108, 'stage-mascot')}</div>
      <div class="stage-talk"><div class="bubble">${esc(line)}</div>
        <div class="stage-chips"><button class="chip-fat" data-go="progress">${flame(22)}<b>${P.streak || 0}</b><span>streak</span></button><button class="chip-fat" data-go="wardrobe">${icon('star', 18, 'gold')}<b id="homeXp">${xp}</b><span>XP</span></button><button class="chip-fat" data-go="universe"><b>Lv.${lv.level}</b></button><button class="chip-fat" data-go="room"><b>🪙${prog.coins}</b></button></div>
        <div class="energy-box">
          <div class="energy-top"><span>💙 ${esc(M)}'s Energy · ${esc(energy.status)}</span><span>${energy.pct}%</span></div>
          <div class="energy-bar"><div class="energy-fill" style="width:${energy.pct}%"></div></div>
        </div>
      </div>
    </section>
    <div class="stagger">
      ${todo.length ? `<section data-tour="continue"><h3 class="sec">Continue where you left off</h3>
        <div class="hscroll">${todo.map(u => `<button class="todo-card" data-todo="${esc(u.id)}"><span class="todo-ic">${u.icon}</span><b>${esc(u.title)}</b><small>${esc(u.sub)}</small><span class="todo-cta">${esc(u.cta)} ›</span></button>`).join('')}</div></section>` : ''}
      <section class="card hero goal-card" data-tour="goal">
        <div class="row">${ring(pct, 96, Math.round(pct * 100) + '%', 'goal')}
          <div class="grow"><b class="hero-t">Today's goal</b><div class="muted">${doneCards} of ${P.daily_goal} cards · ${hm(mins)} studied</div>
          <button class="btn small block wiggle" data-go="study" style="margin-top:10px">${due ? `Review ${due} due` : 'Start studying'} ${icon('play', 14)}</button></div></div>
      </section>
      <section class="card" id="questsCard">${questsHtml(quests)}</section>
      ${tasksCard}
      ${examCard}
      <h3 class="sec">Quick start</h3>
      <div class="quick tiles" data-tour="quick">${tiles.map(([to, ic, label, c]) => `<button class="${c}" data-go="${to}"><span class="tile-ic">${icon(ic, 24)}</span><span>${label}</span></button>`).join('')}</div>
      <h3 class="sec">More ways to study</h3>
      <div class="quick tiles">${extraTiles.map(([to, ic, label, c]) => `<button class="${c}" data-go="${to}"><span class="tile-ic">${icon(ic, 24)}</span><span>${label}</span></button>`).join('')}</div>
      <h3 class="sec">Study world & planner</h3>
      <div class="quick tiles">${v2Tiles.map(([to, ic, label, c]) => `<button class="${c}" data-go="${to}"><span class="tile-ic">${icon(ic, 24)}</span><span>${label}</span></button>`).join('')}</div>
      <h3 class="sec">Today</h3>
      <div class="card list">
        <button class="lrow" id="alarmCard" data-tour="alarm"><span class="lic ring-ic">${icon('bell', 20)}</span><span class="grow"><b>Surprise alarm</b><small>${esc(alarmTxt)}</small></span><span class="pill">${alarmOn ? 'Test' : 'Off'}</span></button>
        ${weakList.length ? `<button class="lrow" data-go="study/weak"><span class="lic">${icon('bolt', 20)}</span><span class="grow"><b>Drill weak spots</b><small>${weakList.length} tricky card${weakList.length === 1 ? '' : 's'} need practice</small></span><span class="pill">🔥 ${weakList.length}</span></button>` : ''}
        ${starredList.length ? `<button class="lrow" data-go="study/starred"><span class="lic">${icon('star', 20)}</span><span class="grow"><b>Starred cards</b><small>${starredList.length} bookmarked card${starredList.length === 1 ? '' : 's'}</small></span><span class="pill">⭐ ${starredList.length}</span></button>` : ''}
        <button class="lrow" data-go="rescue"><span class="lic">🛟</span><span class="grow"><b>Study Rescue</b><small>Break an overwhelming task into tiny timed steps</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="revival"><span class="lic">🧠</span><span class="grow"><b>Memory Revival</b><small>See overdue, due & mastered cards at a glance</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="ghost"><span class="lic">👻</span><span class="grow"><b>Ghost Mode</b><small>Zero-distraction deep focus timer</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="dream"><span class="lic">🌙</span><span class="grow"><b>Dream Mode</b><small>Calm nightly recap & reflection journal</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="bedtime"><span class="lic">${icon('moon', 20)}</span><span class="grow"><b>Bedtime 2-min recap</b><small>Quick card flip review before sleep</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="audio"><span class="lic">${icon('headphones', 20)}</span><span class="grow"><b>Commute audio mode</b><small>Listen to flashcards hands-free</small></span>${icon('chevron', 18, 'muted')}</button>
        ${appCtrl.socialEnabled !== false ? `<button class="lrow" data-go="friends"><span class="lic">🤝</span><span class="grow"><b>Study Friends</b><small>Friend code, classmate challenges & deck sharing</small></span>${icon('chevron', 18, 'muted')}</button>` : ''}
        ${!ex ? `<button class="lrow" id="manageExams"><span class="lic">${icon('calendar', 20)}</span><span class="grow"><b>Exam countdown</b><small>Set an exam date for daily pacing</small></span><span class="pill">+ Add</span></button>` : ''}
        <button class="lrow" data-go="mock" data-tour="exam"><span class="lic">${icon('grad', 20)}</span><span class="grow"><b>Mock Exam</b><small>Timed test from all your decks</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="notes"><span class="lic">${icon('cards', 20)}</span><span class="grow"><b>My notes</b><small>${cards.length} card${cards.length === 1 ? '' : 's'} saved</small></span>${icon('chevron', 18, 'muted')}</button>
      </div>
    </div>`,
  });
  const bindQuests = () => {
    const qBox = $('#questsCard');
    if (!qBox) return;
    const refreshXp = () => { const el = $('#homeXp'); if (el) el.textContent = db.demo ? (P.xp || 0) : db.localXp(); };
    $$('[data-qclaim]', qBox).forEach(b => b.onclick = e => {
      const gained = claimQuestReward(db.userId(), today, b.dataset.qclaim, ts);
      if (!gained) return;
      addXp(gained); refreshXp(); sfx.correct();
      floatText(`+${gained} XP`, e.clientX - 24, e.clientY - 24);
      const m = $('.stage-mascot'); if (m) { react(m, 'r-cheer'); burst(m, ['⭐', '💙', '✨']); }
      qBox.innerHTML = questsHtml(getDailyQuests(db.userId(), today, ts));
      bindQuests();
    });
    const ch = $('#claimChest', qBox);
    if (ch) ch.onclick = () => {
      const gained = claimDailyChest(db.userId(), today, ts);
      if (!gained) return;
      addXp(gained); refreshXp(); confetti(70); sfx.done();
      toast(`🎁 Daily Chest opened! +${gained} XP`);
      const m = $('.stage-mascot'); if (m) { react(m, 'r-dance'); burst(m, ['🎁', '⭐', '🎉']); }
      qBox.innerHTML = questsHtml(getDailyQuests(db.userId(), today, ts));
      bindQuests();
    };
  };
  bindQuests();
  const paintHomeUpdate = () => {
    const slot = $('#homeUpdateSlot');
    if (!slot) return;
    const st = getHomeUpdateState();
    if (!st) { slot.innerHTML = ''; return; }
    if (st.kind === 'available') {
      slot.innerHTML = `<section class="card upd-home avail">
        <div class="row" style="align-items:flex-start;gap:10px">
          <div style="flex:none">${mascot('cheer', 58)}</div>
          <div class="grow" style="min-width:0">
            <span class="upd-tag">✨ NEW UPDATE · v${esc(st.version)}</span>
            <b style="display:block;margin-top:4px;font-size:16px">Study Buddy v${esc(st.version)} is out!</b>
            <div class="muted small" style="margin-top:2px">${esc(st.notes)}${st.sizeMB ? ` · ${esc(st.sizeMB)} MB` : ''}</div>
            <div class="row" style="gap:8px;margin-top:10px">
              <button class="btn small" id="hmUpdGo">⬆️ ${st.target === 'web' ? 'Refresh now' : 'Update now'}</button>
              <button class="btn small ghost" id="hmUpdLater">Later</button>
            </div>
          </div>
        </div>
      </section>`;
      $('#hmUpdGo', slot).onclick = e => triggerUpdateAction(st, e.currentTarget);
      $('#hmUpdLater', slot).onclick = () => { dismissHomeUpdate(st); slot.innerHTML = ''; };
    } else {
      slot.innerHTML = `<section class="card sky upd-home">
        <button type="button" class="upd-x" id="hmWnClose" aria-label="Dismiss">✕</button>
        <div class="row" style="gap:10px">
          <div style="flex:none">${mascot('excited', 54)}</div>
          <div class="grow" style="min-width:0;padding-right:24px">
            <span class="upd-tag">🎉 WHAT'S NEW · v${esc(st.version)}</span>
            <b style="display:block;margin-top:4px;font-size:15.5px">Study Buddy just got upgraded!</b>
            <div class="muted small" style="margin-top:2px">Study Universe, Cozy Room, Planner, 11 Offline Sounds & more.</div>
            <div class="row" style="gap:8px;margin-top:8px">
              <button class="btn small" id="hmWnOpen">✨ See what's new</button>
              <button class="btn small ghost" id="hmWnOk">Got it</button>
            </div>
          </div>
        </div>
      </section>`;
      const hideWn = () => { dismissHomeUpdate(st); slot.innerHTML = ''; };
      $('#hmWnClose', slot).onclick = hideWn;
      $('#hmWnOk', slot).onclick = hideWn;
      $('#hmWnOpen', slot).onclick = () => {
        const m = modal(`<div class="center">${mascot('cheer', 86)}
          <span class="upd-tag" style="margin-top:6px">✨ VERSION ${esc(st.version)}</span>
          <h2 style="margin-top:6px">What's New in Study Buddy</h2></div>
          <div class="card list flat" style="margin:12px 0">${st.highlights.map(h => `<div class="lrow" style="padding:8px 4px"><span class="grow" style="font-size:14.5px">${esc(h)}</span></div>`).join('')}</div>
          <button class="btn block" id="wnDone">Awesome, let's study! 🚀</button>`);
        $('#wnDone', m.el).onclick = () => { hideWn(); m.close(); sfx.correct(); };
      };
    }
  };
  paintHomeUpdate();
  window.__sbRefreshHomeUpdate = paintHomeUpdate;
  $('#alarmCard').onclick = () => alarmOn ? fireAlarm(new Date(), false, true) : go('settings');
  const exBtn = $('#manageExams');
  if (exBtn) exBtn.onclick = () => openExamsModal(decks, cards);
  $$('[data-todo]').forEach(b => b.onclick = () => {
    const u = todo.find(x => x.id === b.dataset.todo); if (!u) return;
    if (u.draft) loadDraft(u.draft);
    go(u.go);
  });
  lastCards = cards; lastDone = doneCards;
  syncPhone(cards, doneCards);
  if (!tourDone(db.userId()) && !tourRunning()) setTimeout(() => {
    if (route()[0] !== 'home' || tourRunning()) return;
    mainTour({ name: first(), goal: P.daily_goal || 20, hasCards: cards.length > 0, due, native: native(), hasUnfinished: todo.length > 0 }, { go, uid: db.userId() });
  }, 700);
}

// ============================================================ PHONE + REMINDERS
let lastCards = [], lastDone = 0;
const reminderList = async () => reminderItems({ uid: db.userId(), name: first(), cards: lastCards.length ? lastCards : await db.cards(), doneToday: lastDone, goal: P?.daily_goal || 20, streak: P?.streak || 0, lastStudy: P?.last_study_date });
function pushAlarmConfig() {
  if (!P || !nativeHas('setAlarmConfig')) return;
  const need = { gentle: 1, normal: 3, hardcore: 5 }[P.alarm_intensity] || 3;
  try { window.AndroidApp.setAlarmConfig(JSON.stringify({ need, sound: prefs.ringtone, loud: prefs.loud !== false, name: first(), intensity: P.alarm_intensity })); } catch { }
}
let cardSig = '';
// A small FNV-1a hash of the actual card text/due dates. Counts alone miss edits,
// so native alarms used to keep asking questions from an older version of a deck.
function cardsFingerprint(cards) {
  let h = 2166136261;
  const s = cards.map(c => `${c.id}|${c.front}|${c.back}|${c.due_at}`).join('~');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function syncPhone(cards, doneToday) {
  if (nativeHas('setAlarmCards')) {
    const due = cards.filter(c => new Date(c.due_at) <= new Date());
    const weakCount = weakCardsOf(cards).length;
    const sig = `${cards.length}:${due.length}:${weakCount}:${prefs.weakAlarm !== false ? 1 : 0}:${cardsFingerprint(cards)}`;
    if (sig !== cardSig) {
      cardSig = sig;
      const pool = alarmCardPool(cards, prefs.weakAlarm !== false);
      const qs = buildMCQ(pool, 60) || [];
      try { window.AndroidApp.setAlarmCards(JSON.stringify(qs.map(q => ({ q: q.q, opts: q.opts, ans: q.ans })))); } catch { }
    }
  }
  pushAlarmConfig();
  reminderList().then(pushReminders).catch(() => { });
}
// when the student leaves the app, give the phone fresh reminder messages
document.addEventListener('visibilitychange', () => { if (document.hidden && P && db.userId()) reminderList().then(pushReminders).catch(() => { }); });
// Alarms answered on the phone's alarm screen: save them like in-app alarms
async function syncNativeAlarms() {
  if (!P || !nativeHas('takeAlarmResults')) return;
  let list = [];
  try { list = JSON.parse(window.AndroidApp.takeAlarmResults() || '[]'); } catch { }
  let xp = 0;
  for (const r of list) {
    if (r.time) markHandled(new Date(r.time));
    if (r.test) continue;
    const firedAt = new Date(r.firedAt || r.time || Date.now()).toISOString();
    const need = Math.max(1, +r.need || 3);
    const correct = Math.max(0, +r.correct || 0);
    const beaten = correct >= need;   // never trust the phone to report success for a failed alarm
    await db.logAlarm({ scheduled_for: new Date(r.time || r.firedAt).toISOString(), fired_at: firedAt, dismissed_at: new Date(r.doneAt || Date.now()).toISOString(), snoozes: Math.max(0, +r.snoozes || 0), correct, required: need, outcome: beaten ? 'studied' : 'dismissed' });
    if (beaten) { await db.logSession({ kind: 'alarm', started_at: firedAt, minutes: Math.max(0.1, ((r.doneAt || Date.now()) - (r.firedAt || Date.now())) / 60000), correct, total: r.total, cards_reviewed: r.total }); addXp(5 * correct); xp += 5 * correct; await recordStudy(); }
  }
  if (xp) toast(`Alarm beaten! +${xp} XP ⏰`);
}
window.__sbResume = async () => { await syncNativeAlarms(); window.__sbHealth?.(); };

// ============================================================ NOTES / DECKS
async function notes() {
  const [decks, cards] = await Promise.all([db.decks(), db.cards()]);
  const count = id => cards.filter(c => c.deck_id === id).length;
  const deckName = id => decks.find(d => d.id === id)?.title || '';
  const starred = starredCardsOf(db.userId(), cards);
  view({
    title: 'My Notes',
    right: `<button class="icon-btn" id="imp" aria-label="Get a classmate's deck">${icon('link')}</button>`,
    body: `
      <div class="searchbar">${icon('search', 18)}<input type="search" id="q" placeholder="Search all your cards" autocomplete="off"></div>
      <div id="results"></div>
      <div id="deckList">
      ${starred.length ? `<div class="card tap deck sky" data-go="study/starred"><div class="dk-ic">⭐</div>
        <div class="grow"><h3>Starred cards</h3><small>${starred.length} bookmarked card${starred.length === 1 ? '' : 's'} across all decks</small></div>
        <span class="pill">Study</span></div>` : ''}
      ${decks.length ? `<div class="stagger">${decks.map(d => {
        const dcs = cards.filter(c => c.deck_id === d.id);
        const mem = deckStrength(dcs);
        return `<div class="card tap deck" data-go="deck/${d.id}"><div class="dk-ic">${icon('cards', 24)}</div>
          <div class="grow"><h3>${esc(d.title)}</h3><small>${dcs.length} cards${d.subject ? ' · ' + esc(d.subject) : ''}</small>
            ${dcs.length ? `<div class="dk-mem"><div class="dk-mem-bar"><i class="${mem.tone}" style="width:${mem.pct}%"></i></div><small class="muted">${mem.pct}% ${mem.label}</small></div>` : ''}</div>
          ${d.is_shared ? '<span class="pill">Shared</span>' : icon('chevron', 18, 'muted')}</div>`;
      }).join('')}</div>`
        : `<div class="card empty">${mascot('wave', 90)}<h2>No notes yet</h2><p>Scan a page, import a PDF or PowerPoint, or type cards yourself.</p></div>`}
      </div>
      <div class="grid2" style="margin-top:4px">
        <button class="btn small" data-go="scan">${icon('camera', 16)} Scan / Import</button>
        <button class="btn small white" id="newd">${icon('plus', 16)} New deck</button>
      </div>
      <button class="btn small white block" id="bulkN" style="margin-top:8px">${icon('file', 16)} Bulk paste notes (Question - Answer)</button>`,
  });
  $('#newd').onclick = () => deckForm();
  $('#bulkN').onclick = () => bulkPasteModal();
  $('#q').oninput = e => {
    const q = e.target.value.trim().toLowerCase();
    $('#deckList').classList.toggle('hidden', !!q);
    if (!q) return $('#results').innerHTML = '';
    const hits = cards.filter(c => (c.front + ' ' + c.back).toLowerCase().includes(q)).slice(0, 40);
    const mark = s => esc(s).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`);
    $('#results').innerHTML = hits.length ? `<p class="muted small">${hits.length}${hits.length === 40 ? '+' : ''} match${hits.length === 1 ? '' : 'es'}</p>` + hits.map(c => `
      <div class="card tap result" data-go="deck/${c.deck_id}"><b>${mark(c.front)}</b><div class="muted">${mark(c.back)}</div><small class="pill">${esc(deckName(c.deck_id))}</small></div>`).join('')
      : `<div class="card empty"><p>No cards match “${esc(e.target.value)}”.</p></div>`;
    $$('#results [data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  };
  $('#imp').onclick = () => {
    const m = modal(`<h2>Get a classmate's deck</h2><p class="muted">Type the 6-letter code they shared.</p>
      <input type="text" id="code" maxlength="6" style="text-transform:uppercase;font-size:24px;letter-spacing:.2em;text-align:center" placeholder="ABC123">
      <button class="btn block" id="go" style="margin-top:12px">Add to my notes</button>`);
    $('#go', m.el).onclick = () => { const c = $('#code', m.el).value.trim(); if (c.length === 6) { m.close(); go('import/' + c.toUpperCase()); } };
  };
}
function deckForm(onSave) {
  const m = modal(`<h2>New deck</h2>
    <label>Title</label><input type="text" id="dt" placeholder="e.g. Biology: Cells">
    <label>Subject</label><input type="text" id="ds" placeholder="e.g. Psychology">
    <button class="btn block" id="ok" style="margin-top:14px">${icon('check', 18)} Create deck</button>`);
  $('#ok', m.el).onclick = () => {
    const title = $('#dt', m.el).value.trim(); if (!title) return toast('Give your deck a title.', 'error');
    saving($('#ok', m.el), async () => {
      const d = await db.createDeck({ title, subject: $('#ds', m.el).value.trim() });
      db.logEvent('deck_created', { title }); m.close();
      onSave ? onSave(d) : go('deck/' + d.id);
    }, { label: 'Creating…', doneLabel: '' }).catch(e => toast(e.message || 'Could not create the deck.', 'error'));
  };
}

async function deck(id) {
  const decks = await db.decks();
  const d = decks.find(x => x.id === id);
  if (!d) return go('notes');
  const cards = await db.cards(id);
  const due = cards.filter(c => new Date(c.due_at) <= new Date()).length;
  const stars = getStars(db.userId());
  view({
    title: d.title, back: 'notes',
    right: `<button class="icon-btn" data-go="share/${id}" aria-label="Share">${icon('share')}</button>`,
    body: `<div class="deck-head card"><div class="grow"><small class="muted">${esc(d.subject || 'No subject')}</small>
        <div><b>${cards.length}</b> cards · <b>${due}</b> due</div></div>
        <div class="row" style="gap:6px">${cards.length ? `<button class="btn small ghost" id="expDeck" aria-label="Export deck">${icon('download', 14)} Export</button>` : ''}<button class="btn small ghost" id="ren">${icon('edit', 14)} Edit</button></div></div>
      <div class="actions4" style="grid-template-columns:repeat(5,1fr)">
        <button data-go="study/${id}">${icon('cards', 22)}<span>Study</span></button>
        <button data-go="quiz/${id}">${icon('quiz', 22)}<span>Quiz</span></button>
        <button data-go="write/${id}">${icon('edit', 22)}<span>Write</span></button>
        <button id="add">${icon('plus', 22)}<span>Card</span></button>
        <button id="bulk">${icon('file', 22)}<span>Bulk</span></button></div>
      ${cards.length ? `<div class="row" style="gap:8px;margin-bottom:14px">
        <button class="btn small ghost block" data-go="match/${id}">${icon('grid', 15)} Match</button>
        <button class="btn small ghost block" data-go="blitz/${id}">${icon('bolt', 15)} Blitz</button>
        <button class="btn small ghost block" data-go="audio/${id}">${icon('headphones', 15)} Audio</button></div>` : ''}
      ${cards.length ? `<div class="stagger">${cards.map(c => `<div class="card qa"><div class="row between"><b class="grow">${esc(c.front)}</b>
        <button class="star-btn ${stars.has(c.id) ? 'on' : ''}" data-st="${c.id}" aria-label="Star card">${stars.has(c.id) ? '⭐' : '☆'}</button>
        <button class="icon-btn sm" data-ed="${c.id}" aria-label="Edit card">${icon('edit', 15)}</button></div>
        <div class="muted">${esc(c.back)}</div></div>`).join('')}</div>` :
        `<div class="card empty">${mascot('wave', 80)}<p>No cards in this deck yet.</p><button class="btn small" id="bulkEmpty" style="margin-top:10px">${icon('file', 16)} Bulk paste notes</button></div>`}
      <button class="btn danger block" id="del" style="margin-top:6px">${icon('trash', 16)} Delete deck</button>`,
  });
  $$('[data-st]').forEach(b => b.onclick = () => {
    const on = toggleStar(db.userId(), b.dataset.st);
    b.classList.toggle('on', on); b.textContent = on ? '⭐' : '☆';
    sfx.flip(); toast(on ? 'Starred ⭐' : 'Removed star');
  });
  const expBtn = $('#expDeck');
  if (expBtn) expBtn.onclick = () => {
    const m = modal(`<div class="center">${mascot('happy', 76)}<h2>Export “${esc(d.title)}”</h2><p class="muted small">${cards.length} cards ready to save or print.</p>
      <button class="btn block" id="expCsv">${icon('download', 18)} Download CSV (Excel / Anki)</button>
      <button class="btn white block" id="expPrt" style="margin-top:10px">${icon('file', 18)} Printable Reviewer Sheet</button>
      <button class="btn ghost block" data-close style="margin-top:10px">Close</button></div>`);
    $('#expCsv', m.el).onclick = () => { exportDeckCsv(d, cards); m.close(); toast('CSV downloaded ✓'); };
    $('#expPrt', m.el).onclick = () => { m.close(); printDeckSheet(d, cards, esc); };
  };
  const edit = c => {
    const m = modal(`<h2>${c ? 'Edit card' : 'New card'}</h2><label for="cf">Question</label><textarea id="cf" style="min-height:70px" placeholder="Type the question">${esc(c?.front || '')}</textarea>
      <label for="cb">Answer</label><textarea id="cb" style="min-height:70px" placeholder="Type the answer">${esc(c?.back || '')}</textarea>
      <div class="row" style="margin-top:12px">${c ? `<button class="btn danger small" id="cd" aria-label="Delete card">${icon('trash', 14)}</button>` : ''}<button class="btn block" id="cs">${icon('check', 18)} ${c ? 'Save changes' : 'Add card'}</button></div>`);
    $('#cs', m.el).onclick = () => {
      const front = $('#cf', m.el).value.trim(), back = $('#cb', m.el).value.trim();
      if (!front || !back) return toast('Fill in both sides.', 'error');
      saving($('#cs', m.el), async () => {
        if (c) await db.saveCard({ ...c, front, back }); else await db.addCards(id, [{ front, back }]);
      }, { doneLabel: c ? 'Saved ✓' : 'Added ✓' }).then(() => { m.close(); toast(c ? 'Card saved ✓' : 'Card added ✓'); render(); }).catch(e => toast(e.message || 'Could not save.', 'error'));
    };
    if (c) $('#cd', m.el).onclick = () => saving($('#cd', m.el), () => db.deleteCard(c.id), { label: '', doneLabel: '' }).then(() => { m.close(); toast('Card deleted'); render(); }).catch(e => toast(e.message, 'error'));
  };
  $('#add').onclick = () => edit(null);
  $('#bulk').onclick = () => bulkPasteModal(id, d.title);
  const be = $('#bulkEmpty'); if (be) be.onclick = () => bulkPasteModal(id, d.title);
  $$('[data-ed]').forEach(b => b.onclick = () => edit(cards.find(c => c.id === b.dataset.ed)));
  $('#ren').onclick = () => {
    const m = modal(`<h2>Edit deck</h2><label for="rt">Title</label><input type="text" id="rt" value="${esc(d.title)}" placeholder="Enter the deck title">
      <label for="rs">Subject</label><input type="text" id="rs" value="${esc(d.subject || '')}" placeholder="e.g. Psychology">
      <button class="btn block" id="rsv" style="margin-top:14px">${icon('check', 18)} Save changes</button>`);
    $('#rsv', m.el).onclick = () => {
      const title = $('#rt', m.el).value.trim(); if (!title) return toast("The title can't be empty.", 'error');
      saving($('#rsv', m.el), () => db.updateDeck(id, { title, subject: $('#rs', m.el).value.trim() || null }))
        .then(() => { m.close(); toast('Changes saved ✓'); render(); }).catch(e => toast(e.message || 'Could not save.', 'error'));
    };
  };
  $('#del').onclick = async () => {
    const m = modal(`<div class="center">${mascot('sleepy', 80)}<h2>Delete “${esc(d.title)}”?</h2><p class="muted">Its ${cards.length} cards will be removed. This can't be undone.</p>
      <div class="grid2"><button class="btn white" data-close>Keep it</button><button class="btn danger" id="yes">Delete</button></div></div>`);
    $('#yes', m.el).onclick = () => saving($('#yes', m.el), async () => { await db.deleteDeck(id); db.logEvent('deck_deleted', { title: d.title }); }, { label: 'Deleting…', doneLabel: '' })
      .then(() => { m.close(); toast('Deck deleted'); go('notes'); }).catch(e => toast(e.message, 'error'));
  };
}

function bulkPasteModal(deckId = null, deckTitle = '') {
  const hasDeck = !!deckId;
  const m = modal(`<h2>📋 Bulk paste notes</h2>
    <p class="muted small" style="margin-top:0">Paste one item per line. Format: <b>Question - Answer</b> (separated by a dash). The app will sort them into cards automatically.</p>
    ${hasDeck ? `<div class="card sky" style="padding:10px 12px;margin-bottom:10px"><b>Adding to:</b> ${esc(deckTitle)}</div>` : `
    <label for="bpTitle">Deck title</label><input type="text" id="bpTitle" placeholder="e.g. Biology">
    <label for="bpSub">Subject (optional)</label><input type="text" id="bpSub" placeholder="e.g. Science">`}
    <label for="bpText">Your notes</label>
    <textarea id="bpText" style="min-height:180px" placeholder="Father of Psychology - Wilhelm Wundt
Father of Modern Taxonomy - Carolus Linnaeus
Mitochondria - Powerhouse of the cell"></textarea>
    <div id="bpPreview" class="muted small" style="margin:8px 0">0 cards detected</div>
    <div class="row" style="margin-top:12px"><button class="btn white" data-close>Cancel</button><button class="btn block" id="bpSave">${icon('check', 18)} Add cards</button></div>`);

  const ta = $('#bpText', m.el);
  const preview = $('#bpPreview', m.el);
  const refresh = () => {
    const cards = parseBulkNotes(ta.value);
    preview.innerHTML = cards.length
      ? `<b style="color:var(--blue)">${cards.length} card${cards.length === 1 ? '' : 's'} detected</b>` + (cards.length ? `<div style="margin-top:6px;max-height:120px;overflow:auto;text-align:left">${cards.slice(0, 5).map(c => `<div>• <b>${esc(c.front)}</b> — ${esc(c.back)}</div>`).join('')}${cards.length > 5 ? `<div class="muted">…and ${cards.length - 5} more</div>` : ''}</div>` : '')
      : '0 cards detected. Use format: <b>Question - Answer</b>';
  };
  ta.addEventListener('input', refresh);
  refresh();

  $('#bpSave', m.el).onclick = () => {
    const cards = parseBulkNotes(ta.value);
    if (!cards.length) return toast('No cards found. Use one line per item: Question - Answer', 'error');
    saving($('#bpSave', m.el), async () => {
      let targetId = deckId;
      if (!targetId) {
        const title = $('#bpTitle', m.el).value.trim();
        if (!title) throw new Error('Give your deck a title.');
        const subject = $('#bpSub', m.el).value.trim() || null;
        const d = await db.createDeck({ title, subject });
        db.logEvent('deck_created', { title });
        targetId = d.id;
      }
      await db.addCards(targetId, cards);
      db.logEvent('cards_saved', { count: cards.length, bulk: true });
      return targetId;
    }, { label: 'Adding…', doneLabel: 'Added ✓' }).then(targetId => {
      m.close();
      toast(`${cards.length} card${cards.length === 1 ? '' : 's'} added ✓`);
      go('deck/' + targetId);
    }).catch(e => toast(e.message || 'Could not add cards.', 'error'));
  };
}

// ============================================================ SCAN / IMPORT NOTES (photo or file → text → flashcards)
let scanState = { text: '', cards: [], img: null };
// drafts: your typed notes and unsaved cards are kept until you save them
function loadDraft(id) {
  const d = getDraft(db.userId(), id); if (!d) return false;
  if (d.kind === 'scan_text') { scanState.text = d.text || ''; scanState.textDraft = d.id; }
  if (d.kind === 'scan_review') { scanState.cards = d.cards || []; scanState.text = d.text || ''; scanState.ai = d.ai; scanState.by = d.by; scanState.draftId = d.id; scanState.title = d.title; }
  return true;
}
// ---------- AI card language ----------
const LANGS = [['auto', 'Same as my notes'], ['English', 'English'], ['Filipino', 'Filipino (Tagalog)'], ['Taglish', 'Taglish (English + Filipino)'],
  ['Cebuano', 'Cebuano / Bisaya'], ['Ilocano', 'Ilocano'], ['Hiligaynon', 'Hiligaynon'], ['Spanish', 'Spanish'], ['Chinese', 'Chinese'],
  ['Japanese', 'Japanese'], ['Korean', 'Korean'], ['French', 'French'], ['Indonesian', 'Indonesian'], ['Arabic', 'Arabic']];
const getLang = () => { try { return localStorage.getItem('sb_ai_lang') || 'auto'; } catch { return 'auto'; } };
const setLang = v => { try { localStorage.setItem('sb_ai_lang', v); } catch { } };
const MAKERS = [['auto', '🪄', 'Auto', 'AI when online, ' + 'brain offline'], ['ai', '✨', 'AI', 'Smart, needs internet'], ['brain', '🧠', 'Brain', 'Instant, works offline'], ['both', '🤝', 'Both', 'AI + brain = more cards']];
const getMaker = () => { try { const v = localStorage.getItem('sb_maker'); return MAKERS.some(m => m[0] === v) ? v : 'auto'; } catch { return 'auto'; } };
const setMaker = v => { try { localStorage.setItem('sb_maker', v); } catch { } };
const makerPicker = () => `<div class="maker" id="maker" role="radiogroup" aria-label="Who makes the flashcards?">${MAKERS.map(([v, e, t, d]) =>
  `<button type="button" role="radio" aria-checked="${getMaker() === v}" class="${getMaker() === v ? 'on' : ''}" data-mk="${v}"><span class="mk-e">${e}</span><b>${v === 'brain' ? esc(M) + "'s brain" : t}</b><small>${d}</small></button>`).join('')}</div>`;
const langSelect = id => `<select id="${id}">${LANGS.map(([v, l]) => `<option value="${v}" ${getLang() === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
// "Same as my notes": tell the AI plainly which language the notes are in, so English notes never come back in Tagalog
function guessLang(text) {
  const w = String(text).toLowerCase().match(/[a-zñ']+/g) || []; if (w.length < 8) return null;
  const EN = new Set('the of and to is in that it for are was with as on by be this which or from an at not have has their can they these its were also into what when how'.split(' '));
  const TL = new Set('ang ng mga sa na at ay si ni para kung hindi siya ito ako ka mo ko niya nila natin namin kami tayo din rin lang pa po ba kay mga sila dahil upang'.split(' '));
  let en = 0, tl = 0; for (const x of w) { if (EN.has(x)) en++; if (TL.has(x)) tl++; }
  if (en >= 4 && en > tl * 2.5) return 'English';
  if (tl >= 4 && tl > en * 2.5) return 'Filipino';
  if (en >= 4 && tl >= 4) return 'Taglish';
  return null;
}
const draftTitle = t => (String(t || '').trim().split('\n').find(l => l.trim()) || 'My notes').trim().slice(0, 40);
let draftTimer = null;
const later = fn => { clearTimeout(draftTimer); draftTimer = setTimeout(fn, 600); };
let liveStream = null, camFacing = 'environment';
function stopLiveCam() {
  if (liveStream) {
    try { liveStream.getTracks().forEach(t => t.stop()); } catch { }
    liveStream = null;
  }
}

async function scan(stepName = 'capture') {
  stopLiveCam();
  const dq = query().get('draft'); if (dq) loadDraft(dq);
  if (stepName === 'capture' || stepName === 'file') {
    view({
      title: 'Add Notes', back: 'home',
      body: `
        <div class="seg" id="mode"><button class="${stepName === 'capture' ? 'on' : ''}" data-m="capture">📷 Photo</button><button class="${stepName === 'file' ? 'on' : ''}" data-m="file">📄 File</button><button data-m="type">✏️ Type</button></div>
        ${stepName === 'capture' ? `
        <div class="viewfinder" id="vf">${scanState.img ? `<img src="${scanState.img}" alt="Your notes">` : mascot('happy', 110)}
          <div class="cam-tools hidden" id="camTools">
            <button type="button" id="camFlip" aria-label="Flip camera" title="Flip camera">🔄</button>
            <button type="button" id="camClose" aria-label="Close camera" title="Close camera">✕</button>
          </div>
          <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
          <div class="scanline hidden" id="sl"></div></div>
        <p class="center muted small" id="camTip" style="margin:12px 8px 0">Tap the blue shutter button to open your camera (good light, flat page).</p>
        <div class="shutter-row">
          <label class="icon-btn lg" aria-label="Choose photos from gallery">${icon('image', 24)}<input type="file" accept="image/*" multiple hidden id="gal"></label>
          <button type="button" class="shutter" id="shutterBtn" aria-label="Open camera or snap photo"></button>
          <input type="file" accept="image/*" capture="environment" hidden id="cam">
          <button class="icon-btn lg" data-m="file" aria-label="Import a file">${icon('file', 24)}</button>
        </div>
        <button type="button" class="btn small white block" id="camFallback" style="margin-top:8px">Camera not working? Use phone camera</button>` : `
        <label class="dropzone" id="dz">
          <input type="file" id="fl" accept="${ACCEPT}" multiple hidden>
          ${mascot('happy', 84)}
          <b>Choose a file</b>
          <span class="muted small">PDF · PowerPoint (.pptx) · Word (.docx) · Excel (.xlsx) · CSV · TXT · photos</span>
          <span class="btn small" style="margin-top:8px">${icon('file', 16)} Browse files</span>
        </label>
        <div class="card list tips">
          <div class="lrow"><span class="lic">📄</span><span class="grow"><b>PDF</b><small>Reads the text. Scanned PDFs are read like photos (first ${15} pages).</small></span></div>
          <div class="lrow"><span class="lic">📊</span><span class="grow"><b>PowerPoint & Word</b><small>Each slide title and its points become cards.</small></span></div>
          <div class="lrow"><span class="lic">📗</span><span class="grow"><b>Excel / CSV</b><small>Column A = question, column B = answer. Ready-made cards!</small></span></div>
          <div class="lrow"><span class="lic">⚠️</span><span class="grow"><b>Old .ppt / .doc / .xls</b><small>Open and “Save as” the new format first.</small></span></div>
        </div>`}
        <div class="progress-bar stripes hidden" id="pb" style="margin-top:12px"><i style="width:0%"></i></div>
        <div class="center muted small hidden" id="pt" style="margin-top:6px"></div>`,
    });
    $$('[data-m]').forEach(b => b.onclick = e => { e.preventDefault(); const m = b.dataset.m; if (m === 'type') { scanState.text = ''; scanState.textDraft = null; go('scan/text'); } else go(m === 'file' ? 'scan/file' : 'scan'); });
    const progress = (p, label) => { $('#pb').classList.remove('hidden'); $('#pt').classList.remove('hidden'); $('#pb i').style.width = Math.round(p * 100) + '%'; if (label) $('#pt').textContent = label; };
    const onFiles = async files => {
      if (!files.length) return;
      const isPhoto = files.every(f => f.type.startsWith('image/'));
      if (isPhoto && $('#vf')) {
        scanState.img = URL.createObjectURL(files[0]);
        $('#vf img') ? ($('#vf img').src = scanState.img) : ($('#vf').insertAdjacentHTML('afterbegin', `<img src="${scanState.img}" alt="">`), $('#vf .mascot')?.remove());
        $('#sl').classList.remove('hidden');
      }
      $$('input[type=file]').forEach(i => i.disabled = true);
      const kinds = [...new Set(files.map(kindOf))];
      const what = isPhoto ? (files.length > 1 ? `${files.length} photos` : 'your photo') : files.length > 1 ? `${files.length} files` : (kinds[0] === 'pdf' ? 'your PDF' : kinds[0] === 'pptx' ? 'your PowerPoint' : kinds[0] === 'docx' ? 'your Word file' : 'your file');
      let cancelled = false;
      const b = busy(`Reading ${what}…`, files.length === 1 ? files[0].name : '', {
        tips: ['Getting the text out…', 'Almost there, hang on!', 'Big files take a little longer 📚'],
        onCancel: () => { cancelled = true; },
      });
      const step = (p, label) => { if (!cancelled && !b.cancelled) { b.set(p, label); progress(p, label); } };
      let ok = false;
      try {
        const { text, pairs } = await extractFromFiles(files, step, () => cancelled || b.cancelled);
        if (cancelled || b.cancelled) throw new Error('Cancelled');
        ok = true; await b.done();
        db.logEvent('file_imported', { files: files.length, types: [...new Set(files.map(kindOf))].join(','), pairs: pairs.length, chars: text.length });
        if (pairs.length) {
          scanState.cards = pairs.concat(text ? simpleCards(text) : []);
          scanState.text = text;
          toast(`${pairs.length} ready-made cards found!`); go('scan/review');
        } else if (text.trim().length < 10) {
          toast("I couldn't find any text in that file.", 'error'); scan(stepName);
        } else { scanState.text = text; go('scan/text'); }
      } catch (e) {
        if (!ok) await b.done(false);
        if ((e && e.message === 'Cancelled') || cancelled || b.cancelled) {
          toast('Scan cancelled.', 'info');
        } else {
          toast(e.message || 'Could not read that file.', 'error');
        }
        $$('input[type=file]').forEach(i => i.disabled = false);
        $('#pb')?.classList.add('hidden'); $('#pt')?.classList.add('hidden'); $('#sl')?.classList.add('hidden');
      }
    };
    $$('#cam, #gal, #fl').forEach(i => i.onchange = e => { const files = [...e.target.files]; e.target.value = ''; stopLiveCam(); onFiles(files); });
    const shutter = $('#shutterBtn');
    if (shutter) {
      const resetVf = () => {
        stopLiveCam();
        $('#vf video')?.remove();
        $('#camTools')?.classList.add('hidden');
        shutter.classList.remove('live');
        if ($('#camTip')) $('#camTip').textContent = 'Tap the blue shutter button to open your camera (good light, flat page).';
        if (!$('#vf img') && !$('#vf .mascot')) $('#vf').insertAdjacentHTML('afterbegin', scanState.img ? `<img src="${scanState.img}" alt="Your notes">` : mascot('happy', 110));
      };
      const startLive = async () => {
        if (!navigator.mediaDevices?.getUserMedia) { $('#cam')?.click(); return; }
        stopLiveCam();
        try {
          try {
            liveStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: camFacing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
          } catch {
            liveStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          }
          const vf = $('#vf');
          if (!vf) { stopLiveCam(); return; }
          vf.querySelectorAll('img, .mascot, video').forEach(x => x.remove());
          const vid = document.createElement('video');
          vid.id = 'camVid'; vid.autoplay = true; vid.muted = true;
          vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.setAttribute('webkit-playsinline', '');
          vid.srcObject = liveStream;
          vf.insertAdjacentElement('afterbegin', vid);
          await vid.play().catch(() => { });
          $('#camTools')?.classList.remove('hidden');
          shutter.classList.add('live');
          if ($('#camTip')) $('#camTip').textContent = 'Camera ready! Tap the shutter button again to snap your notes 📸';
        } catch (err) {
          stopLiveCam();
          const fb = $('#camFallback');
          if (fb) { fb.classList.remove('white'); fb.classList.add('btn'); fb.textContent = 'Tap here to open your phone camera'; }
          toast('Live camera unavailable. Tap "Use phone camera" below.', 'error');
        }
      };
      const snapLive = async () => {
        const vid = $('#camVid');
        if (!vid) return toast('Camera not ready. Try the phone camera button below.', 'error');
        if (!vid.videoWidth) {
          await new Promise(r => setTimeout(r, 400));
        }
        if (!vid.videoWidth) return toast('Camera is still warming up… try again in a second.', 'error');
        const cv = document.createElement('canvas');
        cv.width = vid.videoWidth; cv.height = vid.videoHeight;
        cv.getContext('2d').drawImage(vid, 0, 0, cv.width, cv.height);
        sfx.flip();
        stopLiveCam();
        $('#vf video')?.remove();
        $('#camTools')?.classList.add('hidden');
        shutter.classList.remove('live');
        cv.toBlob(blob => {
          if (!blob) return toast('Could not capture photo. Try again.', 'error');
          const file = new File([blob], `note-${Date.now()}.jpg`, { type: 'image/jpeg' });
          onFiles([file]);
        }, 'image/jpeg', 0.92);
      };
      shutter.onclick = () => liveStream ? snapLive() : startLive();
      $('#camFlip').onclick = () => { camFacing = camFacing === 'environment' ? 'user' : 'environment'; startLive(); };
      $('#camClose').onclick = resetVf;
      const camFallback = $('#camFallback');
      if (camFallback) camFallback.onclick = () => { stopLiveCam(); $('#cam')?.click(); };
    }
    const dz = $('#dz');
    if (dz) {
      ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
      dz.addEventListener('drop', e => onFiles([...e.dataTransfer.files]));
    }
  } else if (stepName === 'text') {
    view({
      title: 'Check the text', back: 'scan',
      body: `<div class="card"><p class="muted small" style="margin-top:0">Fix anything that was read wrong. Lines like <b>“Term – meaning”</b> or <b>“X is Y”</b> make the best cards.</p>
        <textarea id="tx" style="min-height:300px" placeholder="Paste or type your notes here…">${esc(scanState.text)}</textarea>
        <small class="muted" id="cc"></small></div>
        ${CONFIG.AI_CARDS ? `<div class="card sky"><label style="margin-top:0">🧑‍🏫 Who makes the flashcards?</label>${makerPicker()}</div>` : ''}
        <div class="card sky lang-card" id="langcard"><label for="lang" style="margin-top:0">🌐 Make the cards in</label>${langSelect('lang')}
          <small class="muted">“Same as my notes” keeps English notes in English.</small></div>
        <div class="grid2 mk-row"><button class="btn white" id="sd">${icon('check', 18)} Save draft</button><button class="btn" id="mk">${icon('bolt', 18)} Make cards</button></div>`,
    });
    const cnt = () => $('#cc').textContent = `${$('#tx').value.length.toLocaleString()} characters`;
    $('#tx').oninput = () => {
      cnt();
      later(() => { const t = $('#tx')?.value || ''; if (t.trim().length < 3) return; scanState.textDraft = scanState.textDraft || 't' + Date.now(); saveDraft(db.userId(), { id: scanState.textDraft, kind: 'scan_text', text: t, title: draftTitle(t) }); $('#cc') && ($('#cc').textContent += ' · draft saved ✓'); });
    };
    cnt();
    $('#sd').onclick = () => {
      const t = $('#tx').value; if (t.trim().length < 3) return toast('Type or paste some notes first.', 'error');
      saving($('#sd'), async () => { scanState.textDraft = scanState.textDraft || 't' + Date.now(); saveDraft(db.userId(), { id: scanState.textDraft, kind: 'scan_text', text: t, title: draftTitle(t) }); })
        .then(() => toast('Draft saved ✓ Find it on Home under “Continue”.'));
    };
    const syncMaker = () => { const v = getMaker(); $('#langcard')?.classList.toggle('dim', v === 'brain'); };
    $$('#maker [data-mk]').forEach(b => b.onclick = () => {
      setMaker(b.dataset.mk);
      $$('#maker [data-mk]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      react(b.querySelector('.mk-e'), 'r-pop'); syncMaker();
    });
    syncMaker();
    const finish = async (res, text, language) => {
      const { cards, ai, by, extra } = res;
      scanState.cards = cards; scanState.ai = ai; scanState.by = by;
      if (scanState.textDraft) { removeDraft(db.userId(), scanState.textDraft); scanState.textDraft = null; }
      scanState.draftId = 'r' + Date.now(); scanState.title = draftTitle(text);
      saveDraft(db.userId(), { id: scanState.draftId, kind: 'scan_review', cards, text, ai, by, title: scanState.title });
      if (by === 'both' && extra) toast(`AI made ${cards.length - extra}, ${M}'s brain added ${extra} more 🤝`);
      db.logEvent('notes_scanned', { chars: text.length, cards: cards.length, ai, by, maker: getMaker(), language });
      go('scan/review');
    };
    // the AI didn't answer: let the student choose instead of deciding for them
    const aiTrouble = (res, text, language, retry) => {
      const off = res.failed === 'offline';
      const m = modal(`<div class="center">${mascot(off ? 'sleepy' : 'oops', 96)}
        <h2 style="margin:6px 0 4px">${off ? "You're offline" : 'The AI is busy right now'}</h2>
        <p class="muted" style="margin:0 0 14px">${off ? 'The AI needs internet.' : 'Lots of students are making cards. Try again in a few seconds.'} ${esc(M)}'s brain can make ${res.cards.length} card${res.cards.length === 1 ? '' : 's'} right now, on your phone.</p></div>
        <button class="btn block" id="rt">${icon('bolt', 18)} Retry AI</button>
        <button class="btn white block" id="ub" style="margin-top:10px" ${res.cards.length ? '' : 'disabled'}>🧠 Use ${esc(M)}'s brain</button>
        <button class="btn ghost block" data-close style="margin-top:6px">Cancel</button>`);
      $('#rt', m.el).onclick = () => { m.close(); retry(); };
      $('#ub', m.el).onclick = () => { m.close(); finish(res, text, language); };
      db.logEvent('ai_cards_failed', { reason: res.failed });
    };
    const make = async () => {
      const text = $('#tx')?.value.trim() ?? scanState.text;
      if (text.length < 20) return toast('Add a bit more text first.', 'error');
      scanState.text = text;
      const lang = $('#lang')?.value || getLang(); setLang(lang);
      const language = lang === 'auto' ? (guessLang(text) || 'auto') : lang;
      const maker = CONFIG.AI_CARDS ? getMaker() : 'brain';
      const useAI = maker !== 'brain' && navigator.onLine !== false && aiReady();
      const b = busy(useAI ? (maker === 'both' ? '🤝 AI + ' + M + ' are making your cards' : '✨ Making your flashcards') : `🧠 ${M} is making your flashcards`, '', {
        tips: useAI ? ['Reading your notes…', 'Finding the important parts…', `Writing questions in ${language === 'auto' ? 'your notes\' language' : language}…`, 'This can take up to 30 seconds ⏳', 'Almost done!'] : ['Reading your notes…', 'Finding key terms…', 'Writing questions…'],
      });
      let res;
      try { res = await db.generateCards(text, language, maker); }
      catch (e) { await b.done(false); return toast(e.message, 'error'); }
      await b.done(!res.failed);
      if (res.failed && maker === 'auto' && res.failed === 'offline') {   // auto + no internet: just use the brain
        toast(`You're offline, so ${M}'s brain made these on your phone 🧠`);
        return finish(res, text, language);
      }
      if (res.failed) return aiTrouble(res, text, language, make);
      finish(res, text, language);
    };
    $('#mk').onclick = make;
  } else if (stepName === 'review') {
    const decks = await db.decks();
    view({
      title: `${scanState.cards.length} cards made`, back: 'scan/text',
      body: `${scanState.cards.length ? `<p class="muted small" style="margin-top:0"><span class="pill">${scanState.by === 'both' ? `🤝 Made by AI + ${esc(M)}'s brain` : scanState.ai ? '✨ Made by AI' : `🧠 Made by ${esc(M)}'s brain · free & offline`}</span> Edit or remove any card before saving.</p>` : `<div class="card empty">${mascot('wave', 80)}<p>I couldn't find clear facts. Try lines like “Term – meaning”, or add cards yourself below.</p></div>`}
        <div id="list" class="stagger">${scanState.cards.map((c, i) => editCard(c, i)).join('')}</div>
        <button class="btn ghost block" id="addc" style="margin-bottom:14px">${icon('plus', 16)} Add a card</button>
        <div class="card sky"><label style="margin-top:0">Save to</label><select id="dk"><option value="__new">➕ New deck…</option>${decks.map(d => `<option value="${d.id}">${esc(d.title)}</option>`).join('')}</select></div>
        <button class="btn block" id="save">${icon('check', 18)} Save cards to deck</button>`,
    });
    const current = () => $$('#list .edit-card').map(r => ({ front: $('[name=f]', r).value.trim(), back: $('[name=b]', r).value.trim() }));
    const keepDraft = () => later(() => {
      if (!$('#list')) return;
      scanState.cards = current();
      scanState.draftId = scanState.draftId || 'r' + Date.now();
      saveDraft(db.userId(), { id: scanState.draftId, kind: 'scan_review', cards: scanState.cards, text: scanState.text, ai: scanState.ai, title: scanState.title || draftTitle(scanState.text) });
    });
    $('#list').addEventListener('input', keepDraft);
    const bindRows = () => $$('#list [data-rm]').forEach(b => b.onclick = () => { b.closest('.card').remove(); keepDraft(); });
    fitAll();
    bindRows();
    $('#addc').onclick = () => { $('#list').insertAdjacentHTML('beforeend', editCard({ front: '', back: '' }, Date.now())); bindRows(); fitAll(); };
    $('#save').onclick = async () => {
      const list = $$('#list .edit-card').map(r => ({ front: $('[name=f]', r).value.trim(), back: $('[name=b]', r).value.trim() })).filter(c => c.front && c.back);
      if (!list.length) return toast('No cards to save.', 'error');
      const put = async deckId => {
        const b = busy(`Saving ${list.length} card${list.length === 1 ? '' : 's'}…`);
        try { await db.addCards(deckId, list); } catch (e) { await b.done(false); return toast(e.message || 'Could not save. Check your internet and try again.', 'error'); }
        await b.done();
        db.logEvent('cards_saved', { count: list.length });
        if (scanState.draftId) removeDraft(db.userId(), scanState.draftId);
        scanState = { text: '', cards: [], img: null };
        confetti(); sfx.done(); toast(`${list.length} cards saved!`); go('deck/' + deckId);
      };
      if ($('#dk').value === '__new') deckForm(d => put(d.id)); else put($('#dk').value);
    };
  }
}
const editCard = (c, i) => `<div class="card edit-card"><div class="row"><span class="pill">Q</span><textarea name="f" rows="1" placeholder="Question">${esc(c.front)}</textarea>
  <button class="icon-btn sm" data-rm="${i}" aria-label="Remove">${icon('trash', 15)}</button></div>
  <div class="row"><span class="pill">A</span><textarea name="b" rows="1" placeholder="Answer">${esc(c.back)}</textarea></div></div>`;
// edit boxes grow to fit long questions and answers
const fitBox = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
document.addEventListener('input', e => { if (e.target.matches?.('.edit-card textarea')) fitBox(e.target); });
const fitAll = () => requestAnimationFrame(() => document.querySelectorAll('.edit-card textarea').forEach(fitBox));

function loadScript(src) {
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
}

// ============================================================ FLASHCARDS (spaced repetition)
function schedule(card, grade) { // grade: 0 Again, 1 Hard, 2 Good, 3 Easy
  const c = { ...card };
  if (grade === 0) {
    c.reps = 0; c.lapses = (c.lapses || 0) + 1; c.interval_days = 0; c.ease = Math.max(1.3, c.ease - 0.2);
    c.due_at = new Date(Date.now() + 10 * 60000).toISOString();
  } else {
    c.reps = (c.reps || 0) + 1;
    let iv = c.reps === 1 ? (grade === 3 ? 3 : 1) : c.reps === 2 ? (grade === 1 ? 2 : grade === 3 ? 5 : 3)
      : Math.round(Math.max(1, c.interval_days) * c.ease * (grade === 1 ? 0.8 : grade === 3 ? 1.3 : 1));
    c.ease = Math.max(1.3, c.ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0));
    c.interval_days = iv;
    c.due_at = new Date(Date.now() + iv * 864e5).toISOString();
  }
  return c;
}
async function study(deckId, extraArg) {
  const isWeak = deckId === 'weak';
  const isStar = deckId === 'starred';
  const isGoal = deckId === 'goal';
  const goalTarget = isGoal ? Math.max(5, Math.min(100, +extraArg || 20)) : 0;
  const isSpecial = isWeak || isStar || isGoal;
  const all = await db.cards(isSpecial ? undefined : deckId);
  if (!all.length) return view({ title: 'Flashcards', back: 'notes', body: `<div class="card empty">${mascot('wave', 100)}<h2>No cards yet</h2><p>Scan some notes first!</p><button class="btn" data-go="scan">Scan notes</button></div>` });
  let queue = isWeak
    ? weakCardsOf(all).slice(0, 25)
    : isStar
    ? starredCardsOf(db.userId(), all)
    : isGoal
    ? shuffle([...all.filter(c => new Date(c.due_at) <= new Date()), ...all]).slice(0, Math.max(goalTarget * 2, all.length))
    : all.filter(c => new Date(c.due_at) <= new Date()).sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 30);
  if (isWeak && !queue.length) {
    return view({ title: 'Weak spots', back: 'home', body: `<div class="card empty">${mascot('cheer', 100)}<h2>No weak spots yet! 🎉</h2><p class="muted">You haven't missed any cards recently. Keep up the great reviews!</p><button class="btn" data-go="study">Study all cards</button></div>` });
  }
  if (isStar && !queue.length) {
    return view({ title: 'Starred cards', back: 'notes', body: `<div class="card empty">${mascot('think', 100)}<h2>No starred cards yet</h2><p class="muted">Tap ☆ on any card inside a deck or during review to bookmark it for exam review.</p><button class="btn" data-go="notes">Open My Notes</button></div>` });
  }
  let ahead = false;
  if (!queue.length) { queue = shuffle(all).slice(0, 10); ahead = true; }
  const started = new Date().toISOString(), t0 = Date.now();
  let i = 0, reviewed = 0, good = 0, lastMilestone = 0;
  const total = isGoal ? goalTarget : queue.length;
  const skey = 'study:' + (isGoal ? 'goal_' + goalTarget : deckId || 'all');
  const stitle = isWeak ? 'Weak spots drill' : isStar ? 'Starred cards' : isGoal ? `Goal: ${goalTarget} cards` : deckId ? ((await db.decks()).find(d => d.id === deckId)?.title || 'Flashcards') : (ahead ? 'Extra practice' : 'Your due cards');
  const show = () => {
    if (isGoal && good >= goalTarget) return finish();
    if (i >= queue.length) {
      if (isGoal && all.length) { queue = queue.concat(shuffle(all)); }
      else return finish();
    }
    const c = queue[i];
    const starred = isStarred(db.userId(), c.id);
    view({
      title: isWeak ? 'Weak spots' : isStar ? 'Starred' : isGoal ? `Goal: ${goalTarget} cards` : 'Flashcards', back: !isSpecial && deckId ? 'deck/' + deckId : (isGoal ? 'timer' : 'home'), buddyOn: true,
      body: `${isWeak && i === 0 ? `<div class="card sky center" style="font-size:14px">🔥 Drilling your weakest cards — let's master them!</div>` : isStar && i === 0 ? `<div class="card sky center" style="font-size:14px">⭐ Reviewing your bookmarked exam cards!</div>` : isGoal && i === 0 ? `<div class="card sky center" style="font-size:14px">🎯 Focus goal: remember <b>${goalTarget}</b> cards!</div>` : ahead && i === 0 ? `<div class="card sky center" style="font-size:14px">Nothing due right now — here's some extra practice! 💪</div>` : ''}
        <div class="counter row between" style="justify-content:center;gap:10px">
          <span class="pill">${isGoal ? `🎯 ${good} / ${goalTarget} remembered` : `${Math.min(i + 1, total)} / ${total}`}</span>
          <button class="star-btn ${starred ? 'on' : ''}" id="stCard" aria-label="Star card">${starred ? '⭐' : '☆'}</button>
        </div>
        <div class="flip card-in" id="fc"><div class="flip-in">
          <div class="face"><span class="tag pill">Question</span><h2>${esc(c.front)}</h2></div>
          <div class="face back"><span class="tag pill">Answer</span><p>${esc(c.back)}</p></div></div></div>
        <div class="tap-hint" id="hint">👆 Tap to flip</div>
        <div class="grades hidden" id="gr">
          <button class="g0" data-g="0">Again<small>&lt;10m</small></button><button data-g="1">Hard<small>soon</small></button>
          <button data-g="2">Good<small>later</small></button><button data-g="3">Easy<small>much later</small></button></div>`,
    });
    $('#stCard').onclick = () => {
      const on = toggleStar(db.userId(), c.id);
      const b = $('#stCard'); b.classList.toggle('on', on); b.textContent = on ? '⭐' : '☆';
      sfx.flip(); toast(on ? 'Starred ⭐' : 'Removed star');
    };
    $('#fc').onclick = () => { $('#fc').classList.toggle('on'); sfx.flip(); $('#hint').classList.add('hidden'); $('#gr').classList.remove('hidden'); };
    $$('#gr button').forEach(b => b.onclick = async e => {
      const g = +b.dataset.g;
      const next = schedule(c, g);
      db.saveCard(next);
      reviewed++; if (g > 0) good++;
      bumpQuest(db.userId(), ymd(), 'cards', 1);
      if (g > 0) bumpQuest(db.userId(), ymd(), 'right', 1);
      if (g === 0) queue.push(next); // see it again this session
      saveSession(db.userId(), { key: skey, kind: 'study', deckId: isSpecial ? null : (deckId || null), title: stitle, left: isGoal ? Math.max(0, goalTarget - good) : queue.length - (i + 1), total });
      if (g > 0) {
        addXp(10); floatText('+10 XP', e.clientX - 30, e.clientY - 30); sfx.correct(); buddy('good');
        if (isGoal) {
          const pctNow = Math.floor((good / goalTarget) * 4);
          if (pctNow > lastMilestone && pctNow < 4) {
            lastMilestone = pctNow;
            const m = $('.buddy-corner .mascot');
            if (m) { say(m, pctNow === 2 ? 'Halfway there! 🔥' : pctNow === 3 ? 'Almost done! 💪' : 'Great start! ⭐', 1500); burst(m, ['🎯', '⭐', '🔥']); }
          }
        }
      } else { sfx.wrong(); buddy('bad'); }
      $('#fc').classList.add('card-out-left');
      setTimeout(() => { i++; show(); }, 280);
    });
  };
  const finish = async () => {
    clearSession(db.userId(), skey);
    const minutes = (Date.now() - t0) / 60000;
    await db.logSession({ kind: 'review', started_at: started, minutes, cards_reviewed: reviewed, correct: good, total: reviewed, meta: { deck: isSpecial ? deckId : (deckId || null), goal: goalTarget || undefined } });
    if (isGoal) addXp(25);
    const streakMsg = await recordStudy();
    confetti(); sfx.done();
    view({
      title: isGoal ? 'Goal reached! 🎯' : 'Great job!', back: 'home',
      body: `<div class="card center">${mascot('cheer', 130)}<div class="result-big">${isGoal ? good : reviewed}</div><h2>${isGoal ? 'cards mastered (+25 bonus XP)' : 'cards reviewed'}</h2>
        <p class="muted">${good} remembered · ${Math.max(1, Math.round(minutes))} min</p>${streakMsg ? `<p><b>${esc(streakMsg)}</b></p>` : ''}</div>
        <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" data-go="quiz${!isSpecial && deckId ? '/' + deckId : ''}">Take a quiz</button></div>`,
    });
  };
  show();
}

// ============================================================ QUIZ (multiple choice from your cards)
function buildMCQ(pool, n) { return buildQuiz(pool, n); } // smart wrong answers: see brain.js
async function quiz(deckId) {
  const pool = await db.cards(deckId);
  const qs = buildMCQ(pool, 10);
  if (!qs) return view({ title: 'Quiz', back: deckId ? 'deck/' + deckId : 'home', body: `<div class="card empty">${mascot('wave', 100)}<h2>Need more cards</h2><p>A quiz needs at least 4 cards with different answers.</p><button class="btn" data-go="scan">Scan notes</button></div>` });
  runQuiz(qs, { title: 'Quiz', back: deckId ? 'deck/' + deckId : 'home', kind: 'quiz', meta: { deck: deckId || null } });
}
function runQuiz(qs, { title, back, kind, meta, timeLimitSec, onDone }) {
  const started = new Date().toISOString(), t0 = Date.now();
  let i = 0, score = 0; const wrong = [];
  let deadline = timeLimitSec ? Date.now() + timeLimitSec * 1000 : null, tInt = null;
  const show = () => {
    if (i >= qs.length) return end();
    const q = qs[i];
    view({
      title, back, showNav: !timeLimitSec, buddyOn: true,
      body: `<div class="row between" style="margin-bottom:8px"><div class="progress-bar" style="flex:1"><i style="width:${(i / qs.length) * 100}%"></i></div><span class="pill">${i + 1}/${qs.length}</span></div>
        ${deadline ? `<div class="center"><span class="chip" id="clock">⏱</span></div>` : ''}
        <div class="card"><div class="q-head">${esc(q.q)}</div></div>
        <div class="stagger">${q.opts.map((o, k) => `<button class="opt" data-k="${k}"><span class="letter">${'ABCD'[k]}</span><span>${esc(o)}</span><span class="mark"></span></button>`).join('')}</div>
        <button class="btn block hidden" id="nx">Next ${icon('play', 14)}</button>`,
    });
    if (deadline) tickClock();
    $$('.opt').forEach(b => b.onclick = e => {
      const k = +b.dataset.k;
      $$('.opt').forEach(x => x.disabled = true);
      const right = $$('.opt')[q.ans];
      right.classList.add('correct'); right.querySelector('.mark').innerHTML = icon('check', 22);
      if (k === q.ans) { score++; sfx.correct(); addXp(5); floatText('+5 XP', e.clientX - 20, e.clientY - 30); buddy('good'); }
      else { b.classList.add('wrong'); sfx.wrong(); wrong.push(q); buddy('bad'); }
      keepQuiz();
      $('#nx').classList.remove('hidden');
    });
    $('#nx').onclick = () => { i++; show(); };
  };
  const qkey = kind === 'quiz' ? 'quiz:' + (meta?.deck || 'all') : null;
  const keepQuiz = () => qkey && saveSession(db.userId(), { key: qkey, kind: 'quiz', deckId: meta?.deck || null, title: title || 'Quiz', done: i + 1, total: qs.length, left: qs.length - (i + 1) });
  const tickClock = () => {
    clearInterval(tInt);
    tInt = setInterval(() => {
      const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      const el = $('#clock'); if (el) el.textContent = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left <= 0) { clearInterval(tInt); toast("Time's up for this part!"); i = qs.length; end(); }
    }, 500);
  };
  const end = async () => {
    clearInterval(tInt);
    if (qkey) clearSession(db.userId(), qkey);
    const answered = Math.min(qs.length, i);
    const res = { score, total: qs.length, wrong, answered };
    if (onDone) return onDone(res);
    await db.logSession({ kind, started_at: started, minutes: (Date.now() - t0) / 60000, correct: score, total: qs.length, cards_reviewed: 0, meta });
    bumpQuest(db.userId(), ymd(), 'right', score);
    bumpQuest(db.userId(), ymd(), 'mode', 1);
    const streakMsg = await recordStudy();
    const pct = Math.round(100 * score / qs.length);
    if (pct >= 70) { confetti(); sfx.done(); }
    view({
      title: 'Quiz results', back,
      body: `<div class="card center">${mascot(pct >= 70 ? 'cheer' : 'happy', 120)}<div class="result-big">${score}/${qs.length}</div>
        <h2>${pct >= 90 ? 'Perfect-ish! 🌟' : pct >= 70 ? 'Great work!' : pct >= 50 ? 'Getting there!' : "Let's review these"}</h2>${streakMsg ? `<p><b>${esc(streakMsg)}</b></p>` : ''}
        ${meta?.deck ? `<button class="btn small ghost" id="chalBtn" style="margin-top:8px">⚔️ Challenge a classmate</button>` : ''}</div>
        ${wrong.length ? `<h2 style="margin:6px 0 10px">Review your mistakes</h2>${wrong.map(w => `<div class="card" style="padding:12px 14px"><b>${esc(w.q)}</b><div style="color:var(--blue);margin-top:4px">✔ ${esc(w.opts[w.ans])}</div></div>`).join('')}` : ''}
        <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" id="again">Try again</button></div>`,
    });
    $('#again').onclick = () => render();
    const chBtn = $('#chalBtn');
    if (chBtn && meta?.deck) chBtn.onclick = async () => {
      try {
        const code = await db.shareDeck(meta.deck);
        const base = (CONFIG.PUBLIC_APP_URL || (location.origin + location.pathname)).replace(/\/?$/, '/');
        const link = `${base}#challenge/${code}/${score}/${qs.length}/${encodeURIComponent(first())}`;
        const msg = `⚔️ ${first()} scored ${score}/${qs.length} on Study Buddy! Can you beat my score? ${link}`;
        if (navigator.share) await navigator.share({ title: 'Study Buddy Challenge ⚔️', text: msg, url: link }).catch(() => { copyText(msg); toast('Challenge link copied! ⚔️'); });
        else { copyText(msg); toast('Challenge link copied! Send it to a classmate ⚔️'); }
      } catch (e) { toast(e.message || 'Connect to internet to share a challenge.', 'error'); }
    };
  };
  show();
}

// ============================================================ MOCK EXAM (for every student)
async function mock() {
  const [decks, cards] = await Promise.all([db.decks(), db.cards()]);
  const count = id => cards.filter(c => c.deck_id === id).length;
  const ready = decks.filter(d => count(d.id) >= 1);
  if (cards.length < 4) {
    return view({
      title: 'Mock Exam', back: 'home',
      body: `<div class="card empty">${mascot('wave', 90)}<h2>Not enough cards yet</h2><p>A mock exam needs at least 4 flashcards. Scan or import your notes first!</p>
        <button class="btn" data-go="scan">${icon('camera', 16)} Add notes</button></div>`,
    });
  }
  view({
    title: 'Mock Exam', back: 'home',
    body: `<div class="card center">${mascot('cheer', 90)}<h2>Practice like it's the real test</h2><p class="muted">Questions are mixed from the decks you pick. You get 1 minute per question.</p></div>
      <h3 class="sec">Decks</h3>
      <div class="card list flat" id="dks">${ready.map(d => `<label class="check"><input type="checkbox" value="${d.id}" checked><span class="grow"><b>${esc(d.title)}</b><small class="muted">${count(d.id)} cards</small></span></label>`).join('')}</div>
      <label>Length</label><div class="seg" id="len"><button data-n="20" class="on">Quick · 20</button><button data-n="50">Long · 50</button><button data-n="100">Full · 100</button></div>
      <p class="muted small" id="avail"></p>
      <button class="btn block" id="start">${icon('play', 16)} Start mock exam</button>`,
  });
  const pool = () => { const ids = $$('#dks input:checked').map(i => i.value); return cards.filter(c => ids.includes(c.deck_id)); };
  const info = () => { const n = pool().length, want = +$('#len .on').dataset.n; $('#avail').textContent = n < 4 ? 'Pick decks with at least 4 cards in total.' : `${Math.min(n, want)} questions · about ${Math.min(n, want)} minutes`; };
  $$('#len button').forEach(b => b.onclick = () => { $$('#len button').forEach(x => x.classList.remove('on')); b.classList.add('on'); info(); });
  $('#dks').addEventListener('change', info); info();
  $('#start').onclick = () => {
    const qs = buildMCQ(pool(), +$('#len .on').dataset.n) || [];
    if (qs.length < 4) return toast('Pick decks with at least 4 cards in total.', 'error');
    const t0 = Date.now(), started = new Date().toISOString();
    runQuiz(qs, {
      title: 'Mock Exam', back: 'mock', kind: 'mock_let', timeLimitSec: qs.length * 60,
      onDone: async r => {
        const pct = Math.round(100 * r.score / r.total);
        await db.logSession({ kind: 'mock_let', started_at: started, minutes: (Date.now() - t0) / 60000, correct: r.score, total: r.total, meta: { exam: 'mock', pct } });
        await recordStudy();
        if (pct >= 75) { confetti(90); sfx.done(); }
        view({
          title: 'Mock Exam results', back: 'mock',
          body: `<div class="card center">${mascot(pct >= 75 ? 'cheer' : 'happy', 120)}<div class="result-big">${pct}%</div><h2>${pct >= 90 ? 'Excellent! 🌟' : pct >= 75 ? 'Passing pace! 🎓' : pct >= 60 ? 'Close — keep pushing!' : 'Lots to review — you got this!'}</h2>
            <p class="muted">${r.score} of ${r.total} correct${r.answered < r.total ? ` · time ran out after ${r.answered}` : ''}. Aim for 75% or more.</p></div>
            ${r.wrong.length ? `<h3 class="sec">Review these</h3><div class="stagger">${r.wrong.slice(0, 30).map(q => `<div class="card qa"><b>${esc(q.q)}</b><div class="muted">${esc(q.opts[q.ans])}</div></div>`).join('')}</div>` : ''}
            <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" data-go="mock">Try again</button></div>`,
        });
      },
    });
  };
}

// ============================================================ STUDY TIMER (Focus Center + 11 Offline Soundscapes)
const T = { mode: 'focus', focus: 25, brk: 5, long: 15, longOn: true, left: 25 * 60, running: false, cycles: 0, leaves: 0, startedAt: null, int: null, sound: 'off', segStart: null, subject: '', note: '' };
document.addEventListener('visibilitychange', () => { if (document.hidden && T.running && T.mode === 'focus') T.leaves++; });
async function timer() {
  const totalOf = () => (T.mode === 'focus' ? T.focus : T.mode === 'long' ? T.long : T.brk) * 60;
  const r = 118, c = 2 * Math.PI * r;
  view({
    title: 'Focus Center', back: 'home',
    right: `<button class="icon-btn ${T.sound !== 'off' ? 'on' : ''}" id="snd" aria-label="Focus sound">${icon('music')}</button>`,
    body: `<div class="center"><span class="chip on" id="tMode">${T.mode === 'focus' ? '🍅 Focus' : T.mode === 'long' ? '🌴 Long break' : '☕ Break'}</span> <span class="chip" id="tRound">Round ${T.cycles + 1}</span></div>
      <div class="timer-ring ${T.running ? 'running' : ''}" id="tr" style="width:270px;height:270px">
        <div class="ring" style="width:270px;height:270px"><svg width="270" height="270"><circle cx="135" cy="135" r="${r}" class="ring-bg" style="stroke-width:16"/>
        <circle cx="135" cy="135" r="${r}" class="ring-fg" id="tfg" style="stroke-width:16" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - T.left / totalOf())}"/></svg>
        <div class="ring-txt"><b id="tt">${mmss(T.left)}</b><small id="tSub">${T.mode === 'focus' ? 'Focus Time' : 'Break Time'}</small>
        <button class="btn" id="tp" style="width:58px;height:58px;padding:0;margin:10px auto 0;border-radius:50%">${icon(T.running ? 'pause' : 'play', 24)}</button></div></div>
        <div class="t-mascot" id="tMascot">${mascot(T.running ? (T.mode === 'focus' ? 'think' : 'sleepy') : 'happy', 84)}</div></div>
      <div class="card">
        <div class="row between"><b>🎧 Focus soundscape</b><small class="muted">11 offline sounds</small></div>
        <div class="sound-chips" id="scWrap">${SOUNDSCAPES.map(s => `<button type="button" class="chip ${T.sound === s.id ? 'on' : ''}" data-sc="${s.id}">${s.label}</button>`).join('')}</div>
        <div class="row" style="gap:10px;margin-top:10px"><small class="muted">🔊 Vol</small><input type="range" id="scVol" min="0.1" max="1" step="0.05" value="${prefs.ambientVol ?? 0.7}" style="flex:1;accent-color:var(--blue)"><small class="muted" id="scVolPct">${Math.round((prefs.ambientVol ?? 0.7) * 100)}%</small></div>
      </div>
      <div class="card">
        <b>🏷️ Session focus tag <small class="muted">(optional)</small></b>
        <div class="grid2" style="margin-top:6px">
          <input type="text" id="tSubj" placeholder="Subject (e.g. Math)" value="${esc(T.subject)}">
          <input type="text" id="tNote" placeholder="Goal note…" value="${esc(T.note)}">
        </div>
      </div>
      <div class="setting">🍅<div class="grow"><b id="tFocLbl">${T.focus} min focus</b><br><small class="muted" id="tBrkLbl">${T.brk} min break</small></div>
        <select id="preset" style="width:auto"><option value="15/3">Quick 15/3</option><option value="25/5">Pomodoro 25/5</option><option value="45/10">Deep 45/10</option><option value="50/10">Long 50/10</option><option value="custom">Custom…</option></select></div>
      <div class="setting hidden" id="custRow"><div class="grow"><b>Custom focus minutes</b></div><input type="number" id="custMin" min="5" max="120" value="${T.focus}" style="width:84px"></div>
      <div class="setting">${icon('check')}<div class="grow"><b>Long Break</b><br><small class="muted">(${T.long} min) every 4 rounds</small></div>
        <label class="switch"><input type="checkbox" id="lb" ${T.longOn ? 'checked' : ''}><span></span></label></div>
      <div class="row" style="gap:10px;margin-bottom:10px"><button class="btn white block" id="reset">Reset</button><button class="btn ghost block" id="skip">Skip</button><button class="btn small" data-go="ghost" style="white-space:nowrap">👻 Ghost</button></div>
      <p class="center muted" id="tLeaves" style="font-size:13px">Focus mode: leaving the app during focus is counted${T.leaves ? ` — left ${T.leaves}× this round` : ''}.</p>
      <div class="card sky" style="margin-top:14px">
        <b>🎯 Or study by card goal</b>
        <p class="muted small" style="margin:4px 0 10px">Study until you remember X cards — ${esc(M)} cheers at milestones (+25 bonus XP).</p>
        <div class="grid2" style="gap:8px">${[10, 20, 30, 50].map(n => `<button class="btn small white" data-go="study/goal/${n}">🎯 ${n} cards</button>`).join('')}</div>
      </div>`,
  });
  // Update all timer UI elements in place — zero screen reload, zero scroll jump!
  const syncTimerUI = () => {
    const tot = totalOf();
    const tt = $('#tt'), fg = $('#tfg'), tp = $('#tp'), tr = $('#tr'), tm = $('#tMode'), trnd = $('#tRound'), ts = $('#tSub'), tms = $('#tMascot'), tl = $('#tLeaves');
    if (tt) tt.textContent = mmss(T.left);
    if (fg) fg.style.strokeDashoffset = c * (1 - T.left / tot);
    if (tp) tp.innerHTML = icon(T.running ? 'pause' : 'play', 24);
    if (tr) tr.classList.toggle('running', T.running);
    if (tm) tm.textContent = T.mode === 'focus' ? '🍅 Focus' : T.mode === 'long' ? '🌴 Long break' : '☕ Break';
    if (trnd) trnd.textContent = `Round ${T.cycles + 1}`;
    if (ts) ts.textContent = T.mode === 'focus' ? (T.subject ? `Focus · ${T.subject}` : 'Focus Time') : 'Break Time';
    if (tms) tms.innerHTML = mascot(T.running ? (T.mode === 'focus' ? 'think' : 'sleepy') : 'happy', 84);
    if (tl) tl.textContent = `Focus mode: leaving the app during focus is counted${T.leaves ? ` — left ${T.leaves}× this round` : ''}.`;
    const fl = $('#tFocLbl'), bl = $('#tBrkLbl');
    if (fl) fl.textContent = `${T.focus} min focus`;
    if (bl) bl.textContent = `${T.brk} min break`;
  };
  T.syncUI = syncTimerUI;
  const knownPresets = ['15/3', '25/5', '45/10', '50/10'];
  const curKey = `${T.focus}/${T.brk}`;
  $('#preset').value = knownPresets.includes(curKey) ? curKey : 'custom';
  $('#custRow').classList.toggle('hidden', $('#preset').value !== 'custom');
  $('#preset').onchange = e => {
    if (T.running) return toast('Pause timer first to change duration.');
    const v = e.target.value;
    $('#custRow').classList.toggle('hidden', v !== 'custom');
    if (v === 'custom') {
      T.focus = Math.max(5, Math.min(120, +$('#custMin').value || 25));
      T.brk = Math.max(3, Math.round(T.focus / 5));
    } else {
      [T.focus, T.brk] = v.split('/').map(Number);
    }
    T.mode = 'focus'; T.left = T.focus * 60; syncTimerUI();
  };
  $('#custMin').onchange = () => {
    if (T.running) return;
    T.focus = Math.max(5, Math.min(120, +$('#custMin').value || 25));
    T.brk = Math.max(3, Math.round(T.focus / 5));
    T.mode = 'focus'; T.left = T.focus * 60; syncTimerUI();
  };
  $('#tSubj').oninput = e => { T.subject = e.target.value.trim(); if (T.mode === 'focus') $('#tSub').textContent = T.subject ? `Focus · ${T.subject}` : 'Focus Time'; };
  $('#tNote').oninput = e => { T.note = e.target.value.trim(); };
  $('#lb').onchange = e => T.longOn = e.target.checked;
  $('#tp').onclick = () => { T.running ? pauseTimer() : startTimer(); syncTimerUI(); };
  $('#reset').onclick = () => { pauseTimer(); T.mode = 'focus'; T.left = T.focus * 60; T.leaves = 0; syncTimerUI(); };
  $('#skip').onclick = () => { pauseTimer(); nextPhase(false); syncTimerUI(); };
  const setSound = id => {
    T.sound = id; ambient(id);
    $('#snd')?.classList.toggle('on', id !== 'off');
    $$('#scWrap [data-sc]').forEach(b => b.classList.toggle('on', b.dataset.sc === id));
    const label = SOUNDSCAPES.find(s => s.id === id)?.label || id;
    toast(id === 'off' ? 'Sound off' : `Soundscape: ${label}`);
  };
  $('#snd').onclick = () => setSound(T.sound === 'off' ? 'rain' : 'off');
  $$('#scWrap [data-sc]').forEach(b => b.onclick = () => setSound(b.dataset.sc));
  $('#scVol').oninput = e => { const v = +e.target.value; setAmbientVolume(v); $('#scVolPct').textContent = `${Math.round(v * 100)}%`; };
}
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function startTimer() {
  T.running = true; if (!T.segStart) { T.segStart = new Date().toISOString(); T.segSec = T.left; }
  const endAt = Date.now() + T.left * 1000;
  clearInterval(T.int);
  T.int = setInterval(() => {
    T.left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    const tt = $('#tt'), fg = $('#tfg');
    if (tt) tt.textContent = mmss(T.left);
    if (fg) { const total = (T.mode === 'focus' ? T.focus : T.mode === 'long' ? T.long : T.brk) * 60; fg.style.strokeDashoffset = fg.getAttribute('stroke-dasharray') * (1 - T.left / total); }
    document.title = T.running ? `${mmss(T.left)} · Study Buddy` : 'Study Buddy';
    if (T.left <= 0) { pauseTimer(); nextPhase(true); if (route()[0] === 'timer') T.syncUI?.(); }
  }, 250);
}
function pauseTimer() { T.running = false; clearInterval(T.int); document.title = 'Study Buddy'; }
async function nextPhase(completed) {
  if (T.mode === 'focus') {
    const minutes = completed ? T.focus : (T.segSec - T.left) / 60;
    if (minutes >= 1) {
      await db.logSession({ kind: 'timer', started_at: T.segStart || new Date().toISOString(), minutes, focus_leaves: T.leaves, meta: { completed, preset: `${T.focus}/${T.brk}`, subject: T.subject || undefined, note: T.note || undefined } });
      if (minutes >= 5) await recordStudy();
    }
    if (completed) { T.cycles++; bumpQuest(db.userId(), ymd(), 'mode', 1); confetti(); sfx.done(); addXp(25); awardCoins(db.userId(), 20, 'Focus round completed'); notify('Focus round done! 🎉', 'Take a break — you earned it.'); toast('Focus round done! +25 XP · +20 🪙'); }
    T.mode = T.longOn && T.cycles && T.cycles % 4 === 0 ? 'long' : 'break';
    T.left = (T.mode === 'long' ? T.long : T.brk) * 60;
  } else {
    if (completed) { sfx.correct(); notify('Break over!', 'Back to focus 💪'); }
    T.mode = 'focus'; T.left = T.focus * 60;
  }
  T.leaves = 0; T.segStart = null;
}

// ============================================================ STREAKS / PROGRESS
async function recordStudy() {
  const today = ymd();
  if (P.last_study_date === today) return '';
  let { streak = 0, best_streak = 0, streak_freezes = 0 } = P;
  const gap = P.last_study_date ? daysBetween(P.last_study_date, today) : 99;
  let msg;
  if (gap === 1) { streak++; msg = `🔥 ${streak}-day streak!`; }
  else if (gap === 2 && streak_freezes > 0) { streak++; streak_freezes--; msg = `🧊 Streak freeze used — your ${streak}-day streak is safe!`; }
  else { streak = 1; msg = '🔥 New streak started!'; }
  if (streak % 7 === 0 && streak_freezes < 2) { streak_freezes++; msg += ' You earned a streak freeze 🧊'; }
  best_streak = Math.max(best_streak, streak);
  const patch = { streak, best_streak, streak_freezes, last_study_date: today };
  await db.updateProfile(patch); Object.assign(P, patch);
  db.logEvent('streak', { streak });
  return msg;
}
function addXp(n) {
  const xp = (db.demo ? (P.xp || 0) : db.localXp()) + n;
  P.xp = xp; db.updateProfile({ xp });
  const up = checkLevelUp(db.userId(), xp);
  if (up.leveledUp) {
    confetti(70); sfx.done();
    toast(`🎉 Level Up! Lv. ${up.level} (${up.stage.title}) · +${up.bonusCoins} 🪙`);
  }
}
async function progress() {
  const [ss, cards, decks] = await Promise.all([db.sessions(90), db.cards(), db.decks()]);
  const days = new Set(ss.map(s => ymd(new Date(s.started_at))));
  const now = new Date(), monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
  const perDay = week.map(d => Math.round(ss.filter(s => ymd(new Date(s.started_at)) === ymd(d)).reduce((a, s) => a + +s.minutes, 0)));
  const maxDay = Math.max(15, ...perDay);
  const weekMin = perDay.reduce((a, b) => a + b, 0);
  const totalMin = Math.round(ss.reduce((a, s) => a + +s.minutes, 0));
  const reviewed = ss.reduce((a, s) => a + s.cards_reviewed, 0);
  const qz = ss.filter(s => s.kind === 'quiz'), qt = qz.reduce((a, s) => a + s.total, 0);
  const quizPct = qt ? Math.round(100 * qz.reduce((a, s) => a + s.correct, 0) / qt) : null;
  const mastered = cards.filter(c => c.interval_days >= 21).length;
  const heat = buildHeatmap(ss, ymd);
  const weakAll = weakCardsOf(cards);
  const badges = [
    ['📝', 'First deck', decks.length > 0], ['🔥', '3-day streak', P.best_streak >= 3], ['🏆', '7-day streak', P.best_streak >= 7],
    ['⭐', '100 cards', reviewed >= 100], ['👑', 'Quiz ace', qz.some(s => s.total && s.correct === s.total)], ['⏰', 'Alarm hero', ss.some(s => s.kind === 'alarm')],
    ['🍅', '4 pomodoros', ss.filter(s => s.kind === 'timer' && s.meta?.completed).length >= 4], ['🧩', 'Match master', ss.some(s => s.meta?.game === 'match')], ['🎓', 'Mock exam', ss.some(s => s.kind === 'mock_let')],
  ];
  const weak = decks.map(d => { const cs = cards.filter(c => c.deck_id === d.id); return { d, lapses: cs.reduce((a, c) => a + (c.lapses || 0), 0), n: cs.length }; })
    .filter(x => x.lapses > 0).sort((a, b) => b.lapses - a.lapses).slice(0, 3);
  const hm = m => m >= 60 ? `${Math.round(m / 6) / 10}h` : `${m}m`;
  const ss7 = ss.filter(s => Date.now() - new Date(s.started_at) < 7 * 864e5);
  const userTasks = getTasks(db.userId());
  const wkHtml = wk => `<div class="row between" style="margin-bottom:6px"><b>📅 Weekly Challenges</b><span class="pill">${wk.list.filter(x => x.done).length}/${wk.list.length} done</span></div>
    ${wk.list.map(c => `<div class="quest-row ${c.done ? 'done' : ''}">
      <span class="q-em">${c.emoji}</span>
      <div class="grow"><b style="font-size:14px">${esc(c.title)}</b><small class="muted" style="margin-left:6px">${c.cur}/${c.target}</small>
        <div class="q-bar"><div class="q-fill" style="width:${Math.round(100 * c.cur / c.target)}%"></div></div></div>
      ${c.claimed ? '<span class="pill">✓ Done</span>' : c.done ? `<button class="btn small" data-wkc="${c.id}">Claim</button>` : `<span class="muted small">+${c.xp}XP</span>`}
    </div>`).join('')}`;
  view({
    title: 'Progress',
    body: `<div class="card streak-hero">${flame(72)}<div class="num">${P.streak || 0}</div><b>day streak</b>
      <p class="muted small">${P.streak ? "You're doing great!" : 'Study today to light the flame!'} · Best ${P.best_streak || 0} · 🧊 ${P.streak_freezes || 0} freeze${P.streak_freezes === 1 ? '' : 's'}</p>
      <div class="week">${week.map(d => `<div>${d.toLocaleDateString([], { weekday: 'narrow' })}<div class="dot ${days.has(ymd(d)) ? 'on' : ''} ${ymd(d) === ymd() ? 'today' : ''}">${days.has(ymd(d)) ? icon('check', 14) : ''}</div></div>`).join('')}</div></div>
      <div class="card"><div class="row between"><b>This week</b><span class="pill">${hm(weekMin)}</span></div>
        <div class="chart">${perDay.map((m, i) => `<div class="bar-col"><i style="height:${Math.max(3, (m / maxDay) * 100)}%;animation-delay:${i * 50}ms" title="${m} min"></i><small>${week[i].toLocaleDateString([], { weekday: 'narrow' })}</small></div>`).join('')}</div></div>
      <section class="card" id="wkCard">${wkHtml(getWeeklyChallenges(db.userId(), ss7, userTasks))}</section>
      <div class="card"><div class="row between"><b>12-week study heatmap</b><span class="pill">${heat.activeDays} active day${heat.activeDays === 1 ? '' : 's'}</span></div>
        <div class="hm-wrap"><div class="hm-grid">${heat.cells.map((c, idx) => `<button type="button" class="hm-cell ${c.level ? 'l' + c.level : ''} ${c.future ? 'fut' : ''} ${c.isToday ? 'today' : ''}" data-hm="${idx}" title="${c.label}: ${c.minutes} min, ${c.cards} cards" aria-label="${c.label}: ${c.minutes} minutes"></button>`).join('')}</div>
        <div class="hm-foot"><span id="hmTip">Tap a square to see that day</span><span class="hm-leg">Less <i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</span></div></div></div>
      <div class="grid2 stats4">
        <div class="card mini col"><b>${hm(totalMin)}</b><small>studied (90 days)</small></div>
        <div class="card mini col"><b>${reviewed}</b><small>cards reviewed</small></div>
        <div class="card mini col"><b>${quizPct ?? '—'}${quizPct != null ? '%' : ''}</b><small>quiz average</small></div>
        <div class="card mini col"><b>${mastered}</b><small>cards mastered</small></div>
      </div>
      <button class="btn white block" id="shareStatsBtn" style="margin-bottom:14px">📸 Share my stats card</button>
      <div class="row between"><h3 class="sec" style="margin:6px 0">Achievements</h3><button class="btn small ghost" data-go="achievements">View all 16 🏆</button></div>
      <div class="badges stagger">${badges.map(([e, l, got]) => `<div class="badge ${got ? 'got' : ''}"><span class="b-ic">${e}</span>${l}</div>`).join('')}</div>
      ${(weak.length || weakAll.length) ? `<h3 class="sec">Needs more practice</h3><div class="card list">
        ${weakAll.length ? `<button class="lrow" data-go="study/weak"><span class="lic">${icon('bolt', 18)}</span><span class="grow"><b>Drill all weak spots</b><small>${weakAll.length} tricky card${weakAll.length === 1 ? '' : 's'} across your decks</small></span><span class="pill">🔥 Drill</span></button>` : ''}
        ${weak.map(w => `<button class="lrow" data-go="study/${w.d.id}"><span class="lic">${icon('cards', 18)}</span><span class="grow"><b>${esc(w.d.title)}</b><small>${w.lapses} slips across ${w.n} cards</small></span>${icon('chevron', 18, 'muted')}</button>`).join('')}</div>` : ''}`,
  });
  const bindWk = () => {
    const box = $('#wkCard');
    if (!box) return;
    $$('[data-wkc]', box).forEach(b => b.onclick = () => {
      const r = claimWeeklyChallenge(db.userId(), b.dataset.wkc, ss7, userTasks);
      if (!r) return;
      addXp(r.xp); confetti(55); sfx.done();
      toast(`🎉 Weekly challenge: +${r.xp} XP · +${r.coins} 🪙`);
      box.innerHTML = wkHtml(getWeeklyChallenges(db.userId(), ss7, userTasks));
      bindWk();
    });
  };
  bindWk();
  $$('[data-hm]').forEach(b => b.onclick = () => {
    const c = heat.cells[+b.dataset.hm];
    if (c) $('#hmTip').textContent = `${c.label}: ${c.minutes} min · ${c.cards} card${c.cards === 1 ? '' : 's'}`;
  });
  $('#shareStatsBtn').onclick = async () => {
    const xp = db.demo ? (P.xp || 0) : db.localXp();
    const url = await renderStatsCardPng({
      name: P.full_name || first(), mascotSvg: mascot('cheer', 290),
      streak: P.streak || 0, bestStreak: P.best_streak || 0,
      mastered, totalMin, quizPct, activeDays: heat.activeDays, xp,
    });
    const m = modal(`<div class="center"><h2>Your Study Card 📸</h2>
      <img src="${url}" alt="Study Buddy Stats Card" style="width:100%;max-width:300px;border-radius:18px;border:2.5px solid var(--line);margin:10px auto;display:block">
      <div class="grid2"><button class="btn white" data-close>Close</button><button class="btn" id="dlCard">${icon('download', 16)} Save PNG</button></div></div>`);
    $('#dlCard', m.el).onclick = () => {
      const a = document.createElement('a'); a.href = url; a.download = `studybuddy-stats-${ymd()}.png`; a.click();
      toast('Stats card saved! 📸'); m.close();
    };
  };
}

// ============================================================ MATCH GAME (tap a question, then its answer)
async function match(deckId) {
  const back = deckId ? 'deck/' + deckId : 'home';
  const pool = (await db.cards(deckId)).filter(c => c.front.length <= 140 && c.back.length <= 140);
  if (pool.length < 3) return view({ title: 'Match', back, body: `<div class="card empty">${mascot('wave', 90)}<h2>Need more cards</h2><p>Match needs at least 3 short cards.</p><button class="btn" data-go="scan">Add notes</button></div>` });
  const pairs = shuffle(pool).slice(0, 6), n = pairs.length;
  const tiles = shuffle(pairs.flatMap((c, i) => [{ id: i, side: 'q', text: c.front }, { id: i, side: 'a', text: c.back }]));
  const bestKey = 'sb_match_best_' + (deckId || 'all');
  let best = null; try { best = +localStorage.getItem(bestKey) || null; } catch { }
  view({
    title: 'Match', back, buddyOn: true,
    body: `<div class="row between" style="margin-bottom:10px"><span class="pill" id="mt">⏱ 0.0s</span><span class="pill">${best ? `Best ${best.toFixed(1)}s` : 'Tap a pair!'}</span><span class="pill" id="mc">0/${n}</span></div>
      <div class="match-grid">${tiles.map((t, k) => `<button class="tile ${t.side}${t.text.length > 70 ? ' long' : ''}" data-k="${k}"><span>${esc(t.text)}</span></button>`).join('')}</div>
      <p class="center muted small">Tap a question 🟦 then its answer ⬜.</p>`,
  });
  const t0 = Date.now(), started = new Date().toISOString();
  const clock = setInterval(() => { const el = $('#mt'); if (!el) return clearInterval(clock); el.textContent = `⏱ ${((Date.now() - t0) / 1000).toFixed(1)}s`; }, 100);
  let sel = null, done = 0, miss = 0;
  $$('.tile').forEach(b => b.onclick = () => {
    const t = tiles[+b.dataset.k];
    if (b.classList.contains('done')) return;
    if (!sel) { sel = b; b.classList.add('sel'); sfx.flip(); return; }
    if (sel === b) { b.classList.remove('sel'); sel = null; return; }
    const s = tiles[+sel.dataset.k];
    if (s.id === t.id && s.side !== t.side) {
      [sel, b].forEach(x => { x.classList.remove('sel'); x.classList.add('done'); });
      done++; sfx.correct(); buddy('good'); $('#mc').textContent = `${done}/${n}`;
      if (done === n) finish();
    } else {
      miss++; sfx.wrong(); buddy('bad');
      [sel, b].forEach(x => { x.classList.remove('sel'); x.classList.add('nope'); setTimeout(() => x.classList.remove('nope'), 450); });
    }
    sel = null;
  });
  const finish = async () => {
    clearInterval(clock);
    const secs = (Date.now() - t0) / 1000;
    const isBest = !best || secs < best;
    if (isBest) try { localStorage.setItem(bestKey, secs.toFixed(1)); } catch { }
    addXp(5 * n);
    await db.logSession({ kind: 'review', started_at: started, minutes: secs / 60, cards_reviewed: n, correct: n, total: n + miss, meta: { game: 'match', deck: deckId || null, seconds: +secs.toFixed(1) } });
    const msg = await recordStudy();
    confetti(); sfx.done();
    setTimeout(() => view({
      title: 'Match', back,
      body: `<div class="card center">${mascot('cheer', 110)}<div class="result-big">${secs.toFixed(1)}s</div><h2>${isBest ? 'New best time! 🏆' : 'All matched!'}</h2>
        <p class="muted">${miss ? `${miss} wrong tap${miss > 1 ? 's' : ''}` : 'Perfect — no wrong taps!'} · +${5 * n} XP</p>${msg ? `<p><b>${esc(msg)}</b></p>` : ''}</div>
        <div class="grid2"><button class="btn white" data-go="${back}">Done</button><button class="btn" id="again">Play again</button></div>`,
    }) || ($('#again').onclick = () => match(deckId)), 500);
  };
}

// ============================================================ SHARE
async function share(deckId) {
  const decks = await db.decks();
  const d = decks.find(x => x.id === deckId);
  if (!d) return go('notes');
  loading('Making a share code…');
  const code = await db.shareDeck(deckId);
  db.logEvent('deck_shared', { title: d.title, code });
  const link = `${location.origin}${location.pathname}#import/${code}`;
  view({
    title: 'Share Study Set', back: 'deck/' + deckId,
    body: `<p class="center">Share <b>${esc(d.title)}</b> with classmates!</p>
      <div class="qr-box" id="qr">${mascot('happy', 90)}</div>
      <div class="code-big">${code}</div><p class="center muted" style="margin-top:4px">Classmates scan the QR, open the link, or type this code in My Notes.</p>
      <button class="btn block" id="copy" style="margin-bottom:10px">${icon('link', 18)} Copy Link</button>
      ${navigator.share ? `<button class="btn white block" id="ns">${icon('share', 18)} Send to group chat</button>` : ''}`,
  });
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied!'); sfx.correct(); } catch { prompt('Copy this link:', link); } };
  if ($('#ns')) $('#ns').onclick = () => navigator.share({ title: d.title, text: `Study "${d.title}" with me on ${CONFIG.APP_NAME}! Code: ${code}`, url: link }).catch(() => { });
  try {
    await loadScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js');
    const qr = window.qrcode(0, 'M'); qr.addData(link); qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch { /* offline: code + link still work */ }
}
async function importScreen(code) {
  if (!code) return go('notes');
  loading('Adding the shared deck…');
  const b = busy('Adding the shared deck…', 'Code ' + code);
  try { const id = await db.importDeck(code); await b.done(); confetti(); toast('Deck added to your notes!'); go('deck/' + id); }
  catch (e) { await b.done(false); toast(e.message, 'error'); go('notes'); }
}

// ============================================================ REPORT A PROBLEM / CONTACT THE DEVELOPER
function appInfo() {
  let v = 'web';
  try { if (nativeHas('appVersion')) v = 'Android app ' + window.AndroidApp.appVersion(); } catch { }
  return `${CONFIG.APP_NAME} (${v}) · ${location.hash || '#home'} · ${innerWidth}x${innerHeight} · ${navigator.onLine === false ? 'offline' : 'online'}\n${navigator.userAgent}`;
}
function reportModal(kind = 'bug') {
  const KINDS = [['bug', '🐞 Something is broken'], ['idea', '💡 Idea'], ['question', '❓ Question'], ['other', '💬 Other']];
  const m = modal(`<div class="center">${mascot('happy', 76)}<h2>Report or message the developer</h2>
      <p class="muted small" style="margin-top:4px">Tell ${esc(CONFIG.CREATOR)} what happened. Your message goes to Facebook Messenger or Gmail.</p></div>
    <div class="chips wrap-chips" id="rk">${KINDS.map(([k, l]) => `<button type="button" class="chip ${k === kind ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
    <label for="rmsg">Your message</label>
    <textarea id="rmsg" rows="5" maxlength="2000" placeholder="What happened? What were you doing when it happened?"></textarea>
    <button class="btn block fb-btn" id="rfb">${icon('chat', 18)} Message on Facebook</button>
    <button class="btn white block" id="rmail" style="margin-top:10px">${icon('mail', 18)} Send email</button>
    <p class="muted small center" style="margin:10px 0 0">Facebook can't fill in your message, so we copy it for you: just paste it in the chat.<br>Email: <b>${esc(CONFIG.CONTACT_EMAIL)}</b></p>`);
  let k = kind;
  $$('#rk [data-k]', m.el).forEach(b => b.onclick = () => { k = b.dataset.k; $$('#rk [data-k]', m.el).forEach(x => x.classList.toggle('on', x === b)); });
  const label = () => KINDS.find(x => x[0] === k)[1].replace(/^\S+\s/, '');
  const text = () => {
    const msg = $('#rmsg', m.el).value.trim();
    return `[${CONFIG.APP_NAME}] ${label()}\nFrom: ${P?.full_name || 'Student'}${P?.school ? ' · ' + P.school : ''}\n\n${msg || '(no message)'}\n\n— ${appInfo()}`;
  };
  $('#rfb', m.el).onclick = () => {
    const copied = copyText(text());                              // copy first, still inside the tap
    db.logEvent('report_sent', { via: 'facebook', kind: k });
    toast(copied ? 'Message copied! Paste it in Messenger 📋' : 'Opening Facebook…');
    openLink(CONFIG.CONTACT_FACEBOOK);                            // open now, or the browser blocks the new tab
  };
  $('#rmail', m.el).onclick = () => {
    db.logEvent('report_sent', { via: 'email', kind: k });
    openLink(`mailto:${CONFIG.CONTACT_EMAIL}?subject=${encodeURIComponent(`[${CONFIG.APP_NAME}] ${label()}`)}&body=${encodeURIComponent(text())}`);
  };
}
const reportRow = () => `<button class="lrow" data-report><span class="lic">🐞</span><span class="grow"><b>Report a problem</b><small>Message the developer on Facebook or Gmail</small></span>${icon('chevron', 18, 'muted')}</button>`;
document.addEventListener('click', e => {
  if (e.target.closest?.('[data-fb]')) { e.preventDefault(); openLink(CONFIG.CONTACT_FACEBOOK); }
  else if (e.target.closest?.('[data-mail]')) { e.preventDefault(); openLink(`mailto:${CONFIG.CONTACT_EMAIL}?subject=${encodeURIComponent(CONFIG.APP_NAME)}`); }
});
document.addEventListener('click', e => { if (e.target.closest?.('[data-checkupd]')) { e.preventDefault(); toast('Checking for updates…'); Promise.resolve(checkNow()).then(() => { if (!native() && !document.querySelector('.upd-banner')) setTimeout(() => !document.querySelector('.upd-banner') && toast(`You have the newest Study Buddy (${CONFIG.APP_VERSION}) 🎉`), 1200); }); } });
document.addEventListener('click', e => { const b = e.target.closest?.('[data-report]'); if (b) { e.preventDefault(); reportModal(b.dataset.report || 'bug'); } });

// ============================================================ PROFILE
async function profile() {
  const [cards, decks] = await Promise.all([db.cards(), db.decks()]);
  const xp = db.demo ? (P.xp || 0) : db.localXp();
  const lv = levelFromXp(xp);
  const stage = evolutionStage(lv.level);
  const prog = getProgression(db.userId());
  const roleTxt = P.role === 'admin' ? '🛡️ Admin' : '📚 Student';
  view({
    title: 'Profile', right: `<button class="icon-btn" data-go="settings" aria-label="Settings">${icon('gear')}</button>`,
    body: `<div class="card center profile-card">${mascot('wink', 88)}<h2>${esc(P.full_name || 'Student')}</h2>
        <div class="muted small">${esc(P.school || 'No school set')}${P.major ? ' · ' + esc(P.major) : ''}${P.year_level ? ' · ' + esc(P.year_level) : ''}</div>
        <div style="margin-top:8px;display:flex;gap:6px;justify-content:center;flex-wrap:wrap"><span class="chip on">${roleTxt}</span><span class="chip">Lv.${lv.level} · ${stage.badge} ${stage.title}</span></div></div>
      <div class="grid2 stats4">
        <div class="card mini col"><b>🔥 ${P.streak || 0}</b><small>day streak</small></div>
        <div class="card mini col"><b>⭐ ${xp}</b><small>XP · Lv.${lv.level}</small></div>
        <div class="card mini col"><b>🪙 ${prog.coins}</b><small>study coins</small></div>
        <div class="card mini col"><b>${decks.length}/${cards.length}</b><small>decks / cards</small></div>
      </div>
      <div class="card list">
        ${P.role === 'admin' ? `<a class="lrow" href="admin.html"><span class="lic">${icon('shield', 18)}</span><span class="grow"><b>Admin Dashboard</b><small>Users, live activity, analytics & CSV</small></span>${icon('chevron', 18, 'muted')}</a>` : ''}
        <button class="lrow" data-go="universe"><span class="lic">🪐</span><span class="grow"><b>Study Universe</b><small>Knowledge galaxy & ${esc(M)} evolution</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="room"><span class="lic">🛋️</span><span class="grow"><b>${esc(M)}'s Study Room</b><small>Spend ${prog.coins} coins on cozy room decor</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="wardrobe"><span class="lic">${icon('sparkle', 18)}</span><span class="grow"><b>${esc(M)}'s Wardrobe</b><small>Spend ${availableXp(db.userId(), xp)} XP on outfits</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="planner"><span class="lic">📋</span><span class="grow"><b>Study Planner & Rescue</b><small>Tasks, checklists & step-by-step plans</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="vault"><span class="lic">🧠</span><span class="grow"><b>Brain Vault & Notes</b><small>Rich notes, tags & instant search</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="achievements"><span class="lic">🏆</span><span class="grow"><b>Achievements Gallery</b><small>16 achievements across 4 rarities</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="settings"><span class="lic">${icon('gear', 18)}</span><span class="grow"><b>Settings</b><small>Account, alarm, dark mode, sounds</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="progress"><span class="lic">${icon('chart', 18)}</span><span class="grow"><b>Progress & weekly challenges</b><small>Streak, heatmap & shareable card</small></span>${icon('chevron', 18, 'muted')}</button>
        ${reportRow()}
      </div>
      <button class="btn danger block" id="out">${icon('logout', 18)} Log out</button>`,
  });
  // Secret admin door: tap Grabby 5 times quickly (admins only)
  let taps = 0, tapTimer;
  app.querySelector('.profile-card .mascot')?.addEventListener('mascot-tap', () => {
    taps++; clearTimeout(tapTimer); tapTimer = setTimeout(() => taps = 0, 1500);
    if (taps >= (CONFIG.ADMIN_SHORTCUT_TAPS || 5)) { taps = 0; openAdminDoor(); }
  });
  $('#out').onclick = logout;
}
async function logout() { stopAudioStudy(); stopBlitz(); stopLiveCam(); stopRescueTimer(); stopGhostTimer(); setMascotAccessory('cap'); await db.logEvent('logged_out'); await db.signOut(); P = null; location.hash = ''; authScreen(); }

// ============================================================ SETTINGS
async function settings() {
  const sw = (id, on, label, sub) => `<label class="lrow"><span class="grow"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span></span></span></label>`;
  const np = nameParts();
  view({
    title: 'Settings', back: 'profile',
    right: `<button class="icon-btn" id="save-top" aria-label="Save changes">${icon('check')}</button>`,
    body: `
      <h3 class="sec">Account</h3>
      <div class="card">
        <div class="grid2"><div><label for="pfn1" style="margin-top:0">First name</label><input type="text" id="pfn1" value="${esc(np.first_name)}" placeholder="First name" autocomplete="given-name"></div><div><label for="pln1" style="margin-top:0">Last name</label><input type="text" id="pln1" value="${esc(np.last_name)}" placeholder="Last name" autocomplete="family-name"></div></div>
        <label for="pmi1">Middle initial <small class="muted">(optional)</small></label><input type="text" id="pmi1" maxlength="4" value="${esc(np.middle_initial)}" placeholder="M.I." style="max-width:120px">
        <label for="psc">School</label>${schoolField('psc', P.school)}
        <label for="py">Year level</label><select id="py">${[...new Set([...YEAR_LEVELS, P.year_level || ''])].map(y => `<option value="${esc(y)}" ${P.year_level === y ? 'selected' : ''}>${esc(y || 'Select your year level')}</option>`).join('')}</select>
        <label for="pmaj">Course / Program / Strand</label><input type="text" id="pmaj" list="sb-courses" value="${esc(P.major || '')}" placeholder="e.g. BSIT, BSN, STEM, ABM">${courseDatalist()}
        <div class="muted small" style="margin-top:10px">Email: ${esc(P.email || '')}</div>
      </div>
      <h3 class="sec">Study</h3>
      <div class="card">
        <label for="pg" style="margin-top:0">Daily goal (cards)</label><input type="number" id="pg" min="5" max="300" inputmode="numeric" value="${P.daily_goal}" placeholder="e.g. 20">
      </div>
      <h3 class="sec">⏰ Surprise alarm</h3>
      <div class="card">
        <div class="list flat" style="margin-bottom:8px">
          ${sw('pAlarmOn', isAlarmEnabled(), '⏰ Enable surprise alarms', 'Turn off completely to stop all surprise alarms')}
          ${sw('pWeakAlarm', prefs.weakAlarm !== false, '🧠 Prioritize weak cards', 'Test your hardest & due cards first when the alarm rings')}
        </div>
        <div id="alarmOpts" class="${isAlarmEnabled() ? '' : 'alarm-dim'}">${alarmFields()}
          <div class="grid2" style="margin-top:12px"><button class="btn small white" id="perm">${icon('bell', 16)} Notifications</button><button class="btn small ghost" id="testA">Test alarm</button></div>
        </div>
      </div>
      <h3 class="sec">🔊 Alarm sound</h3>
      <div class="card" data-tour="ringtone">
        <div class="rt-list">${RINGTONES.map(r => `<label class="rt ${prefs.ringtone === r.id ? 'on' : ''}"><input type="radio" name="rt" value="${r.id}" ${prefs.ringtone === r.id ? 'checked' : ''}>
          <span class="rt-name"><b>${r.name}</b><small>${esc(r.desc)}</small></span><button type="button" class="icon-btn sm rt-play" data-play="${r.id}" aria-label="Play ${esc(r.name)}">${icon('play', 14)}</button></label>`).join('')}
          ${nativeHas('pickRingtone') ? `<label class="rt ${prefs.ringtone.startsWith('uri:') ? 'on' : ''}"><input type="radio" name="rt" value="phone" ${prefs.ringtone.startsWith('uri:') ? 'checked' : ''}>
          <span class="rt-name"><b>📱 Phone sound</b><small id="rtPhone">${esc(prefs.ringtoneName || 'Pick any ringtone or alarm on your phone')}</small></span><button type="button" class="btn small white" id="rtPick">Choose</button></label>` : ''}</div>
        <div class="list flat">${sw('pLoud', prefs.loud !== false, '📢 Extra loud', native() ? 'Turns the alarm volume to MAX and keeps it there until you answer' : 'Plays at full volume. Keep your sound on!')}</div>
        ${nativeHas('alarmHealth') ? `<div id="health" class="health"></div>` : `<p class="muted small">💡 In the browser, alarms ring only while ${esc(CONFIG.APP_NAME)} is open. Install the Android app so ${esc(M)} rings on your lock screen, even when the app is closed.</p>`}
      </div>
      <h3 class="sec">🔔 Study reminders</h3>
      <div class="card">
        <label style="margin-top:0">Remind me to study every</label>
        <div class="seg" id="rem">${[[0, 'Off'], [1, '1 hr'], [2, '2 hrs'], [3, '3 hrs'], [4, '4 hrs']].map(([v, l]) => `<button type="button" data-v="${v}" class="${(+prefs.remindEvery || 0) === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <small class="muted">${esc(M)} reminds you about drafts, unfinished work, due cards, your goal and your streak${native() ? '' : ' (in the browser, only while the app is open)'}.</small>
        <div class="grid2"><div><label for="qf">Quiet from</label><input type="time" id="qf" value="${esc(prefs.quietFrom || '21:30')}"></div><div><label for="qt">Until</label><input type="time" id="qt" value="${esc(prefs.quietTo || '07:00')}"></div></div>
      </div>
      <button class="btn block" id="save" style="margin-top:6px">${icon('check', 18)} Save changes</button>
      <p class="center muted small" style="margin:6px 0 0">Sounds, reminders and the switches below save right away.</p>
      <h3 class="sec">🎓 Help</h3>
      <div class="card list">
        <button class="lrow" id="tourBtn"><span class="lic lic-buddy">${mascot('wave', 34)}</span><span class="grow"><b>Replay ${esc(M)}'s tutorial</b><small>Take the guided tour again</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" id="tipsBtn"><span class="lic">💡</span><span class="grow"><b>Show tips again</b><small>${esc(M)} explains each screen the next time you open it</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-checkupd><span class="lic">🔄</span><span class="grow"><b>Check for updates</b><small>You have version ${esc((() => { try { return nativeHas('appVersion') ? window.AndroidApp.appVersion() : CONFIG.APP_VERSION; } catch { return CONFIG.APP_VERSION; } })())}</small></span>${icon('chevron', 18, 'muted')}</button>
        ${reportRow()}
        <button class="lrow" data-fb><span class="lic">${icon('chat', 18)}</span><span class="grow"><b>Contact the developer</b><small>${esc(CONFIG.CREATOR)} on Facebook · ${esc(CONFIG.CONTACT_EMAIL)}</small></span>${icon('chevron', 18, 'muted')}</button>
      </div>
      <h3 class="sec">App</h3>
      <div class="card list">
        ${sw('pDark', prefs.dark, '🌙 Dark mode', 'Easier on the eyes at night')}
        ${sw('pSound', prefs.sound, '🔊 Sounds', 'Card flips, right/wrong, timer (alarms always ring)')}
        ${sw('pMotion', prefs.motion, '✨ Animations', 'Turn off for a calmer, faster app')}
        ${sw('pVib', prefs.vibrate, '📳 Vibration', 'Buzz on answers and alarms (phones only)')}
        ${CONFIG.AI_CARDS ? sw('pAI', prefs.ai === true, '✨ Smart AI cards', 'Off by default. Free AI when online; Grabby\'s offline brain works without internet.') : ''}
      </div>
      <h3 class="sec">Privacy</h3>
      <div class="card"><p class="muted small" style="margin-top:0">Your name, school and study activity are visible to the app admin. To correct or delete your data, contact ${esc(CONFIG.PRIVACY_CONTACT)}.</p>
        <button class="btn small white block" id="dl">${icon('download', 16)} Download my data</button></div>
      <button class="btn danger block" id="out">${icon('logout', 18)} Log out</button>
      <p class="center muted small">${esc(CONFIG.APP_NAME)} · made by ${esc(CONFIG.CREATOR)}<br><a href="#" data-fb>Facebook</a> · <a href="#" data-mail>${esc(CONFIG.CONTACT_EMAIL)}</a></p>`,
  });
  bindAlarmFields();
  bindSchool('psc');
  $('#perm').onclick = askNotify;
  $('#testA').onclick = () => fireAlarm(new Date(), false, true);
  // ringtone choice + preview
  let playing = null;
  const stopPreview = () => { playing = null; stopRingtone(); if (nativeHas('stopPreview')) window.AndroidApp.stopPreview(); $$('.rt-play').forEach(b => b.innerHTML = icon('play', 14)); };
  $$('.rt-play').forEach(b => b.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const id = b.dataset.play, was = playing === id;
    stopPreview(); if (was) return;
    playing = id; b.innerHTML = icon('pause', 14);
    if (nativeHas('previewSound')) window.AndroidApp.previewSound(id); else playRingtone(id, { seconds: 4 });
    setTimeout(() => { if (playing === id) stopPreview(); }, 4000);
  });
  const markRt = () => $$('.rt').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
  $$('input[name=rt]').forEach(r => r.onchange = () => {
    markRt();
    if (r.value === 'phone') { if (!prefs.ringtone.startsWith('uri:')) window.AndroidApp.pickRingtone(); return; }
    setPref('ringtone', r.value); pushAlarmConfig(); toast(`Alarm sound: ${RINGTONES.find(x => x.id === r.value)?.name}`);
  });
  if ($('#rtPick')) $('#rtPick').onclick = e => { e.preventDefault(); window.AndroidApp.pickRingtone(); };
  window.__ringtonePicked = (uri, name) => {
    if (!uri) return; setPref('ringtone', 'uri:' + uri); setPref('ringtoneName', name || 'Phone sound');
    if ($('#rtPhone')) $('#rtPhone').textContent = name || 'Phone sound';
    const ph = $('input[name=rt][value=phone]'); if (ph) { ph.checked = true; markRt(); }
    pushAlarmConfig(); toast('Alarm sound: ' + (name || 'Phone sound'));
  };
  $('#pAlarmOn').onchange = e => {
    const on = e.target.checked;
    setPref('alarmEnabled', on);
    $('#alarmOpts').classList.toggle('alarm-dim', !on);
    refreshAlarmSchedule(P, db.userId());
    toast(on ? 'Surprise alarms turned ON ⏰' : 'All surprise alarms turned OFF ✓');
  };
  $('#pWeakAlarm').onchange = async e => {
    setPref('weakAlarm', e.target.checked);
    cardSig = '';
    try { syncPhone(await db.cards(), lastDone); } catch { }
    toast(e.target.checked ? 'Smart alarm: weak cards first 🧠' : 'Smart alarm: all due cards');
  };
  $('#pLoud').onchange = e => { setPref('loud', e.target.checked); pushAlarmConfig(); };
  // phone alarm checklist (Android app)
  const health = () => {
    const box = $('#health'); if (!box) return;
    let h = {}; try { h = JSON.parse(window.AndroidApp.alarmHealth() || '{}'); } catch { }
    const rows = [['notifications', '🔔 Notifications allowed'], ['exact', '⏱️ Rings at the exact time'], ['fullscreen', '🔒 Shows on the lock screen'], ['battery', '🔋 Not stopped by battery saver']];
    const ok = rows.every(([k]) => h[k] !== false);
    box.innerHTML = `<b class="health-t">${ok ? '✅ Your phone is ready to ring!' : '⚠️ Fix these so the alarm always rings:'}</b>` + rows.map(([k, l]) => `<div class="hrow"><span>${l}</span>${h[k] === false ? `<button type="button" class="btn small" data-fix="${k}">Fix</button>` : '<span class="ok">✓</span>'}</div>`).join('');
    $$('[data-fix]', box).forEach(b => b.onclick = () => window.AndroidApp.fixAlarm(b.dataset.fix));
  };
  window.__sbHealth = health; health();
  // reminders
  $$('#rem button').forEach(b => b.onclick = () => { $$('#rem button').forEach(x => x.classList.remove('on')); b.classList.add('on'); setPref('remindEvery', +b.dataset.v); reminderList().then(pushReminders); toast(+b.dataset.v ? `Reminders every ${b.textContent} ✓` : 'Reminders off ✓'); });
  $('#qf').onchange = e => { setPref('quietFrom', e.target.value || '21:30'); reminderList().then(pushReminders); toast('Quiet time saved ✓'); };
  $('#qt').onchange = e => { setPref('quietTo', e.target.value || '07:00'); reminderList().then(pushReminders); toast('Quiet time saved ✓'); };
  // help
  $('#tourBtn').onclick = async () => {
    stopPreview();
    try { localStorage.removeItem('sb_tour_' + db.userId()); } catch { }
    go('home');
  };
  $('#tipsBtn').onclick = () => { resetTips(db.userId()); toast(`${M} will show tips again on each screen 💡`); };

  [['pDark', 'dark'], ['pSound', 'sound'], ['pMotion', 'motion'], ['pVib', 'vibrate'], ['pAI', 'ai']].filter(([id]) => $('#' + id)).forEach(([id, k]) => $('#' + id).onchange = async e => {
    setPref(k, e.target.checked);
    if (k === 'ai') {
      // Server-side opt-in: the Edge Function checks this too, so a local flag alone can't enable AI.
      try { await db.setAiOptIn(e.target.checked); toast(e.target.checked ? 'Smart AI cards are on ✨' : 'Using Grabby\'s offline brain'); }
      catch (err) { setPref('ai', !e.target.checked); e.target.checked = !e.target.checked; toast(err.message || 'Could not update AI setting', 'error'); }
    }
    if (k === 'vibrate' && e.target.checked) buzz(40);
    if (k === 'sound' && e.target.checked) sfx.correct();
  });
  const doSave = async () => {
    try {
      await saveAlarmFields();
      const first_name = $('#pfn1').value.trim() || np.first_name;
      const last_name = $('#pln1').value.trim() || np.last_name;
      const middle_initial = $('#pmi1').value.trim();
      const full_name = joinName(first_name, middle_initial, last_name) || P.full_name;
      const patch = { full_name, first_name, last_name, middle_initial, school: $('#psc').value.trim(), year_level: $('#py').value.trim() || null, major: $('#pmaj').value.trim() || null, daily_goal: Math.max(5, Math.min(300, +$('#pg').value || 20)) };
      try { await db.updateProfile(patch); }
      catch (e) {
        // Older databases may not have the split-name columns yet: save the rest and keep the full name working.
        if (!/first_name|middle_initial|last_name|column/i.test(String(e?.message || ''))) throw e;
        const { first_name: _f, last_name: _l, middle_initial: _m, ...rest } = patch;
        await db.updateProfile(rest);
      }
      Object.assign(P, patch);
      pushAlarmConfig();
      refreshAlarmSchedule(P, db.userId());
      db.logEvent('settings_saved');
      toast('Changes saved!'); sfx.correct();
    } catch (e) { if (e.message !== 'bad window') toast(e.message || 'Could not save. Check your internet and try again.', 'error'); throw e; }
  };
  const bar = saveBar($('main.screen'), doSave, {
    ignore: '#pDark, #pSound, #pMotion, #pVib, #pAI, #pLoud, #pAlarmOn, #pWeakAlarm, input[name=rt], .rt, #rem button, #qf, #qt, #bs, #be, .school-list *',
    extra: () => JSON.stringify(blockedDraft), onUndo: () => render(),
  });
  guard = bar;
  $('#save').onclick = () => saving($('#save'), doSave).then(() => bar.mark()).catch(() => { });
  $('#save-top').onclick = () => saving($('#save-top'), doSave, { label: '', doneLabel: '' }).then(() => bar.mark()).catch(() => { });
  $('#dl').onclick = async () => {
    const data = await db.exportMyData();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `studybuddy-my-data-${ymd()}.json`; a.click();
    db.logEvent('data_exported'); toast('Your data was downloaded.');
  };
  $('#out').onclick = logout;
}

// ============================================================ SURPRISE ALARM SCREEN
let alarmSnoozes = 0;
async function fireAlarm(time, fromSnooze, isTest = false) {
  if ($('.alarm-screen')) return;
  const intensity = isTest ? 'normal' : P.alarm_intensity;
  const need = isTest ? 1 : intensity === 'gentle' ? 1 : intensity === 'hardcore' ? 5 : 3;
  // Android app: the phone's own alarm screen (lock screen, loud, can't be stopped until answered)
  if (nativeHas('startAlarm')) {
    if (!isTest) markHandled(time);
    syncPhone(await db.cards(), lastDone);
    window.AndroidApp.startAlarm(JSON.stringify({ time: new Date(time).getTime(), need, test: !!isTest }));
    return;
  }
  if (!isTest) markHandled(time);
  if (!fromSnooze) alarmSnoozes = 0;
  const all = await db.cards();
  const pool = alarmCardPool(all, prefs.weakAlarm !== false);
  let qs = buildMCQ(pool, 20) || [];
  if (qs.length < need + 3) qs = qs.concat(fallbackQuestions(12)); // no cards yet: wake-up math
  if (!isTest) notify(`⏰ ${M}: Surprise study time!`, `Answer ${need} question${need > 1 ? 's' : ''} correctly to stop the alarm.`);
  const rt = prefs.ringtone.startsWith('uri:') ? 'siren' : prefs.ringtone;
  playRingtone(rt, { loud: intensity !== 'gentle' && prefs.loud !== false });
  const firedAt = new Date().toISOString();
  let correct = 0, qi = 0, wrongs = 0;
  // block closing the tab by accident while ringing
  const guard = e => { e.preventDefault(); e.returnValue = ''; };
  addEventListener('beforeunload', guard);

  const el = document.createElement('div');
  el.className = 'alarm-screen';
  document.body.appendChild(el);
  const close = async outcome => {
    stopRingtone(); removeEventListener('beforeunload', guard); el.remove();
    if (!isTest) {
      await db.logAlarm({ scheduled_for: new Date(time).toISOString(), fired_at: firedAt, dismissed_at: new Date().toISOString(), snoozes: alarmSnoozes, correct, required: need, outcome });
      if (correct > 0) { await db.logSession({ kind: 'alarm', started_at: firedAt, minutes: (Date.now() - new Date(firedAt)) / 60000, correct, total: qi, cards_reviewed: qi }); await recordStudy(); }
    }
  };
  const draw = () => {
    const q = qs[qi % qs.length];
    el.innerHTML = `
      <div class="waves">${mascot('alarm', 140)}</div>
      <h1>${isTest ? 'Test alarm!' : 'Surprise study time!'}</h1>
      <p style="margin:6px 0 0;opacity:.95">${isTest ? 'This is how it feels 😈' : fmtTime(new Date(time))} · Answer <b>${need}</b> correctly to stop the ringing</p>
      <div class="dots">${Array.from({ length: need }, (_, i) => `<i class="${i < correct ? 'on' : ''}"></i>`).join('')}</div>
      <div class="panel"><div class="q-head" style="min-height:70px">${esc(q.q)}</div>
        ${q.opts.map((o, k) => `<button class="opt" data-k="${k}"><span class="letter">${'ABCD'[k]}</span><span>${esc(o)}</span></button>`).join('')}</div>
      <p class="alarm-lock">🔒 No snooze, no dismiss. Only the right answer stops ${esc(M)}!${wrongs ? ` · ${wrongs} wrong` : ''}</p>`;
    $$('.opt', el).forEach(b => b.onclick = () => {
      $$('.opt', el).forEach(x => x.disabled = true);
      $$('.opt', el)[q.ans].classList.add('correct');
      if (+b.dataset.k === q.ans) { correct++; sfx.correct(); addXp(5); } else { b.classList.add('wrong'); wrongs++; buzz([200, 80, 200]); }
      qi++;
      setTimeout(() => correct >= need ? win() : draw(), 700);
    });
  };
  const win = () => {
    stopRingtone(); confetti(); sfx.done();
    el.innerHTML = `<div class="waves">${mascot('cheer', 150)}</div><h1>Alarm stopped! 🎉</h1><p>You got ${correct} right${wrongs ? ` (${wrongs} tries missed)` : ''}. Keep the momentum going?</p>
      <div class="panel"><button class="btn block" id="kg" style="margin-bottom:10px">${icon('timer', 18)} Start a focus timer</button>
      <button class="btn white block" id="rv" style="margin-bottom:10px">${icon('cards', 18)} Review my due cards</button>
      <button class="btn ghost block" id="dn">I'm done for now</button></div>`;
    $('#kg', el).onclick = async () => { await close('studied'); T.mode = 'focus'; T.left = T.focus * 60; startTimer(); go('timer'); };
    $('#rv', el).onclick = async () => { await close('studied'); go('study'); };
    $('#dn', el).onclick = () => close('studied');
  };
  draw();
}
// Alarms whose time passed while the app was closed are logged as "missed" (the admin sees this)
async function logMissedAlarms() {
  if (!onboarded() || !isAlarmEnabled()) return;
  const now = new Date();
  const since = new Date(P.created_at || 0);
  // Reconcile the whole history since sign-up (capped at 90 days so a very old
  // account doesn't freeze the app). Previously only yesterday/today were checked.
  const days = Math.min(90, Math.max(1, Math.ceil((now - since) / 86400000)));
  for (let i = 0; i < days; i++) {
    const d = new Date(now); d.setDate(now.getDate() - i);
    for (const t of alarmsFor(P, db.userId(), d)) {
      if (t <= since) { markHandled(t); continue; }
      if (t < now && now - t >= 15 * 60000 && !isHandled(t)) {
        markHandled(t);
        await db.logAlarm({ scheduled_for: t.toISOString(), outcome: 'missed', required: 0 });
      }
    }
  }
}

// ============================================================ EXAM COUNTDOWN MODAL
function openExamsModal(decks, cards) {
  const uid = db.userId();
  const today = ymd();
  const renderModal = (host) => {
    const { all } = nextExamInfo(uid, cards, today);
    const minDate = today;
    host.innerHTML = `<div class="center">${mascot('determined', 76)}<h2>Exam countdown</h2><p class="muted small" style="margin:2px 0 12px">Set your exam date and ${esc(M)} calculates your daily card pace.</p></div>
      ${all.length ? `<div style="margin-bottom:14px">${all.map(e => `<div class="card sky" style="margin-bottom:8px;padding:10px 12px">
        <div class="row between"><div class="grow"><b>${esc(e.title)}</b><div class="muted small">${esc(e.date)} · ${e.daysLeft < 0 ? 'Passed' : e.daysLeft === 0 ? 'Today!' : `${e.daysLeft}d left`} · ${e.dailyPace ? `~${e.dailyPace}/day` : `${e.totalCards} cards`}</div></div>
        <button class="icon-btn sm" data-exdel="${esc(e.id)}" aria-label="Remove exam">${icon('trash', 14)}</button></div></div>`).join('')}</div>` : ''}
      <form id="exForm">
        <label for="exTitle" style="margin-top:0">Exam name</label>
        <input type="text" id="exTitle" required maxlength="60" placeholder="e.g. Midterm Exam, Finals, LET">
        <label for="exDate">Exam date</label>
        <input type="date" id="exDate" required min="${minDate}">
        ${decks.length ? `<label>Which decks? <span class="muted small">(leave unchecked for all)</span></label>
          <div style="max-height:130px;overflow:auto;border:2px solid #dbe7fb;border-radius:14px;padding:8px 10px;background:var(--sky-2)">
            ${decks.map(d => `<label class="row" style="margin:4px 0;font-weight:500;font-size:14px"><input type="checkbox" name="dk" value="${esc(d.id)}" style="width:18px;height:18px;margin:0"> <span>${esc(d.title)}</span></label>`).join('')}
          </div>` : ''}
        <div class="grid2" style="margin-top:14px">
          <button type="button" class="btn white" data-close>Done</button>
          <button type="submit" class="btn">${icon('check', 16)} Save exam</button>
        </div>
      </form>`;
    $$('[data-exdel]', host).forEach(b => b.onclick = () => {
      deleteExam(uid, b.dataset.exdel);
      toast('Exam removed');
      renderModal(host);
      if (route()[0] === 'home') home();
    });
    $('#exForm', host).onsubmit = e => {
      e.preventDefault();
      const title = $('#exTitle', host).value.trim();
      const date = $('#exDate', host).value;
      if (!title || !date) return toast('Enter an exam name and date.', 'error');
      const deckIds = $$('input[name="dk"]:checked', host).map(x => x.value);
      saveExam(uid, { title, date, deckIds });
      sfx.correct();
      toast('Exam countdown saved ✓');
      renderModal(host);
      if (route()[0] === 'home') home();
    };
  };
  const m = modal('<div id="exHost"></div>');
  renderModal($('#exHost', m.el));
}

// ============================================================ HANDS-FREE COMMUTE AUDIO MODE (ZERO-RELOAD)
let audioStopFn = null;
function stopAudioStudy() { if (audioStopFn) { audioStopFn(); audioStopFn = null; } else stopSpeech(); }

async function audioStudy(deckId) {
  stopAudioStudy();
  const [decks, allCards] = await Promise.all([db.decks(), db.cards()]);
  if (!allCards.length) {
    return view({ title: 'Audio Mode', back: 'home', body: `<div class="card empty">${mascot('wave', 100)}<h2>No cards yet</h2><p>Scan some notes first to listen hands-free!</p><button class="btn" data-go="scan">Scan notes</button></div>` });
  }
  let scope = deckId || 'all';
  let pauseSec = 4;
  let rate = 1;
  let idx = 0;
  let phase = 'question';
  let playing = false;
  let stepTimer = null;
  let runId = 0;

  const getPool = () => {
    if (scope === 'weak') { const w = weakCardsOf(allCards); return w.length ? w : allCards; }
    if (scope !== 'all') { const d = allCards.filter(c => c.deck_id === scope); return d.length ? d : allCards; }
    return allCards;
  };
  let pool = [...getPool()];

  const stop = () => {
    runId++;
    playing = false;
    clearTimeout(stepTimer);
    stepTimer = null;
    stopSpeech();
  };
  audioStopFn = stop;

  // Render screen shell ONCE — all interactions update DOM in place with zero reload!
  view({
    title: 'Audio Mode', back: deckId ? 'deck/' + deckId : 'home',
    body: `
      <div class="card sky" style="padding:12px 14px">
        <div class="row between" style="gap:8px;flex-wrap:wrap">
          <label for="auDeck" style="margin:0;font-size:14px">Deck</label>
          <select id="auDeck" style="flex:1;min-width:160px;padding:8px 12px">
            <option value="all" ${scope === 'all' ? 'selected' : ''}>All cards (${allCards.length})</option>
            <option value="weak" ${scope === 'weak' ? 'selected' : ''}>Weak spots (${weakCardsOf(allCards).length})</option>
            ${decks.map(d => `<option value="${esc(d.id)}" ${scope === d.id ? 'selected' : ''}>${esc(d.title)}</option>`).join('')}
          </select>
        </div>
      </div>
      ${!speechSupported() ? `<div class="card center small muted">Voice synthesis isn't supported on this browser — cards will still auto-advance with a reading timer.</div>` : ''}
      <div class="card audio-card">
        <div id="auBuddy"></div>
        <span class="pill" id="auBadge"></span>
        <div class="a-q" id="auQ"></div>
        <div id="auAnsWrap" style="width:100%"></div>
      </div>
      <div class="audio-ctrl">
        <button class="icon-btn" id="auPrev" aria-label="Previous">⏮</button>
        <button class="icon-btn" id="auShuf" aria-label="Shuffle">🔀</button>
        <button class="audio-play" id="auPlay" aria-label="Play"></button>
        <button class="icon-btn" id="auRep" aria-label="Repeat">🔁</button>
        <button class="icon-btn" id="auNext" aria-label="Next">⏭</button>
      </div>
      <div class="card">
        <div class="row between" style="margin-bottom:10px"><b style="font-size:14px">Think pause</b>
          <div class="row" style="gap:6px">${[3, 4, 6, 8].map(s => `<button type="button" class="chip ${pauseSec === s ? 'on' : ''}" data-ps="${s}">${s}s</button>`).join('')}</div>
        </div>
        <div class="row between"><b style="font-size:14px">Voice speed</b>
          <div class="row" style="gap:6px">${[0.85, 1, 1.2].map(r => `<button type="button" class="chip ${rate === r ? 'on' : ''}" data-rt="${r}">${r}×</button>`).join('')}</div>
        </div>
      </div>`,
  });

  const syncCard = () => {
    const c = pool[idx % pool.length];
    if (!c || !$('#auQ')) return;
    const badge = phase === 'answer' ? 'Answer' : phase === 'think' ? `Think… (${pauseSec}s)` : 'Question';
    const mood = playing ? (phase === 'think' ? 'think' : 'talk') : 'happy';
    $('#auBuddy').innerHTML = mascot(mood, 76, playing ? 'talking' : '');
    $('#auBadge').textContent = `${badge} · ${(idx % pool.length) + 1} / ${pool.length}`;
    $('#auQ').textContent = c.front;
    const aw = $('#auAnsWrap');
    if (phase === 'answer') aw.innerHTML = `<div class="a-a">${esc(c.back)}</div>`;
    else {
      aw.innerHTML = `<button class="btn small ghost" id="auPeek">Show answer</button>`;
      $('#auPeek').onclick = () => { phase = 'answer'; syncCard(); };
    }
    const pb = $('#auPlay');
    pb.innerHTML = icon(playing ? 'pause' : 'play', 28);
    pb.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  };

  const speakCurrent = () => {
    const myRun = ++runId;
    clearTimeout(stepTimer);
    if (!pool.length) return;
    const c = pool[idx % pool.length];
    phase = 'question';
    syncCard();
    speakText(c.front, rate, () => {
      if (myRun !== runId || !playing) return;
      phase = 'think';
      syncCard();
      stepTimer = setTimeout(() => {
        if (myRun !== runId || !playing) return;
        phase = 'answer';
        syncCard();
        speakText(c.back, rate, () => {
          if (myRun !== runId || !playing) return;
          bumpQuest(db.userId(), ymd(), 'cards', 1);
          stepTimer = setTimeout(() => {
            if (myRun !== runId || !playing) return;
            idx = (idx + 1) % pool.length;
            speakCurrent();
          }, 1400);
        });
      }, pauseSec * 1000);
    });
  };

  $('#auDeck').onchange = e => { stop(); scope = e.target.value; pool = [...getPool()]; idx = 0; phase = 'question'; syncCard(); };
  $('#auPlay').onclick = () => {
    if (playing) { stop(); syncCard(); }
    else { playing = true; bumpQuest(db.userId(), ymd(), 'mode', 1); speakCurrent(); }
  };
  $('#auPrev').onclick = () => { const was = playing; stop(); idx = (idx - 1 + pool.length) % pool.length; phase = 'question'; if (was) { playing = true; speakCurrent(); } else syncCard(); };
  $('#auNext').onclick = () => { const was = playing; stop(); idx = (idx + 1) % pool.length; phase = 'question'; if (was) { playing = true; speakCurrent(); } else syncCard(); };
  $('#auRep').onclick = () => { stop(); phase = 'question'; playing = true; speakCurrent(); };
  $('#auShuf').onclick = () => { const was = playing; stop(); pool = shuffle([...getPool()]); idx = 0; phase = 'question'; toast('Shuffled 🔀'); if (was) { playing = true; speakCurrent(); } else syncCard(); };
  $$('[data-ps]').forEach(b => b.onclick = () => { pauseSec = +b.dataset.ps; $$('[data-ps]').forEach(x => x.classList.toggle('on', +x.dataset.ps === pauseSec)); syncCard(); });
  $$('[data-rt]').forEach(b => b.onclick = () => { rate = +b.dataset.rt; $$('[data-rt]').forEach(x => x.classList.toggle('on', +x.dataset.rt === rate)); });
  syncCard();
}

// ============================================================ GRABBY WARDROBE (ZERO-RELOAD)
async function wardrobeScreen() {
  const uid = db.userId();
  const totalXp = db.demo ? (P.xp || 0) : db.localXp();
  let preview = getWardrobe(uid).equipped;

  view({
    title: `${M}'s Wardrobe`, back: 'profile',
    right: `<span class="pill" id="wXp">⭐ ${availableXp(uid, totalXp)} XP</span>`,
    body: `
      <div class="card w-stage">
        <div id="wBuddy"></div>
        <h2 id="wName" style="margin-top:2px"></h2>
        <p class="muted small" id="wDesc" style="margin:0 0 8px"></p>
        <div id="wActWrap"></div>
      </div>
      <h3 class="sec">Outfits & Accessories</h3>
      <div class="w-grid stagger" id="wGrid">
        ${WARDROBE_ITEMS.map(it => `<button type="button" class="w-item" data-wi="${it.id}">
          <span class="w-em">${it.emoji}</span>
          <b>${esc(it.name)}</b>
          <small>${esc(it.desc)}</small>
          <span class="pill" data-wp="${it.id}"></span>
        </button>`).join('')}
      </div>`,
  });

  const syncWardrobe = (animate = false) => {
    const w = getWardrobe(uid);
    const avail = availableXp(uid, totalXp);
    const curItem = WARDROBE_ITEMS.find(i => i.id === preview) || WARDROBE_ITEMS[0];
    const owned = w.owned.includes(curItem.id);
    const equipped = w.equipped === curItem.id;
    $('#wXp').textContent = `⭐ ${avail} XP`;
    $('#wBuddy').innerHTML = mascot(equipped ? 'cheer' : 'happy', 132, '', preview);
    if (animate) { const m = $('#wBuddy .mascot'); if (m) react(m, 'r-cheer'); }
    $('#wName').textContent = `${curItem.emoji} ${curItem.name}`;
    $('#wDesc').textContent = curItem.desc;
    const wrap = $('#wActWrap');
    wrap.innerHTML = equipped
      ? `<span class="chip on">✓ Wearing now</span>`
      : owned
      ? `<button class="btn small" id="wAct">Wear ${esc(curItem.name)}</button>`
      : `<button class="btn small" id="wAct" ${avail < curItem.cost ? 'disabled' : ''}>Unlock for ⭐ ${curItem.cost} XP</button>
         ${avail < curItem.cost ? `<div style="margin-top:6px"><small class="muted">Earn ${curItem.cost - avail} more XP by studying!</small></div>` : ''}`;
    $$('#wGrid [data-wi]').forEach(b => {
      const id = b.dataset.wi;
      const it = WARDROBE_ITEMS.find(x => x.id === id);
      const isOwned = w.owned.includes(id), isEq = w.equipped === id;
      b.classList.toggle('eq', preview === id);
      const pill = b.querySelector('[data-wp]');
      if (pill) pill.textContent = isEq ? '✓ Equipped' : isOwned ? 'Owned' : `⭐ ${it.cost} XP`;
    });
    const act = $('#wAct');
    if (act) act.onclick = () => {
      try {
        if (owned) {
          equipAccessory(uid, curItem.id);
          setMascotAccessory(curItem.id);
          sfx.correct();
          toast(`${M} is wearing ${curItem.name}!`);
        } else {
          buyAccessory(uid, curItem.id, totalXp);
          setMascotAccessory(curItem.id);
          confetti(60); sfx.done();
          toast(`Unlocked ${curItem.name}! 🎉`);
        }
        syncWardrobe(true);
        const m = $('#wBuddy .mascot'); if (m) burst(m, [curItem.emoji, '✨', '⭐']);
      } catch (e) { toast(e.message, 'error'); }
    };
  };

  $$('#wGrid [data-wi]').forEach(b => b.onclick = () => {
    preview = b.dataset.wi;
    sfx.flip();
    syncWardrobe(true);
  });
  syncWardrobe(false);
}

// ============================================================ TYPE-THE-ANSWER MODE ("WRITE IT", ZERO-RELOAD)
async function writeStudy(deckId) {
  const all = await db.cards(deckId);
  if (!all.length) {
    return view({ title: 'Write Mode', back: 'home', body: `<div class="card empty">${mascot('wave', 100)}<h2>No cards yet</h2><p>Scan some notes first to practice typing answers!</p><button class="btn" data-go="scan">Scan notes</button></div>` });
  }
  const pool = shuffle(all).slice(0, 15);
  const started = new Date().toISOString(), t0 = Date.now();
  let i = 0, right = 0, usedHint = false, checked = null;

  view({
    title: 'Write Mode', back: deckId ? 'deck/' + deckId : 'home', buddyOn: true,
    body: `<div class="counter"><span class="pill" id="wCnt">1 / ${pool.length}</span> <span class="pill" id="wScore">✓ 0</span></div>
      <div class="card" id="wBox"></div>`,
  });

  const syncWrite = () => {
    if (i >= pool.length) return finish();
    const c = pool[i];
    $('#wCnt').textContent = `${i + 1} / ${pool.length}`;
    $('#wScore').textContent = `✓ ${right}`;
    const box = $('#wBox');
    box.innerHTML = `
      <span class="pill">Type the answer</span>
      <div class="write-q">${esc(c.front)}</div>
      ${usedHint ? `<div class="write-hint">💡 ${esc(makeHint(c.back))}</div>` : ''}
      <form id="wForm" style="margin-top:12px">
        <input type="text" id="wIn" autocomplete="off" placeholder="Type your answer…" ${checked ? 'disabled' : ''} value="${esc(checked?.input || '')}">
        ${!checked ? `<div class="grid2" style="margin-top:12px">
          <button type="button" class="btn white" id="wHint">💡 Hint</button>
          <button type="submit" class="btn">${icon('check', 16)} Check</button>
        </div>` : ''}
      </form>
      ${checked ? `<div class="write-res ${checked.ok ? '' : 'bad'}">
        <b>${checked.exact ? '✅ Spot on!' : checked.close ? '✅ Close enough! (typo forgiven)' : '❌ Not quite'}</b>
        <div style="margin-top:4px">Answer: <b>${esc(c.back)}</b></div>
      </div>
      <div class="row" style="gap:8px;margin-top:12px">
        ${!checked.ok ? `<button class="btn small white" id="wOverride">I was right</button>` : ''}
        <button class="btn block" id="wNext">${i + 1 >= pool.length ? 'See results' : 'Next card →'}</button>
      </div>` : ''}`;
    if (!checked) {
      $('#wIn')?.focus();
      $('#wHint').onclick = () => { usedHint = true; sfx.flip(); syncWrite(); };
      $('#wForm').onsubmit = e => {
        e.preventDefault();
        const val = $('#wIn').value.trim();
        if (!val) return toast('Type an answer first!', 'error');
        const res = checkTypedAnswer(val, c.back);
        checked = { ...res, input: val };
        bumpQuest(db.userId(), ymd(), 'cards', 1);
        if (res.ok) { right++; addXp(10); bumpQuest(db.userId(), ymd(), 'right', 1); sfx.correct(); buddy('good'); }
        else { sfx.wrong(); buddy('bad'); }
        syncWrite();
      };
    } else {
      const ov = $('#wOverride');
      if (ov) ov.onclick = () => { right++; addXp(10); bumpQuest(db.userId(), ymd(), 'right', 1); checked = { ok: true, exact: true, close: false, input: checked.input }; sfx.correct(); buddy('good'); toast('Marked correct ✓'); syncWrite(); };
      $('#wNext').onclick = () => { i++; usedHint = false; checked = null; syncWrite(); };
      $('#wNext').focus();
    }
  };
  const finish = async () => {
    const minutes = (Date.now() - t0) / 60000;
    await db.logSession({ kind: 'quiz', started_at: started, minutes, cards_reviewed: pool.length, correct: right, total: pool.length, meta: { mode: 'write', deck: deckId || null } });
    bumpQuest(db.userId(), ymd(), 'mode', 1);
    const streakMsg = await recordStudy();
    const pct = Math.round(100 * right / pool.length);
    if (pct >= 70) confetti(); sfx.done();
    view({
      title: 'Write Mode done!', back: 'home',
      body: `<div class="card center">${mascot(pct >= 70 ? 'cheer' : 'proud', 130)}<div class="result-big">${pct}%</div>
        <h2>${right} of ${pool.length} correct</h2>
        <p class="muted">${Math.max(1, Math.round(minutes))} min · +${right * 10} XP</p>${streakMsg ? `<p><b>${esc(streakMsg)}</b></p>` : ''}</div>
        <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" data-go="write${deckId ? '/' + deckId : ''}">Play again</button></div>`,
    });
  };
  syncWrite();
}

// ============================================================ 60-SECOND BLITZ (JUICY ANIMATIONS, ZERO-RELOAD)
let blitzInt = null;
function stopBlitz() { if (blitzInt) { clearInterval(blitzInt); blitzInt = null; } }

async function blitzGame(deckId) {
  stopBlitz();
  const all = await db.cards(deckId);
  if (all.length < 2) {
    return view({ title: '60s Blitz', back: 'home', body: `<div class="card empty">${mascot('wave', 100)}<h2>Need at least 2 cards</h2><p>Add a few flashcards first to play 60-Second Blitz!</p><button class="btn" data-go="scan">Scan notes</button></div>` });
  }
  const uid = db.userId();
  const bestBefore = getBlitzBest(uid);
  let left = 60, hearts = 3, score = 0, combo = 0, answered = 0, right = 0, locked = false;
  let item = buildBlitzItem(all, null);
  const started = new Date().toISOString();

  // Render ONCE — every answer animates smoothly in place with zero reload!
  view({
    title: '60s Blitz', back: deckId ? 'deck/' + deckId : 'home',
    right: `<span class="pill" id="blTime">⏱ ${left}s</span>`,
    body: `
      <div class="blitz-top">
        <span class="blitz-hearts" id="blHearts">❤️❤️❤️</span>
        <span class="pill" id="blScore">Score: <b>0</b></span>
      </div>
      <div class="card blitz-card" id="blCard">
        <div id="blBuddy">${mascot('happy', 82)}</div>
        <div class="b-q" id="blQ"></div>
        <span class="b-eq">Matches this answer?</span>
        <div class="b-a" id="blA"></div>
        <div class="blitz-fb" id="blFb"></div>
        <div class="blitz-btns">
          <button class="btn btn-t" id="blT">✓ TRUE</button>
          <button class="btn btn-f" id="blF">✕ FALSE</button>
        </div>
      </div>
      <p class="center muted small">Best score: <b id="blBest">${bestBefore}</b> · Answer fast to build combos!</p>`,
  });

  const syncItem = (slide = false) => {
    if (!item || !$('#blQ')) return;
    $('#blQ').textContent = item.q;
    $('#blA').textContent = item.shown;
    $('#blFb').textContent = '';
    $('#blFb').className = 'blitz-fb';
    const card = $('#blCard');
    card.classList.remove('hit-ok', 'hit-bad', 'swap-in');
    if (slide) { void card.offsetWidth; card.classList.add('swap-in'); }
  };

  const endGame = async (reason) => {
    stopBlitz();
    const best = setBlitzBest(uid, score);
    const isNewBest = score > bestBefore && score > 0;
    const earned = Math.min(120, Math.round(score / 5) * 5);
    if (earned > 0) addXp(earned);
    bumpQuest(uid, ymd(), 'mode', 1);
    await db.logSession({ kind: 'quiz', started_at: started, minutes: Math.max(0.2, (60 - left) / 60), cards_reviewed: answered, correct: right, total: Math.max(1, answered), meta: { game: 'blitz', score } });
    if (right > 0) await recordStudy();
    if (isNewBest || right >= 8) confetti(70);
    sfx.done();
    view({
      title: 'Blitz Over!', back: 'home',
      body: `<div class="card center">${mascot(isNewBest ? 'starry' : right >= 5 ? 'cheer' : 'happy', 130)}
        ${isNewBest ? '<span class="chip on" style="margin-bottom:6px">🏆 NEW HIGH SCORE!</span>' : ''}
        <div class="result-big">${score}</div>
        <h2>${reason === 'hearts' ? 'Out of hearts!' : "Time's up!"}</h2>
        <p class="muted">${right}/${answered} right · Best: <b>${best}</b>${earned ? ` · +${earned} XP` : ''}</p>
        <button class="btn small ghost" id="blShare" style="margin-top:6px">⚔️ Challenge a classmate</button></div>
        <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" data-go="blitz${deckId ? '/' + deckId : ''}">Play again</button></div>`,
    });
    $('#blShare').onclick = async () => {
      const msg = `⚡ I scored ${score} points (${right}/${answered} right) in Study Buddy 60s Blitz! Can you beat me?`;
      if (navigator.share) await navigator.share({ title: 'Study Buddy Blitz ⚡', text: msg }).catch(() => { copyText(msg); toast('Score copied! ⚡'); });
      else { copyText(msg); toast('Challenge message copied! ⚡'); }
    };
  };

  const pick = (guess, ev) => {
    if (locked || !item) return;
    locked = true;
    answered++;
    const card = $('#blCard'), fb = $('#blFb'), bud = $('#blBuddy');
    bumpQuest(uid, ymd(), 'cards', 1);
    if (guess === item.isTrue) {
      right++; combo++;
      const pts = 10 + Math.min(20, (combo - 1) * 5);
      score += pts;
      bumpQuest(uid, ymd(), 'right', 1);
      sfx.correct();
      card.classList.remove('hit-ok', 'hit-bad', 'swap-in');
      void card.offsetWidth;
      card.classList.add('hit-ok');
      const face = combo >= 6 ? 'starry' : combo >= 3 ? 'excited' : 'cheer';
      bud.innerHTML = mascot(face, 82);
      const m = bud.querySelector('.mascot');
      if (m) {
        react(m, combo >= 5 ? 'r-dance' : combo >= 3 ? 'r-cheer' : 'r-jump');
        burst(m, combo >= 5 ? ['🔥', '⚡', '🌟'] : ['⭐', '✨', '💙']);
      }
      if (combo > 0 && combo % 5 === 0) confetti(35);
      if (ev) floatText(combo >= 3 ? `+${pts} 🔥${combo}×` : `+${pts} ✨`, ev.clientX - 30, ev.clientY - 30);
      fb.textContent = combo >= 5 ? `🔥 UNSTOPPABLE ${combo}× COMBO! +${pts}` : combo >= 3 ? `⚡ ${combo}× Combo! +${pts}` : `✅ Nice! +${pts}`;
      fb.className = 'blitz-fb ok';
      $('#blScore').innerHTML = `Score: <b>${score}</b>${combo >= 2 ? ` · <span class="blitz-combo">🔥${combo}×</span>` : ''}`;
      $('#blBest').textContent = Math.max(bestBefore, score);
      setTimeout(() => {
        locked = false;
        item = buildBlitzItem(all, item.id);
        syncItem(true);
      }, 360);
    } else {
      hearts--; combo = 0;
      sfx.wrong(); buzz([120, 60, 120]);
      card.classList.remove('hit-ok', 'hit-bad', 'swap-in');
      void card.offsetWidth;
      card.classList.add('hit-bad');
      bud.innerHTML = mascot('oops', 82);
      const m = bud.querySelector('.mascot');
      if (m) react(m, 'r-wiggle');
      $('#blHearts').textContent = '❤️'.repeat(Math.max(0, hearts)) + '🤍'.repeat(3 - Math.max(0, hearts));
      $('#blScore').innerHTML = `Score: <b>${score}</b>`;
      fb.textContent = `✕ Correct answer: ${item.real.slice(0, 64)}`;
      fb.className = 'blitz-fb bad';
      if (hearts <= 0) { setTimeout(() => endGame('hearts'), 550); return; }
      setTimeout(() => {
        locked = false;
        item = buildBlitzItem(all, item.id);
        bud.innerHTML = mascot('happy', 82);
        syncItem(true);
      }, 780);
    }
  };

  $('#blT').onclick = e => pick(true, e);
  $('#blF').onclick = e => pick(false, e);
  syncItem(false);
  blitzInt = setInterval(() => {
    left--;
    const t = $('#blTime');
    if (t) t.textContent = `⏱ ${Math.max(0, left)}s`;
    if (left <= 0) endGame('time');
  }, 1000);
}

// ============================================================ BEDTIME 2-MINUTE RECAP (CALM, ZERO-RELOAD)
async function bedtimeRecap() {
  const all = await db.cards();
  const list = bedtimeCardsOf(all);
  if (!list.length) {
    return view({ title: 'Bedtime Recap', back: 'home', body: `<div class="card empty">${mascot('sleepy', 100)}<h2>No cards yet</h2><p>Scan some notes first for a calm bedtime recap!</p><button class="btn" data-go="scan">Scan notes</button></div>` });
  }
  const started = new Date().toISOString(), t0 = Date.now();
  let i = 0, flipped = false;
  view({
    title: 'Bedtime Recap 🌙', back: 'home',
    body: `<div class="card sky center" style="font-size:14px">🌙 Calm 2-minute recap — reviewing right before sleep helps lock memories in overnight.</div>
      <div class="counter"><span class="pill" id="btCnt">1 / ${list.length}</span></div>
      <div class="card center" id="btCard" style="min-height:220px;display:flex;flex-direction:column;justify-content:center;gap:12px">
        <div id="btBuddy">${mascot('sleepy', 76)}</div>
        <h2 id="btQ" style="font-size:20px;line-height:1.35"></h2>
        <div id="btA" class="a-a hidden"></div>
      </div>
      <button class="btn block" id="btBtn">Reveal answer 🌙</button>`,
  });
  const syncBt = () => {
    if (i >= list.length) return finishBt();
    const c = list[i];
    $('#btCnt').textContent = `${i + 1} / ${list.length}`;
    $('#btQ').textContent = c.front;
    $('#btA').textContent = c.back;
    $('#btA').classList.toggle('hidden', !flipped);
    $('#btBtn').textContent = flipped ? (i + 1 >= list.length ? 'Finish & Sleep 🌙' : 'Got it · Next →') : 'Reveal answer 🌙';
  };
  const finishBt = async () => {
    const minutes = Math.max(0.5, (Date.now() - t0) / 60000);
    await db.logSession({ kind: 'review', started_at: started, minutes, cards_reviewed: list.length, correct: list.length, total: list.length, meta: { mode: 'bedtime' } });
    bumpQuest(db.userId(), ymd(), 'cards', list.length);
    bumpQuest(db.userId(), ymd(), 'mode', 1);
    addXp(20);
    const streakMsg = await recordStudy();
    sfx.done();
    view({
      title: 'Sweet dreams 🌙', back: 'home',
      body: `<div class="card center">${mascot('love', 130)}<h2>All locked in!</h2>
        <p class="muted">You reviewed ${list.length} key cards before bed (+20 XP). Your brain will keep strengthening them while you sleep!</p>
        ${streakMsg ? `<p><b>${esc(streakMsg)}</b></p>` : ''}
        <button class="btn block" data-go="home" style="margin-top:10px">Good night, ${esc(M)} 🌙</button></div>`,
    });
  };
  $('#btBtn').onclick = () => {
    sfx.flip();
    if (!flipped) { flipped = true; syncBt(); }
    else { flipped = false; i++; syncBt(); }
  };
  syncBt();
}

// ============================================================ CLASSMATE "BEAT MY SCORE" CHALLENGE
async function challengeScreen(...args) {
  const ch = parseChallengeHash(args);
  if (!ch.code) return go('home');
  view({
    title: 'Classmate Challenge ⚔️', back: 'home',
    body: `<div class="card center">${mascot('excited', 110)}
      <h2>${esc(ch.challenger)} challenged you!</h2>
      <p class="muted">They scored <b>${ch.score}/${ch.total}</b> on deck <b>${esc(ch.code)}</b>.<br>Think you can beat their score?</p>
      <button class="btn block" id="chStart">⚔️ Accept Challenge</button></div>`,
  });
  $('#chStart').onclick = async () => {
    try {
      loading('Loading challenge deck…');
      const deckId = await db.importDeck(ch.code);
      const pool = await db.cards(deckId);
      const qs = buildMCQ(pool, ch.total);
      if (!qs) { toast('Not enough cards in this deck for a challenge.', 'error'); return go('deck/' + deckId); }
      runQuiz(qs, {
        title: `vs ${ch.challenger} ⚔️`, back: 'home', kind: 'quiz', meta: { deck: deckId, challenge: ch.code },
        onDone: async (r) => {
          await db.logSession({ kind: 'quiz', started_at: new Date().toISOString(), minutes: 1, correct: r.score, total: r.total, cards_reviewed: 0, meta: { deck: deckId, challenge: ch.code } });
          bumpQuest(db.userId(), ymd(), 'right', r.score);
          bumpQuest(db.userId(), ymd(), 'mode', 1);
          await recordStudy();
          const won = r.score > ch.score, tied = r.score === ch.score;
          if (won || tied) { confetti(70); sfx.done(); }
          view({
            title: 'Challenge Result ⚔️', back: 'home',
            body: `<div class="card center">${mascot(won ? 'starry' : tied ? 'cheer' : 'happy', 120)}
              <h2>${won ? 'YOU WON! 🏆' : tied ? "IT'S A TIE! 🤝" : 'Close match! 💪'}</h2>
              <div class="vs-grid">
                <div class="vs-box ${won ? 'win' : ''}"><small>You</small><b>${r.score}/${r.total}</b></div>
                <b>VS</b>
                <div class="vs-box ${!won && !tied ? 'win' : ''}"><small>${esc(ch.challenger)}</small><b>${ch.score}/${ch.total}</b></div>
              </div>
              <div class="grid2" style="margin-top:12px"><button class="btn white" data-go="home">Home</button><button class="btn" data-go="quiz/${deckId}">Rematch</button></div></div>`,
          });
        },
      });
    } catch (e) { toast(e.message || 'Could not load challenge deck.', 'error'); go('home'); }
  };
}

// ============================================================ HIDDEN ADMIN DOOR
function openAdminDoor() {
  if (P?.role !== 'admin') return; // nothing happens for normal users
  const m = modal(`<div class="center">${mascot('love', 90)}<h2>Admin area</h2><p class="muted">Hi ${esc(first())}! Open the dashboard to see all users.</p>
    <a class="btn block" href="admin.html">${icon('shield', 18)} Open Admin Dashboard</a>
    <button class="btn white block" data-close style="margin-top:10px">Close</button></div>`);
  burst(m.el.querySelector('.mascot'), ['🛡️', '✨', '💙']);
}
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) { e.preventDefault(); openAdminDoor(); }
});

// ============================================================ START
(async function start() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
  applyPrefs();
  startMascotLife();
  startUpdateWatch();
  addEventListener('sb-update-found', () => window.__sbRefreshHomeUpdate?.());
  const recovering = /type=recovery/.test(location.hash);
  const [r, ...rest] = route();
  if (r === 'import' && rest[0]) sessionStorage.setItem('sb_import', rest[0]);
  if (r === 'challenge' && rest[0]) sessionStorage.setItem('sb_challenge', rest.join('/'));
  loading('Waking up ' + M + '…');
  try {
    if (await db.init()) { await afterLogin(); if (recovering) { history.replaceState(null, '', location.pathname + '#home'); newPasswordForm(); } }
    else authScreen();
  } catch (e) {
    console.error(e); authScreen();
    toast(navigator.onLine === false ? "You're offline. Log in once with internet, then Study Buddy works offline too." : 'Could not connect. Check your internet.', 'error');
  }
  setInterval(() => db.userId() && db.touch(), 5 * 60000);
})();
