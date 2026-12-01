// ============================================================
// Study Buddy v2.9.0 — 30-Second Vertical Video Ad Generator
// Outputs: marketing/StudyBuddy-Ad-v2.9.0.mp4 (1080x1920, 30fps, H.264 + AAC)
// Uses REAL Study Buddy app screenshots, REAL Grabby SVG, REAL Fredoka font,
// deterministic 30.000fps Canvas animation, and a custom upbeat synth+SFX track!
// ============================================================
const { app, BrowserWindow } = require('electron');
const { spawn, execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

app.on('window-all-closed', e => e.preventDefault());

const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'playstore-assets');
const APP_DIR = path.join(ROOT, 'app');
const OUT_DIR = path.join(ROOT, 'marketing');
const ARTIFACT_PREVIEW_DIR = process.env.SB_VIDEO_PREVIEW_OUT || '';

const FPS = 30;
const DURATION = 30;
const TOTAL_FRAMES = FPS * DURATION; // 900 frames exact

function getFfmpegPath() {
  const out = execFileSync('python', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
  if (!out || !fs.existsSync(out)) throw new Error('ffmpeg binary not found via imageio_ffmpeg');
  return out;
}

// ============================================================
// 1. PURE-JS STEREO 44.1kHz WAV SOUNDTRACK + SYNCED SFX ENGINE
// Upbeat lo-fi study pop (120 BPM, C-major bright progression:
// C -> G -> Am -> F) + scene-synced commercial sound effects!
// ============================================================
function generateSoundtrackWav(wavPath) {
  const SR = 44100;
  const totalSamples = SR * DURATION;
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);

  const add = (i, l, r = l) => {
    if (i >= 0 && i < totalSamples) { L[i] += l; R[i] += r; }
  };

  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

  // Soft warm electric-piano chord / plucky marimba note
  const addTone = (t0, dur, hz, vol, wave = 'epiano', pan = 0) => {
    const start = Math.floor(t0 * SR);
    const len = Math.floor(dur * SR);
    const gl = vol * Math.cos((pan + 1) * Math.PI / 4);
    const gr = vol * Math.sin((pan + 1) * Math.PI / 4);
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      const env = Math.min(1, t / 0.012) * Math.exp(-t * (wave === 'pluck' ? 6.5 : 2.6)) * Math.min(1, (dur - t) / 0.03);
      let s = 0;
      const ph = 2 * Math.PI * hz * t;
      if (wave === 'epiano') {
        s = Math.sin(ph) * 0.72 + Math.sin(ph * 2) * 0.22 * Math.exp(-t * 5) + Math.sin(ph * 3) * 0.06 * Math.exp(-t * 8);
      } else if (wave === 'pluck') {
        s = Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.25 + Math.sin(ph * 3) * 0.1;
      } else if (wave === 'bass') {
        s = Math.sin(ph) * 0.8 + Math.sin(ph * 2) * 0.2;
      } else if (wave === 'bell') {
        s = Math.sin(ph) * 0.65 + Math.sin(ph * 2.756) * 0.25 * Math.exp(-t * 8) + Math.sin(ph * 5.4) * 0.1 * Math.exp(-t * 12);
      }
      add(start + k, s * env * gl, s * env * gr);
    }
  };

  // Punchy lo-fi kick drum
  const addKick = (t0, vol = 0.34) => {
    const start = Math.floor(t0 * SR);
    const len = Math.floor(0.22 * SR);
    let phase = 0;
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      const hz = 46 + 115 * Math.exp(-t * 32);
      phase += (2 * Math.PI * hz) / SR;
      const env = Math.exp(-t * 14);
      const s = Math.sin(phase) * env * vol;
      add(start + k, s, s);
    }
  };

  // Crisp lo-fi clap/snare & soft hi-hat
  let seed = 1337;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 0xffffffff) * 2 - 1; };

  const addSnare = (t0, vol = 0.16) => {
    const start = Math.floor(t0 * SR);
    const len = Math.floor(0.14 * SR);
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      const env = Math.exp(-t * 24);
      const body = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 35) * 0.4;
      const noise = rand() * 0.7;
      add(start + k, (body + noise) * env * vol, (body + rand() * 0.7) * env * vol);
    }
  };

  const addHat = (t0, vol = 0.055) => {
    const start = Math.floor(t0 * SR);
    const len = Math.floor(0.045 * SR);
    let prev = 0;
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      const n = rand();
      const hp = n - prev; prev = n;
      const s = hp * Math.exp(-t * 65) * vol;
      add(start + k, s, s);
    }
  };

  // Whoosh / transition sweep
  const addWhoosh = (t0, dur = 0.28, vol = 0.16) => {
    const start = Math.floor(t0 * SR);
    const len = Math.floor(dur * SR);
    let lp = 0;
    for (let k = 0; k < len; k++) {
      const p = k / len;
      const env = Math.sin(Math.PI * p) * vol;
      const cut = 0.04 + 0.28 * Math.sin(Math.PI * p);
      lp += cut * (rand() - lp);
      add(start + k, lp * env, lp * env);
    }
  };

  // Cozy gentle rain bed during Focus Center (16.8s -> 19.5s)
  {
    const start = Math.floor(16.8 * SR);
    const len = Math.floor(2.7 * SR);
    let lpL = 0, lpR = 0;
    for (let k = 0; k < len; k++) {
      const p = k / len;
      const env = Math.min(1, p / 0.15) * Math.min(1, (1 - p) / 0.15) * 0.11;
      lpL += 0.16 * (rand() - lpL);
      lpR += 0.16 * (rand() - lpR);
      add(start + k, lpL * env, lpR * env);
    }
  }

  // ---- MUSICAL BACKING TRACK ----
  // 0.0s - 2.7s: Sleepy late-night slow chords (C_maj7 -> F_maj7 soft pad)
  [60, 64, 67, 71].forEach((m, idx) => addTone(0.15 + idx * 0.04, 1.4, midiHz(m), 0.08, 'epiano', -0.2 + idx * 0.13));
  [57, 60, 64, 69].forEach((m, idx) => addTone(1.45 + idx * 0.04, 1.3, midiHz(m), 0.08, 'epiano', -0.2 + idx * 0.13));

  // 3.0s - 29.5s: Bright upbeat 120 BPM Study-Pop Groove! (0.5s per beat, 2.0s per bar)
  const prog = [
    { bass: 48, chord: [60, 64, 67, 72], mel: [72, 76, 79, 76] }, // C
    { bass: 43, chord: [59, 62, 67, 71], mel: [74, 79, 76, 74] }, // G
    { bass: 45, chord: [57, 60, 64, 69], mel: [72, 76, 72, 69] }, // Am
    { bass: 41, chord: [57, 60, 65, 69], mel: [72, 74, 76, 79] }, // F
  ];

  const beatStart = 3.0;
  for (let bar = 0; bar < 13; bar++) {
    const bt = beatStart + bar * 2.0;
    if (bt >= 29.2) break;
    const ch = prog[bar % prog.length];
    const isCalmFocus = bt >= 16.5 && bt < 19.2; // softer during rainy Focus Center
    const mGain = isCalmFocus ? 0.55 : 1.0;

    // Warm electric piano chord on beat 1 and off-beat 2.5
    ch.chord.forEach((m, i) => {
      addTone(bt + i * 0.015, 0.95, midiHz(m), 0.068 * mGain, 'epiano', -0.35 + i * 0.22);
      addTone(bt + 1.25 + i * 0.012, 0.65, midiHz(m), 0.052 * mGain, 'epiano', 0.35 - i * 0.22);
    });
    // Bouncy bass
    addTone(bt, 0.45, midiHz(ch.bass), 0.20 * mGain, 'bass', 0);
    addTone(bt + 0.75, 0.35, midiHz(ch.bass), 0.15 * mGain, 'bass', 0);
    addTone(bt + 1.0, 0.45, midiHz(ch.bass + 7), 0.15 * mGain, 'bass', 0);
    addTone(bt + 1.5, 0.40, midiHz(ch.bass), 0.16 * mGain, 'bass', 0);

    // Cheerful marimba/pluck melody
    ch.mel.forEach((m, i) => {
      if (bar >= 1 && !isCalmFocus) {
        addTone(bt + i * 0.5, 0.36, midiHz(m), 0.09, 'pluck', (i % 2 === 0 ? -0.25 : 0.25));
      }
    });

    // Drums (skip heavy snare during rainy focus moment)
    if (!isCalmFocus) {
      addKick(bt, 0.30);
      addKick(bt + 1.0, 0.26);
      addKick(bt + 1.75, 0.18);
      addSnare(bt + 0.5, 0.13);
      addSnare(bt + 1.5, 0.14);
    } else {
      addKick(bt, 0.16);
    }
    for (let h = 0; h < 8; h++) addHat(bt + h * 0.25, (h % 2 === 0 ? 0.05 : 0.028) * mGain);
  }

  // ---- SCENE-SYNCED COMMERCIAL SFX ----
  // 2.75s: Grabby bright arrival sparkle arpeggio!
  [72, 76, 79, 84].forEach((m, i) => addTone(2.75 + i * 0.065, 0.45, midiHz(m), 0.14, 'bell', -0.3 + i * 0.2));
  addWhoosh(3.85, 0.26, 0.15);

  // 4.8s: Camera shutter double-click + sparkle
  addSnare(4.85, 0.22);
  addHat(4.92, 0.14);
  [76, 81, 84].forEach((m, i) => addTone(5.15 + i * 0.07, 0.3, midiHz(m), 0.11, 'bell', 0));

  // 9.0s: Blitz slide whoosh + 10.6s & 11.6s combo chimes!
  addWhoosh(8.9, 0.26, 0.16);
  [72, 76, 79].forEach((m, i) => addTone(10.5 + i * 0.06, 0.28, midiHz(m), 0.12, 'bell', -0.2));
  [76, 79, 84, 88].forEach((m, i) => addTone(11.6 + i * 0.055, 0.36, midiHz(m), 0.14, 'bell', 0.2));

  // 14.0s: Playful Surprise Alarm double-ring!
  addWhoosh(13.9, 0.22, 0.14);
  for (let r = 0; r < 2; r++) {
    const rt = 14.25 + r * 0.55;
    addTone(rt, 0.18, 1318.5, 0.14, 'bell', -0.15);
    addTone(rt + 0.11, 0.22, 1568.0, 0.14, 'bell', 0.15);
  }

  // 16.75s: Smooth calm wipe to Focus Center
  addWhoosh(16.7, 0.32, 0.14);

  // 19.5s: Planner checkmark chimes + 21.8s coin collect jingles!
  addWhoosh(19.4, 0.24, 0.15);
  addTone(20.1, 0.25, midiHz(79), 0.12, 'bell', 0);
  addTone(20.22, 0.3, midiHz(84), 0.13, 'bell', 0);
  addTone(21.8, 0.22, midiHz(83), 0.13, 'bell', -0.15);
  addTone(21.92, 0.35, midiHz(88), 0.15, 'bell', 0.15);
  addTone(23.6, 0.22, midiHz(79), 0.12, 'bell', 0);
  addTone(23.72, 0.35, midiHz(86), 0.13, 'bell', 0);

  // 25.0s: Grand Finale celebration chord + sparkle fanfare!
  addWhoosh(24.9, 0.28, 0.18);
  [72, 76, 79, 84, 88].forEach((m, i) => addTone(25.1 + i * 0.06, 0.9, midiHz(m), 0.13, 'bell', -0.4 + i * 0.2));
  [60, 64, 67, 72, 76].forEach((m, i) => addTone(28.0 + i * 0.03, 1.8, midiHz(m), 0.09, 'epiano', -0.3 + i * 0.15));

  // Master soft limiter + fade-out last 0.8s + write 16-bit stereo PCM WAV
  const dataBytes = totalSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / SR;
    const fade = t > DURATION - 0.85 ? Math.max(0, (DURATION - t) / 0.85) : 1;
    const sl = Math.tanh(L[i] * 1.15) * fade;
    const sr = Math.tanh(R[i] * 1.15) * fade;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sl * 32767))), off);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sr * 32767))), off + 2);
    off += 4;
  }
  fs.writeFileSync(wavPath, buf);
  console.log(`Generated stereo soundtrack WAV: ${wavPath} (${Math.round(buf.length / 1024)} KB)`);
}

// ============================================================
// 2. HTML5 CANVAS 30FPS COMMERCIAL RENDERER (1080x1920)
// ============================================================
function buildRendererHtml() {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #1e3a8a; overflow: hidden; }
    canvas { display: block; width: 540px; height: 960px; }
  </style>
</head>
<body>
<canvas id="c" width="1080" height="1920"></canvas>
<script>
const W = 1080, H = 1920;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });

const ASSETS = {
  icon: '/icon.svg',
  home: '/assets/01-home-dashboard.png',
  scan: '/assets/02-scan-notes-flashcards.png',
  blitz: '/assets/03-blitz-quiz-modes.png',
  focus: '/assets/04-focus-center-sounds.png',
  alarm: '/assets/05-surprise-study-alarm.png',
  planner: '/assets/06-planner-rescue-vault.png',
  universe: '/assets/07-universe-room-wardrobe.png',
  progress: '/assets/08-progress-heatmap-achievements.png',
};

const IMG = {};
window.__ready = (async () => {
  await document.fonts.ready;
  await Promise.all(Object.entries(ASSETS).map(([k, src]) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => { IMG[k] = im; res(); };
    im.onerror = () => rej(new Error('Failed to load ' + src));
    im.src = src;
  })));
  return true;
})();

// Deterministic easing & math helpers
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = t => 1 - Math.pow(1 - clamp(t), 3);
const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1, x = clamp(t) - 1; return 1 + c3 * x * x * x + c1 * x * x; };
const easeInOut = t => { const x = clamp(t); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };

// Pre-generated deterministic confetti & raindrops
const CONFETTI = Array.from({ length: 65 }, (_, i) => ({
  x: ((i * 197.3) % 1000) + 40,
  y0: -((i * 89) % 500) - 40,
  vy: 360 + (i % 7) * 65,
  vx: Math.sin(i * 1.9) * 95,
  rot: (i * 0.7) % 6.28,
  vrot: ((i % 2 ? 1 : -1) * (2.5 + (i % 5))),
  w: 16 + (i % 4) * 5,
  h: 10 + (i % 3) * 4,
  col: ['#fbbf24', '#ffffff', '#60a5fa', '#dbeafe', '#34d399', '#ff8fab'][i % 6],
}));

const RAINDROPS = Array.from({ length: 55 }, (_, i) => ({
  x: (i * 137.5) % W,
  y: (i * 211.3) % H,
  len: 28 + (i % 4) * 14,
  spd: 900 + (i % 5) * 160,
}));

function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawSkyBg(t, dark = false) {
  const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  if (dark) {
    g.addColorStop(0, '#0b1533');
    g.addColorStop(0.55, '#15285a');
    g.addColorStop(1, '#1e3a8a');
  } else {
    g.addColorStop(0, '#1d4ed8');
    g.addColorStop(0.45, '#2563eb');
    g.addColorStop(1, '#60a5fa');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Study Buddy polka-dot sky pattern (gentle drift)
  ctx.fillStyle = dark ? 'rgba(147,197,253,0.09)' : 'rgba(255,255,255,0.14)';
  const step = 46;
  const oy = (t * 22) % step;
  for (let y = -step + oy; y < H + step; y += step) {
    for (let x = 22; x < W; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSunburst(cx, cy, t) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.25);
  const rays = 16;
  for (let i = 0; i < rays; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    const a1 = (i / rays) * Math.PI * 2;
    const a2 = ((i + 0.45) / rays) * Math.PI * 2;
    ctx.arc(0, 0, 1500, a1, a2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fill();
  }
  ctx.restore();
}

function drawSparkle(x, y, size, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCartoonText(text, x, y, size, maxW = 960, color = '#ffffff', stroke = '#1e3a8a') {
  ctx.save();
  ctx.font = '700 ' + size + 'px Fredoka, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  // Drop shadow
  ctx.fillStyle = stroke;
  ctx.fillText(text, x, y + Math.max(5, size * 0.1), maxW);
  // Thick outline
  ctx.lineWidth = Math.max(7, size * 0.16);
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y, maxW);
  // Fill
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, maxW);
  ctx.restore();
}

function drawPill(text, cx, cy, bg = '#ffffff', fg = '#0f2a6b', fontSize = 30, padX = 30, padY = 16) {
  ctx.save();
  ctx.font = '700 ' + fontSize + 'px Fredoka, "Segoe UI", sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = tw + padX * 2;
  const bh = fontSize + padY * 2;
  const x = cx - bw / 2, y = cy - bh / 2;
  // 3D cartoon shadow
  roundRectPath(x, y + 7, bw, bh, bh / 2);
  ctx.fillStyle = '#1e3a8a';
  ctx.fill();
  // Body
  roundRectPath(x, y, bw, bh, bh / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#1e3a8a';
  ctx.stroke();
  // Text
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
}

function drawCaptionBar(line1, line2, alpha = 1) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  const bw = 950, bh = line2 ? 128 : 84;
  const x = (W - bw) / 2, y = H - 255 - bh / 2;
  // Soft shadow
  roundRectPath(x, y + 8, bw, bh, 28);
  ctx.fillStyle = 'rgba(15,42,107,0.45)';
  ctx.fill();
  // Crisp white cartoon card
  roundRectPath(x, y, bw, bh, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.97)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#1e3a8a';
  ctx.stroke();
  ctx.fillStyle = '#0f2a6b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 32px Fredoka, "Segoe UI", sans-serif';
  if (line2) {
    ctx.fillText(line1, W / 2, y + 43, bw - 48);
    ctx.fillStyle = '#2563eb';
    ctx.font = '600 29px Fredoka, "Segoe UI", sans-serif';
    ctx.fillText(line2, W / 2, y + 88, bw - 48);
  } else {
    ctx.fillText(line1, W / 2, y + bh / 2 + 1, bw - 48);
  }
  ctx.restore();
}

function drawConfetti(localT, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  for (const p of CONFETTI) {
    const y = p.y0 + p.vy * localT;
    if (y < -40 || y > H + 40) continue;
    const x = p.x + Math.sin(localT * 3 + p.rot) * 45 + p.vx * localT * 0.25;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.rot + p.vrot * localT);
    ctx.fillStyle = p.col;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  ctx.restore();
}

// Draws one of our crisp 1080x1920 real Play Store screenshots with smooth kinetic Ken Burns zoom/slide
function drawPosterCard(im, localT, {
  enterFrom = 'bottom', zoomStart = 0.94, zoomEnd = 1.03,
  cropTop = 0, shake = 0, extraTilt = 0, yOffset = -45
} = {}) {
  const ent = easeOutBack(localT / 0.48);
  const z = lerp(zoomStart, zoomEnd, easeInOut(localT / 5.0));
  let dx = 0, dy = 0;
  if (enterFrom === 'bottom') dy = (1 - ent) * 420;
  else if (enterFrom === 'right') dx = (1 - ent) * 520;
  else if (enterFrom === 'left') dx = -(1 - ent) * 520;
  if (shake) dx += Math.sin(localT * 46) * shake * Math.max(0, 1 - localT / 1.8);

  const cardW = 940, cardH = 1480;
  ctx.save();
  ctx.translate(W / 2 + dx, H / 2 + yOffset + dy);
  ctx.rotate(extraTilt * Math.sin(localT * 1.4));
  ctx.scale(z, z);

  // Outer navy cartoon shadow
  roundRectPath(-cardW / 2, -cardH / 2 + 16, cardW, cardH, 48);
  ctx.fillStyle = 'rgba(15,42,107,0.45)';
  ctx.fill();

  // Clip rounded showcase card
  roundRectPath(-cardW / 2, -cardH / 2, cardW, cardH, 48);
  ctx.save();
  ctx.clip();
  const sH = im.height - cropTop;
  const drawH = cardW * (sH / im.width);
  ctx.drawImage(im, 0, cropTop, im.width, sH, -cardW / 2, -cardH / 2, cardW, Math.max(cardH, drawH));
  ctx.restore();

  // Crisp cartoon border
  roundRectPath(-cardW / 2, -cardH / 2, cardW, cardH, 48);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  roundRectPath(-cardW / 2 - 4, -cardH / 2 - 4, cardW + 8, cardH + 8, 52);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1e3a8a';
  ctx.stroke();

  ctx.restore();
}

// ============================================================
// MAIN TIMELINE (t in 0..30 seconds)
// ============================================================
window.renderFrame = function (frameIdx) {
  const t = frameIdx / 30;

  // ---------- SCENE 1: 0.0s -> 4.0s (RELATABLE HOOK + GRABBY REVEAL) ----------
  if (t < 4.0) {
    if (t < 2.65) {
      drawSkyBg(t, true);
      // Floating sleepy Zzzs
      ctx.save();
      ctx.fillStyle = 'rgba(191,219,254,0.35)';
      ctx.font = '700 54px Fredoka, sans-serif';
      for (let i = 0; i < 4; i++) {
        const zt = (t * 0.7 + i * 0.35) % 1.4;
        ctx.globalAlpha = Math.sin((zt / 1.4) * Math.PI) * 0.6;
        ctx.fillText('Z', 240 + i * 190 + Math.sin(t * 2 + i) * 20, 560 - zt * 260);
      }
      ctx.restore();

      const pop1 = easeOutBack(t / 0.45);
      ctx.save();
      ctx.translate(W / 2, 760);
      ctx.scale(pop1, pop1);
      drawPill('😩 LATE-NIGHT STUDENT STRUGGLE', 0, -200, '#fbbf24', '#0f2a6b', 28, 30, 14);
      drawCartoonText('CRAMMING', 0, -55, 114, 960, '#ffffff', '#0f2a6b');
      drawCartoonText('NA SAD? 📚', 0, 75, 114, 960, '#60a5fa', '#0f2a6b');
      ctx.restore();

      const subA = easeOutCubic((t - 0.55) / 0.45);
      drawCaptionBar('Tired of reviewing for hours', 'unya murag walay masulod sa utok?', subA);

      // Building blue glow right before the beat drops at 2.65s
      if (t > 2.2) {
        const flash = easeInOut((t - 2.2) / 0.45);
        ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.92) + ')';
        ctx.fillRect(0, 0, W, H);
      }
    } else {
      // 2.65s -> 4.0s: BRIGHT GRABBY ARRIVAL!
      const lt = t - 2.65;
      drawSkyBg(t, false);
      drawSunburst(W / 2, 760, lt * 1.5);
      drawConfetti(lt * 1.4, 1);

      const bounce = easeOutBack(lt / 0.42);
      const hop = Math.abs(Math.sin(lt * 7.5)) * 22;
      ctx.save();
      ctx.translate(W / 2, 740 - hop);
      ctx.scale(bounce, bounce);
      // App icon glow + Grabby
      roundRectPath(-190, -190 + 14, 380, 380, 90);
      ctx.fillStyle = '#1e3a8a'; ctx.fill();
      roundRectPath(-190, -190, 380, 380, 90);
      ctx.save(); ctx.clip();
      ctx.drawImage(IMG.icon, -190, -190, 380, 380);
      ctx.restore();
      roundRectPath(-190, -190, 380, 380, 90);
      ctx.lineWidth = 10; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
      ctx.restore();

      drawSparkle(220, 560, 44 + Math.sin(lt * 12) * 8, '#fbbf24', lt * 2);
      drawSparkle(870, 610, 36 + Math.cos(lt * 10) * 6, '#ffffff', -lt * 2);
      drawSparkle(820, 920, 42, '#fbbf24', lt * 1.5);

      const tp = easeOutBack((lt - 0.12) / 0.4);
      ctx.save();
      ctx.translate(W / 2, 1140);
      ctx.scale(tp, tp);
      drawCartoonText('MEET GRABBY!', 0, 0, 102, 960, '#ffffff', '#1e3a8a');
      drawPill('💙 YOUR ALL-IN-ONE STUDY BUDDY', 0, 115, '#fbbf24', '#0f2a6b', 31, 32, 16);
      ctx.restore();

      drawCaptionBar('Study smarter, faster, ug mas lingaw', '100% Free & Offline-Ready!', easeOutCubic(lt / 0.35));

      // Fade out white entry flash
      if (lt < 0.25) {
        ctx.fillStyle = 'rgba(255,255,255,' + (1 - lt / 0.25) + ')';
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  // ---------- SCENE 2: 4.0s -> 9.0s (SCAN NOTES -> FLASHCARDS) ----------
  else if (t < 9.0) {
    const lt = t - 4.0;
    drawSkyBg(t, false);
    drawPosterCard(IMG.scan, lt, { enterFrom: 'bottom', zoomStart: 0.96, zoomEnd: 1.03, yOffset: -85 });

    // Animated scanning beam sweeping over the phone card (0.7s -> 2.8s)
    if (lt > 0.6 && lt < 2.9) {
      const sp = (lt - 0.6) / 2.3;
      const sy = 520 + Math.sin(sp * Math.PI * 2) * 320 + 280;
      const sg = ctx.createLinearGradient(0, sy - 60, 0, sy + 60);
      sg.addColorStop(0, 'rgba(96,165,250,0)');
      sg.addColorStop(0.5, 'rgba(251,191,36,0.55)');
      sg.addColorStop(1, 'rgba(96,165,250,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(90, sy - 60, W - 180, 120);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(95, sy - 3, W - 190, 6);
    }

    drawSparkle(90, 260, 34, '#fbbf24', lt * 2);
    drawSparkle(990, 420, 28, '#ffffff', -lt * 2);
    drawCaptionBar('Picturi lang imong notes o upload PDF & PPT', 'Instant flashcards gamit AI + Offline Brain! 📸', easeOutCubic(lt / 0.4));
  }

  // ---------- SCENE 3: 9.0s -> 14.0s (60s BLITZ & 7 MODES) ----------
  else if (t < 14.0) {
    const lt = t - 9.0;
    drawSkyBg(t, false);
    drawPosterCard(IMG.blitz, lt, { enterFrom: 'right', zoomStart: 0.96, zoomEnd: 1.04, yOffset: -85 });

    // Bouncy animated COMBO x5! sticker popping at 1.4s
    if (lt > 1.2) {
      const cp = easeOutBack((lt - 1.2) / 0.35);
      ctx.save();
      ctx.translate(825, 560);
      ctx.rotate(0.14 + Math.sin(lt * 7) * 0.04);
      ctx.scale(cp, cp);
      drawPill('🔥 COMBO x5!', 0, 0, '#fbbf24', '#0f2a6b', 34, 28, 15);
      ctx.restore();
    }
    if (lt > 2.4) drawConfetti((lt - 2.4) * 1.4, 0.95);

    drawCaptionBar('Reviewing feels like a game na! ⚡', '60s Blitz, Quizzes, Write, Match & Beat My Score!', easeOutCubic(lt / 0.4));
  }

  // ---------- SCENE 4: 14.0s -> 19.5s (SURPRISE ALARM + FOCUS CENTER) ----------
  else if (t < 16.8) {
    const lt = t - 14.0;
    drawSkyBg(t, true);
    // Radiating alarm rings behind the phone!
    for (let r = 0; r < 3; r++) {
      const rp = (lt * 1.2 + r * 0.33) % 1;
      ctx.save();
      ctx.strokeStyle = 'rgba(251,191,36,' + ((1 - rp) * 0.6) + ')';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(W / 2, 760, 220 + rp * 540, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawPosterCard(IMG.alarm, lt, { enterFrom: 'left', zoomStart: 0.98, zoomEnd: 1.04, shake: 18, yOffset: -85 });
    drawCaptionBar('Dukaon ka mag-review? ⏰', 'Dili mohunong ang alarm hangtod makatubag kag sakto!', easeOutCubic(lt / 0.35));
  } else if (t < 19.5) {
    const lt = t - 16.8;
    drawSkyBg(t, false);
    drawPosterCard(IMG.focus, lt, { enterFrom: 'right', zoomStart: 0.96, zoomEnd: 1.03, yOffset: -85 });
    // Cozy animated rain overlay on sides
    ctx.save();
    ctx.strokeStyle = 'rgba(219,234,254,0.45)';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    for (const d of RAINDROPS) {
      const ry = (d.y + lt * d.spd) % H;
      const rx = (d.x - lt * 120 + W * 4) % W;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + d.len);
      ctx.stroke();
    }
    ctx.restore();
    drawCaptionBar('Stay locked in with 11 Offline Sounds 🎧', 'Custom Pomodoro, Rain, Café, Ocean & Ghost Mode!', easeOutCubic(lt / 0.35));
  }

  // ---------- SCENE 5: 19.5s -> 25.0s (PLANNER + UNIVERSE & ROOM + HEATMAP) ----------
  else if (t < 21.4) {
    const lt = t - 19.5;
    drawSkyBg(t, false);
    drawPosterCard(IMG.planner, lt, { enterFrom: 'bottom', zoomStart: 0.96, zoomEnd: 1.03, yOffset: -85 });
    drawCaptionBar('Track deadlines sa Smart Study Planner 📋', 'With checklists, Study Rescue & Brain Vault!', easeOutCubic(lt / 0.35));
  } else if (t < 23.3) {
    const lt = t - 21.4;
    drawSkyBg(t, false);
    drawPosterCard(IMG.universe, lt, { enterFrom: 'right', zoomStart: 0.96, zoomEnd: 1.03, yOffset: -85 });
    // Floating coin reward popup
    if (lt > 0.35) {
      const cp = easeOutBack((lt - 0.35) / 0.35);
      ctx.save();
      ctx.translate(820, 520 - lt * 22);
      ctx.scale(cp, cp);
      drawPill('🪙 +30 COINS!', 0, 0, '#fbbf24', '#0f2a6b', 32, 26, 14);
      ctx.restore();
    }
    drawCaptionBar('Evolve Grabby & build your Study World 🪐', 'Conquer subject planets & decorate Grabby’s Room!', easeOutCubic(lt / 0.3));
  } else if (t < 25.0) {
    const lt = t - 23.3;
    drawSkyBg(t, false);
    drawPosterCard(IMG.progress, lt, { enterFrom: 'left', zoomStart: 0.96, zoomEnd: 1.03, yOffset: -85 });
    drawCaptionBar('Light up your 12-Week Study Heatmap 📈', 'Beat Weekly Challenges & unlock 16 Achievements!', easeOutCubic(lt / 0.3));
  }

  // ---------- SCENE 6: 25.0s -> 30.0s (HIGH-CONVERTING FINALE CTA) ----------
  else {
    const lt = t - 25.0;
    drawSkyBg(t, false);
    drawSunburst(W / 2, 680, lt * 1.1);
    drawConfetti(lt * 1.1, 1);

    // Mini Home preview peeking softly behind the card edges
    const iconPop = easeOutBack(lt / 0.45);
    const hop = Math.abs(Math.sin(lt * 6.0)) * 16;

    // Big Grabby App Icon
    ctx.save();
    ctx.translate(W / 2, 470 - hop);
    ctx.scale(iconPop, iconPop);
    roundRectPath(-155, -155 + 14, 310, 310, 74);
    ctx.fillStyle = '#1e3a8a'; ctx.fill();
    roundRectPath(-155, -155, 310, 310, 74);
    ctx.save(); ctx.clip();
    ctx.drawImage(IMG.icon, -155, -155, 310, 310);
    ctx.restore();
    roundRectPath(-155, -155, 310, 310, 74);
    ctx.lineWidth = 9; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
    ctx.restore();

    drawSparkle(240, 340, 42 + Math.sin(lt * 10) * 7, '#fbbf24', lt * 1.8);
    drawSparkle(850, 390, 36 + Math.cos(lt * 9) * 6, '#ffffff', -lt * 1.8);
    drawSparkle(810, 620, 30, '#fbbf24', lt * 2);

    // Title & Free Offline Badge
    const titlePop = easeOutBack((lt - 0.15) / 0.4);
    ctx.save();
    ctx.translate(W / 2, 765);
    ctx.scale(titlePop, titlePop);
    drawCartoonText('Study Buddy', 0, 0, 122, 960, '#ffffff', '#1e3a8a');
    drawPill('✨ 100% FREE & OFFLINE-READY ✨', 0, 118, '#fbbf24', '#0f2a6b', 31, 34, 16);
    ctx.restore();

    // Platform strip
    const platPop = easeOutBack((lt - 0.35) / 0.4);
    ctx.save();
    ctx.translate(W / 2, 1025);
    ctx.scale(platPop, platPop);
    drawPill('📱 Android APK  ·  💻 Windows  ·  🌐 Web', 0, 0, '#ffffff', '#0f2a6b', 31, 34, 18);
    ctx.restore();

    // Pulsing Download CTA Box (safely above bottom 25% TikTok/Reels HUD)
    const ctaPop = easeOutBack((lt - 0.5) / 0.45);
    const pulse = 1 + Math.sin(lt * 6.5) * 0.025;
    ctx.save();
    ctx.translate(W / 2, 1275);
    ctx.scale(ctaPop * pulse, ctaPop * pulse);
    const bw = 880, bh = 230;
    roundRectPath(-bw / 2, -bh / 2 + 12, bw, bh, 38);
    ctx.fillStyle = '#0f2a6b'; ctx.fill();
    roundRectPath(-bw / 2, -bh / 2, bw, bh, 38);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();

    // Blue button inside CTA card
    roundRectPath(-370, -82 + 7, 740, 88, 26);
    ctx.fillStyle = '#1e3a8a'; ctx.fill();
    roundRectPath(-370, -82, 740, 88, 26);
    ctx.fillStyle = '#2563eb'; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px Fredoka, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⬇️  DOWNLOAD FREE NOW', 0, -37);

    // Direct Download URL
    ctx.fillStyle = '#0f2a6b';
    ctx.font = '700 34px Fredoka, sans-serif';
    ctx.fillText('grabbyapp.github.io/studybuddy-app', 0, 56);
    ctx.restore();

    // Creator shoutout (above TikTok safe line)
    ctx.save();
    ctx.globalAlpha = easeOutCubic((lt - 0.8) / 0.5);
    ctx.fillStyle = '#eff6ff';
    ctx.font = '600 26px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Made with 💙 by Ronie Fuentenegra · BSIT Student', W / 2, 1485);
    ctx.restore();
  }

  // Return high-quality JPEG data URL for fast piping into ffmpeg
  return cv.toDataURL('image/jpeg', 0.93).slice('data:image/jpeg;base64,'.length);
};
</script>
</body>
</html>`;
}

function writeSrtFile(srtPath) {
  const srt = `1
00:00:00,000 --> 00:00:02,650
Tired of reviewing for hours unya murag walay masulod sa utok? 😩📚

2
00:00:02,650 --> 00:00:04,000
Meet Grabby, imong bag-ong Study Buddy! 💙🎓

3
00:00:04,000 --> 00:00:09,000
Picturi lang imong notes or upload PDF & PPT — instant flashcards with AI + Offline Brain! 📸

4
00:00:09,000 --> 00:00:14,000
Reviewing feels like a game! 60s Blitz, Quizzes, Write, Match, Mock Exam & Beat My Score! ⚡

5
00:00:14,000 --> 00:00:16,800
Dukaon ka? Mo-ring si Grabby og Surprise Study Alarm ug dili mohunong hangtod makatubag ka! ⏰

6
00:00:16,800 --> 00:00:19,500
Plus Focus Center Pomodoro Timer with 11 Offline Soundscapes & Ghost Mode! 🎧

7
00:00:19,500 --> 00:00:25,000
Smart Planner, Study Universe, Cozy Room ni Grabby, 16 Achievements & 12-Week Heatmap! 🪐

8
00:00:25,000 --> 00:00:30,000
100% Free & Offline-Ready! Download now at grabbyapp.github.io/studybuddy-app 💙
`;
  fs.writeFileSync(srtPath, srt, 'utf8');
}

function startStaticServer() {
  const html = buildRendererHtml();
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = (req.url || '/').split('?')[0];
      if (u === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(html);
      }
      if (u === '/icon.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        return fs.createReadStream(path.join(APP_DIR, 'icon.svg')).pipe(res);
      }
      if (u.startsWith('/assets/')) {
        const f = path.join(ASSETS_DIR, path.basename(u));
        if (fs.existsSync(f)) {
          res.writeHead(200, { 'Content-Type': 'image/png' });
          return fs.createReadStream(f).pipe(res);
        }
      }
      res.writeHead(404); res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (ARTIFACT_PREVIEW_DIR) fs.mkdirSync(ARTIFACT_PREVIEW_DIR, { recursive: true });

  const ffmpegBin = getFfmpegPath();
  const wavPath = path.join(OUT_DIR, '_tmp_audio.wav');
  const mp4Path = path.join(OUT_DIR, 'StudyBuddy-Ad-v2.9.0.mp4');
  const srtPath = path.join(OUT_DIR, 'StudyBuddy-Ad-v2.9.0.srt');

  generateSoundtrackWav(wavPath);
  writeSrtFile(srtPath);

  const { server, port } = await startStaticServer();
  const win = new BrowserWindow({
    width: 560, height: 980, show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });

  try {
    await win.loadURL(`http://127.0.0.1:${port}/`);
    await win.webContents.executeJavaScript('window.__ready');
    console.log('Assets & Fredoka font loaded! Starting 900-frame 1080x1920 30fps render...');

    const ff = spawn(ffmpegBin, [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-r', String(FPS),
      '-i', 'pipe:0',
      '-i', wavPath,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '19',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      mp4Path,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', d => { ffErr += d.toString(); });

    const previewFrames = new Set([45, 96, 180, 345, 455, 540, 665, 825]);
    const t0 = Date.now();

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const b64 = await win.webContents.executeJavaScript(`window.renderFrame(${f})`);
      const jpgBuf = Buffer.from(b64, 'base64');
      if (ARTIFACT_PREVIEW_DIR && previewFrames.has(f)) {
        fs.writeFileSync(path.join(ARTIFACT_PREVIEW_DIR, `frame_${String(f).padStart(3, '0')}.jpg`), jpgBuf);
      }
      if (!ff.stdin.write(jpgBuf)) {
        await new Promise(r => ff.stdin.once('drain', r));
      }
      if ((f + 1) % 150 === 0) {
        const sec = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`Rendered ${f + 1}/${TOTAL_FRAMES} frames (${sec}s elapsed)`);
      }
    }
    ff.stdin.end();

    const code = await new Promise(r => ff.on('close', r));
    if (code !== 0) {
      console.error('ffmpeg failed:\n', ffErr.slice(-1200));
      process.exitCode = 1;
    } else {
      const stat = fs.statSync(mp4Path);
      console.log(`VIDEO COMPLETE: ${mp4Path} (${(stat.size / 1048576).toFixed(2)} MB, 1080x1920, 30fps, 30.0s)`);
    }
  } catch (err) {
    console.error('RENDER ERROR:', err);
    process.exitCode = 1;
  } finally {
    try { fs.unlinkSync(wavPath); } catch { }
    win.destroy();
    server.close();
    app.quit();
  }
});
