// ============================================================
// Admin Dashboard — see every user by name, what they do, analytics, and manage accounts.
// Only accounts with role = 'admin' can open it (enforced by the database rules too).
// ============================================================
import { CONFIG } from './config.js';
import { db } from './data.js';
import { esc, $, $$, mascot, icon, toast, modal, ago, ymd, startMascotLife } from './ui.js';
import { getAnnouncements, saveAnnouncement, toggleAnnouncement, deleteAnnouncement, getAppControls, saveAppControls, refreshAdminConfig } from './v2-store.js';
startMascotLife();

const root = $('#admin');
let users = [], sortKey = 'last_seen_at', sortDir = -1;
const ROLE = { student: '📚 Student', admin: '🛡️ Admin' };
const roleName = r => ROLE[r] || (r === 'admin' ? ROLE.admin : ROLE.student);
const EVENT = {
  signed_up: 'signed up', logged_in: 'logged in', logged_out: 'logged out', onboarded: 'finished setup', notes_scanned: 'scanned notes',
  cards_saved: 'saved cards', deck_created: 'created a deck', deck_deleted: 'deleted a deck', deck_shared: 'shared a deck', deck_imported: 'imported a shared deck',
  streak: 'kept a streak', alarm_snoozed: 'snoozed an alarm', alarm_settings_changed: 'changed alarm settings', lesson_plan_saved: 'saved a lesson plan',
  journal_saved: 'wrote a journal entry', ai_cards_generated: 'generated AI cards', file_imported: 'imported notes', settings_saved: 'updated settings',
};
const YEAR_LEVELS = ['', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11 (SHS)', 'Grade 12 (SHS)',
  '1st Year College', '2nd Year College', '3rd Year College', '4th Year College', '5th Year / Graduate', 'Board Exam Reviewee', 'Other'];
const online = u => u.last_seen_at && Date.now() - new Date(u.last_seen_at) < 10 * 60000;

async function start() {
  root.innerHTML = `<div class="loader">${mascot('think', 90)}<b>Loading dashboard…</b></div>`;
  try {
    if (!(await db.init())) return loginForm();
    const p = await db.profile();
    if (p.role !== 'admin' || p.is_disabled) {
      root.innerHTML = `<div class="card center" style="max-width:420px;margin:60px auto">${mascot('think', 100)}<h2>Admins only</h2><p class="muted">Your account (${esc(p.email)}) ${p.is_disabled ? 'is disabled. Ask another admin to enable it.' : 'is not an admin.'}</p><a class="btn" href="index.html">Back to the app</a></div>`;
      return;
    }
    await refreshAdminConfig();
    await load();
  } catch (e) { root.innerHTML = `<div class="card">${esc(e.message)}</div>`; }
}

function loginForm() {
  root.innerHTML = `<div class="card pop" style="max-width:420px;margin:50px auto"><div class="center">${mascot('wink', 100)}<h2>Admin login</h2></div>
    <form id="f"><label>Email</label><input type="email" name="email" required><label>Password</label><input type="password" name="password" required>
    <button class="btn block" style="margin-top:14px">Log in</button></form></div>`;
  $('#f').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { await db.signIn(f.email, f.password); start(); } catch (err) { toast(err.message, 'error'); }
  };
}

async function load() {
  const keep = ['q', 'fr', 'fs', 'fy', 'fm', 'fa'].map(id => $('#' + id)?.value || '');
  users = await db.adminUsers();
  const activity = await db.adminActivity(80);
  const today = ymd();
  const active = d => users.filter(u => u.last_seen_at && Date.now() - new Date(u.last_seen_at) < d * 864e5).length;
  const alarmsTotal = users.reduce((a, u) => a + (+u.alarms_total || 0), 0);
  const alarmsStudied = users.reduce((a, u) => a + (+u.alarms_studied || 0), 0);
  const k = {
    total: users.length,
    online: users.filter(online).length,
    today: users.filter(u => u.last_seen_at && ymd(new Date(u.last_seen_at)) === today).length,
    week: active(7),
    minutes: users.reduce((a, u) => a + +(u.minutes_7d || 0), 0),
    quiz: (q => q.length ? Math.round(q.reduce((a, u) => a + +u.avg_quiz_pct, 0) / q.length) : null)(users.filter(u => u.avg_quiz_pct != null)),
    decks: users.reduce((a, u) => a + (+u.decks || 0), 0),
    alarmPct: alarmsTotal ? Math.round(100 * alarmsStudied / alarmsTotal) : null,
  };
  const schools = [...new Set(users.map(u => u.school).filter(Boolean))].sort();
  const years = [...new Set(users.map(u => u.year_level).filter(Boolean))].sort();
  const majors = [...new Set(users.map(u => u.major).filter(Boolean))].sort();

  // Insights: Top 5 active students + School breakdown
  const topStudents = [...users]
    .sort((a, b) => (+b.minutes_7d || 0) - (+a.minutes_7d || 0) || (+b.streak || 0) - (+a.streak || 0))
    .slice(0, 5);
  const schoolCounts = Object.entries(users.reduce((m, u) => { const s = u.school || '(No school)'; m[s] = (m[s] || 0) + 1; return m; }, {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxSch = Math.max(1, ...(schoolCounts.map(x => x[1])));

  root.innerHTML = `
    <div class="a-head">${mascot('happy', 64, 'a-mascot')}<div class="a-title"><h1>${esc(CONFIG.APP_NAME)} Admin</h1><small class="muted">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</small></div>
      ${db.demo ? '<span class="chip a-demo">🧪 Demo mode — this browser only</span>' : ''}
      <div class="a-actions"><button class="btn small white" id="csv" aria-label="Export CSV">⬇️<span> Export CSV</span><em> CSV</em></button><button class="btn small ghost" id="ref" aria-label="Refresh">↻<span> Refresh</span><em> Refresh</em></button><a class="btn small" href="index.html" aria-label="Open app">📱<span> Open app</span><em> App</em></a></div></div>
    <div class="kpis stagger">
      <div class="kpi k1"><span class="k-ic">👥</span><b>${k.total}</b><small>Total users</small></div>
      <div class="kpi k2"><span class="k-ic">🟢</span><b>${k.online}</b><small>Online now</small></div>
      <div class="kpi k3"><span class="k-ic">📅</span><b>${k.today}</b><small>Active today</small></div>
      <div class="kpi k4"><span class="k-ic">📈</span><b>${k.week}</b><small>Active (7d)</small></div>
      <div class="kpi k5"><span class="k-ic">⏱️</span><b>${Math.round(k.minutes / 6) / 10}h</b><small>Study time (7d)</small></div>
      <div class="kpi k6"><span class="k-ic">🎯</span><b>${k.quiz != null ? k.quiz + '%' : '—'}</b><small>Avg quiz score</small></div>
      <div class="kpi k7"><span class="k-ic">🃏</span><b>${k.decks}</b><small>Total decks</small></div>
      <div class="kpi k8"><span class="k-ic">⏰</span><b>${k.alarmPct != null ? k.alarmPct + '%' : '—'}</b><small>Alarms studied</small></div>
    </div>
    <div class="a-insights">
      <div class="card" style="margin-bottom:0">
        <div class="row between" style="margin-bottom:6px"><b>🏆 Top active students (7d)</b><span class="pill">Click for profile</span></div>
        ${topStudents.length ? topStudents.map((u, idx) => `<div class="ins-row tap" data-topid="${u.id}">
          <b>${['🥇', '🥈', '🥉', '4.', '5.'][idx]}</b>
          <span class="grow"><b>${esc(u.full_name || '(no name)')}</b><br><small class="muted">${esc([u.major, u.year_level].filter(Boolean).join(' · ') || u.school || 'Student')}</small></span>
          <span class="pill">🔥 ${u.streak || 0}</span>
          <b>${Math.round(u.minutes_7d || 0)}m</b>
        </div>`).join('') : '<p class="muted small">No student activity yet.</p>'}
      </div>
      <div class="card" style="margin-bottom:0">
        <div class="row between" style="margin-bottom:6px"><b>🏫 Users by school</b><span class="pill">${schools.length} school${schools.length === 1 ? '' : 's'}</span></div>
        ${schoolCounts.length ? schoolCounts.map(([sch, cnt]) => `<div class="ins-row">
          <span style="min-width:120px;max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(sch)}">${esc(sch)}</span>
          <div class="ins-bar"><i style="width:${Math.round(100 * cnt / maxSch)}%"></i></div>
          <b>${cnt}</b>
        </div>`).join('') : '<p class="muted small">No schools recorded yet.</p>'}
      </div>
    </div>
    <div class="a-insights" style="margin-top:12px">
      <div class="card" style="margin-bottom:0">
        <div class="row between" style="margin-bottom:8px"><b>📣 Announcements</b><span class="pill">Synced to students</span></div>
        <form id="annForm" style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px">
          <input type="text" id="annTi" placeholder="Announcement title…" required>
          <input type="text" id="annBo" placeholder="Short message for students (optional)">
          <button class="btn small">Post announcement</button>
        </form>
        <div id="annList"></div>
      </div>
      <div class="card" style="margin-bottom:0">
        <div class="row between" style="margin-bottom:8px"><b>⚙️ App controls</b><span class="pill">Synced to students</span></div>
        <div class="list flat" id="ctrlBox"></div>
        <label style="margin-top:8px">Maintenance banner notice</label>
        <div class="row" style="gap:6px"><input type="text" id="ctrlNotice" placeholder="e.g. Scheduled update tonight at 10 PM" style="flex:1"><button class="btn small" id="ctrlSave">Save</button></div>
      </div>
    </div>
    <div class="mtabs"><button data-pane="users" class="on">👥 Users</button><button data-pane="feed">⚡ Activity</button></div>
    <div class="cols"><div class="pane-users">
      <div class="filters">
        <input type="text" id="q" placeholder="🔎 Search name, email, school, course…">
        <select id="fr"><option value="">All roles</option>${Object.entries(ROLE).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        <select id="fs"><option value="">All schools</option>${schools.map(s => `<option>${esc(s)}</option>`).join('')}</select>
        <select id="fy"><option value="">All years</option>${years.map(y => `<option>${esc(y)}</option>`).join('')}</select>
        <select id="fm"><option value="">All courses</option>${majors.map(m => `<option>${esc(m)}</option>`).join('')}</select>
        <select id="fa"><option value="">Any activity</option><option value="online">Online now</option><option value="7">Active 7 days</option><option value="inactive">Inactive 7+ days</option><option value="disabled">Disabled</option></select>
        <select id="so" class="m-only" aria-label="Sort by"><option value="last_seen_at">Sort: last seen</option><option value="full_name">Sort: name</option><option value="streak">Sort: streak</option><option value="minutes_7d">Sort: study time</option><option value="cards_reviewed_total">Sort: cards</option><option value="avg_quiz_pct">Sort: quiz %</option><option value="created_at">Sort: newest</option></select>
      </div>
      <div class="ulist" id="ulist"></div>
      <div class="tbl-wrap"><table><thead><tr>
        <th data-s="full_name">Name</th><th data-s="school">School</th><th data-s="major">Course / Year</th><th data-s="role">Role</th><th data-s="streak">🔥 Streak</th>
        <th data-s="minutes_7d">Min (7d)</th><th data-s="cards_reviewed_total">Cards</th><th data-s="avg_quiz_pct">Quiz %</th>
        <th data-s="alarms_studied">Alarms</th><th data-s="last_seen_at">Last seen</th><th data-s="created_at">Joined</th></tr></thead>
        <tbody id="tb"></tbody></table></div>
      <p class="muted" id="cnt" style="font-size:13px"></p>
    </div>
    <div class="card feed pane-feed">
      <div class="row between" style="margin-bottom:8px"><h2>Live activity</h2>
        <select id="evFilter" style="width:auto;padding:6px 10px;font-size:13px" aria-label="Filter events"><option value="">All events</option>${[...new Set(activity.map(a => a.event))].map(ev => `<option value="${esc(ev)}">${esc(EVENT[ev] || ev.replace(/_/g, ' '))}</option>`).join('')}</select>
      </div>
      <div id="feedBody"></div>
    </div></div>`;
  const paintFeed = () => {
    const f = $('#evFilter')?.value || '';
    const rows = f ? activity.filter(a => a.event === f) : activity;
    $('#feedBody').innerHTML = rows.map(a => `<div class="it"><b>${esc(a.profiles?.full_name || 'Someone')}</b> ${esc(EVENT[a.event] || a.event.replace(/_/g, ' '))}${a.detail?.title ? ` · <i>${esc(a.detail.title)}</i>` : ''}${a.detail?.count ? ` · ${a.detail.count}` : ''}<br><small class="muted">${ago(a.created_at)}</small></div>`).join('') || '<p class="muted">No matching activity.</p>';
  };
  $('#evFilter').onchange = paintFeed;
  paintFeed();

  const paintAnn = () => {
    const list = getAnnouncements();
    $('#annList').innerHTML = list.length ? list.map(a => `<div class="ins-row" style="gap:6px">
      <span class="grow"><b>${esc(a.title)}</b>${a.body ? `<br><small class="muted">${esc(a.body)}</small>` : ''}</span>
      <button type="button" class="btn small ghost" data-antog="${a.id}">${a.active ? 'On' : 'Off'}</button>
      <button type="button" class="icon-btn sm" data-andel="${a.id}" aria-label="Delete">${icon('trash', 13)}</button>
    </div>`).join('') : '<p class="muted small">No announcements posted.</p>';
    $$('[data-antog]').forEach(b => b.onclick = () => { toggleAnnouncement(b.dataset.antog); paintAnn(); toast('Updated announcement'); });
    $$('[data-andel]').forEach(b => b.onclick = () => { deleteAnnouncement(b.dataset.andel); paintAnn(); toast('Deleted announcement'); });
  };
  $('#annForm').onsubmit = e => {
    e.preventDefault();
    const title = $('#annTi').value.trim();
    if (!title) return;
    saveAnnouncement({ title, body: $('#annBo').value.trim() });
    $('#annTi').value = ''; $('#annBo').value = '';
    toast('Announcement posted ✓'); paintAnn();
  };
  paintAnn();

  const paintCtrl = () => {
    const c = getAppControls();
    $('#ctrlNotice').value = c.notice || '';
    $('#ctrlBox').innerHTML = [
      ['maintenance', '🚧 Show maintenance banner', c.maintenance],
      ['aiEnabled', '✨ Allow Smart AI flashcards (global)', c.aiEnabled !== false],
      ['socialEnabled', '🤝 Study Friends hub visible', c.socialEnabled !== false],
    ].map(([k, l, on]) => `<label class="lrow" style="padding:6px 0"><span class="grow"><b style="font-size:14px">${l}</b></span><span class="switch"><input type="checkbox" data-ck="${k}" ${on ? 'checked' : ''}><span></span></span></label>`).join('');
    $$('[data-ck]').forEach(i => i.onchange = () => { saveAppControls({ [i.dataset.ck]: i.checked }); toast('Control updated ✓'); });
  };
  $('#ctrlSave').onclick = () => { saveAppControls({ notice: $('#ctrlNotice').value.trim() }); toast('Notice saved ✓'); };
  paintCtrl();
  $('#csv').onclick = exportCsv;
  $('#ref').onclick = load;
  $$('[data-topid]').forEach(el => el.onclick = () => { const u = users.find(x => x.id === el.dataset.topid); if (u) detail(u); });
  ['q', 'fr', 'fs', 'fy', 'fm', 'fa'].forEach((id, i) => { const el = $('#' + id); if (el) { el.value = keep[i]; el.addEventListener('input', table); } });
  $$('th[data-s]').forEach(th => th.onclick = () => { sortDir = sortKey === th.dataset.s ? -sortDir : -1; sortKey = th.dataset.s; table(); });
  $('#so').value = sortKey;
  $('#so').onchange = e => { sortKey = e.target.value; sortDir = sortKey === 'full_name' ? 1 : -1; table(); };
  $$('.mtabs button').forEach(b => b.onclick = () => { $$('.mtabs button').forEach(x => x.classList.remove('on')); b.classList.add('on'); document.body.classList.toggle('show-feed', b.dataset.pane === 'feed'); });
  table();
}

function filtered() {
  const q = ($('#q')?.value || '').toLowerCase(), r = $('#fr')?.value || '', s = $('#fs')?.value || '', y = $('#fy')?.value || '', m = $('#fm')?.value || '', a = $('#fa')?.value || '';
  return users.filter(u =>
    (!q || [u.full_name, u.email, u.school, u.major, u.year_level].join(' ').toLowerCase().includes(q)) &&
    (!r || (u.role === 'admin' ? 'admin' : 'student') === r) &&
    (!s || u.school === s) &&
    (!y || u.year_level === y) &&
    (!m || u.major === m) &&
    (!a || (a === 'online' ? online(u) : a === 'disabled' ? u.is_disabled : a === '7' ? Date.now() - new Date(u.last_seen_at) < 7 * 864e5 : Date.now() - new Date(u.last_seen_at) >= 7 * 864e5))
  ).sort((x, y2) => {
    const A = x[sortKey] ?? '', B = y2[sortKey] ?? '';
    return (typeof A === 'number' || typeof B === 'number' ? (+A || 0) - (+B || 0) : String(A).localeCompare(String(B))) * sortDir;
  });
}

function table() {
  const list = filtered();
  $('#tb').innerHTML = list.map(u => `<tr data-id="${u.id}">
    <td><span class="${online(u) ? 'dot-on' : 'dot-off'}"></span><b>${esc(u.full_name || '(no name)')}</b>${u.is_disabled ? ' <span class="warn">disabled</span>' : ''}<br><small class="muted">${esc(u.email || '')}</small></td>
    <td>${esc(u.school || '—')}</td>
    <td>${esc([u.major, u.year_level].filter(Boolean).join(' · ') || '—')}</td>
    <td>${roleName(u.role)}</td>
    <td>${u.streak || 0}</td><td>${Math.round(u.minutes_7d || 0)}</td><td>${u.cards_reviewed_total || 0}</td><td>${u.avg_quiz_pct ?? '—'}</td>
    <td>${u.alarms_total ? `${u.alarms_studied}/${u.alarms_total}` : '—'}</td><td>${ago(u.last_seen_at)}</td><td>${u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}</td></tr>`).join('')
    || `<tr><td colspan="11" class="center muted" style="padding:30px">No users match.</td></tr>`;
  // phone view: one card per user
  $('#ulist').innerHTML = list.map(u => `<button class="ucard" data-id="${u.id}">
    <div class="uc-top"><span class="${online(u) ? 'dot-on' : 'dot-off'}"></span><b>${esc(u.full_name || '(no name)')}</b>${u.is_disabled ? ' <span class="warn">disabled</span>' : ''}<span class="uc-role">${roleName(u.role)}</span></div>
    <small class="muted">${esc(u.email || '')}${u.school ? ' · ' + esc(u.school) : ''}${u.major || u.year_level ? ' · ' + esc([u.major, u.year_level].filter(Boolean).join(' ')) : ''}</small>
    <div class="uc-stats"><span>🔥 <b>${u.streak || 0}</b></span><span>⏱ <b>${Math.round(u.minutes_7d || 0)}</b>m</span><span>🃏 <b>${u.cards_reviewed_total || 0}</b></span><span>❓ <b>${u.avg_quiz_pct ?? '—'}</b>%</span><span>⏰ <b>${u.alarms_total ? `${u.alarms_studied}/${u.alarms_total}` : '—'}</b></span></div>
    <small class="muted">Last seen ${ago(u.last_seen_at)}</small></button>`).join('') || '<div class="card center muted">No users match.</div>';
  $('#cnt').textContent = `Showing ${list.length} of ${users.length} users. Tap a user for details.`;
  $$('#tb tr[data-id], #ulist .ucard').forEach(tr => tr.onclick = () => detail(users.find(u => u.id === tr.dataset.id)));
}

async function detail(u) {
  $('.drawer')?.remove();
  const d = document.createElement('div'); d.className = 'drawer';
  d.innerHTML = `<div class="loader">${mascot('think', 70)}</div>`;
  document.body.appendChild(d);
  const x = await db.adminUserDetail(u.id);
  const days = Array.from({ length: 14 }, (_, i) => { const t = new Date(); t.setDate(t.getDate() - 13 + i); return ymd(t); });
  const per = days.map(day => x.sessions.filter(s => ymd(new Date(s.started_at)) === day).reduce((a, s) => a + +s.minutes, 0));
  const max = Math.max(10, ...per);
  const kinds = { review: '🃏 Flashcards', quiz: '❓ Quiz', mock_let: '📝 Mock exam', timer: '🍅 Timer', alarm: '⏰ Alarm' };
  const yearOpts = [...new Set([...YEAR_LEVELS, u.year_level || ''])];
  d.innerHTML = `
    <div class="row between d-head"><div class="row" style="gap:10px">${mascot('happy', 46)}<h2>${esc(u.full_name || '(no name)')}</h2></div><button class="icon-btn" id="x" aria-label="Close">✕</button></div>
    <p class="muted" style="margin:4px 0 14px">${esc(u.email || '')}</p>
    <div class="card"><div class="kv">
      <span>School</span><b>${esc(u.school || '—')}</b>
      <span>Year / Grade</span><b>${esc(u.year_level || '—')}</b>
      <span>Course / Strand</span><b>${esc(u.major || '—')}</b>
      <span>Role</span><b>${roleName(u.role)}</b>
      <span>Streak</span><b>🔥 ${u.streak} (best ${u.best_streak})</b>
      <span>Last mock exam</span><b>${u.last_mock_let_pct != null ? u.last_mock_let_pct + '%' : '—'}</b>
      <span>Decks</span><b>${x.decks.length}</b>
      <span>Consent given</span><b></b>
      <span>Consent version</span><b></b>
      <span>AI cards opted in</span><b></b>
      <span>Joined</span><b></b>
      <span>Last seen</span><b>${ago(u.last_seen_at)}</b>
    </div></div>
    <div class="card"><b>Study minutes · last 14 days</b><div class="bars">${per.map((m, i) => `<i title="${days[i]}: ${Math.round(m)} min" style="height:${(m / max) * 100}%;animation-delay:${i * 30}ms"></i>`).join('')}</div></div>
    <div class="card"><b>Alarm responses</b><p class="muted" style="margin:6px 0">${x.alarms.length ? x.alarms.slice(0, 10).map(a => `${new Date(a.scheduled_for).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} — ${{ studied: '✅ studied', dismissed: '👋 dismissed', snoozed: '😴 snoozed', missed: '❌ missed' }[a.outcome] || a.outcome}${a.snoozes ? ` (${a.snoozes} snooze)` : ''}`).join('<br>') : 'No alarms yet.'}</p></div>
    <div class="card"><b>Recent sessions</b>${x.sessions.slice(0, 15).map(s => `<div class="row between" style="padding:6px 0;border-bottom:1.5px dashed #dbe7fb;font-size:14px"><span>${kinds[s.kind] || s.kind}</span><span class="muted">${s.total ? `${s.correct}/${s.total} · ` : s.cards_reviewed ? `${s.cards_reviewed} cards · ` : ''}${Math.round(s.minutes)}m · ${ago(s.started_at)}</span></div>`).join('') || '<p class="muted">No sessions yet.</p>'}</div>
    <div class="card"><b>Decks (${x.decks.length})</b><p class="muted" style="margin:6px 0">${x.decks.map(dk => `${esc(dk.title)}${dk.subject ? ` (${esc(dk.subject)})` : ''}`).join(', ') || 'None'}</p></div>
    <div class="card sky"><b>Manage account</b>
      <label>Full name</label><input type="text" id="edName" value="${esc(u.full_name || '')}">
      <label>School</label><input type="text" id="edSch" value="${esc(u.school || '')}">
      <label>Year / Grade level</label><select id="edYr">${yearOpts.map(y => `<option value="${esc(y)}" ${(u.year_level || '') === y ? 'selected' : ''}>${esc(y || '— None —')}</option>`).join('')}</select>
      <label>Course / Strand</label><input type="text" id="edMaj" value="${esc(u.major || '')}" placeholder="e.g. BSIT, BSN, STEM">
      <label>Role</label><select id="role">${Object.entries(ROLE).map(([v, l]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="grid2" style="margin-top:12px">
        <button class="btn small" id="sr">Save profile</button>
        <button class="btn small ${u.is_disabled ? '' : 'danger'}" id="dis">${u.is_disabled ? 'Enable account' : 'Disable account'}</button>
      </div>
      <button class="btn small white block" id="dlUser" style="margin-top:10px">⬇️ Export student report (JSON)</button>
    </div>`;
  $('#x', d).onclick = () => d.remove();
  $('#sr', d).onclick = async () => {
    const patch = {
      full_name: $('#edName', d).value.trim() || u.full_name,
      school: $('#edSch', d).value.trim() || null,
      year_level: $('#edYr', d).value || null,
      major: $('#edMaj', d).value.trim() || null,
      role: $('#role', d).value,
    };
    try { await db.adminSetUser(u.id, patch); toast(`Updated ${patch.full_name} ✓`); await load(); d.remove(); } catch (e) { toast(e.message, 'error'); }
  };
  $('#dlUser', d).onclick = () => {
    const report = { exported_at: new Date().toISOString(), user: u, decks: x.decks, recent_sessions: x.sessions, recent_alarms: x.alarms };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const slug = (u.full_name || 'student').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `studybuddy-${slug}-${ymd()}.json`;
    a.click();
    toast('Student report exported ✓');
  };
  $('#dis', d).onclick = () => {
    const m = modal(`<div class="center">${mascot('think', 70)}<h2>${u.is_disabled ? 'Enable' : 'Disable'} ${esc(u.full_name)}?</h2>
      <p class="muted">${u.is_disabled ? 'They will be able to log in again.' : 'They will be logged out and can\'t use the app until you enable them. Their data is kept.'}</p>
      <div class="grid2"><button class="btn white" data-close>Cancel</button><button class="btn ${u.is_disabled ? '' : 'danger'}" id="yes">${u.is_disabled ? 'Enable' : 'Disable'}</button></div></div>`);
    $('#yes', m.el).onclick = async () => {
      try { await db.adminSetUser(u.id, { is_disabled: !u.is_disabled }); m.close(); d.remove(); toast('Updated'); load(); } catch (e) { toast(e.message, 'error'); }
    };
  };
}

function exportCsv() {
  const cols = ['full_name', 'email', 'school', 'year_level', 'major', 'role', 'streak', 'best_streak', 'minutes_7d', 'sessions_7d',
    'cards_reviewed_total', 'avg_quiz_pct', 'last_mock_let_pct', 'decks', 'alarms_total', 'alarms_studied', 'is_disabled', 'created_at', 'last_seen_at'];
  const cell = v => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // prevent spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(','), ...filtered().map(u => cols.map(c => cell(u[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = `studybuddy-users-${ymd()}.csv`; a.click();
  db.logEvent('admin_exported_csv', { rows: filtered().length });
}

start();
setInterval(() => { if (!$('.drawer') && $('#tb')) load(); }, 60000); // auto-refresh every minute
