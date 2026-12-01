// ============================================================
// StudyBuddy V2 — Smart Study Planner, Study Rescue & Dream Mode
// Theme-locked to StudyBuddy's original cartoon blue-and-white palette.
// ============================================================
import { esc, $, $$, mascot, icon, toast, modal, confetti, sfx, ymd, react, burst } from './ui.js';
import { bumpQuest, nextExamInfo } from './extras.js';
import {
  getTasks, saveTask, deleteTask, toggleTaskComplete,
  buildRescuePlan, getRescuePlans, saveRescuePlan, deleteRescuePlan,
  getDreams, saveDream, awardCoins, bumpStat,
} from './v2-store.js';

// ---------- 1. SMART STUDY PLANNER (#planner) ----------
export async function plannerScreen(ctx) {
  const { view, go, db, addXp, M } = ctx;
  const uid = db.userId();
  const today = ymd();
  let tab = 'today'; // today | upcoming | all | completed
  let search = '';
  let sortBy = 'due';

  view({
    title: 'Study Planner', back: 'home',
    right: `<button class="icon-btn" id="plAddTop" aria-label="New task">${icon('plus')}</button>`,
    body: `
      <div class="seg" id="plTabs" style="margin-bottom:10px">
        <button type="button" class="on" data-t="today">Today</button>
        <button type="button" data-t="upcoming">Upcoming</button>
        <button type="button" data-t="all">All</button>
        <button type="button" data-t="completed">Done</button>
      </div>
      <div class="row" style="gap:8px;margin-bottom:12px">
        <div class="searchbar" style="flex:1;margin:0">${icon('search', 16)}<input type="search" id="plQ" placeholder="Search tasks…" autocomplete="off"></div>
        <select id="plSort" style="width:auto;padding:10px 12px" aria-label="Sort tasks">
          <option value="due">By due</option>
          <option value="priority">By priority</option>
          <option value="newest">Newest</option>
        </select>
      </div>
      <div id="plSummary" class="row between" style="margin-bottom:10px"></div>
      <div id="plList"></div>
      <div class="grid2" style="margin-top:8px">
        <button class="btn small" id="plAdd">${icon('plus', 15)} New Task</button>
        <button class="btn small white" data-go="rescue">🛟 Study Rescue</button>
      </div>`,
  });

  const priRank = { high: 0, med: 1, low: 2 };
  const priBadge = { high: '🔴 High', med: '🟡 Med', low: '🟢 Low' };

  const openEditor = (existing = null) => {
    const subs = (existing?.subtasks || []).map(s => s.text).join('\n');
    const m = modal(`<h2>${existing ? 'Edit task' : 'New study task'}</h2>
      <label for="tkT" style="margin-top:4px">Title</label>
      <input type="text" id="tkT" required placeholder="e.g. Finish Biology Chapter 4 notes" value="${esc(existing?.title || '')}">
      <div class="grid2">
        <div><label for="tkS">Subject</label><input type="text" id="tkS" placeholder="e.g. Biology" value="${esc(existing?.subject || '')}"></div>
        <div><label for="tkD">Due date</label><input type="date" id="tkD" value="${esc(existing?.due || today)}"></div>
      </div>
      <div class="grid2">
        <div><label for="tkP">Priority</label><select id="tkP">
          <option value="high" ${existing?.priority === 'high' ? 'selected' : ''}>🔴 High</option>
          <option value="med" ${(!existing || existing.priority === 'med') ? 'selected' : ''}>🟡 Medium</option>
          <option value="low" ${existing?.priority === 'low' ? 'selected' : ''}>🟢 Low</option>
        </select></div>
        <div><label for="tkM">Est. minutes</label><input type="number" id="tkM" min="5" max="240" value="${existing?.minutes || 25}"></div>
      </div>
      <label for="tkSub">Checklist steps <span class="muted small">(one per line, optional)</span></label>
      <textarea id="tkSub" style="min-height:70px" placeholder="Read instructions\nAnswer items 1-10\nDouble-check">${esc(subs)}</textarea>
      <label for="tkDesc">Notes <span class="muted small">(optional)</span></label>
      <textarea id="tkDesc" style="min-height:54px" placeholder="Extra details…">${esc(existing?.desc || '')}</textarea>
      <div class="row" style="margin-top:12px;gap:8px">
        ${existing ? `<button type="button" class="btn danger small" id="tkDel" aria-label="Delete task">${icon('trash', 14)}</button>` : ''}
        <button type="button" class="btn block" id="tkSave">${icon('check', 16)} ${existing ? 'Save task' : 'Add task'}</button>
      </div>`);
    $('#tkSave', m.el).onclick = () => {
      const title = $('#tkT', m.el).value.trim();
      if (!title) return toast('Enter a task title.', 'error');
      const oldMap = new Map((existing?.subtasks || []).map(s => [s.text, s.done]));
      const subtasks = $('#tkSub', m.el).value.split('\n').map(x => x.trim()).filter(Boolean).map(text => ({ text, done: !!oldMap.get(text) }));
      saveTask(uid, {
        ...existing,
        title,
        subject: $('#tkS', m.el).value.trim(),
        due: $('#tkD', m.el).value || today,
        priority: $('#tkP', m.el).value,
        minutes: +$('#tkM', m.el).value || 25,
        desc: $('#tkDesc', m.el).value.trim(),
        subtasks,
      });
      sfx.correct(); m.close(); toast(existing ? 'Task saved ✓' : 'Task added ✓'); paint();
    };
    if (existing) $('#tkDel', m.el).onclick = () => { deleteTask(uid, existing.id); m.close(); toast('Task deleted'); paint(); };
  };

  const paint = () => {
    const all = getTasks(uid);
    const openCount = all.filter(t => t.status !== 'completed').length;
    const overdueCount = all.filter(t => t.status !== 'completed' && t.due && t.due < today).length;
    $('#plSummary').innerHTML = `<span class="pill">📋 ${openCount} active</span>${overdueCount ? `<span class="pill" style="background:#ffe4e6;color:#be123c">⚠️ ${overdueCount} overdue</span>` : `<span class="muted small">${all.filter(t => t.status === 'completed').length} completed</span>`}`;

    let list = all.filter(t => {
      if (search && ![t.title, t.subject, t.desc].join(' ').toLowerCase().includes(search)) return false;
      if (tab === 'completed') return t.status === 'completed';
      if (t.status === 'completed') return false;
      if (tab === 'today') return !t.due || t.due <= today;
      if (tab === 'upcoming') return t.due && t.due > today;
      return true;
    });
    list.sort((a, b) => {
      if (sortBy === 'priority') return (priRank[a.priority] ?? 1) - (priRank[b.priority] ?? 1);
      if (sortBy === 'newest') return String(b.createdAt).localeCompare(String(a.createdAt));
      return (a.due || '9999').localeCompare(b.due || '9999');
    });

    const host = $('#plList');
    if (!list.length) {
      host.innerHTML = `<div class="card empty">${mascot(tab === 'completed' ? 'proud' : 'happy', 84)}
        <p>${tab === 'completed' ? 'No completed tasks yet — check one off to earn XP & Coins!' : tab === 'today' ? `Nothing due today! Enjoy the calm or add a task for ${esc(M)}.` : 'No matching tasks.'}</p></div>`;
      return;
    }
    host.innerHTML = list.map(t => {
      const overdue = t.status !== 'completed' && t.due && t.due < today;
      const doneSubs = (t.subtasks || []).filter(s => s.done).length;
      return `<div class="card task-card ${t.status === 'completed' ? 'done' : ''}">
        <div class="row" style="align-items:flex-start;gap:10px">
          <button type="button" class="tk-chk ${t.status === 'completed' ? 'on' : ''}" data-chk="${t.id}" aria-label="Toggle complete">${t.status === 'completed' ? '✓' : ''}</button>
          <div class="grow" style="min-width:0">
            <b class="tk-title">${esc(t.title)}</b>
            <div class="muted small" style="margin-top:2px">${[t.subject && `📚 ${t.subject}`, t.due && (overdue ? `⚠️ Overdue (${t.due})` : `📅 ${t.due}`), `⏱ ${t.minutes}m`, priBadge[t.priority]].filter(Boolean).join(' · ')}</div>
            ${t.desc ? `<p class="muted small" style="margin:6px 0 0">${esc(t.desc)}</p>` : ''}
            ${t.subtasks?.length ? `<div class="tk-subs">${t.subtasks.map((s, si) => `<label class="tk-sub"><input type="checkbox" data-sub="${t.id}:${si}" ${s.done ? 'checked' : ''}><span>${esc(s.text)}</span></label>`).join('')}
              <small class="muted">${doneSubs}/${t.subtasks.length} steps</small></div>` : ''}
          </div>
          <button type="button" class="icon-btn sm" data-ed="${t.id}" aria-label="Edit task">${icon('edit', 14)}</button>
        </div>
      </div>`;
    }).join('');

    $$('[data-chk]', host).forEach(b => b.onclick = () => {
      const res = toggleTaskComplete(uid, b.dataset.chk);
      if (!res) return;
      if (res.firstReward) {
        addXp(res.xp);
        bumpQuest(uid, today, 'mode', 1);
        confetti(35); sfx.done();
        toast(`Task complete! +${res.xp} XP · +${res.coins} 🪙`);
      } else { sfx.flip(); }
      paint();
    });
    $$('[data-ed]', host).forEach(b => b.onclick = () => openEditor(all.find(x => x.id === b.dataset.ed)));
    $$('[data-sub]', host).forEach(inp => inp.onchange = () => {
      const [tid, idx] = inp.dataset.sub.split(':');
      const tk = all.find(x => x.id === tid);
      if (!tk || !tk.subtasks?.[+idx]) return;
      tk.subtasks[+idx].done = inp.checked;
      saveTask(uid, tk);
      sfx.flip();
      paint();
    });
  };

  $$('#plTabs button').forEach(b => b.onclick = () => {
    tab = b.dataset.t;
    $$('#plTabs button').forEach(x => x.classList.toggle('on', x === b));
    paint();
  });
  $('#plQ').oninput = e => { search = e.target.value.trim().toLowerCase(); paint(); };
  $('#plSort').onchange = e => { sortBy = e.target.value; paint(); };
  $('#plAdd').onclick = () => openEditor(null);
  $('#plAddTop').onclick = () => openEditor(null);
  paint();
}

// ---------- 2. STUDY RESCUE (#rescue) ----------
let rescueTimer = null;
export function stopRescueTimer() { if (rescueTimer) { clearInterval(rescueTimer); rescueTimer = null; } }

export async function rescueScreen(ctx) {
  stopRescueTimer();
  const { view, db, addXp, recordStudy, M } = ctx;
  const uid = db.userId();
  const saved = getRescuePlans(uid);
  let active = null;
  let stepIdx = 0, secLeft = 0, running = false;

  const showWizard = () => {
    stopRescueTimer();
    const plans = getRescuePlans(uid);
    view({
      title: 'Study Rescue 🛟', back: 'home',
      body: `
        <div class="card sky center">
          ${mascot('happy', 88)}
          <h2>Feeling overwhelmed?</h2>
          <p class="muted small" style="margin:4px 0 0">Tell ${esc(M)} what you need to finish — we'll split it into tiny, stress-free timed steps.</p>
        </div>
        <div class="card">
          <form id="rsForm">
            <label for="rsTitle" style="margin-top:0">What do you need to finish?</label>
            <input type="text" id="rsTitle" required placeholder="e.g. Biology assignment, Chapter 5 review">
            <div class="grid2">
              <div><label for="rsSub">Subject</label><input type="text" id="rsSub" placeholder="e.g. Biology"></div>
              <div><label for="rsMin">Time you have (min)</label><input type="number" id="rsMin" min="10" max="180" value="30"></div>
            </div>
            <div class="grid2">
              <div><label for="rsDiff">How hard does it feel?</label><select id="rsDiff">
                <option value="easy">Easy (just need a push)</option>
                <option value="medium" selected>Medium</option>
                <option value="hard">Hard / intimidating</option>
              </select></div>
              <div><label for="rsDue">Due date (optional)</label><input type="date" id="rsDue"></div>
            </div>
            <button class="btn block" style="margin-top:14px">🛟 Break it down for me</button>
          </form>
        </div>
        ${plans.length ? `<h3 class="sec">Saved rescue plans</h3><div class="card list">${plans.map(p => `<div class="lrow">
          <button type="button" class="grow" style="background:none;border:0;text-align:left;cursor:pointer;padding:0" data-openrs="${p.id}">
            <b>${esc(p.title)}</b><small>${p.steps.filter(s => s.done).length}/${p.steps.length} steps · ${p.total} min${p.subject ? ' · ' + esc(p.subject) : ''}</small></button>
          <button type="button" class="icon-btn sm" data-delrs="${p.id}" aria-label="Delete">${icon('trash', 14)}</button>
        </div>`).join('')}</div>` : ''}`,
    });
    $('#rsForm').onsubmit = e => {
      e.preventDefault();
      const title = $('#rsTitle').value.trim();
      if (!title) return toast('Tell Grabby what you need to finish.', 'error');
      active = buildRescuePlan({ title, subject: $('#rsSub').value, minutes: +$('#rsMin').value || 30, difficulty: $('#rsDiff').value, due: $('#rsDue').value });
      saveRescuePlan(uid, active);
      stepIdx = 0; secLeft = active.steps[0].minutes * 60; running = false;
      sfx.correct();
      showPlan();
    };
    $$('[data-openrs]').forEach(b => b.onclick = () => {
      active = getRescuePlans(uid).find(x => x.id === b.dataset.openrs);
      if (!active) return;
      stepIdx = Math.max(0, active.steps.findIndex(s => !s.done));
      secLeft = (active.steps[stepIdx]?.minutes || 5) * 60;
      running = false;
      showPlan();
    });
    $$('[data-delrs]').forEach(b => b.onclick = () => { deleteRescuePlan(uid, b.dataset.delrs); toast('Plan removed'); showWizard(); });
  };

  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const showPlan = () => {
    stopRescueTimer();
    view({
      title: 'Rescue Plan 🛟', back: 'home',
      right: `<button class="btn small ghost" id="rsNew">New</button>`,
      body: `
        <div class="card center" id="rsActiveCard">
          <div id="rsBuddy">${mascot('happy', 84)}</div>
          <span class="pill" id="rsStepBadge"></span>
          <h2 id="rsStepTitle" style="margin:6px 0 4px"></h2>
          <p class="muted small" id="rsStepTip" style="margin:0 0 10px"></p>
          <div class="result-big" id="rsClock" style="font-size:44px;margin:4px 0"></div>
          <div class="grid2" style="margin-top:10px">
            <button class="btn white" id="rsToggle">▶ Start step</button>
            <button class="btn" id="rsDoneStep">✓ Step done</button>
          </div>
        </div>
        <h3 class="sec">${esc(active.title)} (${active.total} min)</h3>
        <div class="card list" id="rsStepsList"></div>`,
    });
    $('#rsNew').onclick = () => showWizard();

    const syncPlan = () => {
      const doneCount = active.steps.filter(s => s.done).length;
      if (doneCount >= active.steps.length) {
        stopRescueTimer();
        bumpStat(uid, 'rescueDone', 1);
        bumpQuest(uid, ymd(), 'mode', 1);
        addXp(40);
        awardCoins(uid, 30, `Study Rescue: ${active.title}`);
        recordStudy();
        confetti(70); sfx.done();
        $('#rsActiveCard').innerHTML = `${mascot('cheer', 110)}<h2>You did it! 🎉</h2>
          <p class="muted">Finished all ${active.steps.length} steps of “${esc(active.title)}”!<br>+40 XP · +30 🪙</p>
          <button class="btn block" data-go="home">Back to Home</button>`;
        $$('[data-go]', $('#rsActiveCard')).forEach(b => b.onclick = () => ctx.go(b.dataset.go));
      } else {
        const st = active.steps[stepIdx] || active.steps[0];
        $('#rsStepBadge').textContent = `Step ${stepIdx + 1} of ${active.steps.length} · ${st.minutes} min`;
        $('#rsStepTitle').textContent = st.title;
        $('#rsStepTip').textContent = st.tip;
        $('#rsClock').textContent = mmss(secLeft);
        $('#rsToggle').textContent = running ? '⏸ Pause' : '▶ Start step';
      }
      $('#rsStepsList').innerHTML = active.steps.map((s, idx) => `<button type="button" class="lrow" data-rstep="${idx}">
        <span class="lic">${s.done ? '✅' : idx === stepIdx ? '▶️' : `${idx + 1}.`}</span>
        <span class="grow"><b>${esc(s.title)}</b><small>${s.minutes} min${s.done ? ' · Done!' : ''}</small></span>
      </button>`).join('');
      $$('[data-rstep]').forEach(b => b.onclick = () => {
        stopRescueTimer(); running = false;
        stepIdx = +b.dataset.rstep;
        secLeft = active.steps[stepIdx].minutes * 60;
        syncPlan();
      });
    };

    $('#rsToggle').onclick = () => {
      if (running) { stopRescueTimer(); running = false; syncPlan(); return; }
      running = true;
      const endAt = Date.now() + secLeft * 1000;
      $('#rsToggle').textContent = '⏸ Pause';
      rescueTimer = setInterval(() => {
        secLeft = Math.max(0, Math.round((endAt - Date.now()) / 1000));
        const cl = $('#rsClock'); if (cl) cl.textContent = mmss(secLeft);
        if (secLeft <= 0) {
          stopRescueTimer(); running = false; sfx.done();
          toast('Step timer finished! Tap "Step done" when ready 🎉');
          syncPlan();
        }
      }, 250);
    };

    $('#rsDoneStep').onclick = () => {
      stopRescueTimer(); running = false;
      active.steps[stepIdx].done = true;
      saveRescuePlan(uid, active);
      sfx.correct();
      const next = active.steps.findIndex(s => !s.done);
      if (next >= 0) { stepIdx = next; secLeft = active.steps[stepIdx].minutes * 60; }
      syncPlan();
    };
    syncPlan();
  };

  showWizard();
}

// ---------- 3. DREAM MODE — EVENING REFLECTION & TOMORROW'S PLAN (#dream) ----------
export async function dreamScreen(ctx) {
  const { view, go, db, addXp, M } = ctx;
  const uid = db.userId();
  const today = ymd();
  const [sessions, cards] = await Promise.all([db.sessions(1), db.cards()]);
  const ts = sessions.filter(s => ymd(new Date(s.started_at)) === today);
  const mins = Math.round(ts.reduce((a, s) => a + (+s.minutes || 0), 0));
  const rev = ts.reduce((a, s) => a + (+s.cards_reviewed || 0), 0);
  const tasks = getTasks(uid);
  const doneTasks = tasks.filter(t => t.status === 'completed' && t.completedAt?.startsWith(today)).length;
  const dueTomorrow = cards.filter(c => new Date(c.due_at) <= new Date(Date.now() + 86400000)).length;
  const openTasks = tasks.filter(t => t.status !== 'completed').slice(0, 3);
  const { next: nextEx } = nextExamInfo(uid, cards, today);
  const history = getDreams(uid);

  view({
    title: 'Dream Mode 🌙', back: 'home',
    body: `
      <div class="card sky center">
        ${mascot('sleepy', 96)}
        <h2>End-of-day wind down</h2>
        <p class="muted small" style="margin:4px 0 0">Reflect gently on today — no pressure, every small step counts 💙</p>
      </div>
      <div class="grid3" style="margin-bottom:14px">
        <div class="card mini col" style="margin:0"><b>${mins}m</b><small>studied</small></div>
        <div class="card mini col" style="margin:0"><b>${rev}</b><small>cards</small></div>
        <div class="card mini col" style="margin:0"><b>${doneTasks}</b><small>tasks</small></div>
      </div>
      <div class="card">
        <b>✨ Quick reflection <span class="muted small">(optional)</span></b>
        <form id="drForm">
          <label for="drL">What did you learn today?</label>
          <textarea id="drL" style="min-height:58px" placeholder="One concept, fact, or win…"></textarea>
          <label for="drT">Anything tricky to review tomorrow?</label>
          <textarea id="drT" style="min-height:52px" placeholder="Topics you want to revisit…"></textarea>
          <label for="drP">What are you proud of today?</label>
          <input type="text" id="drP" placeholder="Even showing up counts!">
          <div class="grid2" style="margin-top:12px">
            <button type="button" class="btn white" data-go="bedtime">🌙 2-Min Recap</button>
            <button type="submit" class="btn">Save & Goodnight</button>
          </div>
        </form>
      </div>
      <div class="card">
        <b>🌅 Tomorrow's gentle plan</b>
        <p class="muted small" style="margin:6px 0">
          🃏 <b>${dueTomorrow}</b> card${dueTomorrow === 1 ? '' : 's'} due for review<br>
          ${nextEx && nextEx.daysLeft >= 0 ? `🎯 <b>${esc(nextEx.title)}</b> in ${nextEx.daysLeft} day${nextEx.daysLeft === 1 ? '' : 's'}<br>` : ''}
          ${openTasks.length ? `📋 Next up: ${openTasks.map(t => esc(t.title)).join(', ')}` : '✅ No urgent tasks waiting!'}
        </p>
      </div>
      ${history.length ? `<h3 class="sec">Past reflections</h3><div class="stagger">${history.slice(0, 5).map(h => `<div class="card">
        <small class="pill">${esc(h.date)}</small>
        ${h.learned ? `<p style="margin:6px 0 2px"><b>Learned:</b> ${esc(h.learned)}</p>` : ''}
        ${h.tricky ? `<p class="muted small" style="margin:2px 0"><b>Review:</b> ${esc(h.tricky)}</p>` : ''}
        ${h.proud ? `<p class="muted small" style="margin:2px 0"><b>Proud of:</b> ${esc(h.proud)}</p>` : ''}
      </div>`).join('')}</div>` : ''}`,
  });

  $('#drForm').onsubmit = e => {
    e.preventDefault();
    const learned = $('#drL').value.trim(), tricky = $('#drT').value.trim(), proud = $('#drP').value.trim();
    if (!learned && !tricky && !proud) return toast('Write even one short line, or tap 2-Min Recap!', 'info');
    saveDream(uid, { date: today, learned, tricky, proud });
    addXp(20);
    awardCoins(uid, 15, 'Dream Mode reflection 🌙');
    bumpQuest(uid, today, 'mode', 1);
    sfx.done(); confetti(40);
    toast(`Sweet dreams! +20 XP · +15 🪙 🌙`);
    go('home');
  };
}
