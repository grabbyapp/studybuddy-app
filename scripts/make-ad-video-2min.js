// ============================================================
// Study Buddy v2.9.0 — 2-Minute (120s) Full English Ultra-Animated Commercial
// Outputs: marketing/StudyBuddy-Ad-2min-English-v2.9.0.mp4 (1080x1920, 30fps)
//          marketing/StudyBuddy-Ad-2min-English-v2.9.0.srt
// 100% English · 10 Animated Chapters · Continuous Motion · Synced 2-Min Soundtrack & SFX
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
const DURATION = 120; // 2 minutes exact
const TOTAL_FRAMES = FPS * DURATION; // 3,600 frames

function getFfmpegPath() {
  const out = execFileSync('python', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
  if (!out || !fs.existsSync(out)) throw new Error('ffmpeg binary not found via imageio_ffmpeg');
  return out;
}

// ============================================================
// 1. 2-MINUTE MULTI-SECTION STEREO SOUNDTRACK + SYNCED SFX (44.1kHz WAV)
// Sections mirror the 10 visual chapters dynamically!
// ============================================================
function generateSoundtrackWav(wavPath) {
  const SR = 44100;
  const totalSamples = SR * DURATION;
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);

  const add = (i, l, r = l) => { if (i >= 0 && i < totalSamples) { L[i] += l; R[i] += r; } };
  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

  let seed = 424242;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 0xffffffff) * 2 - 1; };

  const addTone = (t0, dur, hz, vol, wave = 'epiano', pan = 0) => {
    const start = Math.floor(t0 * SR);
    const len = Math.floor(dur * SR);
    const gl = vol * Math.cos((pan + 1) * Math.PI / 4);
    const gr = vol * Math.sin((pan + 1) * Math.PI / 4);
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      const att = wave === 'pad' ? 0.14 : 0.01;
      const dec = wave === 'pluck' ? 6.2 : wave === 'bell' ? 4.2 : wave === 'pad' ? 0.9 : 2.3;
      const env = Math.min(1, t / att) * Math.exp(-t * dec) * Math.min(1, (dur - t) / 0.04);
      const ph = 2 * Math.PI * hz * t;
      let s = 0;
      if (wave === 'epiano') s = Math.sin(ph) * 0.72 + Math.sin(ph * 2) * 0.22 * Math.exp(-t * 4.5) + Math.sin(ph * 3) * 0.06 * Math.exp(-t * 8);
      else if (wave === 'pluck') s = Math.sin(ph) * 0.62 + Math.sin(ph * 2) * 0.26 + Math.sin(ph * 3) * 0.12;
      else if (wave === 'bass') s = Math.sin(ph) * 0.82 + Math.sin(ph * 2) * 0.18;
      else if (wave === 'bell') s = Math.sin(ph) * 0.66 + Math.sin(ph * 2.756) * 0.24 * Math.exp(-t * 7) + Math.sin(ph * 5.4) * 0.1 * Math.exp(-t * 11);
      else if (wave === 'pad') s = Math.sin(ph) * 0.75 + Math.sin(ph * 1.003) * 0.25;
      add(start + k, s * env * gl, s * env * gr);
    }
  };

  const addKick = (t0, vol = 0.30) => {
    const start = Math.floor(t0 * SR), len = Math.floor(0.22 * SR);
    let ph = 0;
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      ph += (2 * Math.PI * (46 + 112 * Math.exp(-t * 32))) / SR;
      const s = Math.sin(ph) * Math.exp(-t * 13.5) * vol;
      add(start + k, s, s);
    }
  };

  const addSnare = (t0, vol = 0.14) => {
    const start = Math.floor(t0 * SR), len = Math.floor(0.14 * SR);
    for (let k = 0; k < len; k++) {
      const t = k / SR, env = Math.exp(-t * 24);
      const body = Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 34) * 0.38;
      add(start + k, (body + rand() * 0.68) * env * vol, (body + rand() * 0.68) * env * vol);
    }
  };

  const addHat = (t0, vol = 0.048) => {
    const start = Math.floor(t0 * SR), len = Math.floor(0.042 * SR);
    let prev = 0;
    for (let k = 0; k < len; k++) {
      const t = k / SR, n = rand(), hp = n - prev; prev = n;
      const s = hp * Math.exp(-t * 68) * vol;
      add(start + k, s, s);
    }
  };

  const addWhoosh = (t0, dur = 0.28, vol = 0.15) => {
    const start = Math.floor(t0 * SR), len = Math.floor(dur * SR);
    let lp = 0;
    for (let k = 0; k < len; k++) {
      const p = k / len, env = Math.sin(Math.PI * p) * vol;
      lp += (0.04 + 0.28 * Math.sin(Math.PI * p)) * (rand() - lp);
      add(start + k, lp * env, lp * env);
    }
  };

  const addChime = (t0, notes = [72, 76, 79, 84], step = 0.055, vol = 0.12) => {
    notes.forEach((m, i) => addTone(t0 + i * step, 0.36, midiHz(m), vol, 'bell', -0.25 + (i / Math.max(1, notes.length - 1)) * 0.5));
  };

  // ---- 0s - 5.2s: Late-night slow dreamy intro pad ----
  [60, 64, 67, 71].forEach((m, i) => addTone(0.2 + i * 0.05, 2.5, midiHz(m), 0.075, 'pad', -0.3 + i * 0.2));
  [57, 60, 64, 69].forEach((m, i) => addTone(2.6 + i * 0.05, 2.5, midiHz(m), 0.075, 'pad', -0.3 + i * 0.2));

  // ---- 5.5s - 119s: Dynamic 120 BPM Multi-Section Study-Pop Soundtrack ----
  // Two rotating chord progressions so the 2-minute track stays fresh and musical!
  const progA = [
    { bass: 48, chord: [60, 64, 67, 72], mel: [72, 76, 79, 76, 74, 72, 76, 79] }, // C
    { bass: 43, chord: [59, 62, 67, 71], mel: [74, 79, 76, 74, 71, 74, 76, 74] }, // G
    { bass: 45, chord: [57, 60, 64, 69], mel: [72, 76, 72, 69, 72, 74, 76, 72] }, // Am
    { bass: 41, chord: [57, 60, 65, 69], mel: [72, 74, 76, 79, 77, 76, 74, 72] }, // F
  ];
  const progB = [
    { bass: 41, chord: [57, 60, 65, 69], mel: [77, 76, 72, 76, 77, 79, 81, 79] }, // F
    { bass: 43, chord: [59, 62, 67, 71], mel: [79, 76, 74, 71, 74, 76, 79, 76] }, // G
    { bass: 40, chord: [55, 59, 64, 67], mel: [76, 74, 72, 71, 72, 74, 76, 79] }, // Em
    { bass: 45, chord: [57, 60, 64, 69], mel: [81, 79, 76, 74, 72, 74, 76, 72] }, // Am
  ];

  const startBeat = 5.5;
  for (let bar = 0; bar < 57; bar++) {
    const bt = startBeat + bar * 2.0;
    if (bt >= 118.5) break;
    const isFocusRain = bt >= 61.0 && bt < 74.0;
    const isHighEnergy = (bt >= 35.0 && bt < 48.0) || bt >= 109.0;
    const isAlarmScene = bt >= 48.0 && bt < 61.0;
    const set = (Math.floor(bar / 8) % 2 === 0) ? progA : progB;
    const ch = set[bar % 4];
    const gain = isFocusRain ? 0.56 : isHighEnergy ? 1.12 : 0.94;

    // Electric piano chords
    ch.chord.forEach((m, i) => {
      addTone(bt + i * 0.014, 0.95, midiHz(m), 0.062 * gain, isFocusRain ? 'pad' : 'epiano', -0.35 + i * 0.22);
      if (!isFocusRain) addTone(bt + 1.25 + i * 0.012, 0.65, midiHz(m), 0.048 * gain, 'epiano', 0.35 - i * 0.22);
    });

    // Bass groove
    addTone(bt, 0.45, midiHz(ch.bass), 0.18 * gain, 'bass', 0);
    if (!isFocusRain) {
      addTone(bt + 0.75, 0.35, midiHz(ch.bass), 0.13 * gain, 'bass', 0);
      addTone(bt + 1.0, 0.45, midiHz(ch.bass + 7), 0.14 * gain, 'bass', 0);
      addTone(bt + 1.5, 0.38, midiHz(ch.bass), 0.14 * gain, 'bass', 0);
    } else {
      addTone(bt + 1.0, 0.75, midiHz(ch.bass), 0.12 * gain, 'bass', 0);
    }

    // Playful marimba/pluck melody (varies every 4 bars so it never feels repetitive)
    if (!isFocusRain && !isAlarmScene) {
      const stepCount = isHighEnergy ? 8 : 4;
      const dt = 2.0 / stepCount;
      for (let s = 0; s < stepCount; s++) {
        if (!isHighEnergy && bar % 4 === 0 && s === 2) continue;
        addTone(bt + s * dt, 0.32, midiHz(ch.mel[s % ch.mel.length]), (isHighEnergy ? 0.088 : 0.072), 'pluck', s % 2 === 0 ? -0.28 : 0.28);
      }
    } else if (isFocusRain) {
      // Gentle sparse lo-fi chime notes during cozy rain focus
      addTone(bt + 0.5, 0.9, midiHz(ch.mel[0]), 0.045, 'epiano', -0.25);
      addTone(bt + 1.5, 0.9, midiHz(ch.mel[2]), 0.04, 'epiano', 0.25);
    }

    // Drums
    if (isFocusRain) {
      addKick(bt, 0.15);
      addHat(bt + 0.5, 0.025);
      addHat(bt + 1.5, 0.025);
    } else {
      addKick(bt, isHighEnergy ? 0.32 : 0.27);
      addKick(bt + 1.0, isHighEnergy ? 0.28 : 0.23);
      if (isHighEnergy) addKick(bt + 1.75, 0.22);
      addSnare(bt + 0.5, isHighEnergy ? 0.15 : 0.12);
      addSnare(bt + 1.5, isHighEnergy ? 0.16 : 0.13);
      for (let h = 0; h < 8; h++) addHat(bt + h * 0.25, (h % 2 === 0 ? 0.048 : 0.025) * gain);
    }
  }

  // ---- COZY RAIN BED DURING FOCUS CENTER (61s -> 74s) ----
  {
    const start = Math.floor(61.0 * SR), len = Math.floor(13.0 * SR);
    let lpL = 0, lpR = 0;
    for (let k = 0; k < len; k++) {
      const p = k / len;
      const env = Math.min(1, p / 0.08) * Math.min(1, (1 - p) / 0.08) * 0.115;
      lpL += 0.16 * (rand() - lpL);
      lpR += 0.16 * (rand() - lpR);
      add(start + k, lpL * env, lpR * env);
    }
  }

  // ---- SYNCED CHAPTER TRANSITIONS & INTERACTIVE SFX ----
  addChime(5.3, [72, 76, 79, 84], 0.06, 0.15); // Grabby arrives!
  [10, 22, 35, 48, 61, 74, 87, 100, 111].forEach(ts => addWhoosh(ts - 0.12, 0.26, 0.15));

  // Scene 2 (Home): XP & Coin pops
  addChime(13.5, [76, 81], 0.07, 0.11);
  addChime(17.5, [79, 84], 0.07, 0.11);

  // Scene 3 (Scanner): Camera shutter + card pops
  addSnare(24.8, 0.22); addHat(24.88, 0.14);
  addChime(25.2, [74, 79, 84], 0.06, 0.11);
  addChime(29.5, [76, 81, 86], 0.06, 0.10);

  // Scene 4 (Blitz): Rapid combo taps + chimes!
  addChime(37.5, [72, 76], 0.05, 0.12);
  addChime(40.0, [74, 79], 0.05, 0.12);
  addChime(42.5, [76, 81, 84], 0.05, 0.13);
  addChime(45.0, [79, 84, 88], 0.05, 0.14);

  // Scene 5 (Surprise Study Alarm): Playful alarm rings + solved chime!
  for (let r = 0; r < 3; r++) {
    const rt = 48.7 + r * 1.65;
    addTone(rt, 0.16, 1318.5, 0.12, 'bell', -0.2);
    addTone(rt + 0.12, 0.18, 1568.0, 0.12, 'bell', 0.2);
    addTone(rt + 0.26, 0.16, 1318.5, 0.11, 'bell', -0.2);
    addTone(rt + 0.38, 0.20, 1568.0, 0.11, 'bell', 0.2);
  }
  addChime(56.2, [72, 76, 79, 84], 0.055, 0.14); // Alarm solved!

  // Scene 7 (Planner): Task checkmark pops
  addChime(77.0, [76, 81], 0.06, 0.11);
  addChime(80.2, [79, 84], 0.06, 0.12);
  addChime(83.5, [79, 83, 88], 0.06, 0.13);

  // Scene 8 (Universe & Room): Coin jingles
  addChime(90.0, [83, 88], 0.055, 0.13);
  addChime(93.8, [84, 88, 91], 0.055, 0.13);
  addChime(97.2, [83, 88], 0.055, 0.12);

  // Scene 9 (Heatmap & Achievements): Achievement unlock fanfare
  addChime(103.5, [74, 79, 84], 0.06, 0.12);
  addChime(107.0, [76, 79, 84, 88], 0.06, 0.14);

  // Scene 10 (Grand Finale): Celebration arpeggio + warm ending chord
  addChime(111.2, [72, 76, 79, 84, 88, 91], 0.055, 0.14);
  [60, 64, 67, 72, 76].forEach((m, i) => addTone(117.2 + i * 0.03, 2.6, midiHz(m), 0.085, 'epiano', -0.3 + i * 0.15));

  // Master soft limiter + fade-out + 16-bit PCM stereo WAV
  const dataBytes = totalSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / SR;
    const fade = t > DURATION - 1.2 ? Math.max(0, (DURATION - t) / 1.2) : 1;
    const sl = Math.tanh(L[i] * 1.15) * fade;
    const sr = Math.tanh(R[i] * 1.15) * fade;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sl * 32767))), off);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sr * 32767))), off + 2);
    off += 4;
  }
  fs.writeFileSync(wavPath, buf);
  console.log(`Generated 2-minute stereo soundtrack WAV (${Math.round(buf.length / 1024)} KB)`);
}

// ============================================================
// 2. 2-MINUTE 100% ENGLISH ULTRA-ANIMATED CANVAS ENGINE (1080x1920)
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

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = t => 1 - Math.pow(1 - clamp(t), 3);
const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1, x = clamp(t) - 1; return 1 + c3 * x * x * x + c1 * x * x; };
const easeInOut = t => { const x = clamp(t); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };

const CONFETTI = Array.from({ length: 85 }, (_, i) => ({
  x: ((i * 197.3) % 1020) + 30,
  y0: -((i * 113) % 900) - 40,
  vy: 330 + (i % 7) * 60,
  vx: Math.sin(i * 1.9) * 110,
  rot: (i * 0.7) % 6.28,
  vrot: ((i % 2 ? 1 : -1) * (2.5 + (i % 5))),
  w: 16 + (i % 4) * 5,
  h: 10 + (i % 3) * 4,
  col: ['#fbbf24', '#ffffff', '#60a5fa', '#dbeafe', '#34d399', '#ff8fab'][i % 6],
}));

const RAINDROPS = Array.from({ length: 70 }, (_, i) => ({
  x: (i * 137.5) % W,
  y: (i * 211.3) % H,
  len: 30 + (i % 4) * 14,
  spd: 860 + (i % 5) * 165,
}));

const STARS = Array.from({ length: 24 }, (_, i) => ({
  x: ((i * 239) % 1000) + 40,
  y: ((i * 317) % 1480) + 80,
  s: 12 + (i % 4) * 7,
  ph: i * 0.85,
  col: i % 2 === 0 ? '#fbbf24' : '#ffffff',
}));

const CLOUDS = Array.from({ length: 6 }, (_, i) => ({
  x0: i * 240,
  y: 120 + (i % 4) * 380,
  w: 190 + (i % 3) * 70,
  h: 60 + (i % 2) * 18,
  spd: 26 + (i % 3) * 14,
}));

function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function drawSkyBg(t, mode = 'blue') {
  const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  if (mode === 'dark') {
    g.addColorStop(0, '#09122b'); g.addColorStop(0.55, '#132554'); g.addColorStop(1, '#1e3a8a');
  } else if (mode === 'space') {
    g.addColorStop(0, '#0f2159'); g.addColorStop(0.5, '#1e3a8a'); g.addColorStop(1, '#2563eb');
  } else if (mode === 'calm') {
    g.addColorStop(0, '#1e40af'); g.addColorStop(0.55, '#2563eb'); g.addColorStop(1, '#3b82f6');
  } else {
    g.addColorStop(0, '#1d4ed8'); g.addColorStop(0.45, '#2563eb'); g.addColorStop(1, '#60a5fa');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Moving polka-dot sky pattern (diagonal scroll!)
  ctx.fillStyle = mode === 'dark' ? 'rgba(147,197,253,0.09)' : 'rgba(255,255,255,0.14)';
  const step = 46;
  const ox = (t * 16) % step;
  const oy = (t * 28) % step;
  for (let y = -step + oy; y < H + step; y += step) {
    for (let x = -step + ox; x < W + step; x += step) {
      ctx.beginPath(); ctx.arc(x, y, 4.1, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Drifting soft cartoon clouds in background
  ctx.save();
  ctx.fillStyle = mode === 'dark' ? 'rgba(147,197,253,0.07)' : 'rgba(255,255,255,0.13)';
  for (const cl of CLOUDS) {
    const cx = ((cl.x0 + t * cl.spd) % (W + 340)) - 170;
    rrect(cx, cl.y, cl.w, cl.h, cl.h / 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + cl.w * 0.32, cl.y, cl.h * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + cl.w * 0.65, cl.y + 4, cl.h * 0.42, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawSunburst(cx, cy, t, alpha = 0.095) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.28);
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 1650, (i / 16) * Math.PI * 2, ((i + 0.44) / 16) * Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')';
    ctx.fill();
  }
  ctx.restore();
}

function drawSparkle(x, y, size, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawTwinklingStars(t) {
  for (const s of STARS) {
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(t * 2.6 + s.ph));
    drawSparkle(s.x, s.y, s.s * pulse, s.col, t * 0.9 + s.ph);
  }
}

function drawCartoonText(text, x, y, size, maxW = 960, color = '#ffffff', stroke = '#1e3a8a') {
  ctx.save();
  ctx.font = '700 ' + size + 'px Fredoka, "Segoe UI", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  ctx.fillStyle = stroke;
  ctx.fillText(text, x, y + Math.max(5, size * 0.1), maxW);
  ctx.lineWidth = Math.max(7, size * 0.16);
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y, maxW);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, maxW);
  ctx.restore();
}

function drawPill(text, cx, cy, bg = '#ffffff', fg = '#0f2a6b', fontSize = 30, padX = 28, padY = 15, rot = 0, sc = 1) {
  if (sc <= 0.01) return;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(sc, sc);
  ctx.font = '700 ' + fontSize + 'px Fredoka, "Segoe UI", sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = tw + padX * 2, bh = fontSize + padY * 2;
  const x = -bw / 2, y = -bh / 2;
  rrect(x, y + 7, bw, bh, bh / 2); ctx.fillStyle = '#1e3a8a'; ctx.fill();
  rrect(x, y, bw, bh, bh / 2); ctx.fillStyle = bg; ctx.fill();
  ctx.lineWidth = 4.5; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

// Bouncy animated Grabby companion badge that hops & squashes to the 120 BPM beat!
function drawGrabbyBuddy(x, y, size, t, { hop = 14, tilt = 0.08, scale = 1 } = {}) {
  if (scale <= 0.01) return;
  const beat = Math.abs(Math.sin(t * Math.PI * 2)); // 120 BPM bounce!
  const sqX = 1 + (1 - beat) * 0.06;
  const sqY = 1 - (1 - beat) * 0.06;
  ctx.save();
  ctx.translate(x, y - beat * hop);
  ctx.rotate(Math.sin(t * Math.PI) * tilt);
  ctx.scale(scale * sqX, scale * sqY);
  const hs = size / 2;
  rrect(-hs, -hs + 10, size, size, size * 0.25); ctx.fillStyle = '#1e3a8a'; ctx.fill();
  rrect(-hs, -hs, size, size, size * 0.25);
  ctx.save(); ctx.clip();
  ctx.drawImage(IMG.icon, -hs, -hs, size, size);
  ctx.restore();
  rrect(-hs, -hs, size, size, size * 0.25);
  ctx.lineWidth = Math.max(5, size * 0.035); ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
  ctx.restore();
}

// Animated finger-tap ripple indicator (shows active interaction!)
function drawTapRipple(x, y, lt) {
  if (lt < 0 || lt > 1.1) return;
  const p = lt / 1.1;
  ctx.save();
  for (let k = 0; k < 2; k++) {
    const rp = clamp((lt - k * 0.14) / 0.85);
    if (rp <= 0 || rp >= 1) continue;
    ctx.strokeStyle = 'rgba(251,191,36,' + ((1 - rp) * 0.9) + ')';
    ctx.lineWidth = 8 * (1 - rp) + 2;
    ctx.beginPath(); ctx.arc(x, y, 20 + rp * 85, 0, Math.PI * 2); ctx.stroke();
  }
  // Cute glowing pointer dot
  const sc = 1 - Math.sin(clamp(lt / 0.25) * Math.PI) * 0.28;
  ctx.globalAlpha = 1 - Math.max(0, (p - 0.65) / 0.35);
  ctx.beginPath(); ctx.arc(x, y, 20 * sc, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
  ctx.lineWidth = 4.5; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
  ctx.restore();
}

// Floating animated reward popup (+25 XP / +30 Coins / Checkmark!)
function drawFloatBadge(text, x, y, lt, bg = '#fbbf24', fg = '#0f2a6b') {
  if (lt < 0 || lt > 2.2) return;
  const pop = easeOutBack(lt / 0.32);
  const fade = lt > 1.6 ? clamp(1 - (lt - 1.6) / 0.6) : 1;
  ctx.save();
  ctx.globalAlpha = fade;
  drawPill(text, x, y - lt * 48, bg, fg, 30, 26, 14, Math.sin(lt * 5) * 0.05, pop);
  ctx.restore();
}

// Scrolling kinetic feature ticker ribbon
function drawTicker(items, y, t, speed = 135) {
  ctx.save();
  ctx.fillStyle = 'rgba(15,42,107,0.88)';
  ctx.fillRect(0, y - 34, W, 68);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(0, y - 34, W, 4);
  ctx.fillRect(0, y + 30, W, 4);
  ctx.font = '700 28px Fredoka, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const line = items.join('   ✦   ') + '   ✦   ';
  const tw = ctx.measureText(line).width;
  const ox = -((t * speed) % tw);
  for (let x = ox; x < W + tw; x += tw) ctx.fillText(line, x, y + 1);
  ctx.restore();
}

// Animated top chapter progress bar (subtle & sleek)
function drawChapterHud(t, label) {
  ctx.save();
  rrect(44, 44, W - 88, 14, 7);
  ctx.fillStyle = 'rgba(15,42,107,0.4)'; ctx.fill();
  rrect(44, 44, Math.max(18, (W - 88) * (t / 120)), 14, 7);
  ctx.fillStyle = '#fbbf24'; ctx.fill();
  if (label) {
    ctx.font = '700 22px Fredoka, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.textAlign = 'right';
    ctx.fillText(label, W - 46, 84);
  }
  ctx.restore();
}

function drawCaptionBar(line1, line2, lt, dur) {
  const fadeIn = easeOutBack(lt / 0.36);
  const fadeOut = lt > dur - 0.35 ? clamp((dur - lt) / 0.35) : 1;
  ctx.save();
  ctx.globalAlpha = clamp(fadeOut);
  const bw = 960, bh = line2 ? 132 : 86;
  const cx = W / 2, cy = H - 245;
  ctx.translate(cx, cy + (1 - fadeIn) * 40);
  ctx.scale(0.92 + 0.08 * fadeIn, 0.92 + 0.08 * fadeIn);
  rrect(-bw / 2, -bh / 2 + 8, bw, bh, 30); ctx.fillStyle = 'rgba(15,42,107,0.48)'; ctx.fill();
  rrect(-bw / 2, -bh / 2, bw, bh, 30); ctx.fillStyle = 'rgba(255,255,255,0.97)'; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f2a6b';
  ctx.font = '700 32px Fredoka, "Segoe UI", sans-serif';
  if (line2) {
    ctx.fillText(line1, 0, -21, bw - 50);
    ctx.fillStyle = '#2563eb';
    ctx.font = '600 28px Fredoka, "Segoe UI", sans-serif';
    ctx.fillText(line2, 0, 26, bw - 50);
  } else {
    ctx.fillText(line1, 0, 1, bw - 50);
  }
  ctx.restore();
}

function drawConfetti(localT, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  for (const p of CONFETTI) {
    const y = ((p.y0 + p.vy * localT) % (H + 260)) - 130;
    const x = p.x + Math.sin(localT * 3 + p.rot) * 52;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(p.rot + p.vrot * localT);
    ctx.fillStyle = p.col;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  ctx.restore();
}

// Smooth floating, continuously-moving animated Showcase Card with Ken Burns pan/zoom/tilt!
function drawLivingPoster(im, lt, dur, {
  enterFrom = 'bottom', zoomA = 0.96, zoomB = 1.03,
  panXA = 0, panXB = 0, panYA = 0, panYB = 0,
  floatAmp = 10, tiltAmp = 0.018, shake = 0, yCenter = 965
} = {}) {
  const ent = easeOutBack(lt / 0.55);
  const exit = lt > dur - 0.32 ? easeInOut((lt - (dur - 0.32)) / 0.32) : 0;
  const p = easeInOut(lt / dur);
  const z = lerp(zoomA, zoomB, p);
  let dx = lerp(panXA, panXB, p);
  let dy = lerp(panYA, panYB, p) + Math.sin(lt * 2.4) * floatAmp;
  if (enterFrom === 'bottom') dy += (1 - ent) * 440;
  else if (enterFrom === 'right') dx += (1 - ent) * 600;
  else if (enterFrom === 'left') dx -= (1 - ent) * 600;
  if (exit > 0) {
    if (enterFrom === 'right') dx -= exit * 480;
    else dy -= exit * 260;
  }
  if (shake) dx += Math.sin(lt * 52) * shake * Math.abs(Math.sin(lt * 1.9));

  const cardW = 900, cardH = 1245;
  ctx.save();
  ctx.globalAlpha = 1 - exit * 0.85;
  ctx.translate(W / 2 + dx, yCenter + dy);
  ctx.rotate(Math.sin(lt * 1.5) * tiltAmp);
  ctx.scale(z, z);

  // Dynamic drop shadow
  rrect(-cardW / 2, -cardH / 2 + 18, cardW, cardH, 46);
  ctx.fillStyle = 'rgba(15,42,107,0.44)'; ctx.fill();

  rrect(-cardW / 2, -cardH / 2, cardW, cardH, 46);
  ctx.save(); ctx.clip();
  const drawH = cardW * (im.height / im.width);
  ctx.drawImage(im, -cardW / 2, -cardH / 2 - 14, cardW, drawH);
  ctx.restore();

  rrect(-cardW / 2, -cardH / 2, cardW, cardH, 46);
  ctx.lineWidth = 8; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  rrect(-cardW / 2 - 4, -cardH / 2 - 4, cardW + 8, cardH + 8, 50);
  ctx.lineWidth = 6; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
  ctx.restore();
}

// ============================================================
// 2-MINUTE (120s) 10-CHAPTER TIMELINE
// ============================================================
window.renderFrame = function (frameIdx) {
  const t = frameIdx / 30;

  // ---------- CH 1 (0s - 10s): RELATABLE CRAMMING HOOK -> GRABBY REVEAL ----------
  if (t < 10.0) {
    if (t < 5.2) {
      drawSkyBg(t, 'dark');
      // Animated ticking clock graphic drifting above
      ctx.save();
      ctx.translate(W / 2, 410 + Math.sin(t * 2) * 10);
      ctx.beginPath(); ctx.arc(0, 0, 108, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30,58,138,0.85)'; ctx.fill();
      ctx.lineWidth = 8; ctx.strokeStyle = '#60a5fa'; ctx.stroke();
      // Spinning hands
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(t * 4.5 - 1.57) * 68, Math.sin(t * 4.5 - 1.57) * 68); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(t * 0.7 - 1.57) * 44, Math.sin(t * 0.7 - 1.57) * 44); ctx.stroke();
      ctx.restore();

      // Floating sleepy Zzzs
      ctx.save();
      ctx.fillStyle = 'rgba(191,219,254,0.45)';
      ctx.font = '700 54px Fredoka, sans-serif';
      for (let i = 0; i < 5; i++) {
        const zt = (t * 0.65 + i * 0.32) % 1.6;
        ctx.globalAlpha = Math.sin((zt / 1.6) * Math.PI) * 0.65;
        ctx.fillText('Z', 190 + i * 175 + Math.sin(t * 2.2 + i) * 24, 620 - zt * 290);
      }
      ctx.restore();

      const p1 = easeOutBack(t / 0.45);
      ctx.save();
      ctx.translate(W / 2, 860 + Math.sin(t * 2.2) * 8);
      ctx.scale(p1, p1);
      drawPill('😩 EVERY STUDENT KNOWS THIS FEELING', 0, -210, '#fbbf24', '#0f2a6b', 27, 28, 14);
      drawCartoonText('STILL CRAMMING', 0, -65, 96, 980, '#ffffff', '#0f2a6b');
      drawCartoonText('AT 2:00 AM? 📚', 0, 58, 96, 980, '#60a5fa', '#0f2a6b');
      ctx.restore();

      // Floating stress bubbles popping in
      if (t > 1.2) drawPill('😵 Too many notes...', 270, 1170 + Math.sin(t * 3) * 10, '#ffffff', '#0f2a6b', 28, 24, 14, -0.06, easeOutBack((t - 1.2) / 0.35));
      if (t > 2.0) drawPill('📵 No WiFi again!', 790, 1230 + Math.cos(t * 3) * 10, '#ffffff', '#0f2a6b', 28, 24, 14, 0.06, easeOutBack((t - 2.0) / 0.35));
      if (t > 2.8) drawPill('😴 Falling asleep!', 530, 1340 + Math.sin(t * 3.5) * 10, '#dbeafe', '#0f2a6b', 28, 24, 14, -0.03, easeOutBack((t - 2.8) / 0.35));

      drawCaptionBar('Reading for hours and still forgetting?', 'There is a smarter, more fun way to study!', t, 5.2);

      // Flash buildup into Grabby reveal
      if (t > 4.65) {
        const fl = easeInOut((t - 4.65) / 0.55);
        ctx.fillStyle = 'rgba(255,255,255,' + (fl * 0.96) + ')';
        ctx.fillRect(0, 0, W, H);
      }
    } else {
      const lt = t - 5.2;
      drawSkyBg(t, 'blue');
      drawSunburst(W / 2, 740, lt * 1.4, 0.11);
      drawTwinklingStars(t);
      drawConfetti(lt * 1.35, 1);

      drawGrabbyBuddy(W / 2, 720, 390, lt, { hop: 26, tilt: 0.08, scale: easeOutBack(lt / 0.45) });

      const tp = easeOutBack((lt - 0.15) / 0.45);
      ctx.save();
      ctx.translate(W / 2, 1085);
      ctx.scale(tp, tp);
      drawCartoonText('MEET STUDY BUDDY!', 0, 0, 92, 980, '#ffffff', '#1e3a8a');
      drawPill('💙 POWERED BY GRABBY · 100% OFFLINE', 0, 115, '#fbbf24', '#0f2a6b', 30, 30, 16);
      ctx.restore();

      drawTicker(['📸 AI Scanner', '⚡ 60s Blitz', '⏰ Surprise Alarm', '🎧 11 Offline Sounds', '📋 Smart Planner', '🪐 Study Universe', '🛋️ Cozy Room'], 1350, lt, 160);
      drawCaptionBar('Your all-in-one study companion!', 'Built to make every review session fast and fun!', lt, 4.8);

      if (lt < 0.3) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - lt / 0.3) + ')'; ctx.fillRect(0, 0, W, H); }
    }
  }

  // ---------- CH 2 (10s - 22s): HOME DASHBOARD & DAILY QUESTS ----------
  else if (t < 22.0) {
    const lt = t - 10.0, dur = 12.0;
    drawSkyBg(t, 'blue');
    drawTwinklingStars(t);
    drawLivingPoster(IMG.home, lt, dur, { enterFrom: 'bottom', zoomA: 0.96, zoomB: 1.03, panYA: 12, panYB: -12, yCenter: 970 });
    drawGrabbyBuddy(170, 200, 140, t, { hop: 12, tilt: 0.08, scale: easeOutBack((lt - 0.2) / 0.4) });
    drawPill('🏠 YOUR SMART HOME HUB', 600, 200, '#fbbf24', '#0f2a6b', 30, 28, 14, 0, easeOutBack((lt - 0.1) / 0.4));

    // Live interactive floating pops synced to audio!
    drawFloatBadge('🔥 12-DAY STREAK!', 230, 720, lt - 1.5, '#fbbf24', '#0f2a6b');
    drawTapRipple(680, 1130, lt - 3.3);
    drawFloatBadge('⭐ +25 XP CLAIMED!', 750, 1060, lt - 3.5, '#16a34a', '#ffffff');
    drawTapRipple(690, 1340, lt - 7.3);
    drawFloatBadge('🎁 DAILY CHEST +50 XP!', 540, 1240, lt - 7.5, '#fbbf24', '#0f2a6b');

    if (lt < 6.0) drawCaptionBar('Start every day with Grabby cheering you on!', 'Track streaks, XP levels, coins & Grabby’s energy!', lt, 6.0);
    else drawCaptionBar('Complete Daily Quests & unlock the Chest!', 'Build effortless study habits one small win at a time.', lt - 6.0, 6.0);
  }

  // ---------- CH 3 (22s - 35s): LIVE CAMERA SCANNER & AI + OFFLINE BRAIN ----------
  else if (t < 35.0) {
    const lt = t - 22.0, dur = 13.0;
    drawSkyBg(t, 'blue');
    drawTwinklingStars(t);
    drawLivingPoster(IMG.scan, lt, dur, { enterFrom: 'right', zoomA: 0.96, zoomB: 1.03, panXA: 18, panXB: -18, yCenter: 970 });

    // Animated golden scanning laser sweeping over the viewfinder!
    if (lt > 1.0 && lt < 7.5) {
      const sy = 760 + Math.sin((lt - 1.0) * 2.2) * 230 + 180;
      const sg = ctx.createLinearGradient(0, sy - 65, 0, sy + 65);
      sg.addColorStop(0, 'rgba(251,191,36,0)'); sg.addColorStop(0.5, 'rgba(251,191,36,0.58)'); sg.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = sg; ctx.fillRect(100, sy - 65, W - 200, 130);
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(104, sy - 3, W - 208, 6);
    }
    if (lt > 2.75 && lt < 3.15) {
      ctx.fillStyle = 'rgba(255,255,255,' + ((1 - (lt - 2.75) / 0.4) * 0.78) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    // Orbiting file-format badges cleanly inside top header zone (y = 140..255, zero overlap!)
    const fmts = ['📷 Live Camera', '📄 PDF', '📊 PowerPoint', '📘 Word', '📗 Excel'];
    fmts.forEach((f, idx) => {
      const ang = lt * 0.85 + idx * ((Math.PI * 2) / fmts.length);
      const fx = W / 2 + Math.cos(ang) * 390;
      const fy = 198 + Math.sin(ang) * 44;
      drawPill(f, fx, fy, idx % 2 === 0 ? '#ffffff' : '#fbbf24', '#0f2a6b', 24, 20, 11, 0, easeOutBack((lt - 0.2 * idx) / 0.4));
    });

    drawFloatBadge('✨ 15 FLASHCARDS CREATED!', 540, 920, lt - 3.2, '#16a34a', '#ffffff');
    drawFloatBadge('🧠 WORKS 100% OFFLINE TOO!', 540, 1020, lt - 7.5, '#fbbf24', '#0f2a6b');

    if (lt < 6.5) drawCaptionBar('Snap your notebook or import any class file', 'PDF, PowerPoint, Word & Excel turned into cards in seconds!', lt, 6.5);
    else drawCaptionBar('Smart AI online and Grabby’s Brain offline!', 'Every deck tracks your Memory Strength automatically.', lt - 6.5, 6.5);
  }

  // ---------- CH 4 (35s - 48s): 60-SECOND BLITZ & 7 FUN STUDY MODES ----------
  else if (t < 48.0) {
    const lt = t - 35.0, dur = 13.0;
    drawSkyBg(t, 'blue');
    drawSunburst(W / 2, 860, lt * 0.8, 0.06);
    drawLivingPoster(IMG.blitz, lt, dur, { enterFrom: 'left', zoomA: 0.96, zoomB: 1.03, yCenter: 960 });
    drawGrabbyBuddy(170, 200, 140, t, { hop: 18, tilt: 0.12, scale: easeOutBack((lt - 0.2) / 0.4) });
    drawPill('⚡ ARCADE STUDY MODES', 600, 200, '#fbbf24', '#0f2a6b', 30, 28, 14, 0, easeOutBack((lt - 0.1) / 0.4));

    // Rapid animated TRUE taps + growing COMBO pops!
    drawTapRipple(435, 1235, lt - 2.3);
    drawFloatBadge('🔥 COMBO x3!', 800, 760, lt - 2.5, '#fbbf24', '#0f2a6b');
    drawTapRipple(435, 1235, lt - 4.8);
    drawFloatBadge('⚡ COMBO x4! +15 XP', 780, 740, lt - 5.0, '#16a34a', '#ffffff');
    drawTapRipple(435, 1235, lt - 7.3);
    drawFloatBadge('🔥 COMBO x5! UNSTOPPABLE!', 540, 720, lt - 7.5, '#fbbf24', '#0f2a6b');
    drawTapRipple(435, 1235, lt - 9.8);
    drawFloatBadge('🏆 NEW HIGH SCORE!', 540, 730, lt - 10.0, '#16a34a', '#ffffff');

    if (lt > 7.4) drawConfetti((lt - 7.4) * 1.4, 0.95);
    drawTicker(['🃏 Flashcards', '❓ Quizzes', '⚡ 60s Blitz', '✍️ Write Mode + Hints', '🧩 Match Game', '🎓 Timed Mock Exam', '⚔️ Beat My Score'], 1580, lt, 180);

    if (lt < 6.5) drawCaptionBar('Turn boring review into a fast arcade game!', 'Build combos in 60-Second Blitz with instant feedback.', lt, 6.5);
    else drawCaptionBar('7 unique study modes inside one app!', 'Send Beat My Score quiz challenges to your classmates!', lt - 6.5, 6.5);
  }

  // ---------- CH 5 (48s - 61s): SURPRISE STUDY ALARM ----------
  else if (t < 61.0) {
    const lt = t - 48.0, dur = 13.0;
    drawSkyBg(t, 'dark');

    // Continuous radiating golden alarm soundwaves!
    for (let r = 0; r < 4; r++) {
      const rp = (lt * 1.15 + r * 0.25) % 1;
      ctx.save();
      ctx.strokeStyle = 'rgba(251,191,36,' + ((1 - rp) * 0.62) + ')';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(W / 2, 900, 200 + rp * 600, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    const solved = lt > 8.2;
    drawLivingPoster(IMG.alarm, lt, dur, { enterFrom: 'bottom', zoomA: 0.96, zoomB: 1.03, shake: solved ? 0 : 16, yCenter: 970 });

    // Swinging alarm bells cleanly in top header zone (y = 200)!
    if (!solved) {
      const swing = Math.sin(lt * 26) * 0.2;
      drawPill('⏰ RINGING!', 245, 200, '#fbbf24', '#0f2a6b', 28, 24, 13, swing, 1);
      drawPill('🔒 NO SNOOZE', 835, 200, '#ffffff', '#0f2a6b', 28, 24, 13, -swing, 1);
    } else {
      drawPill('✅ ALARM CONQUERED!', W / 2, 200, '#16a34a', '#ffffff', 30, 30, 14, 0, easeOutBack((lt - 8.2) / 0.35));
    }

    // Animated answer tap directly over A: Mitochondria -> Alarm Stopped!
    drawTapRipple(490, 1215, lt - 7.8);
    if (solved) {
      drawConfetti((lt - 8.2) * 1.4, 0.95);
      drawFloatBadge('✅ MITOCHONDRIA · ALARM STOPPED!', 540, 860, lt - 8.2, '#16a34a', '#ffffff');
      drawFloatBadge('⭐ +15 XP EARNED!', 540, 980, lt - 9.0, '#fbbf24', '#0f2a6b');
    }

    if (lt < 6.5) drawCaptionBar('Meet the Surprise Study Alarm!', 'Rings at a random time in your study window & tests weak cards first.', lt, 6.5);
    else drawCaptionBar('Answer correctly to stop Grabby!', 'Choose Gentle, Normal, Hardcore, or toggle it Off anytime.', lt - 6.5, 6.5);
  }

  // ---------- CH 6 (61s - 74s): FOCUS CENTER & 11 OFFLINE SOUNDSCAPES ----------
  else if (t < 74.0) {
    const lt = t - 61.0, dur = 13.0;
    drawSkyBg(t, 'calm');
    drawLivingPoster(IMG.focus, lt, dur, { enterFrom: 'right', zoomA: 0.96, zoomB: 1.03, floatAmp: 10, tiltAmp: 0.014, yCenter: 970 });

    // Animated falling rain streaks
    ctx.save();
    ctx.strokeStyle = 'rgba(219,234,254,0.42)';
    ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (const d of RAINDROPS) {
      const ry = (d.y + lt * d.spd) % H;
      const rx = (d.x - lt * 120 + W * 6) % W;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + d.len); ctx.stroke();
    }
    ctx.restore();

    // Live animated audio equalizer bars cleanly above the card (y = 148)!
    ctx.save();
    const bars = 22, bw = 18, gap = 12, totalW = bars * (bw + gap) - gap;
    const sx = (W - totalW) / 2;
    for (let i = 0; i < bars; i++) {
      const bh = 18 + Math.abs(Math.sin(lt * 5.2 + i * 0.55) * Math.cos(lt * 2.7 - i * 0.3)) * 68;
      rrect(sx + i * (bw + gap), 152 - bh / 2, bw, bh, 9);
      ctx.fillStyle = i % 3 === 0 ? '#fbbf24' : 'rgba(255,255,255,0.9)';
      ctx.fill();
    }
    ctx.restore();

    // Cycling active soundscape highlight pill cleanly at y = 248 (zero overlap with card!)
    const sounds = ['🌧️ Rain', '☕ Cozy Cafe', '🌲 Forest', '🌊 Ocean Waves', '🔥 Fireplace', '👻 Ghost Mode'];
    const curSnd = sounds[Math.floor(lt / 2.1) % sounds.length];
    drawPill('🎧 Playing: ' + curSnd, W / 2, 248, '#fbbf24', '#0f2a6b', 28, 28, 12, 0, 1 + Math.sin(lt * 6) * 0.03);

    if (lt < 6.5) drawCaptionBar('Lock in with Focus Center & 11 Offline Sounds', 'Rain, Cafe, Forest, Ocean, Fire & more with zero downloads!', lt, 6.5);
    else drawCaptionBar('Need total silence? Enter Ghost Mode 👻', 'Plus Commute Audio Mode & Bedtime 2-Minute Recaps!', lt - 6.5, 6.5);
  }

  // ---------- CH 7 (74s - 87s): SMART PLANNER, STUDY RESCUE & BRAIN VAULT ----------
  else if (t < 87.0) {
    const lt = t - 74.0, dur = 13.0;
    drawSkyBg(t, 'blue');
    drawTwinklingStars(t);
    drawLivingPoster(IMG.planner, lt, dur, { enterFrom: 'left', zoomA: 0.96, zoomB: 1.03, yCenter: 970 });
    drawGrabbyBuddy(170, 200, 140, t, { hop: 14, tilt: 0.08, scale: easeOutBack((lt - 0.2) / 0.4) });
    drawPill('📋 PLANNER & STUDY RESCUE', 605, 200, '#fbbf24', '#0f2a6b', 29, 28, 14, 0, easeOutBack((lt - 0.1) / 0.4));

    drawTapRipple(325, 960, lt - 2.8);
    drawFloatBadge('✅ SUBTASK DONE!', 620, 920, lt - 3.0, '#16a34a', '#ffffff');
    drawTapRipple(325, 1245, lt - 6.0);
    drawFloatBadge('🎉 TASK COMPLETE! +20 XP · +15 🪙', 540, 1130, lt - 6.2, '#fbbf24', '#0f2a6b');
    drawFloatBadge('🛟 STUDY RESCUE READY!', 540, 740, lt - 9.4, '#ffffff', '#0f2a6b');

    if (lt < 6.5) drawCaptionBar('Organize assignments in Smart Study Planner', 'Priorities, due dates, checklists & Exam Countdowns!', lt, 6.5);
    else drawCaptionBar('Overwhelmed? Study Rescue breaks it down!', 'Save rich autosaving notes & search everything in Brain Vault.', lt - 6.5, 6.5);
  }

  // ---------- CH 8 (87s - 100s): STUDY UNIVERSE, COZY ROOM & WARDROBE ----------
  else if (t < 100.0) {
    const lt = t - 87.0, dur = 13.0;
    drawSkyBg(t, 'space');
    drawTwinklingStars(t);
    drawLivingPoster(IMG.universe, lt, dur, { enterFrom: 'bottom', zoomA: 0.96, zoomB: 1.03, panXA: -16, panXB: 16, yCenter: 970 });

    // Floating orbiting wardrobe & coin icons cleanly in top header zone (y = 148..252, zero overlap!)
    const items = ['🎓 Grad Cap', '👓 Nerd Glasses', '🎧 Headphones', '👑 Crown', '🪴 Desk Plant', '🌙 Moon Lamp'];
    items.forEach((it, idx) => {
      const ang = lt * 0.75 + idx * ((Math.PI * 2) / items.length);
      const ix = W / 2 + Math.cos(ang) * 400;
      const iy = 198 + Math.sin(ang) * 44;
      drawPill(it, ix, iy, idx % 2 === 0 ? '#ffffff' : '#fbbf24', '#0f2a6b', 23, 18, 10, 0, easeOutBack((lt - 0.15 * idx) / 0.4));
    });

    drawFloatBadge('🪙 +30 STUDY COINS!', 780, 780, lt - 2.8, '#fbbf24', '#0f2a6b');
    drawFloatBadge('🌱 GRABBY EVOLVED!', 310, 820, lt - 6.6, '#16a34a', '#ffffff');
    drawFloatBadge('🛋️ COZY ROOM UNLOCKED!', 680, 960, lt - 9.8, '#fbbf24', '#0f2a6b');

    if (lt < 6.5) drawCaptionBar('Explore your own Study Universe! 🪐', 'Every subject becomes a planet as you evolve Grabby across 4 paths!', lt, 6.5);
    else drawCaptionBar('Decorate Grabby’s Cozy Study Room! 🛋️', 'Spend coins on lamps, windows & plants, plus 8 Wardrobe outfits!', lt - 6.5, 6.5);
  }

  // ---------- CH 9 (100s - 111s): 12-WEEK HEATMAP & 16 ACHIEVEMENTS ----------
  else if (t < 111.0) {
    const lt = t - 100.0, dur = 11.0;
    drawSkyBg(t, 'blue');
    drawTwinklingStars(t);
    drawLivingPoster(IMG.progress, lt, dur, { enterFrom: 'right', zoomA: 0.96, zoomB: 1.03, yCenter: 970 });

    // Animated rising mini 12-week heatmap wave strip cleanly above the card (y = 175)!
    ctx.save();
    const cols = 18, cell = 32, gap = 8, tw = cols * (cell + gap) - gap;
    const ox = (W - tw) / 2, oy = 182;
    const shades = ['#dbeafe', '#93c5fd', '#3b82f6', '#1e3a8a', '#fbbf24'];
    for (let c = 0; c < cols; c++) {
      const wave = Math.sin(lt * 4.5 - c * 0.42);
      const lvl = wave > 0.65 ? 4 : wave > 0.2 ? 3 : wave > -0.2 ? 2 : wave > -0.6 ? 1 : 0;
      rrect(ox + c * (cell + gap), oy, cell, cell, 8);
      ctx.fillStyle = shades[lvl]; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    }
    ctx.restore();

    drawFloatBadge('🏆 ACHIEVEMENT CLAIMED!', 700, 860, lt - 3.3, '#fbbf24', '#0f2a6b');
    drawFloatBadge('📸 SHAREABLE STATS CARD!', 390, 1020, lt - 6.8, '#16a34a', '#ffffff');
    if (lt > 6.8) drawConfetti((lt - 6.8) * 1.3, 0.85);

    if (lt < 5.5) drawCaptionBar('Watch your 12-Week Study Heatmap light up!', 'Stay consistent with Weekly Challenges & detailed analytics.', lt, 5.5);
    else drawCaptionBar('Unlock 16 Rarity Achievements! 🏆', 'Common to Legendary rewards plus a shareable progress card PNG!', lt - 5.5, 5.5);
  }

  // ---------- CH 10 (111s - 120s): GRAND FINALE CTA ----------
  else {
    const lt = t - 111.0;
    drawSkyBg(t, 'blue');
    drawSunburst(W / 2, 660, lt * 1.15, 0.11);
    drawTwinklingStars(t);
    drawConfetti(lt * 1.15, 1);

    drawGrabbyBuddy(W / 2, 460, 320, lt, { hop: 22, tilt: 0.09, scale: easeOutBack(lt / 0.45) });

    const titlePop = easeOutBack((lt - 0.18) / 0.42);
    ctx.save();
    ctx.translate(W / 2, 765);
    ctx.scale(titlePop, titlePop);
    drawCartoonText('Study Buddy', 0, 0, 126, 980, '#ffffff', '#1e3a8a');
    drawPill('✨ 100% FREE · ZERO ADS · OFFLINE-READY ✨', 0, 118, '#fbbf24', '#0f2a6b', 28, 30, 15);
    ctx.restore();

    const platPop = easeOutBack((lt - 0.4) / 0.4);
    drawPill('📱 Android APK  ·  💻 Windows PC  ·  🌐 Web App', W / 2, 1025, '#ffffff', '#0f2a6b', 29, 30, 16, 0, platPop);

    // Pulsing high-converting Download CTA Box (safely above bottom 25% HUD!)
    const ctaPop = easeOutBack((lt - 0.6) / 0.45);
    const pulse = 1 + Math.sin(lt * 6.5) * 0.028;
    ctx.save();
    ctx.translate(W / 2, 1280);
    ctx.scale(ctaPop * pulse, ctaPop * pulse);
    const bw = 900, bh = 236;
    rrect(-bw / 2, -bh / 2 + 12, bw, bh, 38); ctx.fillStyle = '#0f2a6b'; ctx.fill();
    rrect(-bw / 2, -bh / 2, bw, bh, 38); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();

    rrect(-380, -84 + 7, 760, 90, 26); ctx.fillStyle = '#1e3a8a'; ctx.fill();
    rrect(-380, -84, 760, 90, 26); ctx.fillStyle = '#2563eb'; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = '#1e3a8a'; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 41px Fredoka, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⬇️  DOWNLOAD FREE NOW', 0, -38);

    ctx.fillStyle = '#0f2a6b';
    ctx.font = '700 34px Fredoka, sans-serif';
    ctx.fillText('grabbyapp.github.io/studybuddy-app', 0, 58);
    ctx.restore();

    // Animated pointer tapping the CTA button at 2.6s & 5.6s!
    drawTapRipple(W / 2 + 140, 1245, lt - 2.6);
    drawTapRipple(W / 2 + 140, 1245, lt - 5.6);

    ctx.save();
    ctx.globalAlpha = easeOutCubic((lt - 0.9) / 0.5);
    ctx.fillStyle = '#eff6ff';
    ctx.font = '600 26px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Made with 💙 by Ronie Fuentenegra · BSIT Student', W / 2, 1495);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 27px Fredoka, sans-serif';
    ctx.fillText('Study Smarter. Remember Better.', W / 2, 1545);
    ctx.restore();
  }

  // Top progress bar across chapters 1..10
  const chLabels = [
    [10, '01 · Meet Grabby'], [22, '02 · Home & Quests'], [35, '03 · AI Scanner'],
    [48, '04 · 60s Blitz & Modes'], [61, '05 · Surprise Alarm'], [74, '06 · Focus & 11 Sounds'],
    [87, '07 · Smart Planner'], [100, '08 · Universe & Room'], [111, '09 · Heatmap & Awards'],
    [121, '10 · Download Free'],
  ];
  const chLabel = (chLabels.find(x => t < x[0]) || chLabels[9])[1];
  drawChapterHud(t, chLabel);

  return cv.toDataURL('image/jpeg', 0.90).slice('data:image/jpeg;base64,'.length);
};
</script>
</body>
</html>`;
}

function writeSrtFile(srtPath) {
  const srt = `1
00:00:00,000 --> 00:00:05,200
Still cramming at 2:00 AM? Reading for hours and still forgetting everything?

2
00:00:05,200 --> 00:00:10,000
Meet Grabby, your all-in-one Study Buddy. 100% free and offline-ready!

3
00:00:10,000 --> 00:00:16,000
Start every day with Grabby cheering you on. Track streaks, XP levels, coins, and energy.

4
00:00:16,000 --> 00:00:22,000
Complete Daily Quests and open your Daily Chest to build effortless study habits.

5
00:00:22,000 --> 00:00:28,500
Snap a photo of your notebook or import PDF, PowerPoint, Word, and Excel files.

6
00:00:28,500 --> 00:00:35,000
Smart AI online and Grabby's Brain offline turn your notes into flashcards in seconds.

7
00:00:35,000 --> 00:00:41,500
Turn boring review into a fast arcade game with 60-Second Blitz combos!

8
00:00:41,500 --> 00:00:48,000
Master 7 fun study modes including Write Mode, Match Game, Mock Exams, and Beat My Score!

9
00:00:48,000 --> 00:00:54,500
Need motivation? The Surprise Study Alarm rings at a random time in your study window.

10
00:00:54,500 --> 00:01:01,000
Answer your weakest flashcards right to stop it, or toggle it off anytime in Settings.

11
00:01:01,000 --> 00:01:07,500
Lock in with Focus Center and 11 built-in offline soundscapes like Rain, Cafe, Forest, and Fire.

12
00:01:07,500 --> 00:01:14,000
Switch on distraction-free Ghost Mode, Commute Audio Mode, and Bedtime 2-Minute Recaps.

13
00:01:14,000 --> 00:01:20,500
Organize every deadline in Smart Study Planner with checklists, priorities, and Exam Countdowns.

14
00:01:20,500 --> 00:01:27,000
Feeling overwhelmed? Study Rescue breaks heavy assignments into tiny steps, plus Brain Vault search.

15
00:01:27,000 --> 00:01:33,500
Explore your Study Universe where every subject is a planet, and evolve Grabby across 4 paths!

16
00:01:33,500 --> 00:01:40,000
Spend Study Coins to decorate Grabby's Cozy Study Room and unlock 8 Wardrobe outfits.

17
00:01:40,000 --> 00:01:45,500
Watch your 12-Week Study Heatmap light up and crush Weekly Challenges.

18
00:01:45,500 --> 00:01:51,000
Claim 16 Achievements from Common to Legendary and share your progress card PNG!

19
00:01:51,000 --> 00:02:00,000
Study Buddy is 100% free and offline-ready on Android, Windows, and Web. Download now at grabbyapp.github.io/studybuddy-app!
`;
  fs.writeFileSync(srtPath, srt, 'utf8');
}

function startStaticServer() {
  const html = buildRendererHtml();
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = (req.url || '/').split('?')[0];
      if (u === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
      if (u === '/icon.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return fs.createReadStream(path.join(APP_DIR, 'icon.svg')).pipe(res); }
      if (u.startsWith('/assets/')) {
        const f = path.join(ASSETS_DIR, path.basename(u));
        if (fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': 'image/png' }); return fs.createReadStream(f).pipe(res); }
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
  const wavPath = path.join(OUT_DIR, '_tmp_audio_2min.wav');
  const mp4Path = path.join(OUT_DIR, 'StudyBuddy-Ad-2min-English-v2.9.0.mp4');
  const srtPath = path.join(OUT_DIR, 'StudyBuddy-Ad-2min-English-v2.9.0.srt');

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
    console.log('Loaded assets & Fredoka font! Starting 3,600-frame (2-minute) 1080x1920 30fps render...');

    const ff = spawn(ffmpegBin, [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-r', String(FPS),
      '-i', 'pipe:0',
      '-i', wavPath,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      mp4Path,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', d => { ffErr += d.toString(); });

    // Capture 8 evenly distributed keyframes across the 2 minutes for visual verification
    const previewFrames = new Set([95, 220, 460, 770, 1280, 1690, 1980, 2760, 3130, 3450]);
    const t0 = Date.now();

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const b64 = await win.webContents.executeJavaScript(`window.renderFrame(${f})`);
      const jpgBuf = Buffer.from(b64, 'base64');
      if (ARTIFACT_PREVIEW_DIR && previewFrames.has(f)) {
        fs.writeFileSync(path.join(ARTIFACT_PREVIEW_DIR, `frame_${String(f).padStart(4, '0')}.jpg`), jpgBuf);
      }
      if (!ff.stdin.write(jpgBuf)) {
        await new Promise(r => ff.stdin.once('drain', r));
      }
      if ((f + 1) % 300 === 0) {
        const sec = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`Rendered ${f + 1}/${TOTAL_FRAMES} frames (${Math.round(((f + 1) / TOTAL_FRAMES) * 100)}%, ${sec}s elapsed)`);
      }
    }
    ff.stdin.end();

    const code = await new Promise(r => ff.on('close', r));
    if (code !== 0) {
      console.error('ffmpeg failed:\n', ffErr.slice(-1200));
      process.exitCode = 1;
    } else {
      const stat = fs.statSync(mp4Path);
      console.log(`2-MIN ENGLISH VIDEO COMPLETE: ${mp4Path} (${(stat.size / 1048576).toFixed(2)} MB, 1080x1920, 30fps, 120.0s)`);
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
