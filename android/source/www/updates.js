// Tells students when a new Study Buddy is out — both via Home screen banner and floating notice.
//  - Android APK & Windows Desktop (.exe): checks GitHub Releases for the newest version.
//    On Android, "Update now" hands over to the built-in APK downloader (installs over old version, keeps all data).
//    On Windows Desktop / Web, opens the latest release or refreshes the web app cleanly.
//  - Also powers the Home screen "What's New" card whenever a fresh version is installed.
import { CONFIG } from './config.js';
import { mascot, esc, native, nativeHas, react, sfx, openLink } from './ui.js';

export const RELEASE_URL = 'https://github.com/grabbyapp/studybuddy-app/releases/latest';
const RELEASES_API = 'https://api.github.com/repos/grabbyapp/studybuddy-app/releases/latest';
const CHECK_EVERY = 3 * 60 * 60 * 1000;     // GitHub release check: at most every 3 hours
const WEB_EVERY = 30 * 60 * 1000;           // Website config check: every 30 minutes
const SNOOZE = 24 * 60 * 60 * 1000;         // "Later" hides that update banner for 24 hours

export const CURRENT_NOTES = [
  '🪐 Study Universe & Grabby Evolution (4 paths + subject planets)',
  '🛋️ Grabby’s Cozy Study Room — decorate with Study Coins',
  '📋 Smart Study Planner, Study Rescue timer & Dream Mode journal',
  '📓 Personal Study Notes (autosave + 1-tap Flashcards) & Brain Vault',
  '🎧 Focus Center upgraded with 11 offline soundscapes & Ghost Mode',
  '🏆 Weekly Challenges, XP Levels, Coins & 16 Rarity Achievements',
];

const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
};

// "2.10.0" > "2.9.3"
export function newer(a, b) {
  const x = String(a || '').replace(/[^0-9.]/g, '').split('.'), y = String(b || '').replace(/[^0-9.]/g, '').split('.');
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = +x[i] || 0, q = +y[i] || 0;
    if (p !== q) return p > q;
  }
  return false;
}

export function currentVersion() {
  try { if (nativeHas('appVersion')) return String(window.AndroidApp.appVersion()); } catch { }
  return CONFIG.APP_VERSION;
}

const isDesktop = () => typeof window !== 'undefined' && (!!window.StudyBuddyDesktop || /Electron/i.test(navigator.userAgent || ''));
const snoozed = v => { const s = ls.get('sb_upd_later'); return !!(s && s.v === v && Date.now() - s.at < SNOOZE); };
const emitUpdate = () => { try { dispatchEvent(new CustomEvent('sb-update-found')); } catch { } };

function banner({ version, notes, sizeMB, kind }) {
  document.querySelector('.upd-banner')?.remove();
  const el = document.createElement('div');
  el.className = 'upd-banner pop'; el.setAttribute('role', 'status');
  const isPkg = kind === 'apk' || kind === 'desktop';
  el.innerHTML = `${mascot('cheer', 54, 'upd-m')}
    <div class="upd-t"><b>${isPkg ? `New update: v${esc(version)} ✨` : `New version v${esc(version)} ready ✨`}</b>
      <small>${isPkg ? `${esc(notes || 'New features and improvements.')}${sizeMB ? ` · ${sizeMB} MB` : ''}` : 'Refresh to get the newest Study Buddy. Your work is saved.'}</small></div>
    <div class="upd-b"><button class="btn small" data-upd>${isPkg ? 'Update now' : 'Refresh'}</button><button class="btn ghost small" data-later>Later</button></div>`;
  document.body.appendChild(el);
  setTimeout(() => { react(el.querySelector('.mascot'), 'r-jump'); try { sfx.flip?.(); } catch { } }, 350);
  el.querySelector('[data-later]').onclick = () => {
    ls.set('sb_upd_later', { v: version, at: Date.now() });
    el.classList.add('out'); setTimeout(() => el.remove(), 250);
    emitUpdate();
  };
  el.querySelector('[data-upd]').onclick = () => {
    triggerUpdateAction({ kind, version, url: RELEASE_URL }, el.querySelector('[data-upd]'));
    if (isPkg) el.remove();
  };
}

function phoneNotice(version) {
  if (ls.get('sb_upd_notified') === version) return;
  ls.set('sb_upd_notified', version);
  try {
    if (nativeHas('showNotification')) window.AndroidApp.showNotification('Study Buddy update ✨', `Version ${version} is ready. Open the app and tap “Update now”.`);
  } catch { }
}

async function fetchLatestRelease(force = false) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return ls.get('sb_upd_rel');
  let rel = ls.get('sb_upd_rel');
  if (force || !rel || Date.now() - (rel.at || 0) > CHECK_EVERY) {
    try {
      const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!r.ok) return rel;
      const j = await r.json();
      const apk = (j.assets || []).find(a => /\.apk$/i.test(a.name));
      const exe = (j.assets || []).find(a => /\.exe$/i.test(a.name));
      const line = String(j.body || '').split('\n').map(s => s.replace(/^[-*\s]+/, '').trim()).find(s => s && !/^(study buddy for android|download|new in)/i.test(s)) || '';
      rel = {
        at: Date.now(),
        v: String(j.tag_name || '').replace(/^v/i, ''),
        size: apk?.size || 0,
        exeSize: exe?.size || 0,
        hasApk: !!apk,
        hasExe: !!exe,
        url: j.html_url || RELEASE_URL,
        note: line.slice(0, 120),
      };
      ls.set('sb_upd_rel', rel);
    } catch { return rel; }
  }
  return rel;
}

async function checkRelease(force = false) {
  const cur = currentVersion();
  const rel = await fetchLatestRelease(force);
  if (!rel || !rel.v || !newer(rel.v, cur)) return false;
  if (native() && !rel.hasApk) return false;
  if (native()) phoneNotice(rel.v);
  emitUpdate();
  if (!force && snoozed(rel.v)) return true;
  const kind = native() ? 'apk' : isDesktop() ? 'desktop' : 'web';
  const sz = native() ? rel.size : rel.exeSize;
  banner({ version: rel.v, notes: rel.note, sizeMB: sz ? (sz / 1048576).toFixed(1) : '', kind });
  return true;
}

async function checkWeb(force = false) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (typeof location !== 'undefined' && location.protocol !== 'file:') {
    try {
      const t = await (await fetch('config.js?u=' + Date.now(), { cache: 'no-store' })).text();
      const v = (t.match(/APP_VERSION:\s*'([^']+)'/) || [])[1];
      if (v && newer(v, CONFIG.APP_VERSION)) {
        ls.set('sb_upd_web', { at: Date.now(), v });
        emitUpdate();
        if (force || !snoozed(v)) banner({ version: v, kind: 'web' });
        return true;
      }
    } catch { }
  }
  return checkRelease(force);
}

// ---------- Home Screen Update Card State & Actions ----------
export function getHomeUpdateState() {
  const cur = currentVersion();
  // 1. Check if a newer web config version was detected
  const webRel = ls.get('sb_upd_web');
  if (!native() && !isDesktop() && webRel?.v && newer(webRel.v, cur) && !snoozed(webRel.v)) {
    return {
      kind: 'available',
      target: 'web',
      cur,
      version: webRel.v,
      notes: 'A newer version of Study Buddy is live! Refresh to get the latest features.',
      sizeMB: '',
      url: RELEASE_URL,
    };
  }
  // 2. Check if a newer GitHub Release is available
  const rel = ls.get('sb_upd_rel');
  if (rel?.v && newer(rel.v, cur) && !snoozed(rel.v) && (!native() || rel.hasApk)) {
    const target = native() ? 'apk' : isDesktop() ? 'desktop' : 'release';
    const sz = native() ? rel.size : rel.exeSize;
    return {
      kind: 'available',
      target,
      cur,
      version: rel.v,
      notes: rel.note || 'New features, smoother animations, and improvements are ready.',
      sizeMB: sz ? (sz / 1048576).toFixed(1) : '',
      url: rel.url || RELEASE_URL,
    };
  }
  // 3. Show "What's New" card once per installed version so users discover new features on Home
  if (ls.get('sb_seen_whatsnew') !== cur) {
    return {
      kind: 'whatsnew',
      cur,
      version: cur,
      highlights: CURRENT_NOTES,
    };
  }
  return null;
}

export function dismissHomeUpdate(state) {
  if (!state) return;
  if (state.kind === 'available') ls.set('sb_upd_later', { v: state.version, at: Date.now() });
  else if (state.kind === 'whatsnew') ls.set('sb_seen_whatsnew', state.version);
}

export function triggerUpdateAction(state, btnEl) {
  if (!state) return;
  if (native() && nativeHas('checkUpdate')) {
    window.AndroidApp.checkUpdate();
    return;
  }
  if (state.target === 'web' || state.kind === 'web') {
    if (btnEl) btnEl.textContent = 'Updating…';
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).finally(() => location.reload());
    return;
  }
  openLink(state.url || RELEASE_URL);
}

let started = false;
export function startUpdateWatch() {
  if (started) return; started = true;
  const run = () => (native() || isDesktop() ? checkRelease(false) : checkWeb(false));
  setTimeout(run, 4000);
  setInterval(run, native() || isDesktop() ? CHECK_EVERY : WEB_EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  addEventListener('online', run);
}

// Settings → "Check for updates"
export function checkNow() {
  if (native()) return nativeHas('checkUpdate') ? window.AndroidApp.checkUpdate() : checkRelease(true);
  if (isDesktop()) return checkRelease(true);
  return checkWeb(true);
}
