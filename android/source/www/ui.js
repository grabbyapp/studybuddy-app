// ============================================================
// Cartoon UI helpers: mascot drawing, confetti, toasts, sounds
// ============================================================
import { CONFIG } from './config.js';

// ---------- Device preferences (dark mode, sound, animations, vibration) ----------
const PKEY = 'sb_prefs';
const PDEF = { dark: false, sound: true, motion: true, vibrate: true, ringtone: 'siren', ringtoneName: '', loud: true, remindEvery: 2, quietFrom: '21:30', quietTo: '07:00', alarmEnabled: true, weakAlarm: true, ambientVol: 0.7 };
export const prefs = (() => { try { return { ...PDEF, ...JSON.parse(localStorage.getItem(PKEY) || '{}') }; } catch { return { ...PDEF }; } })();
export function setPref(k, v) { prefs[k] = v; try { localStorage.setItem(PKEY, JSON.stringify(prefs)); } catch { } applyPrefs(); }
export function applyPrefs() {
  document.body.classList.toggle('dark', !!prefs.dark);
  document.body.classList.toggle('calm', !prefs.motion);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', prefs.dark ? '#0b1533' : '#2563eb');
}
// Running inside the Study Buddy Android app?
export const native = () => !!window.AndroidApp;
// open a web page, Facebook or an email outside the app (phone app: the real Facebook/Gmail app)
export function openLink(url) {
  try { if (window.AndroidApp?.openUrl) return window.AndroidApp.openUrl(url); } catch { }
  if (/^mailto:/.test(url)) { location.href = url; return; }
  // 'noopener' would make window.open return null even when it worked, so cut the link by hand
  let w = null; try { w = window.open(url, '_blank'); } catch { }
  if (w) { try { w.opener = null; } catch { } } else location.href = url;
}
// copy text right away (works inside a tap, also in the Android app's WebView)
export function copyText(t) {
  let ok = false;
  try {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
    ok = document.execCommand('copy'); ta.remove();
  } catch { }
  try { navigator.clipboard?.writeText(t).catch(() => { }); ok = ok || !!navigator.clipboard; } catch { }
  return ok;
}
export const nativeHas = fn => !!(window.AndroidApp && typeof window.AndroidApp[fn] === 'function');
export function buzz(pattern) { if (prefs.vibrate && navigator.vibrate) try { navigator.vibrate(pattern); } catch { } }

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- Mascot (original character: a round cloud-bun with a graduation cap) ----------
// moods: happy | wink | sleepy | cheer | alarm | think | shy | peek | love | sad | talk | point | wave
let mascotSeq = 0;
let activeAccessory = (() => { try { return localStorage.getItem('sb_equipped_acc') || 'cap'; } catch { return 'cap'; } })();
export function setMascotAccessory(id) {
  activeAccessory = id || 'cap';
  try { localStorage.setItem('sb_equipped_acc', activeAccessory); } catch { }
}
export function getMascotAccessory() { return activeAccessory; }

export function mascot(mood = 'happy', size = 110, extra = '', accOverride = null) {
  // Grabby v3: a chubby sky-blue study buddy with big shiny eyes, round ears, tiny feet and a tilted cap
  const gid = 'gb3_' + (++mascotSeq);
  const N = '#1b2f6b', B = '#a9d1ff', B2 = '#7db6ff', PINK = '#ff8fab', MOUTH = '#ff5f82';
  const L = 46, R = 74, Y = 66;                               // eye centres
  const shine = (x, y) => `<circle cx="${x + 2.2}" cy="${y - 3}" r="2.5" fill="#fff"/><circle cx="${x - 2}" cy="${y + 2.6}" r="1.2" fill="#fff" opacity=".9"/>`;
  const eye = (x, y = Y, dx = 0, dy = 0) => `<ellipse cx="${x}" cy="${y}" rx="6.2" ry="7.6" fill="${N}"/><ellipse cx="${x}" cy="${y + 3.6}" rx="4" ry="2.6" fill="#3d6fd6" opacity=".9"/>${shine(x + dx, y + dy)}`;
  const big = (dx = 0, dy = 0) => `<g class="m-eyes">${eye(L + dx, Y + dy)}${eye(R + dx, Y + dy)}</g>`;
  const smiley = (x, w = 6) => `<path d="M${x - w} ${Y + 1} q${w} -${w + 1.5} ${w * 2} 0" stroke="${N}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
  const heart = (x, y) => `<path d="M${x} ${y + 5} l-6 -6 a3.4 3.4 0 0 1 6 -4.4 a3.4 3.4 0 0 1 6 4.4 z" fill="#ff4d79" stroke="${N}" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${x - 2.6}" cy="${y - 2}" r="1.1" fill="#fff"/>`;
  const sparkle = (x, y, r = 4, c = '#ffd43b') => `<path class="m-spark" d="M${x} ${y - r} L${x + r * .3} ${y - r * .3} L${x + r} ${y} L${x + r * .3} ${y + r * .3} L${x} ${y + r} L${x - r * .3} ${y + r * .3} L${x - r} ${y} L${x - r * .3} ${y - r * .3} Z" fill="${c}"/>`;
  const star = (x, y, r = 7.5) => `<path d="M${x} ${y - r} L${x + r * .3} ${y - r * .3} L${x + r} ${y - r * .1} L${x + r * .45} ${y + r * .38} L${x + r * .62} ${y + r} L${x} ${y + r * .62} L${x - r * .62} ${y + r} L${x - r * .45} ${y + r * .38} L${x - r} ${y - r * .1} L${x - r * .3} ${y - r * .3} Z" fill="#ffd43b" stroke="${N}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="${x - 2}" cy="${y - 2}" r="1.3" fill="#fff"/>`;
  const spiral = x => `<path class="m-spiral" d="M${x} ${Y} m0 0 a1.6 1.6 0 1 1 1.6 1.6 a3.4 3.4 0 1 1 -3.4 -3.4 a5.4 5.4 0 1 1 5.4 5.4" stroke="${N}" stroke-width="2.4" stroke-linecap="round" fill="none" style="transform-origin:${x}px ${Y}px"/>`;
  const squint = (x, dir = 1) => `<path d="M${x - 6} ${Y - 4 * dir} l12 ${4 * dir} l-12 ${4 * dir}" stroke="${N}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  const eyes = {
    happy: big(),
    // new expressions
    wow: `<g class="m-eyes"><circle cx="${L}" cy="${Y}" r="8.6" fill="#fff" stroke="${N}" stroke-width="2.6"/><circle cx="${R}" cy="${Y}" r="8.6" fill="#fff" stroke="${N}" stroke-width="2.6"/><circle cx="${L}" cy="${Y + 1}" r="4.4" fill="${N}"/><circle cx="${R}" cy="${Y + 1}" r="4.4" fill="${N}"/><circle cx="${L + 1.6}" cy="${Y - 1}" r="1.5" fill="#fff"/><circle cx="${R + 1.6}" cy="${Y - 1}" r="1.5" fill="#fff"/></g><path d="M${L - 7} ${Y - 15} q7 -5 14 0 M${R - 7} ${Y - 15} q7 -5 14 0" stroke="${N}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`,
    laugh: `<g>${squint(L, 1).replace('l12', 'l12')}${`<path d="M${R + 6} ${Y - 4} l-12 4 l12 4" stroke="${N}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`}</g><path class="m-joy" d="M${L - 10} ${Y + 4} q-3 5 0 7 q3 -2 0 -7z M${R + 10} ${Y + 4} q3 5 0 7 q-3 -2 0 -7z" fill="#60a5fa"/>`,
    proud: `<g><path d="M${L - 6} ${Y - 1} q6 -6 12 0 M${R - 6} ${Y - 1} q6 -6 12 0" stroke="${N}" stroke-width="3.2" stroke-linecap="round" fill="none"/></g>${sparkle(100, 40, 4.5)}`,
    cool: `<g class="m-shades"><path d="M${L - 11} ${Y - 6} h${R - L + 22}" stroke="${N}" stroke-width="3" stroke-linecap="round"/><rect x="${L - 10}" y="${Y - 6}" width="19" height="12" rx="5" fill="#1b2f6b"/><rect x="${R - 9}" y="${Y - 6}" width="19" height="12" rx="5" fill="#1b2f6b"/><path d="M${L - 6} ${Y - 3} l5 0 M${R - 5} ${Y - 3} l5 0" stroke="#8fb8ff" stroke-width="2" stroke-linecap="round"/></g>`,
    starry: `<g class="m-stars">${star(L, Y)}${star(R, Y)}</g>`,
    dizzy: `<g class="m-dizzy">${spiral(L)}${spiral(R)}</g>`,
    determined: `${big(0, -0.5)}<path d="M${L - 6} ${Y - 12} q6 -4 12 -1 M${R - 6} ${Y - 13} q6 -3 12 1" stroke="${N}" stroke-width="2.4" stroke-linecap="round" fill="none"/>${sparkle(101, 38, 4.5, '#ffd43b')}`,
    confused: `<g class="m-eyes">${eye(L)}</g><path d="M${R - 6} ${Y} h12" stroke="${N}" stroke-width="3.2" stroke-linecap="round"/><path d="M${L - 6} ${Y - 13} q6 -5 12 -1" stroke="${N}" stroke-width="2.4" stroke-linecap="round" fill="none"/><text class="m-q" x="99" y="36" font-size="20" font-weight="900" fill="#2563eb" stroke="${N}" stroke-width=".8">?</text>`,
    oops: `<g>${squint(L, 1)}<path d="M${R + 6} ${Y - 4} l-12 4 l12 4" stroke="${N}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g><path class="m-sweat" d="M96 46 q4 7 0 10 q-4 -3 0 -10z" fill="#7dd3fc" stroke="${N}" stroke-width="1.3"/>`,
    excited: `<g class="m-eyes">${eye(L)}${eye(R)}</g>${sparkle(L + 3, Y - 3, 2.6, '#fff')}${sparkle(R + 3, Y - 3, 2.6, '#fff')}${sparkle(14, 50, 4.5)}${sparkle(104, 36, 4)}`,
    wink: `<g class="m-eyes">${eye(L)}</g><path d="M${R - 6} ${Y + 1} q6 -7.5 12 0" stroke="${N}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`,
    cheer: `<g>${smiley(L)}${smiley(R)}</g>`,
    sleepy: `<g><path d="M${L - 6} ${Y} q6 5 12 0 M${R - 6} ${Y} q6 5 12 0" stroke="${N}" stroke-width="3" stroke-linecap="round" fill="none"/><text x="88" y="40" font-size="12" font-weight="800" fill="#2563eb" class="m-zzz">z</text><text x="97" y="30" font-size="9" font-weight="800" fill="#2563eb" class="m-zzz d2">z</text></g>`,
    alarm: `<g class="m-eyes"><circle cx="${L}" cy="${Y}" r="7.4" fill="#fff" stroke="${N}" stroke-width="2.6"/><circle cx="${R}" cy="${Y}" r="7.4" fill="#fff" stroke="${N}" stroke-width="2.6"/><circle cx="${L}" cy="${Y}" r="3.2" fill="${N}"/><circle cx="${R}" cy="${Y}" r="3.2" fill="${N}"/></g>`,
    // truly thinking: both eyes looking up thoughtfully, symmetric gentle brows, rising thought bubbles (no smirk/wink)
    think: `${big(2.4, -2.4)}<path d="M${L - 5} ${Y - 12} q5 -2 10 0 M${R - 5} ${Y - 12} q5 -2 10 0" stroke="${N}" stroke-width="2.2" stroke-linecap="round" fill="none"/><circle class="m-thought" cx="94" cy="39" r="3.2" fill="#fff" stroke="${N}" stroke-width="1.8"/><circle class="m-thought d2" cx="101" cy="31" r="4.6" fill="#fff" stroke="${N}" stroke-width="1.8"/><path class="m-thought d3" d="M100 18 a5 5 0 0 1 9 -1 a4.5 4.5 0 0 1 6 5 a4 4 0 0 1 -3 7 h-12 a4.5 4.5 0 0 1 -2 -8.5 a4 4 0 0 1 2 -2.5 z" fill="#fff" stroke="${N}" stroke-width="1.8" stroke-linejoin="round"/>`,
    shy: big(),                                                 // covered by the paws below
    peek: `<g class="m-eyes">${eye(R)}</g>`,
    love: `<g class="m-hearts">${heart(L, Y - 1)}${heart(R, Y - 1)}</g>`,
    talk: big(),
    point: big(2.6, 0),
    wave: big(),
    sad: `<g class="m-eyes">${eye(L, Y + 1)}${eye(R, Y + 1)}</g><path d="M${L - 7} ${Y - 10} l8 2.5 M${R + 7} ${Y - 10} l-8 2.5" stroke="${N}" stroke-width="2.4" stroke-linecap="round"/><path class="m-tear" d="M${R + 5} ${Y + 7} q2.4 4.6 0 6.6 q-2.4 -2 0 -6.6z" fill="#60a5fa"/>`,
  }[mood] || big();
  const smile = (w = 6.5, d = 6.5) => `<path d="M${60 - w} 76 q${w} ${d + 1.5} ${w * 2} 0 z" fill="${MOUTH}" stroke="${N}" stroke-width="2.3" stroke-linejoin="round"/><path d="M${60 - w * .45} ${76 + d * .55} q${w * .45} -2.4 ${w * .9} 0" fill="#ffc2cf"/>`;
  const open = (w, h) => `<path d="M${60 - w} 75 q${w} ${h * 2.2} ${w * 2} 0 z" fill="${MOUTH}" stroke="${N}" stroke-width="2.3" stroke-linejoin="round"/><path d="M${60 - w * .5} ${75 + h * .9} q${w * .5} -2.6 ${w} 0" fill="#ffc2cf"/><path d="M${60 - w + 2} 75.6 h${w * 2 - 4}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
  const mouth = {
    happy: smile(6.5, 6.5),
    wow: `<ellipse class="m-o" cx="60" cy="80" rx="5" ry="6.4" fill="${MOUTH}" stroke="${N}" stroke-width="2.3"/>`,
    laugh: open(10, 6),
    proud: `<path d="M53 77 q7 6 14 0" stroke="${N}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
    cool: `<path d="M54 78 q7 5 13 -2" stroke="${N}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
    starry: open(8, 5),
    dizzy: `<path d="M52 80 q4 -4 8 0 t8 0" stroke="${N}" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
    determined: `<path d="M53 77 q7 5.5 14 0" stroke="${N}" stroke-width="2.8" stroke-linecap="round" fill="none"/>`,
    confused: `<path d="M53 80 q4 -3 7 0 t7 -1" stroke="${N}" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
    oops: `<path d="M53 79 q3.5 -3 7 0 t7 0" stroke="${N}" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M58 80.5 q2 3 4 0" fill="${MOUTH}" stroke="${N}" stroke-width="1.6"/>`,
    excited: open(8.5, 5.5),
    wink: `${smile(6, 6.5)}`,
    cheer: smile(8, 9),
    sleepy: `<ellipse cx="60" cy="78" rx="2.6" ry="2.2" fill="${N}"/>`,
    alarm: `<ellipse cx="60" cy="79" rx="4.6" ry="5.6" fill="${MOUTH}" stroke="${N}" stroke-width="2.3"/>`,
    think: `<ellipse cx="60" cy="79.5" rx="3.4" ry="2.2" fill="${MOUTH}" stroke="${N}" stroke-width="2"/>`,
    shy: `<path d="M56 77 q4 3 8 0" stroke="${N}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`,
    peek: `<path d="M55 77 q5 4 10 0" stroke="${N}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`,
    love: smile(7.5, 8),
    talk: `<ellipse cx="60" cy="79" rx="5.2" ry="4.6" fill="${MOUTH}" stroke="${N}" stroke-width="2.3"/><ellipse cx="60" cy="81.4" rx="3" ry="1.6" fill="#ffc2cf"/>`,
    point: smile(6.5, 6.5),
    wave: smile(7, 7.5),
    sad: `<path d="M54.5 80 q5.5 -5 11 0" stroke="${N}" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
  }[mood] || smile();
  const armUp = ['cheer', 'alarm', 'love', 'wave', 'starry', 'excited', 'wow'].includes(mood);
  const cover = mood === 'shy' || mood === 'peek';
  const chin = mood === 'think';
  const limb = (d) => `<path d="${d}" stroke="${N}" stroke-width="14" stroke-linecap="round" fill="none"/><path d="${d}" stroke="${B}" stroke-width="8.6" stroke-linecap="round" fill="none"/>`;
  const paw = (x, y, r = 8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${B}" stroke="${N}" stroke-width="2.8"/><circle cx="${x}" cy="${y + 1.5}" r="${r * .42}" fill="${PINK}" opacity=".75"/>`;
  const arms = mood === 'point'
    ? `<g class="m-arm-l">${limb('M22 86 Q 11 92 13 100')}</g>
       <g class="m-arm-r m-point">${limb('M94 84 Q 106 78 112 68')}${paw(112, 67, 6.5)}</g>`
    : cover
    ? `<g class="m-cover">${limb('M24 100 Q 18 78 38 70')}${paw(42, 67, 9.5)}
       ${mood === 'peek' ? `${limb('M96 100 Q 106 92 96 84')}${paw(94, 84, 8)}` : `${limb('M96 100 Q 102 78 82 70')}${paw(78, 67, 9.5)}`}</g>`
    : chin
    ? `<g class="m-arm-l">${limb('M22 86 Q 11 92 13 100')}</g>
       <g class="m-chin">${limb('M94 96 Q 86 92 72 86')}${paw(69, 85, 7.2)}</g>`
    : armUp
    ? `<g class="m-arm-l">${limb('M24 80 Q 10 70 11 55')}${paw(11, 53, 6.5)}</g>
       <g class="m-arm-r">${limb('M96 80 Q 110 70 109 55')}${paw(109, 53, 6.5)}</g>`
    : `<g class="m-arm-l">${limb('M22 86 Q 11 92 13 100')}</g>
       <g class="m-arm-r">${limb('M98 86 Q 109 92 107 100')}</g>`;
  const acc = accOverride || activeAccessory || 'cap';
  const showCap = acc !== 'crown';
  const accTop = acc === 'crown'
    ? `<g class="m-cap m-acc-crown"><g transform="rotate(-8 60 28)">
        <path d="M42 33 L45 18 L54 26 L60 15 L66 26 L75 18 L78 33 Z" fill="#ffd43b" stroke="${N}" stroke-width="2.4" stroke-linejoin="round"/>
        <circle cx="60" cy="14" r="2.6" fill="#ff5f82" stroke="${N}" stroke-width="1.3"/>
        <circle cx="45" cy="17" r="2.2" fill="#60a5fa" stroke="${N}" stroke-width="1.2"/>
        <circle cx="75" cy="17" r="2.2" fill="#60a5fa" stroke="${N}" stroke-width="1.2"/>
      </g></g>`
    : acc === 'halo'
    ? `<g class="m-acc-halo"><ellipse cx="60" cy="11" rx="22" ry="5" fill="none" stroke="#ffd43b" stroke-width="3.6"/><ellipse cx="60" cy="11" rx="22" ry="5" fill="none" stroke="#fff7c2" stroke-width="1.2"/></g>`
    : '';
  const accFace = acc === 'shades' && mood !== 'cool'
    ? `<g class="m-acc-shades"><path d="M${L - 11} ${Y - 6} h${R - L + 22}" stroke="${N}" stroke-width="3" stroke-linecap="round"/><rect x="${L - 10}" y="${Y - 6}" width="19" height="12" rx="5" fill="#1b2f6b"/><rect x="${R - 9}" y="${Y - 6}" width="19" height="12" rx="5" fill="#1b2f6b"/><path d="M${L - 6} ${Y - 3} l5 0 M${R - 5} ${Y - 3} l5 0" stroke="#8fb8ff" stroke-width="2" stroke-linecap="round"/></g>`
    : acc === 'glasses'
    ? `<g class="m-acc-glasses"><circle cx="${L}" cy="${Y}" r="9.8" fill="rgba(255,255,255,.22)" stroke="#f59e0b" stroke-width="2.5"/><circle cx="${R}" cy="${Y}" r="9.8" fill="rgba(255,255,255,.22)" stroke="#f59e0b" stroke-width="2.5"/><path d="M${L + 9.8} ${Y} h${R - L - 19.6}" stroke="#f59e0b" stroke-width="2.5"/></g>`
    : '';
  const accBody = acc === 'headphones'
    ? `<g class="m-acc-hp"><path d="M18 68 C 16 24, 104 24, 102 68" fill="none" stroke="#1e40af" stroke-width="5.5" stroke-linecap="round"/><path d="M18 68 C 16 24, 104 24, 102 68" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/><rect x="10" y="57" width="11" height="22" rx="5.5" fill="#2563eb" stroke="${N}" stroke-width="2.4"/><rect x="99" y="57" width="11" height="22" rx="5.5" fill="#2563eb" stroke="${N}" stroke-width="2.4"/></g>`
    : acc === 'bowtie'
    ? `<g class="m-acc-bow"><path d="M60 91 l-11 -6 v12 z M60 91 l11 -6 v12 z" fill="#ff5f82" stroke="${N}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="60" cy="91" r="3.4" fill="#ffc2cf" stroke="${N}" stroke-width="2"/></g>`
    : acc === 'coffee'
    ? `<g class="m-acc-coffee"><rect x="92" y="83" width="16" height="17" rx="3.5" fill="#fff" stroke="${N}" stroke-width="2.3"/><path d="M108 87 h4 a3.5 3.5 0 0 1 0 7 h-4" fill="none" stroke="${N}" stroke-width="2.2"/><rect x="94" y="86" width="12" height="4" rx="1" fill="#92400e"/><path d="M97 79 q2 -3 0 -5 M102 79 q2 -3 0 -5" fill="none" stroke="#93c5fd" stroke-width="1.8" stroke-linecap="round"/></g>`
    : '';
  return `
<svg class="mascot v3 mood-${mood} ${extra}" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="${esc(CONFIG.MASCOT_NAME)}">
  <defs><radialGradient id="${gid}" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#d6ebff"/><stop offset=".55" stop-color="${B}"/><stop offset="1" stop-color="${B2}"/></radialGradient></defs>
  <ellipse class="m-shadow" cx="60" cy="115" rx="30" ry="4" fill="#1e40af" opacity=".14"/>
  <g class="m-body">
    <ellipse cx="45" cy="110" rx="9" ry="5.4" fill="${B2}" stroke="${N}" stroke-width="2.8"/>
    <ellipse cx="75" cy="110" rx="9" ry="5.4" fill="${B2}" stroke="${N}" stroke-width="2.8"/>
    <circle cx="31" cy="40" r="10" fill="${B}" stroke="${N}" stroke-width="3"/><circle cx="31" cy="41" r="5" fill="${PINK}" opacity=".7"/>
    <circle cx="89" cy="40" r="10" fill="${B}" stroke="${N}" stroke-width="3"/><circle cx="89" cy="41" r="5" fill="${PINK}" opacity=".7"/>
    ${(cover || chin) ? '' : arms}
    <path d="M60 30 C 89 30, 105 50, 105 76 C 105 99, 87 111, 60 111 C 33 111, 15 99, 15 76 C 15 50, 31 30, 60 30 Z" fill="url(#${gid})" stroke="${N}" stroke-width="3.2" stroke-linejoin="round"/>
    <ellipse cx="60" cy="97" rx="21" ry="11" fill="#eef6ff" opacity=".85"/>
    <path d="M30 56 q5 -13 19 -17" stroke="#fff" stroke-width="3.4" stroke-linecap="round" fill="none" opacity=".75"/>
    <ellipse class="m-cheek" cx="33" cy="77" rx="6.4" ry="3.8" fill="${PINK}" opacity=".85"/>
    <ellipse class="m-cheek" cx="87" cy="77" rx="6.4" ry="3.8" fill="${PINK}" opacity=".85"/>
    <g class="m-look">${eyes}</g>
    ${accFace}
    <g class="m-mouth">${mouth}</g>
    ${showCap ? `<g class="m-cap"><g transform="rotate(-10 60 28)">
      <path d="M47 30 v6 q13 6 26 0 v-6" fill="#24408f" stroke="${N}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M36 27 L60 17 L84 27 L60 37 Z" fill="#2f55c2" stroke="${N}" stroke-width="2.4" stroke-linejoin="round"/>
      <g class="m-tassel"><circle cx="60" cy="27" r="2.2" fill="#ffc83d" stroke="${N}" stroke-width="1.2"/><path d="M60 27 Q 76 28 81 38" stroke="#ffc83d" stroke-width="2.4" fill="none" stroke-linecap="round"/><rect x="78.5" y="37" width="5.4" height="7.5" rx="2" fill="#ffc83d" stroke="${N}" stroke-width="1.2"/></g>
    </g></g>` : ''}
    ${accTop}
    ${accBody}
    ${(cover || chin) ? arms : ''}
    ${mood === 'alarm' ? `<g class="m-bell"><circle cx="100" cy="46" r="8.5" fill="#fbbf24" stroke="${N}" stroke-width="2.4"/><circle cx="100" cy="55" r="2" fill="${N}"/></g>` : ''}
    ${['cheer', 'love', 'starry'].includes(mood) || acc === 'halo' ? `${sparkle(14, 44, 4.5)}${sparkle(106, 52, 3.5, '#fff')}` : ''}
    ${mood === 'proud' ? `<g class="m-medal"><path d="M54 86 l6 9 l6 -9" fill="#ef4444" stroke="${N}" stroke-width="1.6"/><circle cx="60" cy="98" r="6.4" fill="#ffd43b" stroke="${N}" stroke-width="2"/><path d="M60 94.6 l1 2.2 2.4 .2 -1.8 1.5 .6 2.3 -2.2 -1.3 -2.2 1.3 .6 -2.3 -1.8 -1.5 2.4 -.2z" fill="#fff"/></g>` : ''}
  </g>
</svg>`;
}

// Swap a mascot's face for a moment (keeps its size and classes), then go back
export function setFace(el, mood, ms = 1600) {
  if (!el?.isConnected || !el.classList?.contains('mascot') || el.closest('.t-buddy, .busy, #authMascot')) return el;   // those screens drive their own face
  const was = (el.className.baseVal || el.getAttribute('class') || '').match(/mood-([\w-]+)/)?.[1] || 'happy';
  const keep = (el.getAttribute('class') || '').split(/\s+/).filter(c => c && !/^(mascot|v3|mood-|r-|blink|talking)/.test(c)).join(' ');
  const size = el.getAttribute('width') || 110;
  const t = document.createElement('div'); t.innerHTML = mascot(mood, size, keep).trim();
  const fresh = t.firstElementChild; fresh.dataset.home = el.dataset.home || was;
  el.replaceWith(fresh);
  clearTimeout(fresh._faceT);
  if (ms > 0) fresh._faceT = setTimeout(() => { if (fresh.isConnected) setFace(fresh, fresh.dataset.home, 0); }, ms);
  return fresh;
}
// Grabby talks: mouth moves while a speech bubble is typing
export function talk(el, on = true) { el?.classList?.toggle('talking', !!on); }
// Grabby blinks at random moments (more natural than a fixed loop)
function blinkLoop() {
  const next = 1800 + Math.random() * 3800;
  setTimeout(() => {
    if (!document.hidden) document.querySelectorAll('.mascot').forEach(m => {
      if (Math.random() < .75) { m.classList.add('blink'); setTimeout(() => m.classList.remove('blink'), 170); }
      if (Math.random() < .2) setTimeout(() => { m.classList.add('blink'); setTimeout(() => m.classList.remove('blink'), 150); }, 260); // double blink
    });
    blinkLoop();
  }, next);
}

// ---------- Mascot "life": eyes follow you, tap reactions, idle moves, speech bubbles ----------
const LINES = ['You got this! 💪', 'Hehe, that tickles! 😆', 'One more card? 🃏', 'I believe in you! 💙', 'Future topnotcher! 🎓', 'Sip some water 💧',
  'Study now, chill later 😎', "Let's beat yesterday!", 'Boop! 👉', 'You\'re doing great! ⭐', 'Focus mode: ON 🔥', 'Small steps, big results!'];
const REACTIONS = ['r-jump', 'r-spin', 'r-squish', 'r-wiggle', 'r-flip', 'r-dance', 'r-cheer', 'r-heartbeat'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !prefs.motion;

export function say(el, text, ms = 1800) {
  if (!el?.isConnected) return;
  document.querySelectorAll('.m-say').forEach(b => b.remove());
  const r = el.getBoundingClientRect();
  const b = document.createElement('div');
  b.className = 'm-say'; b.textContent = text;
  b.style.left = Math.min(window.innerWidth - 170, Math.max(8, r.left + r.width / 2 - 80)) + 'px';
  b.style.top = Math.max(8, r.top - 44 + window.scrollY) + 'px';
  document.body.appendChild(b);
  setTimeout(() => b.classList.add('out'), ms);
  setTimeout(() => b.remove(), ms + 300);
}
export function burst(el, chars = ['💙', '⭐', '✨']) {
  if (!el?.isConnected || calm()) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 7; i++) {
    const s = document.createElement('span');
    s.className = 'm-burst'; s.textContent = chars[i % chars.length];
    s.style.left = r.left + r.width / 2 + 'px'; s.style.top = r.top + r.height / 3 + window.scrollY + 'px';
    s.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
    s.style.setProperty('--dy', (-40 - Math.random() * 70) + 'px');
    s.style.animationDelay = i * 40 + 'ms';
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1300);
  }
}
export function react(el, kind) {
  if (!el || calm()) return;
  const cls = kind || REACTIONS[Math.floor(Math.random() * REACTIONS.length)];
  REACTIONS.concat(['r-happy', 'r-sad', 'r-nod', 'r-pop', 'r-bounce', 'r-cheer', 'r-heartbeat']).forEach(c => el.classList.remove(c));
  void el.getBoundingClientRect(); // restart animation
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 1100);
}
// Make the corner buddy (or any mascot) react to right/wrong answers
let streak = 0;
export function buddy(kind) {
  let el = document.querySelector('.buddy-corner .mascot');
  if (!el) return;
  if (kind === 'good') {
    streak = Math.max(1, streak + 1);
    const face = streak >= 5 ? 'starry' : streak >= 3 ? 'excited' : 'cheer';
    el = setFace(el, face, 1400); react(el, streak >= 5 ? 'r-dance' : 'r-happy');
    if (streak === 3 || streak === 5 || streak === 10) { say(el, streak >= 10 ? `${streak} in a row! LEGEND 🏆` : `${streak} in a row! 🔥`, 1400); burst(el, ['⭐', '🔥', '✨']); }
    else if (Math.random() < 0.3) say(el, ['Nice! ✨', 'Correct! 🎉', 'Galing! 💙', 'Yesss! ⭐'][Math.floor(Math.random() * 4)], 1100);
  } else {
    streak = 0;
    el = setFace(el, Math.random() < .5 ? 'oops' : 'determined', 1500); react(el, 'r-nod');
    if (Math.random() < 0.35) say(el, ['Almost! 💪', "It's okay, try again!", 'We learn from mistakes 💙', "Next one's ours! 🔥"][Math.floor(Math.random() * 4)], 1300);
  }
}

let lifeStarted = false;
export function startMascotLife() {
  if (lifeStarted) return; lifeStarted = true;
  blinkLoop();
  // 1) Eyes follow the pointer / finger
  let px = innerWidth / 2, py = innerHeight / 2, queued = false;
  const look = () => {
    queued = false;
    document.querySelectorAll('.mascot .m-look').forEach(g => {
      const r = g.ownerSVGElement.getBoundingClientRect();
      const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2.2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 220);
      g.style.transform = `translate(${(dx / d) * 3 * k}px, ${(dy / d) * 2.4 * k}px)`;
    });
  };
  const move = e => { const p = e.touches ? e.touches[0] : e; px = p.clientX; py = p.clientY; if (!queued) { queued = true; requestAnimationFrame(look); } };
  addEventListener('pointermove', move, { passive: true });
  addEventListener('touchstart', move, { passive: true });

  // 2) Tap / click on any mascot → random reaction + speech bubble + hearts
  let taps = [], pressT = null, pressed = false;
  document.addEventListener('pointerdown', e => {
    const m = e.target.closest?.('.mascot'); if (!m || m.closest('button, a') || calm()) return;
    pressed = false; clearTimeout(pressT);
    pressT = setTimeout(() => { pressed = true; const f = setFace(m, 'love', 2200); react(f, 'r-squish'); burst(f, ['💙', '💖', '🤗']); say(f, 'Aww, a hug! 🤗', 1600); buzz?.([20]); }, 550);
  }, { passive: true });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => document.addEventListener(ev, () => clearTimeout(pressT), { passive: true }));
  document.addEventListener('click', e => {
    let m = e.target.closest?.('.mascot');
    if (!m || m.closest('button, a')) return;
    if (pressed) { pressed = false; return; }                     // the long-press hug already played
    const now = Date.now(); taps = taps.filter(t => now - t < 1600); taps.push(now);
    const home = m.dataset.home || (m.getAttribute('class') || '').match(/mood-(\w+)/)?.[1];
    if (home === 'sleepy' || m.classList.contains('m-asleep')) { m.classList.remove('m-asleep'); m = setFace(m, 'wow', 900); react(m, 'r-jump'); say(m, "Huh?! I'm awake! 😳", 1300); }
    else if (taps.length >= 5) { taps = []; m = setFace(m, 'dizzy', 1800); react(m, 'r-spin'); say(m, 'Woah… everything is spinning 😵‍💫', 1600); }
    else if (taps.length >= 3) { m = setFace(m, 'laugh', 1300); react(m, 'r-wiggle'); say(m, 'Hahaha that tickles! 😆', 1200); burst(m, ['😆', '💙', '✨']); }
    else {
      const pick = [['wow', 'r-jump'], ['cool', 'r-dance'], ['proud', 'r-bounce'], ['wink', 'r-squish'], ['excited', 'r-flip'], ['confused', 'r-wiggle']][Math.floor(Math.random() * 6)];
      m = setFace(m, pick[0], 1500); react(m, pick[1]); burst(m);
      say(m, pick[0] === 'cool' ? 'Too cool for school 😎' : pick[0] === 'confused' ? 'Hmm? What is it? 🤔' : LINES[Math.floor(Math.random() * LINES.length)]);
    }
    m.dispatchEvent(new CustomEvent('mascot-tap', { bubbles: true }));
  });
  // nobody touched the app for a while → Grabby dozes off (tap or move to wake him)
  let lastAct = Date.now();
  const wake = () => {
    lastAct = Date.now();
    document.querySelectorAll('.mascot.m-asleep').forEach(m => { m.classList.remove('m-asleep'); const f = setFace(m, 'wow', 800); react(f, 'r-jump'); });
  };
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(ev => addEventListener(ev, wake, { passive: true }));
  setInterval(() => {
    if (document.hidden || calm() || Date.now() - lastAct < 45000) return;
    document.querySelectorAll('.buddy-corner .mascot:not(.m-asleep), .hello .mascot:not(.m-asleep)').forEach(m => { const f = setFace(m, 'sleepy', 0); f.classList.add('m-asleep'); });
  }, 5000);

  // 3) Idle life: every few seconds a visible mascot does something on its own
  const idle = ['r-look', 'r-hop', 'r-capflip', 'r-nod', 'r-wiggle', 'r-blush', 'r-stretch', 'r-glance', 'r-yawn', 'r-bounce', 'r-ears', 'r-tassel', 'r-sway', 'r-peekaboo', 'r-face'];
  setInterval(() => {
    if (document.hidden || calm()) return;
    const ms = [...document.querySelectorAll('.mascot')].filter(m => { const r = m.getBoundingClientRect(); return r.width > 40 && r.bottom > 0 && r.top < innerHeight; });
    if (!ms.length) return;
    const m = ms[Math.floor(Math.random() * ms.length)];
    if (m.classList.contains('m-asleep')) return;
    const c = idle[Math.floor(Math.random() * idle.length)];
    if (c === 'r-face') { const f = setFace(m, ['wink', 'proud', 'cool', 'excited', 'think'][Math.floor(Math.random() * 5)], 1800); return void react(f, 'r-bounce'); }
    m.classList.add(c); setTimeout(() => m.classList.remove(c), 1600);
  }, 4200);
}

// ---------- Icons (simple line icons) ----------
const P = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  notes: 'M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 1-2-2zM13 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5z',
  chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  user: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM3 22a9 9 0 0 1 18 0',
  camera: 'M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  back: 'M15 5l-7 7 7 7',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  chat: 'M4 5h16v11H9l-5 4zM8 10h8M8 13h5',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h4v16H7zM14 4h4v16h-4z',
  link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  timer: 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 10v4l2 2M9 2h6',
  quiz: 'M9 9a3 3 0 1 1 4 2.8c-.7.3-1 1-1 1.7V15M12 19h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  cards: 'M3 7h13v13H3zM8 4h13v13',
  grad: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  check: 'M4 12l5 5L20 6',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9a1 1 0 1 0 0-.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  star: 'M12 2l3 7 7 .6-5.3 4.7 1.6 7.2L12 17.8 5.7 21.5l1.6-7.2L2 9.6 9 9z',
  shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z',
  book: 'M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  chevron: 'M9 5l7 7-7 7',
  headphones: 'M3 18v-6a9 9 0 0 1 18 0v6M3 18a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3v5zM21 18a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3v5z',
  calendar: 'M4 6h16v14H4zM8 3v4M16 3v4M4 11h16',
  sparkle: 'M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z',
};
export function icon(name, size = 22, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || ''}"/></svg>`;
}

// ---------- Flame & badges ----------
export function flame(size = 56) {
  return `<svg class="flame" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <path class="fl-out" d="M32 4c4 10 18 16 18 34a18 18 0 0 1-36 0c0-8 4-13 8-17 0 6 3 9 6 9-2-10 0-18 4-26z" fill="#ff8a1f" stroke="#c2410c" stroke-width="2.5" stroke-linejoin="round"/>
    <path class="fl-in" d="M32 30c3 6 9 9 9 16a9 9 0 0 1-18 0c0-5 3-8 5-10 0 3 1 5 3 5-1-5 0-8 1-11z" fill="#ffd43b"/>
  </svg>`;
}

// ---------- Progress ring ----------
export function ring(pct, size = 120, label = '', sub = '') {
  const r = size / 2 - 10, c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, pct)));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-off="${off}"/></svg>
    <div class="ring-txt"><b>${label}</b><small>${sub}</small></div></div>`;
}
export function animateRings(root = document) {
  requestAnimationFrame(() => setTimeout(() => $$('.ring-fg', root).forEach(el => el.style.strokeDashoffset = el.dataset.off), 60));
}

// ---------- Confetti ----------
export function confetti(n = 60) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !prefs.motion) return;
  const colors = ['#2563eb', '#60a5fa', '#ffffff', '#fbbf24', '#93c5fd', '#1e3a8a'];
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.style.left = Math.random() * 100 + '%';
    s.style.background = colors[i % colors.length];
    s.style.animationDelay = Math.random() * 0.4 + 's';
    s.style.animationDuration = 1.4 + Math.random() * 1.2 + 's';
    s.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
    s.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    if (i % 3 === 0) s.style.borderRadius = '50%';
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3200);
}

export function floatText(text, x, y) {
  const el = document.createElement('div');
  el.className = 'float-txt'; el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}

// ---------- Toast ----------
export function toast(msg, type = 'info') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = `${mascot(type === 'error' ? 'think' : 'happy', 34)}<span>${esc(msg)}</span>`;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3100);
}

// ---------- Modal ----------
export function modal(html, { onClose } = {}) {
  const m = document.createElement('div');
  m.className = 'modal-bg';
  m.innerHTML = `<div class="modal pop" role="dialog" aria-modal="true"><button class="modal-x" type="button" data-close aria-label="Close">✕</button>${html}</div>`;
  let done = false;
  const close = () => {
    if (done) return; done = true;
    window.removeEventListener('hashchange', close);
    document.body.classList.remove('modal-open');
    m.classList.add('out'); setTimeout(() => m.remove(), 200); onClose && onClose();
  };
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); });
  window.addEventListener('hashchange', close);          // never leave a popup behind on another page
  document.body.classList.add('modal-open');
  document.body.appendChild(m);
  return { el: m, close };
}

// ---------- Loading screen (uploads, AI, saving) ----------
// const b = busy('Reading your PDF…'); b.set(0.4, 'Page 2 of 5'); await b.done();
export function busy(title, sub = '', { tips = [], onCancel = null } = {}) {
  document.querySelectorAll('.busy').forEach(x => x.remove());
  const el = document.createElement('div');
  el.className = 'busy';
  el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-busy', 'true'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="busy-card pop">${mascot('think', 96, 'busy-m')}<b class="busy-t">${esc(title)}</b>
    <small class="busy-s" aria-live="polite">${esc(sub)}</small>
    <div class="busy-bar indet"><i></i></div><small class="busy-p"></small>
    ${onCancel ? `<button type="button" class="btn small white" data-cancel style="margin-top:10px">Cancel</button>` : ''}</div>`;
  document.body.appendChild(el);
  const t0 = Date.now(), q = s => el.querySelector(s);
  let tip = 0, cancelled = false, tipT = tips.length ? setInterval(() => { q('.busy-s').textContent = tips[tip++ % tips.length]; }, 3200) : null;
  if (tips.length && !sub) q('.busy-s').textContent = tips[tip++];
  const cancelBtn = q('[data-cancel]');
  if (cancelBtn) cancelBtn.onclick = () => { if (cancelled) return; cancelled = true; cancelBtn.disabled = true; cancelBtn.textContent = 'Cancelling…'; try { onCancel(); } catch { } };
  return {
    get cancelled() { return cancelled; },
    set(p, label) {
      if (cancelled) return;
      if (p != null && isFinite(p)) {
        const v = Math.max(0, Math.min(1, p));
        q('.busy-bar').classList.remove('indet'); q('.busy-bar i').style.width = Math.round(v * 100) + '%';
        q('.busy-p').textContent = Math.round(v * 100) + '%';
      }
      if (label) { clearInterval(tipT); tipT = null; q('.busy-s').textContent = label; }
    },
    title(t) { if (!cancelled) q('.busy-t').textContent = t; },
    async done(ok = true) {
      clearInterval(tipT);
      const shown = Date.now() - t0; if (shown < 450) await new Promise(r => setTimeout(r, 450 - shown)); // no flicker
      if (ok) { q('.busy-bar').classList.remove('indet'); q('.busy-bar i').style.width = '100%'; }
      el.classList.add('out'); setTimeout(() => el.remove(), 220);
    },
  };
}

// ---------- Buttons that save: spinner while working, can't double-tap ----------
export async function saving(btn, fn, { label = 'Saving…', doneLabel = 'Saved ✓' } = {}) {
  if (!btn || btn.dataset.busy) return;
  const html = btn.innerHTML, w = btn.offsetWidth;
  btn.dataset.busy = '1'; btn.disabled = true; btn.style.minWidth = w + 'px';
  btn.innerHTML = `<span class="spin" aria-hidden="true"></span> ${esc(label)}`;
  try {
    const r = await fn();
    if (btn.isConnected && doneLabel) { btn.innerHTML = esc(doneLabel); await new Promise(r2 => setTimeout(r2, 700)); }
    return r;
  } finally {
    if (btn.isConnected) { btn.innerHTML = html; btn.disabled = false; btn.style.minWidth = ''; }
    delete btn.dataset.busy;
  }
}

// ---------- "Save changes" bar: shows up when a form has unsaved edits ----------
// const bar = saveBar(root, async () => {...}); bar.dirty() tells if anything changed
export function saveBar(root, onSave, { ignore = '', extra = () => '', onUndo = null } = {}) {
  document.querySelectorAll('.savebar').forEach(x => x.remove());
  const el = document.createElement('div');
  el.className = 'savebar';
  el.innerHTML = `<span class="sb-dot"></span><span class="grow"><b>Unsaved changes</b></span>
    <button type="button" class="btn small white sb-undo">Undo</button><button type="button" class="btn small sb-save">${icon('check', 16)} Save changes</button>`;
  document.body.appendChild(el);
  const keep = e => !ignore || !e.matches(ignore);
  const snap = () => [...root.querySelectorAll('input, select, textarea')].filter(keep)
    .map(i => i.type === 'checkbox' || i.type === 'radio' ? (i.checked ? '1' : '0') : i.value)
    .concat([...root.querySelectorAll('button.on, .chip.on')].filter(keep).map(b => (b.parentElement?.id || '') + ':' + (b.dataset.v ?? b.dataset.d ?? b.textContent)))
    .concat(extra()).join('\u0001');
  let base = snap(), values = [...root.querySelectorAll('input, select, textarea')].map(i => [i, i.value, i.checked]);
  const dirty = () => el.isConnected && root.isConnected && snap() !== base;
  const update = () => { if (!root.isConnected) { el.remove(); return; } el.classList.toggle('show', dirty()); document.body.classList.toggle('has-savebar', dirty()); };
  const onEdit = () => setTimeout(update, 0);
  root.addEventListener('input', onEdit); root.addEventListener('change', onEdit); root.addEventListener('click', onEdit);
  const save = async () => {
    await saving(el.querySelector('.sb-save'), async () => { await onSave(); }, { doneLabel: 'Saved ✓' });
    base = snap(); values = [...root.querySelectorAll('input, select, textarea')].map(i => [i, i.value, i.checked]); update();
  };
  el.querySelector('.sb-save').onclick = () => save().catch(() => { });
  el.querySelector('.sb-undo').onclick = () => { if (onUndo) { kill(); return onUndo(); } values.forEach(([i, v, c]) => { i.value = v; i.checked = c; i.dispatchEvent(new Event('change', { bubbles: true })); }); update(); };
  const kill = () => { el.remove(); document.body.classList.remove('has-savebar'); window.removeEventListener('hashchange', killLater); };
  const killLater = () => setTimeout(() => { if (!root.isConnected) kill(); }, 0);
  window.addEventListener('hashchange', killLater);
  return { dirty, save, mark: () => { base = snap(); update(); }, remove: kill };
}

// ---------- Sounds (made in code, no files needed) ----------
let ac;
function ctx() { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; }
export function beep(freq = 880, dur = 0.12, type = 'sine', vol = 0.15, force = false) {
  if (!prefs.sound && !force) return;
  try {
    const c = ctx(), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + dur);
  } catch { }
}
export const sfx = {
  correct() { buzz(15); beep(660, .1); setTimeout(() => beep(990, .15), 90); },
  wrong() { buzz([30, 40, 30]); beep(220, .2, 'triangle'); },
  flip() { beep(520, .05, 'triangle', .08); },
  done() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .18), i * 110)); },
};
// ---------- Alarm ringtones (made in code, LOUD) ----------
// The Android app has the same sounds as real audio files (made from the same recipes).
export const RINGTONES = [
  { id: 'siren', name: '🚨 Siren', desc: 'Rising and falling siren' },
  { id: 'beeps', name: '⏰ Alarm clock', desc: 'Fast classic beeps' },
  { id: 'bell', name: '🔔 School bell', desc: 'Loud ringing bell' },
  { id: 'buzzer', name: '📢 Buzzer', desc: 'Harsh game-show buzzer' },
  { id: 'chirps', name: '🐦 Wake-up chirps', desc: 'Sharp bird chirps' },
  { id: 'grabby', name: '🎵 Grabby tune', desc: "Grabby's catchy wake-up song" },
];
const RT = {
  siren: { every: 1.2, play(c, t, out) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(620, t); o.frequency.linearRampToValueAtTime(1500, t + .6); o.frequency.linearRampToValueAtTime(620, t + 1.2); env(c, o, out, t, 1.2, .9); } },
  beeps: { every: 1.0, play(c, t, out) { for (let i = 0; i < 4; i++) tone(c, out, 'square', 2050, t + i * .14, .09, .9); } },
  bell: { every: .16, play(c, t, out, n) { const f = n % 2 ? 1180 : 1240; [1, 2.76, 5.4].forEach((m, k) => tone(c, out, 'sine', f * m, t, .5, [.9, .45, .25][k], true)); } },
  buzzer: { every: 1.0, play(c, t, out) { tone(c, out, 'square', 140, t, .7, .9); tone(c, out, 'square', 147, t, .7, .7); } },
  chirps: { every: 1.0, play(c, t, out) { for (let i = 0; i < 3; i++) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(2000, t + i * .16); o.frequency.exponentialRampToValueAtTime(3800, t + i * .16 + .1); env(c, o, out, t + i * .16, .12, .9); } } },
  grabby: { every: 1.6, play(c, t, out) { [1047, 1319, 1568, 2093, 1568, 1319, 1568, 2093].forEach((f, i) => tone(c, out, 'square', f, t + i * .2, .17, .7)); } },
};
function env(c, o, out, t, dur, vol) { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .01); g.gain.setValueAtTime(vol, t + dur - .03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02); }
function tone(c, out, type, f, t, dur, vol, decay) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; if (!decay) return env(c, o, out, t, dur, vol); const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur); }
let ringing = null;
export function playRingtone(id = prefs.ringtone, { loud = prefs.loud, seconds = 0 } = {}) {
  stopRingtone();
  const r = RT[id] || RT.siren;
  try {
    const c = ctx(), out = c.createGain(), comp = c.createDynamicsCompressor();
    out.gain.value = loud ? 1 : .35;
    comp.threshold.value = -6; comp.ratio.value = 4;
    out.connect(comp).connect(c.destination);
    let n = 0, next = c.currentTime + .05;
    const pump = () => { while (next < c.currentTime + .6) { r.play(c, next, out, n++); next += r.every; } };
    pump();
    ringing = { int: setInterval(() => { pump(); buzz([400, 200, 400]); }, 250), out, stopAt: seconds ? setTimeout(stopRingtone, seconds * 1000) : null };
  } catch { }
}
export function stopRingtone() {
  if (!ringing) return;
  clearInterval(ringing.int); clearTimeout(ringing.stopAt);
  try { ringing.out.gain.setTargetAtTime(0, ctx().currentTime, .02); setTimeout(((o) => () => o.disconnect())(ringing.out), 300); } catch { }
  ringing = null;
}
// Kept for older code: alarmSound(true) rings the student's chosen ringtone
export function alarmSound(on) { on ? playRingtone(prefs.ringtone.startsWith('uri:') ? 'siren' : prefs.ringtone) : stopRingtone(); }
export const SOUNDSCAPES = [
  { id: 'off',       label: '🔇 Off' },
  { id: 'rain',      label: '🌧️ Rain' },
  { id: 'brown',     label: '🌊 Brown' },
  { id: 'wind',      label: '🍃 Wind' },
  { id: 'forest',    label: '🌲 Forest' },
  { id: 'ocean',     label: '🏖️ Ocean' },
  { id: 'cafe',      label: '☕ Café' },
  { id: 'fireplace', label: '🔥 Fire' },
  { id: 'white',     label: '📻 White' },
  { id: 'night',     label: '🌙 Night' },
  { id: 'tick',      label: '🕰️ Tick' },
];
let noise = null;
let noiseGain = null;
export function setAmbientVolume(v) {
  const vol = Math.max(0.05, Math.min(1, Number(v) || 0.7));
  setPref('ambientVol', vol);
  try { if (noiseGain) noiseGain.gain.setTargetAtTime(vol * 0.35, ctx().currentTime, 0.05); } catch { }
}
export function ambient(kind) { // 100% pure Web Audio offline soundscapes (0 KB files)
  try {
    if (noise) { noise.stop(); noise = null; noiseGain = null; }
    if (!kind || kind === 'off') return;
    const c = ctx();
    const vol = Math.max(0.05, Math.min(1, Number(prefs.ambientVol) || 0.7));
    if (kind === 'tick') {
      let beat = 0;
      const tickOnce = () => {
        try {
          const o = c.createOscillator(), g = c.createGain();
          o.type = 'triangle';
          o.frequency.value = beat++ % 2 === 0 ? 780 : 620;
          g.gain.setValueAtTime(0.08 * vol, c.currentTime);
          g.gain.exponentialRampToValueAtTime(0.0005, c.currentTime + 0.035);
          o.connect(g).connect(c.destination);
          o.start(); o.stop(c.currentTime + 0.04);
        } catch { }
      };
      tickOnce();
      const id = setInterval(tickOnce, 1000);
      noise = { stop: () => clearInterval(id) };
      return;
    }
    const len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    if (kind === 'white') {
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.35;
    } else if (kind === 'brown' || kind === 'ocean' || kind === 'fireplace') {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.018 * w) / 1.018;
        const crackle = kind === 'fireplace' && Math.random() < 0.0008 ? (Math.random() * 1.4 - 0.7) : 0;
        d[i] = Math.max(-1, Math.min(1, last * 3.8 + crackle));
      }
    } else {
      let last = 0;
      const alpha = kind === 'rain' ? 0.05 : kind === 'cafe' ? 0.025 : 0.03;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + alpha * w) / (1 + alpha); d[i] = last * 3.0; }
    }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    g.gain.value = vol * 0.32;
    noiseGain = g;
    let lfo = null;
    if (kind === 'brown' || kind === 'cafe') { flt.type = 'lowpass'; flt.frequency.value = kind === 'cafe' ? 620 : 340; }
    else if (kind === 'ocean') {
      flt.type = 'lowpass'; flt.frequency.value = 420;
      lfo = c.createOscillator(); const lfoG = c.createGain();
      lfo.frequency.value = 0.12; lfoG.gain.value = 260;
      lfo.connect(lfoG).connect(flt.frequency); lfo.start();
    } else if (kind === 'wind' || kind === 'forest') {
      flt.type = 'bandpass'; flt.frequency.value = kind === 'forest' ? 760 : 480; flt.Q.value = 1.8;
      lfo = c.createOscillator(); const lfoG = c.createGain();
      lfo.frequency.value = 0.14; lfoG.gain.value = 200;
      lfo.connect(lfoG).connect(flt.frequency); lfo.start();
    } else if (kind === 'night') {
      flt.type = 'bandpass'; flt.frequency.value = 2800; flt.Q.value = 4.5;
      g.gain.value = vol * 0.14;
    } else if (kind === 'fireplace') {
      flt.type = 'lowpass'; flt.frequency.value = 900;
    } else if (kind === 'white') {
      flt.type = 'lowpass'; flt.frequency.value = 2400;
    } else { // rain
      flt.type = 'bandpass'; flt.frequency.value = 1100; flt.Q.value = 0.6;
    }
    src.connect(flt).connect(g).connect(c.destination);
    src.start();
    noise = { stop: () => { try { src.stop(); if (lfo) lfo.stop(); src.disconnect(); } catch { } } };
  } catch { }
}

// ---------- Dates ----------
export function ymd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5); }
export function fmtTime(d) { return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
export function ago(iso) {
  if (!iso) return '—';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
