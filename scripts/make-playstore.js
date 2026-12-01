// ============================================================
// Study Buddy — Real-App Google Play Store Asset Generator
// Uses Electron + Chrome DevTools Protocol (CDP) mobile emulation
// for pixel-perfect 780x1688 real app captures (no desktop scrollbar,
// zero OS window-height clamping) and exact 1024x500 + 1080x1920 PNGs.
// ============================================================
const { app, BrowserWindow } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

app.on('window-all-closed', e => e.preventDefault());

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const OUT_PROJECT = path.join(ROOT, 'playstore-assets');
const OUT_ARTIFACT = process.env.SB_ARTIFACT_OUT || '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
let currentPosterHtml = '';

function startAppServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/sw.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        return res.end('// disabled during screenshot capture');
      }
      if (urlPath === '/__poster.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(currentPosterHtml);
      }
      if (urlPath === '/config.js') {
        const orig = fs.readFileSync(path.join(APP_DIR, 'config.js'), 'utf8');
        const patched = orig.replace(/SUPABASE_URL:\s*'[^']*'/, "SUPABASE_URL: ''");
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(patched);
      }
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.join(APP_DIR, rel);
      if (!full.startsWith(APP_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404); return res.end('Not found');
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function buildSeedScript() {
  return `(() => {
    localStorage.clear();
    const uid = 'demo1';
    const now = new Date();
    const ymdLocal = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const daysAgoIso = (d, hr = 19) => { const x = new Date(now); x.setDate(x.getDate() - d); x.setHours(hr, 15, 0, 0); return x.toISOString(); };
    const daysFromNowYmd = d => { const x = new Date(now); x.setDate(x.getDate() + d); return ymdLocal(x); };
    const today = ymdLocal(now);

    const profile = {
      id: uid, email: 'alex@student.edu', full_name: 'Alex Santos',
      school: "Saint Mary's College of Labason, Inc.", year_level: '2nd Year College', major: 'BSIT',
      role: 'student', study_window_start: '18:00', study_window_end: '21:00',
      study_days: [0, 1, 2, 3, 4, 5, 6], blocked_times: [], alarms_per_day: 2,
      alarm_intensity: 'normal', alarm_peek: false, daily_goal: 20,
      streak: 12, best_streak: 14, streak_freezes: 2, last_study_date: today,
      xp: 680, is_minor: false, guardian_consent: false, consent_at: daysAgoIso(45), is_disabled: false,
      created_at: daysAgoIso(45), last_seen_at: now.toISOString(),
    };

    const decks = [
      { id: 'dk_bio', owner_id: uid, user_id: uid, title: 'Biology: Cell Structure', subject: 'Biology', is_shared: true, created_at: daysAgoIso(20) },
      { id: 'dk_net', owner_id: uid, user_id: uid, title: 'IT104: Networking Basics', subject: 'Networking', is_shared: false, created_at: daysAgoIso(14) },
      { id: 'dk_his', owner_id: uid, user_id: uid, title: 'World History: Renaissance', subject: 'History', is_shared: false, created_at: daysAgoIso(9) },
      { id: 'dk_cal', owner_id: uid, user_id: uid, title: 'Calculus: Derivatives', subject: 'Mathematics', is_shared: false, created_at: daysAgoIso(5) },
    ];

    const mkCard = (id, deck_id, front, back, interval_days, lapses, dueOffsetDays) => ({
      id, deck_id, owner_id: uid, user_id: uid, front, back,
      ease: 2.5, interval_days, reps: interval_days > 0 ? 4 : 0, lapses,
      due_at: daysAgoIso(-dueOffsetDays), created_at: daysAgoIso(12),
    });

    const cards = [
      mkCard('c1', 'dk_bio', 'What organelle is the powerhouse of the cell?', 'Mitochondria — generates ATP through cellular respiration.', 28, 0, 10),
      mkCard('c2', 'dk_bio', 'What process do plants use to convert sunlight into chemical energy?', 'Photosynthesis (inside chloroplasts using chlorophyll).', 24, 0, 8),
      mkCard('c3', 'dk_bio', 'Which organelle synthesizes proteins from mRNA?', 'Ribosomes (found free in cytoplasm or on rough ER).', 16, 1, -1),
      mkCard('c4', 'dk_bio', 'What is the fluid mosaic model?', 'Describes the cell membrane as a flexible phospholipid bilayer with embedded proteins.', 4, 2, -2),
      mkCard('c5', 'dk_bio', 'What is the main function of the Golgi apparatus?', 'Modifies, sorts, and packages proteins for secretion or delivery.', 22, 0, 5),

      mkCard('c6', 'dk_net', 'Which OSI layer handles logical addressing and routing?', 'Layer 3 — the Network Layer (IP addresses and routers).', 25, 0, 12),
      mkCard('c7', 'dk_net', 'What protocol reliably delivers ordered packets over IP?', 'TCP (Transmission Control Protocol) using a 3-way handshake.', 21, 0, 7),
      mkCard('c8', 'dk_net', 'What does DNS stand for and what does it do?', 'Domain Name System — translates domain names into IP addresses.', 12, 1, -1),
      mkCard('c9', 'dk_net', 'Which port number does HTTPS use by default?', 'Port 443 (encrypted with TLS/SSL).', 3, 2, -1),

      mkCard('c10', 'dk_his', 'Where did the European Renaissance begin in the 14th century?', 'Florence, Italy — fueled by trade and patronage.', 22, 0, 6),
      mkCard('c11', 'dk_his', 'Who invented the movable-type printing press around 1440?', 'Johannes Gutenberg — revolutionizing literacy and knowledge.', 18, 0, 3),
      mkCard('c12', 'dk_his', 'What movement emphasized human potential and classical texts?', 'Humanism (studying Greek and Roman literature and philosophy).', 5, 1, -1),

      mkCard('c13', 'dk_cal', 'What is the Power Rule for derivatives?', 'd/dx [x^n] = n * x^(n - 1).', 14, 0, 4),
      mkCard('c14', 'dk_cal', 'What is the derivative of sin(x)?', 'cos(x).', 10, 0, 2),
      mkCard('c15', 'dk_cal', 'When do you use the Chain Rule?', 'When differentiating a composite function f(g(x)).', 2, 2, -1),
    ];

    const sessions = [
      { id: 's_t1', user_id: uid, kind: 'review', started_at: daysAgoIso(0, 8), minutes: 14, cards_reviewed: 15, correct: 13, total: 15, meta: { deck: 'dk_bio' } },
      { id: 's_t2', user_id: uid, kind: 'timer', started_at: daysAgoIso(0, 9), minutes: 25, cards_reviewed: 0, correct: 0, total: 0, meta: { completed: true, preset: '25/5' } },
      { id: 's_t3', user_id: uid, kind: 'quiz', started_at: daysAgoIso(0, 10), minutes: 6, cards_reviewed: 0, correct: 9, total: 10, meta: { deck: 'dk_net' } },
    ];
    for (let d = 1; d <= 78; d++) {
      if (d % 4 === 0 && d > 12) continue;
      const mins = ((d * 13) % 45) + 12;
      const crds = ((d * 7) % 24) + 6;
      sessions.push({
        id: 's_h_' + d, user_id: uid, kind: d % 5 === 0 ? 'quiz' : d % 3 === 0 ? 'timer' : 'review',
        started_at: daysAgoIso(d, 19), minutes: mins, cards_reviewed: crds,
        correct: Math.max(4, crds - 2), total: crds, meta: { completed: true },
      });
    }
    sessions.push({ id: 's_al', user_id: uid, kind: 'alarm', started_at: daysAgoIso(1, 7), minutes: 2, cards_reviewed: 3, correct: 3, total: 3, meta: {} });
    sessions.push({ id: 's_mk', user_id: uid, kind: 'mock_let', started_at: daysAgoIso(3, 18), minutes: 18, cards_reviewed: 0, correct: 18, total: 20, meta: { pct: 90 } });

    localStorage.setItem('studybuddy_demo_uid', uid);
    localStorage.setItem('studybuddy_demo_db', JSON.stringify({
      users: [{ id: uid, email: profile.email, pw: 'demo' }],
      profiles: { [uid]: profile },
      decks, cards, sessions, alarms: [], activity: [], lessons: [], journal: [],
    }));

    localStorage.setItem('sb_onboarded_' + uid, '1');
    localStorage.setItem('sb_tour_' + uid, '1');
    ['home','notes','deck','scan','scan/text','scan/review','study','quiz','mock','timer','progress','profile','settings','match','share','blitz','write','audio','wardrobe','planner','rescue','dream','notebooks','vault','revival','universe','room','achievements','ghost','friends']
      .forEach(k => localStorage.setItem('sb_tip_' + k + '_' + uid, '1'));

    localStorage.setItem('sb_exams_' + uid, JSON.stringify([
      { id: 'ex1', title: 'Biology Midterm Exam', date: daysFromNowYmd(5), deckIds: ['dk_bio'] },
    ]));
    localStorage.setItem('sb_stars_' + uid, JSON.stringify(['c1', 'c4', 'c6', 'c13']));
    localStorage.setItem('sb_wardrobe_' + uid, JSON.stringify({ owned: ['cap', 'glasses', 'headphones', 'crown'], equipped: 'cap', spent: 250 }));
    localStorage.setItem('sb_quests_' + uid + '_' + today, JSON.stringify({ cards: 15, right: 12, mode: 2, claimed: ['cards'], chest: false }));

    localStorage.setItem('sb_v2_prog_' + uid, JSON.stringify({
      coins: 185, path: 'scholar', lastLevel: 4, ghostSessions: 2, nightSessions: 3, rescueDone: 1, dreamCount: 3,
      history: [{ at: now.toISOString(), coins: 20, reason: 'Focus round completed' }],
    }));
    localStorage.setItem('sb_v2_tasks_' + uid, JSON.stringify([
      { id: 'tk1', title: 'Review Biology Chapter 4 Diagrams', subject: 'Biology', due: today, priority: 'high', minutes: 30, status: 'todo',
        desc: 'Focus on mitochondria, ribosomes & Golgi apparatus.',
        subtasks: [{ text: 'Read summary notes', done: true }, { text: 'Review 15 flashcards', done: true }, { text: 'Score 90% on practice quiz', done: false }],
        createdAt: daysAgoIso(2), completedAt: null, rewarded: false },
      { id: 'tk2', title: 'IT104 Subnetting Practice Sheet', subject: 'Networking', due: today, priority: 'med', minutes: 25, status: 'todo',
        desc: 'Complete items 1-10 before lab.', subtasks: [{ text: 'Review CIDR table', done: true }, { text: 'Solve problems 1-10', done: false }],
        createdAt: daysAgoIso(1), completedAt: null, rewarded: false },
      { id: 'tk3', title: 'Calculus Chain Rule Problem Set', subject: 'Mathematics', due: daysFromNowYmd(2), priority: 'med', minutes: 40, status: 'todo',
        desc: '', subtasks: [], createdAt: daysAgoIso(1), completedAt: null, rewarded: false },
      { id: 'tk4', title: 'Outline Renaissance Essay', subject: 'History', due: today, priority: 'low', minutes: 20, status: 'completed',
        desc: '', subtasks: [], createdAt: daysAgoIso(3), completedAt: now.toISOString(), rewarded: true },
    ]));
    localStorage.setItem('sb_v2_notes_' + uid, JSON.stringify([
      { id: 'nt1', title: 'Cell Organelles Cheat Sheet', subject: 'Biology', tags: ['midterm', 'cells'], pinned: true, fav: true,
        content: 'Mitochondria: powerhouse of the cell, produces ATP.\\nRibosomes: protein synthesis.\\nChloroplasts: photosynthesis in plant cells.',
        createdAt: daysAgoIso(3), updatedAt: daysAgoIso(0, 8) },
      { id: 'nt2', title: 'OSI 7-Layer Mnemonic', subject: 'Networking', tags: ['it104', 'osi'], pinned: false, fav: true,
        content: 'All People Seem To Need Data Processing (Application to Physical).', createdAt: daysAgoIso(5), updatedAt: daysAgoIso(1) },
    ]));
    localStorage.setItem('sb_v2_room_' + uid, JSON.stringify({
      owned: ['wp_sky', 'wp_stars', 'lamp_classic', 'lamp_moon', 'pl_none', 'pl_sprout', 'po_none', 'po_galaxy', 'win_day', 'win_night'],
      equipped: { wallpaper: 'wp_stars', lamp: 'lamp_moon', plant: 'pl_sprout', poster: 'po_galaxy', window: 'win_night' },
    }));
  })();`;
}

async function attachEmulation(win, width, height, deviceScaleFactor, mobile) {
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor, mobile,
  });
  return dbg;
}

async function cdpSnapBase64(dbg, width, height, scale = 1) {
  const { data } = await dbg.sendCommand('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width, height, scale },
  });
  return data;
}

async function captureAppScreens(baseUrl) {
  const win = new BrowserWindow({
    width: 390, height: 844, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: false, backgroundThrottling: false },
  });

  // Step 1: Load neutral page on same origin, seed localStorage, THEN load index.html fresh!
  await win.loadURL(`${baseUrl}/manifest.json`);
  await win.webContents.executeJavaScript(buildSeedScript());
  await win.loadURL(`${baseUrl}/index.html#home`);
  const dbg = await attachEmulation(win, 390, 844, 2, true);
  await win.webContents.executeJavaScript('document.fonts.ready');
  await win.webContents.insertCSS('::-webkit-scrollbar{display:none!important;} body{scrollbar-width:none!important;}');
  await sleep(1000);

  const raw = {};
  const snap = async (key, hash, extraJs = '', waitMs = 700) => {
    await win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)};`);
    await sleep(waitMs);
    if (extraJs) {
      await win.webContents.executeJavaScript(extraJs);
      await sleep(300);
    }
    const b64 = await cdpSnapBase64(dbg, 390, 844, 2);
    raw[key] = 'data:image/png;base64,' + b64;
    console.log(`Captured real mobile screen: ${key} (780x1688)`);
  };

  await snap('home', 'home', `window.scrollTo(0, 0);`, 900);
  await snap('notes', 'notes', `window.scrollTo(0, 0);`, 700);
  await snap('scan', 'scan', `window.scrollTo(0, 0);`, 650);
  await snap('blitz', 'blitz', `
    const c = document.getElementById('blCombo'); if (c) c.textContent = '🔥 5x';
    const s = document.getElementById('blScore'); if (s) s.textContent = '⭐ 120';
    const t = document.getElementById('blTime'); if (t) t.textContent = '⏱ 47s';
    window.scrollTo(0, 0);
  `, 700);
  await snap('timer', 'timer', `
    document.querySelectorAll('#scWrap [data-sc]').forEach(b => b.classList.toggle('on', b.dataset.sc === 'rain'));
    const subj = document.getElementById('tSubj'); if (subj) subj.value = 'Biology Midterm';
    window.scrollTo(0, 0);
  `, 700);
  await snap('planner', 'planner', `window.scrollTo(0, 0);`, 700);
  await snap('universe', 'universe', `window.scrollTo(0, 0);`, 700);
  await snap('room', 'room', `window.scrollTo(0, 0);`, 700);
  await snap('progress', 'progress', `window.scrollTo(0, 0);`, 800);
  await snap('achievements', 'achievements', `window.scrollTo(0, 0);`, 700);

  // Capture REAL Android Surprise Study Alarm screen (alarm.html)
  await win.loadURL(`${baseUrl}/alarm.html`);
  await win.webContents.executeJavaScript('document.fonts.ready');
  await win.webContents.insertCSS('::-webkit-scrollbar{display:none!important;} body{scrollbar-width:none!important;}');
  await sleep(450);
  await win.webContents.executeJavaScript(`
    const a = document.getElementById('a');
    if (a) {
      const clk = a.querySelector('.clock'); if (clk) clk.textContent = '7:00 AM';
      const h1 = a.querySelector('h1'); if (h1) h1.textContent = 'Wake up, Alex!';
      const dots = a.querySelectorAll('.dots i'); if (dots[0]) dots[0].classList.add('on');
      const qh = a.querySelector('.q-head'); if (qh) qh.textContent = 'What organelle is the powerhouse of the cell?';
      const opts = a.querySelectorAll('.opt span:last-child');
      const ans = ['Mitochondria', 'Golgi apparatus', 'Ribosome', 'Lysosome'];
      opts.forEach((el, idx) => { if (ans[idx]) el.textContent = ans[idx]; });
    }
  `);
  await sleep(300);
  raw.alarm = 'data:image/png;base64,' + (await cdpSnapBase64(dbg, 390, 844, 2));
  console.log('Captured real mobile screen: alarm (780x1688)');

  dbg.detach();
  win.destroy();
  return raw;
}

const iconSvgDataUri = () => 'data:image/svg+xml;base64,' + Buffer.from(fs.readFileSync(path.join(APP_DIR, 'icon.svg'), 'utf8')).toString('base64');

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px; height: 1920px; overflow: hidden; position: relative;
    font-family: 'Fredoka', 'Baloo 2', 'Nunito', 'Segoe UI', system-ui, sans-serif;
    background:
      radial-gradient(circle at 18px 18px, rgba(255,255,255,.16) 4px, transparent 4.5px) 0 0 / 44px 44px,
      linear-gradient(165deg, #2563eb 0%, #3b82f6 48%, #60a5fa 100%);
    color: #fff;
  }
  .cloud { position: absolute; background: rgba(255,255,255,.18); border-radius: 999px; }
  .spark { position: absolute; color: #fbbf24; font-size: 38px; filter: drop-shadow(0 3px 0 #1e3a8a); }
  .spark.w { color: #fff; font-size: 26px; }
  .poster {
    width: 1080px; height: 1920px; position: relative;
    display: flex; flex-direction: column; align-items: center;
    padding: 58px 54px 0;
  }
  .tag-pill {
    display: inline-flex; align-items: center; gap: 10px;
    background: #fbbf24; color: #0f2a6b; font-weight: 700; font-size: 23px;
    padding: 9px 26px; border-radius: 999px; border: 4px solid #1e3a8a;
    box-shadow: 0 6px 0 #1e3a8a; letter-spacing: .04em; text-transform: uppercase;
    margin-bottom: 20px;
  }
  .headline {
    text-align: center; font-size: 66px; font-weight: 700; line-height: 1.08;
    color: #fff; -webkit-text-stroke: 4px #1e3a8a; paint-order: stroke fill;
    text-shadow: 0 8px 0 #1e3a8a; margin-bottom: 14px; max-width: 970px;
  }
  .sub {
    text-align: center; font-size: 29px; font-weight: 500; color: #eff6ff;
    line-height: 1.28; max-width: 930px; margin-bottom: 24px;
    text-shadow: 0 2px 6px rgba(15,42,107,.35);
  }
  .pills {
    display: flex; flex-wrap: wrap; justify-content: center; gap: 11px;
    margin-bottom: 30px; max-width: 990px;
  }
  .fpill {
    background: #ffffff; color: #0f2a6b; font-weight: 700; font-size: 22px;
    padding: 10px 20px; border-radius: 999px; border: 3.5px solid #1e3a8a;
    box-shadow: 0 5px 0 #1e3a8a; display: inline-flex; align-items: center; gap: 8px;
  }
  .phone-wrap {
    position: relative; width: 650px; flex: 1; display: flex; justify-content: center; align-items: flex-start;
  }
  .phone {
    width: 632px; background: #0f2a6b; border-radius: 58px; padding: 16px;
    border: 6px solid #1e3a8a;
    box-shadow: 0 26px 60px rgba(15,42,107,.45), 0 0 0 6px rgba(255,255,255,.32);
    position: relative;
  }
  .phone-in {
    border-radius: 44px; overflow: hidden; background: #e8f1ff;
    width: 588px; height: 1272px; position: relative;
  }
  .phone-in img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
  /* Dual-phone layout for Scan+Decks and Universe+Room */
  .dual-wrap { position: relative; width: 970px; height: 1240px; }
  .phone.left { width: 516px; position: absolute; left: 6px; top: 18px; transform: rotate(-3deg); z-index: 1; padding: 14px; border-radius: 50px; }
  .phone.left .phone-in { width: 476px; height: 1030px; border-radius: 38px; }
  .phone.right { width: 526px; position: absolute; right: 6px; top: 74px; transform: rotate(2.8deg); z-index: 2; padding: 14px; border-radius: 50px; }
  .phone.right .phone-in { width: 486px; height: 1052px; border-radius: 38px; }
`;

function posterHtml({ badge, title, sub, pills, img, img2, darkBg, alarmBg }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap" rel="stylesheet">
    <style>${BASE_CSS}
    ${darkBg ? `body { background: radial-gradient(circle at 18px 18px, rgba(255,255,255,.10) 4px, transparent 4.5px) 0 0 / 44px 44px, linear-gradient(165deg, #1e3a8a 0%, #2563eb 55%, #3b82f6 100%); }` : ''}
    ${alarmBg ? `.phone-in { background: #1e3a8a; }` : ''}
    </style></head><body>
    <div class="cloud" style="width:260px;height:80px;top:64px;left:-60px"></div>
    <div class="cloud" style="width:220px;height:68px;top:240px;right:-50px"></div>
    <span class="spark" style="top:84px;right:78px">✦</span>
    <span class="spark w" style="top:175px;left:72px">✦</span>
    <span class="spark" style="top:540px;left:42px;font-size:30px">✦</span>
    <span class="spark w" style="top:610px;right:48px">✦</span>
    <div class="poster">
      <div class="tag-pill">${badge}</div>
      <div class="headline">${title}</div>
      <div class="sub">${sub}</div>
      <div class="pills">${pills.map(p => `<span class="fpill">${p}</span>`).join('')}</div>
      ${img2 ? `
        <div class="dual-wrap">
          <div class="phone left"><div class="phone-in"><img src="${img}"></div></div>
          <div class="phone right"><div class="phone-in"><img src="${img2}"></div></div>
        </div>
      ` : `
        <div class="phone-wrap">
          <div class="phone"><div class="phone-in"><img src="${img}"></div></div>
        </div>
      `}
    </div>
  </body></html>`;
}

function bannerHtml(homeImg) {
  const icon = iconSvgDataUri();
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap" rel="stylesheet">
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        width: 1024px; height: 500px; overflow: hidden; position: relative;
        font-family: 'Fredoka', 'Segoe UI', system-ui, sans-serif;
        background:
          radial-gradient(circle at 14px 14px, rgba(255,255,255,.16) 3px, transparent 3.5px) 0 0 / 32px 32px,
          linear-gradient(135deg, #1d4ed8 0%, #2563eb 45%, #60a5fa 100%);
        color: #fff;
      }
      .wrap { display: flex; align-items: center; height: 500px; padding: 30px 42px; gap: 28px; position: relative; z-index: 2; }
      .left { flex: 1; min-width: 0; }
      .brand { display: flex; align-items: center; gap: 20px; margin-bottom: 14px; }
      .app-ic {
        width: 118px; height: 118px; border-radius: 30px; border: 4.5px solid #1e3a8a;
        box-shadow: 0 8px 0 #1e3a8a; flex: none;
      }
      .title {
        font-size: 62px; font-weight: 700; line-height: 1;
        -webkit-text-stroke: 3.5px #1e3a8a; paint-order: stroke fill;
        text-shadow: 0 6px 0 #1e3a8a;
      }
      .tagline {
        display: inline-block; margin-top: 8px; background: #fbbf24; color: #0f2a6b;
        font-size: 19px; font-weight: 700; padding: 5px 16px; border-radius: 999px;
        border: 3px solid #1e3a8a; box-shadow: 0 4px 0 #1e3a8a;
      }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 11px; margin-top: 18px; max-width: 630px; }
      .pill {
        background: #fff; color: #0f2a6b; font-weight: 700; font-size: 16.5px;
        padding: 10px 14px; border-radius: 18px; border: 3px solid #1e3a8a;
        box-shadow: 0 4px 0 #1e3a8a; white-space: nowrap;
      }
      .right { width: 256px; flex: none; height: 500px; position: relative; }
      .mini-phone {
        position: absolute; top: 24px; right: 0; width: 246px;
        background: #0f2a6b; border-radius: 34px; padding: 8px;
        border: 4px solid #1e3a8a; transform: rotate(3.5deg);
        box-shadow: 0 18px 36px rgba(15,42,107,.45), 0 0 0 4px rgba(255,255,255,.3);
      }
      .mini-in { border-radius: 26px; overflow: hidden; width: 222px; height: 480px; background: #e8f1ff; }
      .mini-in img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
      .spark { position: absolute; color: #fbbf24; font-size: 28px; z-index: 1; filter: drop-shadow(0 2px 0 #1e3a8a); }
    </style></head><body>
    <span class="spark" style="top:18px;left:670px">✦</span>
    <span class="spark" style="bottom:28px;left:636px;color:#fff;font-size:22px">✦</span>
    <div class="wrap">
      <div class="left">
        <div class="brand">
          <img class="app-ic" src="${icon}">
          <div>
            <div class="title">Study Buddy</div>
            <div class="tagline">Study Smarter. Remember Better.</div>
          </div>
        </div>
        <div class="grid">
          <div class="pill">📸 AI Scanner & Flashcards</div>
          <div class="pill">⏰ Surprise Study Alarm</div>
          <div class="pill">🎧 Focus Timer & 11 Sounds</div>
          <div class="pill">🪐 Universe, Room & Planner</div>
          <div class="pill">⚡ 60s Blitz & Mock Exams</div>
          <div class="pill">📴 100% Offline Ready</div>
        </div>
      </div>
      <div class="right">
        <div class="mini-phone"><div class="mini-in"><img src="${homeImg}"></div></div>
      </div>
    </div>
  </body></html>`;
}

async function renderPng(baseUrl, html, width, height, filename) {
  currentPosterHtml = html.replace('</head>', '<style>html{zoom:2;}</style></head>');
  const win = new BrowserWindow({
    width: Math.min(width, 1024), height: Math.min(height, 700), show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });
  win.webContents.setFrameRate(30);
  await win.loadURL(`${baseUrl}/__poster.html?f=${encodeURIComponent(filename)}`);
  const dbg = await attachEmulation(win, width, height, 1, false);
  await win.webContents.executeJavaScript('document.fonts.ready');
  await sleep(400);
  const b64 = await cdpSnapBase64(dbg, width, height, 1);
  const buf = Buffer.from(b64, 'base64');
  fs.writeFileSync(path.join(OUT_PROJECT, filename), buf);
  if (OUT_ARTIFACT) fs.writeFileSync(path.join(OUT_ARTIFACT, filename), buf);
  console.log(`Saved ${filename} (${width}x${height}, ${Math.round(buf.length / 1024)} KB)`);
  dbg.detach();
  win.destroy();
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT_PROJECT, { recursive: true });
  if (OUT_ARTIFACT) fs.mkdirSync(OUT_ARTIFACT, { recursive: true });

  for (const f of fs.readdirSync(OUT_PROJECT)) {
    if (f.endsWith('.jpg')) fs.unlinkSync(path.join(OUT_PROJECT, f));
  }

  const { server, port } = await startAppServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const raw = await captureAppScreens(baseUrl);

    await renderPng(baseUrl, bannerHtml(raw.home), 1024, 500, '00-feature-graphic-1024x500.png');

    const slides = [
      {
        file: '01-home-dashboard.png',
        badge: '✨ Your Virtual Study Companion',
        title: 'Meet Grabby, Your Study Buddy!',
        sub: 'Stay motivated with XP Levels, Study Coins, Streaks, Energy & Daily Quests.',
        pills: ['🔥 Day Streaks', '🎁 Daily Quests & Chest', '⭐ Levels & Coins', '📅 Exam Countdown'],
        img: raw.home,
      },
      {
        file: '02-scan-notes-flashcards.png',
        badge: '📸 Camera + PDF + PPTX + Word',
        title: 'Scan Notes to Flashcards!',
        sub: 'Snap a photo or import PDF, PowerPoint, Word & Excel — AI or Offline Brain builds your deck.',
        pills: ['📷 Live Camera Scanner', '✨ AI + Offline Brain', '📊 Memory Strength Bars', '⭐ Starred & Weak Spots'],
        img: raw.scan,
        img2: raw.notes,
      },
      {
        file: '03-blitz-quiz-modes.png',
        badge: '⚡ 7 Fun Ways to Master Material',
        title: '60s Blitz, Quizzes & Mock Exams!',
        sub: 'Turn boring review into combos, speed rounds, typed recall & classmate challenges.',
        pills: ['⚡ 60-Second Blitz', '✍️ Write Mode + Hints', '🧩 Match Game', '🎓 Timed Mock Exam', '⚔️ Beat My Score'],
        img: raw.blitz,
      },
      {
        file: '04-focus-center-sounds.png',
        badge: '🎧 100% Offline Web Audio',
        title: 'Focus Center & 11 Soundscapes',
        sub: 'Custom Pomodoro timer with Rain, Forest, Ocean, Café & Fire sounds — zero audio downloads.',
        pills: ['🍅 Custom Pomodoro', '👻 Distraction-Free Ghost Mode', '🎧 Commute Audio Mode', '🌙 Dream & Bedtime Recap'],
        img: raw.timer,
      },
      {
        file: '05-surprise-study-alarm.png',
        badge: '⏰ Can’t Stop Until You Answer!',
        title: 'Surprise Study Alarm',
        sub: 'Rings at a random time in your study window — answer your weakest flashcards to stop it!',
        pills: ['🧠 Weak Cards First', '😌 Gentle / ⏰ Normal / 🔥 Hardcore', '🔕 Master Off Switch', '🔒 Lock-Screen Ready'],
        img: raw.alarm,
        darkBg: true,
        alarmBg: true,
      },
      {
        file: '06-planner-rescue-vault.png',
        badge: '📋 Organize Everything Offline',
        title: 'Smart Planner & Study Rescue',
        sub: 'Track assignments with subtasks, break scary deadlines into tiny steps & search your Brain Vault.',
        pills: ['✅ Tasks & Subtasks', '🛟 Study Rescue Timer', '📓 Rich Autosave Notes', '🧠 Brain Vault Search'],
        img: raw.planner,
      },
      {
        file: '07-universe-room-wardrobe.png',
        badge: '🪐 Gamified Study World',
        title: 'Study Universe & Cozy Room!',
        sub: 'Evolve Grabby across 4 paths, conquer subject planets & decorate Grabby’s room with coins.',
        pills: ['🪐 Subject Planets', '🛋️ Cozy Room Shop', '🎩 8 Wardrobe Outfits', '🤝 Study Friends'],
        img: raw.universe,
        img2: raw.room,
      },
      {
        file: '08-progress-heatmap-achievements.png',
        badge: '📈 Track Every Milestone',
        title: 'Streaks, Heatmap & Achievements',
        sub: 'Light up your 12-week heatmap, beat Weekly Challenges & claim 16 rarity achievements!',
        pills: ['🟩 12-Week Heatmap', '📅 Weekly Challenges', '🏆 16 Rarity Achievements', '📸 Shareable Stats PNG'],
        img: raw.progress,
        img2: raw.achievements,
      },
    ];

    for (const s of slides) {
      await renderPng(baseUrl, posterHtml(s), 1080, 1920, s.file);
    }
    console.log('ALL 9 REAL-APP PLAY STORE ASSETS GENERATED SUCCESSFULLY!');
  } catch (err) {
    console.error('CAPTURE ERROR:', err);
    process.exitCode = 1;
  } finally {
    server.close();
    app.quit();
  }
});
