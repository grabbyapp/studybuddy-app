// ============================================================
// StudyBuddy V2 — Study Universe, Buddy Room, Ghost Mode,
//                 Achievements Gallery & Friends/Social Hub
// Theme-locked to StudyBuddy's original cartoon blue-and-white palette.
// ============================================================
import { esc, $, $$, mascot, icon, toast, modal, confetti, sfx, ambient, SOUNDSCAPES, setAmbientVolume, prefs, ymd, react, burst, copyText } from './ui.js';
import { bumpQuest, deckStrength } from './extras.js';
import {
  levelFromXp, evolutionStage, EVOLUTION_PATHS, getProgression, setEvolutionPath,
  awardCoins, bumpStat, getAchievements, claimAchievement,
  ROOM_CATALOG, getRoom, buyOrEquipRoomItem,
  getNotes, getTasks, myFriendCode, getFriends, addFriendLocal, removeFriendLocal,
} from './v2-store.js';

// ---------- 1. STUDY UNIVERSE + BUDDY EVOLUTION (#universe) ----------
export async function universeScreen(ctx) {
  const { view, go, db, P, M } = ctx;
  const uid = db.userId();
  const [decks, cards, sessions] = await Promise.all([db.decks(), db.cards(), db.sessions(90)]);
  const notes = getNotes(uid);
  const xp = db.demo ? (P.xp || 0) : db.localXp();
  const lv = levelFromXp(xp);
  const stage = evolutionStage(lv.level);
  const prog = getProgression(uid);

  // Build real subject planets from user's decks & notes (+ starter subjects if empty)
  const subjMap = new Map();
  const addSubj = name => {
    const clean = String(name || 'General Studies').trim() || 'General Studies';
    const key = clean.toLowerCase();
    if (!subjMap.has(key)) subjMap.set(key, { name: clean, decks: [], cards: [], notes: [] });
    return subjMap.get(key);
  };
  decks.forEach(d => {
    const s = addSubj(d.subject || d.title);
    s.decks.push(d);
    s.cards.push(...cards.filter(c => c.deck_id === d.id));
  });
  notes.forEach(n => { if (n.subject) addSubj(n.subject).notes.push(n); });
  if (subjMap.size === 0) {
    ['Mathematics', 'Science', 'English', 'History', 'Technology'].forEach(addSubj);
  }

  const PLANET_EMOJIS = ['🪐', '🌍', '🌕', '☄️', '🌟', '🛸', '🔵', '🌌'];
  const planets = [...subjMap.values()].map((s, idx) => {
    const mem = deckStrength(s.cards);
    const stars = mem.pct >= 90 ? 3 : mem.pct >= 60 ? 2 : s.cards.length || s.notes.length ? 1 : 0;
    const discoveries = Math.floor(mem.pct / 25);
    return { ...s, emoji: PLANET_EMOJIS[idx % PLANET_EMOJIS.length], mem, stars, discoveries };
  });

  view({
    title: 'Study Universe 🪐', back: 'home',
    right: `<span class="pill">🪙 ${prog.coins}</span>`,
    body: `
      <div class="card sky">
        <div class="row">
          <div>${mascot(lv.level >= 6 ? 'starry' : 'cheer', 82)}</div>
          <div class="grow">
            <span class="chip on">Lv. ${lv.level} · ${stage.badge} ${stage.title}</span>
            <div class="muted small" style="margin-top:6px">${lv.into}/${lv.need} XP to Lv. ${lv.level + 1}${stage.nextAt ? ` · Evolves at Lv. ${stage.nextAt}` : ' · Max Evolution! 🌟'}</div>
            <div class="energy-bar" style="margin-top:6px"><div class="energy-fill" style="width:${lv.pct}%"></div></div>
          </div>
        </div>
        <div class="sound-chips" id="evoPaths" style="margin-top:10px">
          ${EVOLUTION_PATHS.map(p => `<button type="button" class="chip ${prog.path === p.id ? 'on' : ''}" data-ep="${p.id}" title="${esc(p.desc)}">${p.emoji} ${p.name}</button>`).join('')}
        </div>
      </div>
      <div class="grid2" style="margin-bottom:14px">
        <button class="btn small white" data-go="room">🛋️ ${esc(M)}'s Room</button>
        <button class="btn small white" data-go="achievements">🏆 Achievements</button>
      </div>
      <h3 class="sec">Knowledge Galaxy (${planets.length} Planet${planets.length === 1 ? '' : 's'})</h3>
      <div class="galaxy-grid stagger">
        ${planets.map((pl, idx) => `<button type="button" class="card tap planet-card" data-pl="${idx}">
          <div class="pl-orb">${pl.emoji}</div>
          <b>${esc(pl.name)}</b>
          <div class="pl-stars">${'⭐'.repeat(pl.stars)}${'☆'.repeat(3 - pl.stars)}</div>
          <small class="muted">${pl.cards.length} cards · ${pl.mem.pct}%</small>
          <div class="dk-mem-bar" style="width:100%;margin-top:6px"><i class="${pl.mem.tone}" style="width:${pl.mem.pct}%"></i></div>
        </button>`).join('')}
      </div>`,
  });

  $$('#evoPaths [data-ep]').forEach(b => b.onclick = () => {
    setEvolutionPath(uid, b.dataset.ep);
    $$('#evoPaths [data-ep]').forEach(x => x.classList.toggle('on', x === b));
    const p = EVOLUTION_PATHS.find(x => x.id === b.dataset.ep);
    sfx.flip(); toast(`Evolution path: ${p.emoji} ${p.name}`);
  });

  $$('[data-pl]').forEach(b => b.onclick = () => {
    const pl = planets[+b.dataset.pl];
    const firstDeck = pl.decks[0]?.id;
    const m = modal(`<div class="center">
      <div style="font-size:48px">${pl.emoji}</div>
      <h2>${esc(pl.name)}</h2>
      <p class="muted small">${pl.decks.length} deck${pl.decks.length === 1 ? '' : 's'} · ${pl.cards.length} cards · ${pl.notes.length} note${pl.notes.length === 1 ? '' : 's'}</p>
      <div class="pill" style="margin-bottom:10px">Memory: ${pl.mem.pct}% · Discoveries: ${pl.discoveries}/4</div>
      ${firstDeck ? `<div class="grid2">
        <button class="btn small" id="plStudy">🃏 Study</button>
        <button class="btn small white" id="plQuiz">❓ Quiz</button>
      </div>` : `<button class="btn block" id="plScan">📷 Add notes for ${esc(pl.name)}</button>`}
      <button class="btn ghost block small" data-close style="margin-top:10px">Close</button>
    </div>`);
    if (firstDeck) {
      $('#plStudy', m.el).onclick = () => { m.close(); go('study/' + firstDeck); };
      $('#plQuiz', m.el).onclick = () => { m.close(); go('quiz/' + firstDeck); };
    } else {
      $('#plScan', m.el).onclick = () => { m.close(); go('scan'); };
    }
  });
}

// ---------- 2. BUDDY ROOM — CUSTOMIZABLE COZY SVG ROOM (#room) ----------
function renderRoomSvg(eq, buddyMood = 'happy') {
  const wallBg = eq.wallpaper === 'wp_stars' ? '#dbeafe' : eq.wallpaper === 'wp_mint' ? '#e0f2fe' : '#eff6ff';
  const winFill = eq.window === 'win_night' ? '#1e3a8a' : eq.window === 'win_rain' ? '#93c5fd' : '#bae6fd';
  const lampGlow = eq.lamp === 'lamp_moon' ? '#fde68a' : eq.lamp === 'lamp_star' ? '#fef08a' : '#fef9c3';
  return `<div class="room-stage">
    <svg viewBox="0 0 360 210" class="room-svg" aria-label="Grabby's Study Room">
      <!-- Wall & Floor -->
      <rect width="360" height="148" fill="${wallBg}"/>
      ${eq.wallpaper === 'wp_mint' ? `<g stroke="#bfdbfe" stroke-width="6" opacity=".45">${[30,70,110,150,190,230,270,310].map(x => `<line x1="${x}" y1="0" x2="${x}" y2="148"/>`).join('')}</g>` : ''}
      ${eq.wallpaper === 'wp_stars' ? `<g fill="#60a5fa" opacity=".55"><circle cx="38" cy="28" r="3"/><circle cx="115" cy="22" r="2.5"/><circle cx="322" cy="32" r="3"/><circle cx="290" cy="64" r="2"/><circle cx="52" cy="76" r="2.5"/></g>` : ''}
      <rect y="148" width="360" height="62" fill="#dbeafe"/>
      <line x1="0" y1="148" x2="360" y2="148" stroke="#1e40af" stroke-width="3"/>

      <!-- Window -->
      <rect x="26" y="24" width="84" height="72" rx="12" fill="${winFill}" stroke="#1e40af" stroke-width="3"/>
      ${eq.window === 'win_night' ? '<circle cx="84" cy="44" r="9" fill="#fde68a"/><circle cx="48" cy="42" r="2" fill="#fff"/><circle cx="62" cy="62" r="1.8" fill="#fff"/><circle cx="94" cy="72" r="2" fill="#fff"/>' : ''}
      ${eq.window === 'win_day' ? '<circle cx="88" cy="44" r="10" fill="#fbbf24"/><ellipse cx="52" cy="62" rx="16" ry="8" fill="#fff"/>' : ''}
      ${eq.window === 'win_rain' ? '<g stroke="#2563eb" stroke-width="2" stroke-linecap="round"><line x1="44" y1="42" x2="39" y2="56"/><line x1="66" y1="38" x2="61" y2="52"/><line x1="88" y1="48" x2="83" y2="62"/><line x1="56" y1="68" x2="51" y2="82"/></g>' : ''}
      <line x1="68" y1="24" x2="68" y2="96" stroke="#1e40af" stroke-width="2.5"/>
      <line x1="26" y1="60" x2="110" y2="60" stroke="#1e40af" stroke-width="2.5"/>

      <!-- Poster -->
      ${eq.poster !== 'po_none' ? `<rect x="248" y="24" width="76" height="58" rx="10" fill="#fff" stroke="#1e40af" stroke-width="2.6"/>
        <text x="286" y="58" text-anchor="middle" font-size="26">${eq.poster === 'po_galaxy' ? '🪐' : '🎯'}</text>` : ''}

      <!-- Bookshelf -->
      <rect x="242" y="96" width="94" height="52" rx="8" fill="#fff" stroke="#1e40af" stroke-width="2.6"/>
      <line x1="242" y1="122" x2="336" y2="122" stroke="#1e40af" stroke-width="2"/>
      <rect x="252" y="102" width="12" height="20" rx="2" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1.5"/>
      <rect x="267" y="105" width="10" height="17" rx="2" fill="#fbbf24" stroke="#1e3a8a" stroke-width="1.5"/>
      <rect x="280" y="101" width="12" height="21" rx="2" fill="#60a5fa" stroke="#1e3a8a" stroke-width="1.5"/>
      <rect x="296" y="104" width="11" height="18" rx="2" fill="#ff8fab" stroke="#1e3a8a" stroke-width="1.5"/>

      <!-- Cozy Desk -->
      <rect x="86" y="140" width="188" height="14" rx="7" fill="#fff" stroke="#1e40af" stroke-width="3"/>
      <rect x="104" y="154" width="12" height="44" rx="4" fill="#93c5fd" stroke="#1e40af" stroke-width="2.6"/>
      <rect x="244" y="154" width="12" height="44" rx="4" fill="#93c5fd" stroke="#1e40af" stroke-width="2.6"/>

      <!-- Desk Lamp -->
      <ellipse cx="116" cy="120" rx="22" ry="14" fill="${lampGlow}" opacity=".65"/>
      <line x1="116" y1="140" x2="116" y2="122" stroke="#1e40af" stroke-width="3"/>
      <path d="M104 124 L116 108 L128 124 Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="2.4" stroke-linejoin="round"/>

      <!-- Desk Plant -->
      ${eq.plant !== 'pl_none' ? `<rect x="228" y="126" width="22" height="14" rx="4" fill="#fbbf24" stroke="#1e40af" stroke-width="2.2"/>
        <text x="239" y="124" text-anchor="middle" font-size="20">${eq.plant === 'pl_cactus' ? '🌵' : '🌱'}</text>` : ''}
    </svg>
    <div class="room-buddy">${mascot(buddyMood, 92)}</div>
  </div>`;
}

export async function roomScreen(ctx) {
  const { view, db, M } = ctx;
  const uid = db.userId();
  const cats = [
    ['wallpaper', '🖼️ Wall'],
    ['window', '🪟 Window'],
    ['lamp', '💡 Lamp'],
    ['plant', '🌱 Plant'],
    ['poster', '🎯 Poster'],
  ];
  let curCat = 'wallpaper';

  view({
    title: `${M}'s Room 🛋️`, back: 'universe',
    right: `<span class="pill" id="rmCoins">🪙 ${getProgression(uid).coins}</span>`,
    body: `
      <div class="card" style="padding:10px" id="rmScene"></div>
      <div class="sound-chips" id="rmCats" style="margin-bottom:12px">
        ${cats.map(([id, l]) => `<button type="button" class="chip ${id === curCat ? 'on' : ''}" data-rc="${id}">${l}</button>`).join('')}
      </div>
      <div class="w-grid" id="rmItems"></div>`,
  });

  const syncRoom = (cheer = false) => {
    const r = getRoom(uid);
    const coins = getProgression(uid).coins;
    $('#rmCoins').textContent = `🪙 ${coins}`;
    $('#rmScene').innerHTML = renderRoomSvg(r.equipped, cheer ? 'cheer' : 'happy');
    if (cheer) { const m = $('#rmScene .mascot'); if (m) { react(m, 'r-cheer'); burst(m, ['✨', '💙', '🛋️']); } }
    const items = ROOM_CATALOG.filter(i => i.cat === curCat);
    $('#rmItems').innerHTML = items.map(it => {
      const owned = r.owned.includes(it.id);
      const eq = r.equipped[it.cat] === it.id;
      return `<button type="button" class="w-item ${eq ? 'eq' : ''}" data-ri="${it.id}">
        <span class="w-em">${it.emoji}</span>
        <b>${esc(it.name)}</b>
        <span class="pill">${eq ? '✓ Applied' : owned ? 'Apply' : `🪙 ${it.cost}`}</span>
      </button>`;
    }).join('');
    $$('#rmItems [data-ri]').forEach(b => b.onclick = () => {
      try {
        const res = buyOrEquipRoomItem(uid, b.dataset.ri);
        if (res.bought) { confetti(40); sfx.done(); toast(`Unlocked ${res.item.name}! 🎉`); }
        else { sfx.flip(); toast(`Applied ${res.item.name} ✓`); }
        syncRoom(true);
      } catch (e) { toast(e.message, 'error'); }
    });
  };

  $$('#rmCats [data-rc]').forEach(b => b.onclick = () => {
    curCat = b.dataset.rc;
    $$('#rmCats [data-rc]').forEach(x => x.classList.toggle('on', x === b));
    syncRoom(false);
  });
  syncRoom(false);
}

// ---------- 3. FULL ACHIEVEMENTS GALLERY (#achievements) ----------
export async function achievementsScreen(ctx) {
  const { view, db, P, addXp } = ctx;
  const uid = db.userId();
  const [decks, cards, sessions] = await Promise.all([db.decks(), db.cards(), db.sessions(365)]);
  const tasks = getTasks(uid), notes = getNotes(uid);
  const aCtx = { profile: P, decks, cards, sessions, tasks, notes };
  let cat = 'All';

  view({
    title: 'Achievements 🏆', back: 'progress',
    right: `<span class="pill" id="acCoins">🪙 ${getProgression(uid).coins}</span>`,
    body: `
      <div class="sound-chips" id="acCats" style="margin-bottom:12px">
        ${['All', 'Study', 'Focus', 'Learning', 'Consistency', 'Exploration', 'Collection'].map(c => `<button type="button" class="chip ${c === cat ? 'on' : ''}" data-ac="${c}">${c}</button>`).join('')}
      </div>
      <div id="acList"></div>`,
  });

  const paint = () => {
    const all = getAchievements(uid, aCtx);
    const list = cat === 'All' ? all : all.filter(a => a.cat === cat);
    $('#acCoins').textContent = `🪙 ${getProgression(uid).coins}`;
    $('#acList').innerHTML = list.map(a => `<div class="card ach-card ${a.unlocked ? 'got' : ''}">
      <div class="row" style="gap:12px">
        <span style="font-size:30px">${a.icon}</span>
        <div class="grow">
          <div class="row between"><b>${esc(a.name)}</b><span class="rar r-${a.rarity.toLowerCase()}">${a.rarity}</span></div>
          <small class="muted">${esc(a.desc)}</small>
          <div class="q-bar" style="margin-top:6px"><div class="q-fill" style="width:${Math.round(100 * a.cur / a.target)}%"></div></div>
          <div class="row between" style="margin-top:6px">
            <small class="muted">${a.cur}/${a.target} · +${a.xp} XP · +${a.coins} 🪙</small>
            ${a.claimed ? '<span class="pill">Claimed ✓</span>' : a.unlocked ? `<button class="btn small" data-cl="${a.id}">Claim!</button>` : '<span class="muted small">Locked</span>'}
          </div>
        </div>
      </div>
    </div>`).join('');
    $$('[data-cl]').forEach(b => b.onclick = () => {
      const r = claimAchievement(uid, b.dataset.cl, aCtx);
      if (!r) return;
      addXp(r.xp); confetti(55); sfx.done();
      toast(`🏆 ${r.name}: +${r.xp} XP · +${r.coins} 🪙`);
      paint();
    });
  };

  $$('#acCats [data-ac]').forEach(b => b.onclick = () => {
    cat = b.dataset.ac;
    $$('#acCats [data-ac]').forEach(x => x.classList.toggle('on', x === b));
    paint();
  });
  paint();
}

// ---------- 4. GHOST MODE — ZERO-DISTRACTION FOCUS (#ghost) ----------
let ghostInt = null;
export function stopGhostTimer() { if (ghostInt) { clearInterval(ghostInt); ghostInt = null; } }

export async function ghostScreen(ctx) {
  stopGhostTimer();
  const { view, go, db, addXp, recordStudy } = ctx;
  const uid = db.userId();
  let mins = 25, subject = '', sound = 'off', left = 25 * 60, running = false, startedAt = null;
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const showSetup = () => {
    stopGhostTimer();
    view({
      title: 'Ghost Mode 👻', back: 'timer',
      body: `
        <div class="card sky center">
          <h2>Distraction-free focus</h2>
          <p class="muted small" style="margin:4px 0 0">Hides navigation, mascot dialogue, popups & animations — just you, your timer, and your work.</p>
        </div>
        <div class="card">
          <label for="ghSub" style="margin-top:0">What are you studying?</label>
          <input type="text" id="ghSub" placeholder="e.g. Calculus, Programming, History" value="${esc(subject)}">
          <label>Duration (minutes)</label>
          <div class="sound-chips" id="ghDur">${[15, 25, 45, 60].map(m => `<button type="button" class="chip ${mins === m ? 'on' : ''}" data-gm="${m}">${m} min</button>`).join('')}</div>
          <label>Optional background sound</label>
          <div class="sound-chips" id="ghSnd">${SOUNDSCAPES.slice(0, 6).map(s => `<button type="button" class="chip ${sound === s.id ? 'on' : ''}" data-gs="${s.id}">${s.label}</button>`).join('')}</div>
          <button class="btn block" id="ghStart" style="margin-top:16px">👻 Enter Ghost Mode</button>
        </div>`,
    });
    $$('#ghDur [data-gm]').forEach(b => b.onclick = () => { mins = +b.dataset.gm; $$('#ghDur [data-gm]').forEach(x => x.classList.toggle('on', x === b)); });
    $$('#ghSnd [data-gs]').forEach(b => b.onclick = () => { sound = b.dataset.gs; $$('#ghSnd [data-gs]').forEach(x => x.classList.toggle('on', x === b)); });
    $('#ghStart').onclick = () => {
      subject = $('#ghSub').value.trim() || 'Deep Focus';
      left = mins * 60;
      startedAt = new Date().toISOString();
      ambient(sound);
      showActive();
    };
  };

  const showActive = () => {
    view({
      showNav: false,
      body: `<div class="ghost-wrap center">
        <span class="pill">👻 Ghost Mode · ${esc(subject)}</span>
        <div class="ghost-clock" id="ghClock">${mmss(left)}</div>
        <div class="progress-bar" style="width:100%;max-width:300px;margin:0 auto 24px"><i id="ghBar" style="width:0%"></i></div>
        <div class="grid2" style="width:100%;max-width:300px;margin:0 auto">
          <button class="btn white" id="ghPause">⏸ Pause</button>
          <button class="btn danger" id="ghEnd">End</button>
        </div>
      </div>`,
    });
    const totalSec = mins * 60;
    const tick = () => {
      const endAt = Date.now() + left * 1000;
      running = true;
      clearInterval(ghostInt);
      ghostInt = setInterval(() => {
        left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
        const cl = $('#ghClock'), bar = $('#ghBar');
        if (cl) cl.textContent = mmss(left);
        if (bar) bar.style.width = `${Math.round(100 * (1 - left / totalSec))}%`;
        if (left <= 0) finish(true);
      }, 250);
    };
    const finish = async (completed) => {
      stopGhostTimer(); ambient('off');
      const elapsed = Math.max(0.5, (totalSec - left) / 60);
      if (elapsed >= 1) {
        await db.logSession({ kind: 'timer', started_at: startedAt, minutes: elapsed, meta: { completed, ghost: true, subject } });
        if (completed || elapsed >= 5) {
          bumpStat(uid, 'ghostSessions', 1);
          bumpQuest(uid, ymd(), 'mode', 1);
          addXp(completed ? 35 : 15);
          awardCoins(uid, completed ? 25 : 10, `Ghost Mode (${subject})`);
          await recordStudy();
        }
      }
      if (completed) { confetti(60); sfx.done(); }
      view({
        title: 'Ghost Session Complete 👻', back: 'home',
        body: `<div class="card center">${mascot('proud', 110)}<h2>${completed ? 'Pure focus! ✨' : 'Session ended'}</h2>
          <p class="muted">${Math.round(elapsed)} min on <b>${esc(subject)}</b>${elapsed >= 1 ? (completed ? ' · +35 XP · +25 🪙' : ' · +15 XP · +10 🪙') : ''}</p>
          <div class="grid2"><button class="btn white" data-go="home">Home</button><button class="btn" data-go="ghost">Focus again</button></div></div>`,
      });
    };
    $('#ghPause').onclick = () => {
      if (running) { stopGhostTimer(); running = false; $('#ghPause').textContent = '▶ Resume'; }
      else { $('#ghPause').textContent = '⏸ Pause'; tick(); }
    };
    $('#ghEnd').onclick = () => finish(false);
    tick();
  };
  showSetup();
}

// ---------- 5. FRIENDS & SOCIAL STUDY HUB (#friends) ----------
export async function friendsScreen(ctx) {
  const { view, db, P } = ctx;
  const uid = db.userId();
  const myCode = myFriendCode(uid);

  view({
    title: 'Study Friends 🤝', back: 'home',
    body: `
      <div class="card sky">
        <div class="row between">
          <div><small class="muted">Your Friend Code</small><h2 style="letter-spacing:.08em">${esc(myCode)}</h2></div>
          <button class="btn small" id="cpCode">Copy</button>
        </div>
        <small class="muted" style="display:block;margin-top:6px">🧪 Local preview mode: demo study buddies are clearly marked below. Deck sharing & Quiz Challenges already work live with real classmates!</small>
      </div>
      <div class="card">
        <b>➕ Add a classmate by code</b>
        <form id="frForm" class="row" style="gap:8px;margin-top:8px">
          <input type="text" id="frName" placeholder="Name" style="flex:1" required>
          <input type="text" id="frCode" placeholder="SB-XXXXXX" style="width:120px;text-transform:uppercase" required>
          <button class="btn small">Add</button>
        </form>
      </div>
      <h3 class="sec">Study Buddies</h3>
      <div id="frList"></div>
      <h3 class="sec">Study Together</h3>
      <div class="card list">
        <button class="lrow" data-go="timer"><span class="lic">🍅</span><span class="grow"><b>Start a Focus Session</b><small>Sync a Pomodoro round with friends</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="quiz"><span class="lic">⚔️</span><span class="grow"><b>Beat My Score Challenge</b><small>Take a quiz & send your challenge link</small></span>${icon('chevron', 18, 'muted')}</button>
        <button class="lrow" data-go="notes"><span class="lic">📤</span><span class="grow"><b>Share a Deck</b><small>Send any flashcard deck with a 6-letter code</small></span>${icon('chevron', 18, 'muted')}</button>
      </div>`,
  });

  const paint = () => {
    const list = getFriends(uid);
    $('#frList').innerHTML = list.length ? list.map(f => `<div class="card" style="padding:12px 14px">
      <div class="row between">
        <div><b>${esc(f.name)}</b> ${f.demo ? '<span class="pill" style="font-size:11px">Demo</span>' : ''}
          <div class="muted small">${esc(f.code)} · 🔥 ${f.streak}d · ${esc(f.status)}</div></div>
        <button type="button" class="icon-btn sm" data-frdel="${f.id}" aria-label="Remove">${icon('trash', 14)}</button>
      </div>
    </div>`).join('') : `<div class="card empty"><p>No study buddies yet — add a friend code above!</p></div>`;
    $$('[data-frdel]').forEach(b => b.onclick = () => { removeFriendLocal(uid, b.dataset.frdel); toast('Removed'); paint(); });
  };

  $('#cpCode').onclick = () => { copyText(myCode); toast(`Copied ${myCode} ✓`); };
  $('#frForm').onsubmit = e => {
    e.preventDefault();
    try {
      addFriendLocal(uid, $('#frName').value, $('#frCode').value);
      $('#frName').value = ''; $('#frCode').value = '';
      sfx.correct(); toast('Friend added ✓'); paint();
    } catch (err) { toast(err.message, 'error'); }
  };
  paint();
}
