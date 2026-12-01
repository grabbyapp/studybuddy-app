// ============================================================
// Grabby's tutorial
// - A guided tour: Grabby flies to each part of the app, points at it,
//   and explains it in a typing speech bubble (with a spotlight).
// - Smart: skips steps that don't apply and changes what it says
//   (no cards yet, cards due, phone app or browser).
// - First-visit tips: the first time you open a screen, Grabby pops
//   in and gives one short tip.
// - Interactive steps: "tap it to continue" on real buttons.
// ============================================================
import { mascot, esc, talk, react, burst, confetti, sfx, prefs, buzz } from './ui.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !prefs.motion;
const wait = ms => new Promise(r => setTimeout(r, ms));
const LS = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };

export const tourDone = uid => LS.get('sb_tour_' + uid) === '1';
export const markTourDone = uid => LS.set('sb_tour_' + uid, '1');
export const tipSeen = (uid, key) => LS.get(`sb_tip_${key}_${uid}`) === '1';
export const resetTips = uid => { try { Object.keys(localStorage).filter(k => k.startsWith('sb_tip_') && k.endsWith('_' + uid)).forEach(k => localStorage.removeItem(k)); } catch { } };

// wait until an element exists and has a size (screens render after navigation)
async function find(sel, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const el = sel && document.querySelector(sel);
    if (el) { const r = el.getBoundingClientRect(); if (r.width && r.height) return el; }
    await wait(80);
  }
  return null;
}

// ---------------------------------------------------------------- the tour engine
let active = null, lastEnd = 0;
export function tourRunning() { return !!active; }

export async function runTour(steps, { uid, onFinish, final } = {}) {
  if (active) return;
  const list = steps.filter(s => !s.skip);
  if (!list.length) return;
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = `
    <div class="t-shade t-top"></div><div class="t-shade t-left"></div><div class="t-shade t-right"></div><div class="t-shade t-bottom"></div>
    <div class="t-ring hidden"></div>
    <div class="t-buddy">${mascot('wave', 104)}</div>
    <div class="t-bubble" role="dialog" aria-live="polite">
      <div class="t-text"></div>
      <div class="t-foot"><div class="t-count" aria-label="Step"><span><b class="t-n">1</b> of ${list.length}</span><i class="t-bar"><i></i></i></div>
        <div class="t-btns"><button class="t-skip" type="button">Skip</button><button class="t-back" type="button" aria-label="Back">‹</button><button class="t-next btn small" type="button">Next</button></div></div>
    </div>`;
  document.body.appendChild(root);
  document.body.classList.add('touring');
  const $ = s => root.querySelector(s);
  const buddy = $('.t-buddy'), bubble = $('.t-bubble'), ringEl = $('.t-ring');
  let selfNav = false;
  const onNav = () => { if (!selfNav) end(false); };   // the user left the screen (back button, a link): close the tour
  let i = 0, typing = null, target = null, waitingTap = null, scrolling = false, snapT = null;
  active = { root };

  const setMood = mood => { buddy.innerHTML = mascot(mood, 104); };
  const svg = () => buddy.querySelector('.mascot');

  // spotlight: four shades around the hole, so the hole itself stays tappable
  const spot = r => {
    const pad = 8, W = innerWidth, H = innerHeight;
    if (!r) {
      Object.assign($('.t-top').style, { left: 0, top: 0, width: W + 'px', height: H + 'px' });
      ['.t-left', '.t-right', '.t-bottom'].forEach(s => Object.assign($(s).style, { width: 0, height: 0 }));
      ringEl.classList.add('hidden'); return;
    }
    const x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad), w = Math.min(W, r.width + pad * 2), h = r.height + pad * 2;
    Object.assign($('.t-top').style, { left: 0, top: 0, width: W + 'px', height: y + 'px' });
    Object.assign($('.t-bottom').style, { left: 0, top: (y + h) + 'px', width: W + 'px', height: Math.max(0, H - y - h) + 'px' });
    Object.assign($('.t-left').style, { left: 0, top: y + 'px', width: x + 'px', height: h + 'px' });
    Object.assign($('.t-right').style, { left: (x + w) + 'px', top: y + 'px', width: Math.max(0, W - x - w) + 'px', height: h + 'px' });
    Object.assign(ringEl.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    ringEl.classList.remove('hidden');
  };

  // how tall the bubble will be with this text at this width (measured, never guessed)
  const measure = (html, w) => {
    const box = $('.t-text'), keep = box.innerHTML;
    bubble.style.width = w + 'px'; bubble.style.minHeight = '';
    box.innerHTML = html; const h = bubble.offsetHeight; box.innerHTML = keep; return h;
  };

  // pick a spot for Grabby + bubble that never covers the highlighted thing or each other
  const layout = (r, html) => {
    const W = innerWidth, H = innerHeight, M = 8, size = 104, GAP = 6, RG = 14; // RG: clear of the glowing ring
    const bw = Math.min(330, W - 24), bh = measure(html, bw);
    const clampX = (x, w) => Math.min(W - w - M, Math.max(M, x));
    const fits = (top, h) => top >= M && top + h <= H - M;
    if (!r) { // middle of the screen
      const top = Math.max(M, (H - size - GAP - bh) / 2 - 16);
      return { gx: (W - size) / 2, gy: top, bx: (W - bw) / 2, by: top + size + GAP, bw, bh, face: false };
    }
    const cx = r.left + r.width / 2;
    const gxNear = clampX(cx < W / 2 ? cx + 12 : cx - size - 12, size);
    const bxNear = clampX(cx - bw / 2, bw);
    const below = H - r.bottom >= r.top;
    const stacked = side => side === 'below'
      ? { gy: r.bottom + RG, by: r.bottom + RG + size + GAP }
      : { by: r.top - RG - size - GAP - bh, gy: r.top - RG - size };
    // 1) Grabby right next to the target, bubble after him (on the roomier side first)
    for (const side of below ? ['below', 'above'] : ['above', 'below']) {
      const o = stacked(side), top = Math.min(o.gy, o.by);
      if (fits(top, size + GAP + bh)) return { gx: gxNear, gy: o.gy, bx: bxNear, by: o.by, bw, bh, face: cx < gxNear + size / 2 };
    }
    // 2) not enough height: Grabby beside a narrower bubble
    const bw2 = Math.min(300, W - size - 28), bh2 = measure(html, bw2), hh = Math.max(size, bh2);
    const left = cx > W / 2; // Grabby on the left when the target is on the right, and the other way round
    const gx2 = left ? M : W - size - M, bx2 = left ? M + size + 4 : W - size - M - 4 - bw2;
    for (const side of below ? ['below', 'above'] : ['above', 'below']) {
      const top = side === 'below' ? r.bottom + RG : r.top - RG - hh;
      if (fits(top, hh)) return { gx: gx2, gy: top + (hh - size) / 2, bx: bx2, by: top + (hh - bh2) / 2, bw: bw2, bh: bh2, face: !left };
    }
    // 3) a very tall target: sit on its roomier edge, inside the screen
    const top = below ? Math.max(M, H - M - size - GAP - bh) : M;
    return { gx: gxNear, gy: top, bx: bxNear, by: top + size + GAP, bw, bh, face: cx < gxNear + size / 2 };
  };

  // Grabby flies to his spot, then the bubble opens
  const place = async (r, step, html) => {
    const L = layout(r, html);
    buddy.classList.toggle('face-left', L.face);
    bubble.style.width = L.bw + 'px';
    bubble.style.minHeight = L.bh + 'px';   // no jumping while the text types
    const moved = Math.hypot((parseFloat(buddy.style.left) || 0) - L.gx, (parseFloat(buddy.style.top) || 0) - L.gy) > 30;
    if (moved && !calm()) { buddy.classList.add('flying'); setMood('cheer'); }
    buddy.style.left = L.gx + 'px'; buddy.style.top = L.gy + 'px';
    bubble.classList.remove('show');
    if (moved && !calm()) { await wait(620); buddy.classList.remove('flying'); buddy.classList.add('land'); setTimeout(() => buddy.classList.remove('land'), 420); }
    setMood(step.mood || (r ? 'point' : 'wave'));
    bubble.style.left = L.bx + 'px'; bubble.style.top = L.by + 'px';
    await wait(60);
    bubble.classList.add('show');
  };
  // after a scroll or rotate: move everything to match, without the flying show
  const snap = () => {
    if (!active) return;
    const r = visRect();
    spot(r);
    const L = layout(r, $('.t-text').innerHTML);
    buddy.classList.toggle('face-left', L.face);
    Object.assign(buddy.style, { left: L.gx + 'px', top: L.gy + 'px' });
    Object.assign(bubble.style, { left: L.bx + 'px', top: L.by + 'px', width: L.bw + 'px', minHeight: L.bh + 'px' });
  };
  const visRect = () => {
    if (!target || !target.isConnected) return null;
    const r = target.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight || !r.width) return null;   // not visible: talk from the middle
    const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
    return { left: r.left, right: r.right, width: r.width, top, bottom, height: bottom - top };
  };

  // typewriter text while Grabby's mouth moves
  const type = async html => {
    const box = $('.t-text');
    clearInterval(typing);
    if (calm()) { box.innerHTML = html; return; }
    const tmp = document.createElement('div'); tmp.innerHTML = html;
    const full = tmp.textContent; let n = 0;
    box.innerHTML = '<span class="t-caret"></span>';
    talk(svg(), true);
    await new Promise(done => {
      typing = setInterval(() => {
        n += 2;
        if (n >= full.length) { clearInterval(typing); box.innerHTML = html; talk(svg(), false); done(); return; }
        box.textContent = full.slice(0, n); box.insertAdjacentHTML('beforeend', '<span class="t-caret"></span>');
      }, 22);
      box.onclick = () => { n = full.length; };
    });
  };

  let ended = false;
  const end = async (completed) => {
    if (ended) return; ended = true;
    clearInterval(typing);
    clearTimeout(snapT); showId++;
    removeEventListener('resize', relayout); removeEventListener('scroll', relayout, true);
    document.removeEventListener('keydown', keys);
    removeEventListener('hashchange', onNav);
    document.removeEventListener('touchmove', block); document.removeEventListener('wheel', block);
    if (waitingTap) target?.removeEventListener('click', waitingTap, true);
    if (completed && final) { await final(root, setMood); }
    root.classList.add('out');
    setTimeout(() => { root.remove(); document.body.classList.remove('touring'); }, 350);
    active = null; lastEnd = Date.now();
    if (uid) markTourDone(uid);
    onFinish && onFinish(completed);
  };

  const htmlOf = step => typeof step.text === 'function' ? step.text() : step.text;
  let showId = 0, stale = () => false;
  const show = async () => {
    const me = ++showId; stale = () => me !== showId || !active;
    const step = list[i];
    $$dots();
    if (waitingTap) { target?.removeEventListener('click', waitingTap, true); waitingTap = null; }
    if (step.route && location.hash.slice(1).split('?')[0] !== step.route) { selfNav = true; location.hash = step.route; await wait(250); selfNav = false; }
    target = step.target ? await find(step.target) : null;
    if (step.target && !target) { // not on screen: skip quietly
      if (i < list.length - 1) { i++; return show(); } return end(true);
    }
    if (target) {
      // bring the target to the middle of the screen (instant, so measurements are right)
      const tr = target.getBoundingClientRect();
      const fixed = !!target.closest('.nav, .t-fixed') || getComputedStyle(target).position === 'fixed';
      if (!fixed) {
        // put the target where there's room below it for Grabby + the bubble
        const need = 104 + measure(htmlOf(step), Math.min(330, innerWidth - 24)) + 40;
        const room = Math.max(0, innerHeight - tr.height);
        const off = Math.max(Math.min(60, room / 2), Math.min(room / 2, room - need));
        const y = Math.max(0, scrollY + tr.top - off);
        if (Math.abs(y - scrollY) > 4) { scrolling = true; window.scrollTo({ top: y, behavior: 'auto' }); await wait(calm() ? 60 : 180); scrolling = false; }
      }
      if (stale()) return;
    }
    const r = visRect();
    spot(r);
    root.classList.toggle('lit', !!r);
    $('.t-back').disabled = i === 0;
    const last = i === list.length - 1;
    $('.t-next').textContent = step.tap ? 'Tap it! 👆' : last ? (step.doneText || "Let's go!") : 'Next';
    $('.t-next').classList.toggle('pulse-hint', !!step.tap);
    const html = htmlOf(step);
    await place(r, step, html);
    if (stale()) return;
    await type(html);
    if (stale()) return;
    if (step.react && !calm()) react(svg(), step.react);
    if (step.burst) burst(svg(), step.burst);
    if (step.tap && target) {
      waitingTap = () => { buzz(20); sfx.correct?.(); setTimeout(next, step.route ? 450 : 150); };
      target.addEventListener('click', waitingTap, { capture: true, once: true });
    }
  };
  const $$dots = () => { $('.t-n').textContent = i + 1; $('.t-bar i').style.width = ((i + 1) / list.length * 100) + '%'; $('.t-count').style.visibility = list.length > 1 ? '' : 'hidden'; };
  let lastTap = 0;
  const tapOk = () => { const t = Date.now(); if (t - lastTap < 250) return false; lastTap = t; return true; };
  const next = () => { if (!tapOk()) return; clearInterval(typing); if (i < list.length - 1) { i++; show(); } else end(true); };
  const back = () => { if (!tapOk()) return; clearInterval(typing); if (i > 0) { i--; show(); } };
  const relayout = () => { if (scrolling) return; spot(visRect()); clearTimeout(snapT); snapT = setTimeout(snap, 140); };
  // the page can still scroll (short phones need it), but a finger on the dark area won't scroll it away
  const block = e => { if (e.target.closest?.('.t-shade')) e.preventDefault(); };
  const keys = e => { if (e.key === 'Escape') end(false); else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); } else if (e.key === 'ArrowLeft') back(); };

  $('.t-next').onclick = () => { if (list[i].tap && target) { target.click(); return; } next(); };
  $('.t-back').onclick = back;
  $('.t-skip').onclick = () => end(false);
  root.querySelectorAll('.t-shade').forEach(s => s.onclick = () => { react(svg(), 'r-wiggle'); bubble.classList.remove('nudge'); void bubble.offsetWidth; bubble.classList.add('nudge'); });
  addEventListener('resize', relayout); addEventListener('scroll', relayout, true);
  document.addEventListener('keydown', keys);
  addEventListener('hashchange', onNav);
  document.addEventListener('touchmove', block, { passive: false }); document.addEventListener('wheel', block, { passive: false });

  // entrance: Grabby pops up from the bottom
  buddy.style.left = (innerWidth / 2 - 52) + 'px'; buddy.style.top = innerHeight + 'px';
  await wait(30);
  show();
}

// ---------------------------------------------------------------- the main app tour
export function mainTour(st, { go, uid, onFinish }) {
  const n = esc(st.name);
  const steps = [
    { text: `Hi ${n}! 👋 I'm <b>Grabby</b>, your study buddy. Let me show you around. It only takes a minute!`, mood: 'wave', react: 'r-jump', burst: ['💙', '✨', '⭐'] },
    { route: 'home', target: '[data-tour=goal]', text: `This ring is your <b>daily goal</b> (${st.goal} cards). Fill it up every day and I'll cheer for you! 🎉` },
    {
      target: '.nav .fab', text: st.hasCards ? 'Tap the <b>camera</b> anytime to scan more notes, or import a PDF, Word or PowerPoint file. I turn them into flashcards!'
        : "Let's start here! Tap the <b>camera</b> to scan your notes, or import a PDF, Word or PowerPoint file. I'll turn them into flashcards! 📸"
    },
    { target: '[data-tour=continue]', skip: !st.hasUnfinished, text: "Unfinished stuff shows up here: drafts, unsaved cards and sessions you didn't finish. You'll never lose your work! 📝" },
    { target: '[data-tour=quick]', text: 'Shortcuts! Quiz yourself, play <b>Match</b>, start a focus <b>Timer</b>, and more.' },
    {
      target: '[data-tour=alarm]', mood: 'alarm', text: st.native
        ? "My favorite: the <b>Surprise Alarm</b> ⏰. I ring at a random time in your study window, even when the app is closed, and LOUD! You can't stop me until you answer correctly. 😈"
        : "My favorite: the <b>Surprise Alarm</b> ⏰. I ring at a random time in your study window, and you can't stop me until you answer correctly! (Get the Android app so I can ring even when it's closed.)"
    },
    { target: '[data-tour=exam]', text: 'Big test coming? 📝 <b>Mock Exam</b> mixes questions from all your decks, timed like the real thing.' },
    { target: '.nav a[href="#notes"]', text: 'All your decks live in <b>My Notes</b>. Share them with classmates using a code or QR.' },
    { target: '.nav a[href="#progress"]', text: 'Watch your <b>streak</b> 🔥, XP and badges grow in <b>Progress</b>.' },
    { target: '[data-tour=settings]', text: 'In <b>Settings</b> you choose your alarm <b>ringtone</b> 🔊 and how often I remind you to study. You can replay this tour there too!' },
    {
      text: st.due ? `You have <b>${st.due} card${st.due > 1 ? 's' : ''}</b> waiting. Let's review them now! 💪` : st.hasCards ? "You're all set! Let's make today productive. 💪" : "You're all set! Ready to make your first deck? 🚀",
      mood: 'cheer', doneText: st.due ? 'Review now' : st.hasCards ? "Let's go!" : 'Scan my notes',
    },
  ];
  return runTour(steps, {
    uid, onFinish,
    final: async (root, setMood) => {
      setMood('cheer'); confetti(70); sfx.done?.();
      await wait(calm() ? 0 : 500);
      go(st.due ? 'study' : st.hasCards ? 'home' : 'scan');
    },
  });
}

// ---------------------------------------------------------------- first-visit tips
const TIPS = {
  scan: { target: '.shutter, #dz', text: 'Snap one page at a time in good light. Or tap <b>📄 File</b> to import a PDF, Word or PowerPoint. 📸' },
  'scan/text': { target: '#tx', text: 'Fix any wrong words here. Lines like <b>“Term – meaning”</b> make the best cards. I save this draft for you automatically! ✏️' },
  'scan/review': { target: '#save', text: 'Check each card, delete the bad ones, then <b>save</b> them to a deck. Unsaved cards stay in your drafts. 📝' },
  notes: { target: '.deck, .empty', text: 'Tap a deck to study it, quiz yourself or share it with classmates. 📚' },
  study: { target: '#fc', text: 'Tap the card to <b>flip</b> it, then tell me how well you knew it. I schedule the next review for you! 🧠' },
  quiz: { target: '.opt', text: "Pick the right answer. If you miss, I'll show you the correct one. 💡" },
  match: { target: '.match-grid, .card', text: 'Match each question with its answer as fast as you can! ⚡' },
  timer: { target: '.timer-ring', text: 'Focus for 25 minutes, then take a short break. I keep you company! 🍅' },
  progress: { target: '.streak-hero, .card', text: 'Study a little every day to grow your streak 🔥 and unlock badges!' },
  settings: { target: '[data-tour=ringtone]', text: 'Pick your alarm sound here. Tap ▶ to hear it. Make it loud so you can\'t ignore me! 🔊' },
  mock: { target: '#start', text: 'Pick your decks and how many questions, then beat the clock! ⏱️' },
};
let tipBusy = false;
export async function maybeTip(key, uid) {
  const tip = TIPS[key];
  if (!tip || !uid || tipBusy || active || tipSeen(uid, key) || !tourDone(uid) || Date.now() - lastEnd < 5000) return;
  tipBusy = true;
  try {
    await wait(700);
    const target = await find(tip.target, 2500);
    const here = location.hash.slice(1).split('?')[0] || 'home';
    const sameScreen = here === key || here.startsWith(key + '/') && !TIPS[here] || key === 'scan' && here === 'scan/file';
    if (!target || active || !sameScreen || document.querySelector('.alarm-screen, .modal-bg, .modal')) return;
    LS.set(`sb_tip_${key}_${uid}`, '1');
    await runTour([{ target: tip.target, text: tip.text, doneText: 'Got it!' }], {});
  } finally { tipBusy = false; }
}
