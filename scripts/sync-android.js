/**
 * Syncs web app files from app/ -> android/source/www/
 * Keeps app/ as the single source of truth for Web, Windows Desktop, and Android.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'app');
const DEST = path.join(ROOT, 'android', 'source', 'www');

fs.mkdirSync(DEST, { recursive: true });

const srcFiles = fs.readdirSync(SRC).filter((f) => fs.statSync(path.join(SRC, f)).isFile());
let copied = 0;

for (const file of srcFiles) {
  fs.copyFileSync(path.join(SRC, file), path.join(DEST, file));
  copied++;
}

// Remove stale files in android/source/www that no longer exist in app/
const destFiles = fs.readdirSync(DEST).filter((f) => fs.statSync(path.join(DEST, f)).isFile());
let removed = 0;
for (const file of destFiles) {
  if (!srcFiles.includes(file)) {
    fs.unlinkSync(path.join(DEST, file));
    removed++;
  }
}

console.log(`Synced ${copied} files from app/ -> android/source/www/ (removed ${removed} stale files).`);
