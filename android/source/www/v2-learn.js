// ============================================================
// StudyBuddy V2 — Rich Notes, Brain Vault & Memory Revival
// Theme-locked to StudyBuddy's original cartoon blue-and-white palette.
// ============================================================
import { esc, $, $$, mascot, icon, toast, modal, sfx, ago } from './ui.js';
import { weakCardsOf, starredCardsOf, deckStrength } from './extras.js';
import { getNotes, saveNote, deleteNote, summarizeNoteLocal, getTasks, awardCoins } from './v2-store.js';

// ---------- 1. PERSONAL STUDY NOTES (#notebooks) ----------
export async function notebooksScreen(ctx) {
  const { view, go, db, loadScanText } = ctx;
  const uid = db.userId();
  let query = '', subjFilter = '', sortBy = 'updated';

  view({
    title: 'Study Notes 📓', back: 'vault',
    right: `<button class="icon-btn" id="ntAddTop" aria-label="New note">${icon('plus')}</button>`,
    body: `
      <div class="row" style="gap:8px;margin-bottom:10px">
        <div class="searchbar" style="flex:1;margin:0">${icon('search', 16)}<input type="search" id="ntQ" placeholder="Search notes, tags…" autocomplete="off"></div>
        <select id="ntSort" style="width:auto;padding:10px 12px" aria-label="Sort notes">
          <option value="updated">Recent</option>
          <option value="title">A–Z</option>
          <option value="fav">Favorites</option>
        </select>
      </div>
      <div id="ntSubjs" class="sound-chips" style="margin:0 0 12px"></div>
      <div id="ntList"></div>
      <button class="btn block" id="ntAdd" style="margin-top:6px">${icon('plus', 16)} Create Note</button>`,
  });

  const openEditor = (existing = null) => {
    let cur = existing ? { ...existing } : null;
    const m = modal(`<h2>${cur ? 'Edit note' : 'New note'}</h2>
      <label for="nTi" style="margin-top:4px">Title</label>
      <input type="text" id="nTi" placeholder="e.g. Photosynthesis Summary" value="${esc(cur?.title || '')}">
      <div class="grid2">
        <div><label for="nSu">Subject</label><input type="text" id="nSu" placeholder="e.g. Biology" value="${esc(cur?.subject || '')}"></div>
        <div><label for="nTg">Tags (comma)</label><input type="text" id="nTg" placeholder="midterm, chapter 3" value="${esc((cur?.tags || []).join(', '))}"></div>
      </div>
      <label for="nCo">Content <small class="muted" id="nAuto">(autosaves)</small></label>
      <textarea id="nCo" style="min-height:170px" placeholder="Write your study notes here…">${esc(cur?.content || '')}</textarea>
      <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">
        <button type="button" class="btn small ghost" id="nSum">✨ Summary</button>
        <button type="button" class="btn small ghost" id="nCards">🃏 Make Flashcards</button>
        <button type="button" class="btn small ghost" id="nPin">${cur?.pinned ? '📌 Pinned' : '📌 Pin'}</button>
        <button type="button" class="btn small ghost" id="nFav">${cur?.fav ? '⭐ Fav' : '☆ Fav'}</button>
      </div>
      <div id="nSumBox"></div>
      <div class="row" style="margin-top:12px;gap:8px">
        ${cur ? `<button type="button" class="btn danger small" id="nDel" aria-label="Delete">${icon('trash', 14)}</button>` : ''}
        <button type="button" class="btn block" id="nSave">${icon('check', 16)} Save Note</button>
      </div>`);

    let autoT = null;
    const persist = (silent = false) => {
      const title = $('#nTi', m.el).value.trim() || 'Untitled Note';
      const content = $('#nCo', m.el).value;
      if (!silent && !content.trim() && !$('#nTi', m.el).value.trim()) return null;
      const isNew = !cur;
      cur = saveNote(uid, {
        ...cur,
        title,
        subject: $('#nSu', m.el).value.trim(),
        tags: $('#nTg', m.el).value,
        content,
      });
      if (isNew) awardCoins(uid, 5, `Created note: ${title}`);
      if ($('#nAuto', m.el)) $('#nAuto', m.el).textContent = '(saved ✓)';
      return cur;
    };

    ['#nTi', '#nSu', '#nTg', '#nCo'].forEach(sel => {
      $(sel, m.el).addEventListener('input', () => {
        clearTimeout(autoT);
        autoT = setTimeout(() => { if ($('#nCo', m.el)?.value.trim().length > 4) { persist(true); paint(); } }, 900);
      });
    });

    $('#nPin', m.el).onclick = () => {
      const saved = persist(true); if (!saved) return;
      cur = saveNote(uid, { ...saved, pinned: !saved.pinned });
      $('#nPin', m.el).textContent = cur.pinned ? '📌 Pinned' : '📌 Pin';
      sfx.flip(); paint();
    };
    $('#nFav', m.el).onclick = () => {
      const saved = persist(true); if (!saved) return;
      cur = saveNote(uid, { ...saved, fav: !saved.fav });
      $('#nFav', m.el).textContent = cur.fav ? '⭐ Fav' : '☆ Fav';
      sfx.flip(); paint();
    };
    $('#nSum', m.el).onclick = () => {
      const pts = summarizeNoteLocal($('#nCo', m.el).value);
      $('#nSumBox', m.el).innerHTML = `<div class="card sky" style="margin:10px 0 0;padding:10px 12px"><b>✨ Key Points</b><ul style="margin:6px 0 0;padding-left:18px;font-size:13.5px">${pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
      sfx.flip();
    };
    $('#nCards', m.el).onclick = () => {
      const text = $('#nCo', m.el).value.trim();
      if (text.length < 15) return toast('Write a bit more text first!', 'error');
      persist(true); m.close();
      loadScanText(text);
      go('scan/text');
    };
    $('#nSave', m.el).onclick = () => {
      if (!persist(false)) return toast('Enter a title or content.', 'error');
      sfx.correct(); m.close(); toast('Note saved ✓'); paint();
    };
    if (cur) $('#nDel', m.el).onclick = () => { deleteNote(uid, cur.id); m.close(); toast('Note deleted'); paint(); };
  };

  const paint = () => {
    const all = getNotes(uid);
    const subjs = [...new Set(all.map(n => n.subject).filter(Boolean))].sort();
    $('#ntSubjs').innerHTML = subjs.length
      ? [`<button type="button" class="chip ${!subjFilter ? 'on' : ''}" data-sf="">All (${all.length})</button>`, ...subjs.map(s => `<button type="button" class="chip ${subjFilter === s ? 'on' : ''}" data-sf="${esc(s)}">${esc(s)}</button>`)].join('')
      : '';
    $$('[data-sf]').forEach(b => b.onclick = () => { subjFilter = b.dataset.sf; paint(); });

    let list = all.filter(n =>
      (!subjFilter || n.subject === subjFilter) &&
      (!query || [n.title, n.subject, n.content, ...(n.tags || [])].join(' ').toLowerCase().includes(query))
    );
    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === 'fav' && a.fav !== b.fav) return a.fav ? -1 : 1;
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });

    const host = $('#ntList');
    if (!list.length) {
      host.innerHTML = `<div class="card empty">${mascot('happy', 84)}<p>No study notes yet. Write a note and turn it into flashcards in 1 tap!</p></div>`;
      return;
    }
    host.innerHTML = list.map(n => `<div class="card tap" data-nid="${n.id}">
      <div class="row between"><b>${n.pinned ? '📌 ' : ''}${n.fav ? '⭐ ' : ''}${esc(n.title)}</b><small class="muted">${ago(n.updatedAt)}</small></div>
      <div class="muted small" style="margin:4px 0">${esc(n.content.slice(0, 110))}${n.content.length > 110 ? '…' : ''}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">
        ${n.subject ? `<span class="pill">📚 ${esc(n.subject)}</span>` : ''}
        ${(n.tags || []).map(t => `<span class="chip" style="padding:2px 8px;font-size:11.5px">#${esc(t)}</span>`).join('')}
      </div>
    </div>`).join('');
    $$('[data-nid]', host).forEach(el => el.onclick = () => openEditor(all.find(x => x.id === el.dataset.nid)));
  };

  $('#ntQ').oninput = e => { query = e.target.value.trim().toLowerCase(); paint(); };
  $('#ntSort').onchange = e => { sortBy = e.target.value; paint(); };
  $('#ntAdd').onclick = () => openEditor(null);
  $('#ntAddTop').onclick = () => openEditor(null);
  paint();
}

// ---------- 2. BRAIN VAULT — UNIFIED KNOWLEDGE HUB (#vault) ----------
export async function vaultScreen(ctx) {
  const { view, go, db } = ctx;
  const uid = db.userId();
  const [decks, cards] = await Promise.all([db.decks(), db.cards()]);
  const notes = getNotes(uid);
  const weak = weakCardsOf(cards);
  const starred = starredCardsOf(uid, cards);
  const tasks = getTasks(uid).filter(t => t.status !== 'completed');

  view({
    title: 'Brain Vault 🧠', back: 'home',
    body: `
      <div class="searchbar">${icon('search', 18)}<input type="search" id="bvQ" placeholder="Search notes, decks, cards, tasks…" autocomplete="off"></div>
      <div id="bvResults"></div>
      <div id="bvHome">
        <div class="grid2 stats4">
          <button class="card mini col tap" data-go="notebooks"><b>📓 ${notes.length}</b><small>Study notes</small></button>
          <button class="card mini col tap" data-go="notes"><b>🃏 ${decks.length}</b><small>Decks (${cards.length})</small></button>
          <button class="card mini col tap" data-go="revival"><b>♻️ ${cards.filter(c => new Date(c.due_at) <= new Date()).length}</b><small>Memory Revival</small></button>
          <button class="card mini col tap" data-go="study/starred"><b>⭐ ${starred.length}</b><small>Bookmarks</small></button>
        </div>
        <h3 class="sec">Learn Center</h3>
        <div class="card list">
          <button class="lrow" data-go="notebooks"><span class="lic">📓</span><span class="grow"><b>Rich Study Notes</b><small>Write notes, summarize & generate flashcards</small></span>${icon('chevron', 18, 'muted')}</button>
          <button class="lrow" data-go="revival"><span class="lic">♻️</span><span class="grow"><b>Memory Revival</b><small>Spaced repetition radar (overdue, due, mastered)</small></span>${icon('chevron', 18, 'muted')}</button>
          <button class="lrow" data-go="study/weak"><span class="lic">🔥</span><span class="grow"><b>Weak Topics</b><small>${weak.length} tricky card${weak.length === 1 ? '' : 's'} to reinforce</small></span><span class="pill">${weak.length}</span></button>
          <button class="lrow" data-go="universe"><span class="lic">🪐</span><span class="grow"><b>Study Universe</b><small>Explore your subjects as planets</small></span>${icon('chevron', 18, 'muted')}</button>
        </div>
        ${decks.length ? `<h3 class="sec">Your Library</h3><div class="card list">${decks.slice(0, 6).map(d => {
          const dcs = cards.filter(c => c.deck_id === d.id);
          const m = deckStrength(dcs);
          return `<button class="lrow" data-go="deck/${d.id}"><span class="lic">${icon('cards', 18)}</span><span class="grow"><b>${esc(d.title)}</b><small>${dcs.length} cards · ${m.pct}% ${m.label}</small></span>${icon('chevron', 18, 'muted')}</button>`;
        }).join('')}</div>` : ''}
      </div>`,
  });

  $('#bvQ').oninput = e => {
    const q = e.target.value.trim().toLowerCase();
    $('#bvHome').classList.toggle('hidden', !!q);
    const out = $('#bvResults');
    if (!q) { out.innerHTML = ''; return; }
    const hitNotes = notes.filter(n => [n.title, n.content, n.subject, ...(n.tags || [])].join(' ').toLowerCase().includes(q)).slice(0, 10);
    const hitCards = cards.filter(c => (c.front + ' ' + c.back).toLowerCase().includes(q)).slice(0, 15);
    const hitTasks = tasks.filter(t => (t.title + ' ' + t.subject).toLowerCase().includes(q)).slice(0, 6);
    if (!hitNotes.length && !hitCards.length && !hitTasks.length) {
      out.innerHTML = `<div class="card empty"><p>No Brain Vault items match “${esc(e.target.value)}”.</p></div>`;
      return;
    }
    out.innerHTML = [
      hitNotes.length ? `<h3 class="sec">Notes (${hitNotes.length})</h3>` + hitNotes.map(n => `<div class="card tap" data-go="notebooks"><b>📓 ${esc(n.title)}</b><div class="muted small">${esc(n.content.slice(0, 90))}</div></div>`).join('') : '',
      hitCards.length ? `<h3 class="sec">Flashcards (${hitCards.length})</h3>` + hitCards.map(c => `<div class="card tap" data-go="deck/${c.deck_id}"><b>🃏 ${esc(c.front)}</b><div class="muted small">${esc(c.back)}</div></div>`).join('') : '',
      hitTasks.length ? `<h3 class="sec">Planner Tasks (${hitTasks.length})</h3>` + hitTasks.map(t => `<div class="card tap" data-go="planner"><b>📋 ${esc(t.title)}</b><div class="muted small">${esc(t.subject || 'Task')}</div></div>`).join('') : '',
    ].join('');
    $$('[data-go]', out).forEach(b => b.onclick = () => go(b.dataset.go));
  };
}

// ---------- 3. MEMORY REVIVAL — SPACED REPETITION COMMAND CENTER (#revival) ----------
export async function revivalScreen(ctx) {
  const { view, db } = ctx;
  const [decks, cards] = await Promise.all([db.decks(), db.cards()]);
  const now = Date.now();
  const dayMs = 86400000;

  const overdue = cards.filter(c => (c.reps || 0) > 0 && new Date(c.due_at).getTime() < now - dayMs);
  const dueToday = cards.filter(c => new Date(c.due_at).getTime() <= now && !overdue.includes(c));
  const difficult = weakCardsOf(cards);
  const mastered = cards.filter(c => (c.interval_days || 0) >= 14);
  const upcoming = cards.filter(c => new Date(c.due_at).getTime() > now && (c.interval_days || 0) < 14);

  const deckRows = decks.map(d => {
    const dcs = cards.filter(c => c.deck_id === d.id);
    const due = dcs.filter(c => new Date(c.due_at).getTime() <= now).length;
    const str = deckStrength(dcs);
    return { d, count: dcs.length, due, str };
  }).sort((a, b) => a.str.pct - b.str.pct);

  view({
    title: 'Memory Revival ♻️', back: 'vault',
    body: `
      <div class="card sky center">
        ${mascot(overdue.length ? 'think' : 'cheer', 86)}
        <h2>${overdue.length ? `${overdue.length} overdue card${overdue.length === 1 ? '' : 's'} ready to revive!` : dueToday.length ? `${dueToday.length} card${dueToday.length === 1 ? '' : 's'} due today` : 'Your memory is fresh! ✨'}</h2>
        <div class="grid2" style="margin-top:10px">
          <button class="btn small" data-go="study">Review Due (${dueToday.length + overdue.length})</button>
          <button class="btn small white" data-go="study/weak">Drill Hard (${difficult.length})</button>
        </div>
      </div>
      <div class="grid2 stats4">
        <div class="card mini col"><b>🔴 ${overdue.length}</b><small>Overdue</small></div>
        <div class="card mini col"><b>🔵 ${dueToday.length}</b><small>Due Today</small></div>
        <div class="card mini col"><b>🟡 ${upcoming.length}</b><small>Learning</small></div>
        <div class="card mini col"><b>🟢 ${mastered.length}</b><small>Mastered</small></div>
      </div>
      <h3 class="sec">Decks needing revival</h3>
      ${deckRows.length ? `<div class="stagger">${deckRows.map(r => `<div class="card tap" data-go="study/${r.d.id}">
        <div class="row between"><b>${esc(r.d.title)}</b><span class="pill">${r.due} due</span></div>
        <div class="dk-mem"><div class="dk-mem-bar"><i class="${r.str.tone}" style="width:${r.str.pct}%"></i></div><small class="muted">${r.str.pct}% ${r.str.label}</small></div>
      </div>`).join('')}</div>` : `<div class="card empty"><p>Create a deck first to track spaced repetition!</p></div>`}`,
  });
}
