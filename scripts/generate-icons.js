/**
 * Renders app/icon.svg pixel-perfectly using Electron's Chromium engine into:
 *  - desktop/icon.png (512x512) & desktop/icon.ico (multi-size Windows icon: 16, 32, 48, 64, 128, 256)
 *  - app/icon-192.png & app/icon-512.png (PWA / Apple touch / notifications)
 *  - android/source/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
 *
 * Run with: npx electron scripts/generate-icons.js
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SVG_PATH = path.join(ROOT, 'app', 'icon.svg');

function buildIco(pngBuffers) {
  // ICO header (6 bytes) + N directory entries (16 bytes each) + PNG payloads
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);     // reserved
  header.writeUInt16LE(1, 2);     // type = 1 (icon)
  header.writeUInt16LE(count, 4); // image count

  let offset = 6 + count * 16;
  const entries = [];
  for (const { size, data } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 = 256)
    entry.writeUInt8(0, 2);                      // color palette
    entry.writeUInt8(0, 3);                      // reserved
    entry.writeUInt16LE(1, 4);                   // color planes
    entry.writeUInt16LE(32, 6);                  // bits per pixel
    entry.writeUInt32LE(data.length, 8);         // image size in bytes
    entry.writeUInt32LE(offset, 12);             // offset from start of file
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...pngBuffers.map((b) => b.data)]);
}

async function renderSvgToPng(win, svgText, size) {
  const b64 = Buffer.from(svgText, 'utf-8').toString('base64');
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;">
    <canvas id="c" width="${size}" height="${size}"></canvas>
    <script>
      window.__render = () => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.getElementById('c');
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, ${size}, ${size});
          ctx.drawImage(img, 0, 0, ${size}, ${size});
          resolve(c.toDataURL('image/png'));
        };
        img.onerror = (e) => reject(new Error('SVG load failed'));
        img.src = 'data:image/svg+xml;base64,${b64}';
      });
    </script></body></html>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const dataUrl = await win.webContents.executeJavaScript('window.__render()');
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

app.whenReady().then(async () => {
  try {
    const svg = fs.readFileSync(SVG_PATH, 'utf-8');
    const win = new BrowserWindow({
      width: 512,
      height: 512,
      show: false,
      webPreferences: { offscreen: true },
    });

    const sizes = [16, 32, 48, 64, 72, 96, 128, 144, 192, 256, 512];
    const cache = {};
    for (const s of sizes) {
      cache[s] = await renderSvgToPng(win, svg, s);
    }

    // 1. Desktop PNG + multi-resolution ICO
    fs.writeFileSync(path.join(ROOT, 'desktop', 'icon.png'), cache[512]);
    const ico = buildIco([16, 32, 48, 64, 128, 256].map((size) => ({ size, data: cache[size] })));
    fs.writeFileSync(path.join(ROOT, 'desktop', 'icon.ico'), ico);
    console.log('Generated desktop/icon.png (512x512) and desktop/icon.ico (multi-size)');

    // 2. Web / PWA PNG fallbacks
    fs.writeFileSync(path.join(ROOT, 'app', 'icon-192.png'), cache[192]);
    fs.writeFileSync(path.join(ROOT, 'app', 'icon-512.png'), cache[512]);
    console.log('Generated app/icon-192.png and app/icon-512.png');

    // 3. Android mipmap launcher icons
    const androidMipmaps = [
      ['mdpi', 48],
      ['hdpi', 72],
      ['xhdpi', 96],
      ['xxhdpi', 144],
      ['xxxhdpi', 192],
    ];
    for (const [density, size] of androidMipmaps) {
      const dir = path.join(ROOT, 'android', 'source', 'res', `mipmap-${density}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'ic_launcher.png'), cache[size]);
    }
    console.log('Generated Android mipmap ic_launcher.png (mdpi..xxxhdpi)');

    win.destroy();
    app.exit(0);
  } catch (err) {
    console.error(err);
    app.exit(1);
  }
});
