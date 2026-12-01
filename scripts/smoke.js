/**
 * Dependency-free static smoke check for Study Buddy.
 * Run with `npm test` (or `node scripts/smoke.js`).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let failures = 0;

function pass(message) {
  console.log('PASS: ' + message);
}

function fail(message) {
  failures += 1;
  console.log('FAIL: ' + message);
}

function read(relativePath) {
  try {
    return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
  } catch (error) {
    return null;
  }
}

function regexValue(text, regex, label) {
  const match = text && text.match(regex);
  if (!match || !match[1]) {
    fail(label + ': version not found');
    return null;
  }
  return match[1].trim();
}

console.log('Study Buddy static smoke check');

// 1. Key files must exist.
const keyFiles = [
  'app/index.html',
  'app/app.js',
  'app/data.js',
  'app/admin.html',
  'supabase/schema.sql',
  'supabase/functions/generate-cards/index.ts',
  'desktop/main.js',
  'android/source/AndroidManifest.xml'
];
for (const file of keyFiles) {
  if (fs.existsSync(path.join(ROOT, file))) pass(file + ' exists');
  else fail(file + ' is missing');
}

// 2. Versions must agree across web, package, Android generator and APK workflow.
const versions = [
  ['package.json', regexValue(read('package.json'), /"version"\s*:\s*"([^"]+)"/, 'package.json')],
  ['app/config.js', regexValue(read('app/config.js'), /\bAPP_VERSION\s*:\s*['"]([^'"]+)['"]/, 'app/config.js')],
  ['android/gen.py', regexValue(read('android/gen.py'), /\bVERSION_NAME\s*:\s*['"]([^'"]+)['"]/, 'android/gen.py')],
  ['android/build-apk.yml', regexValue(read('android/build-apk.yml'), /^\s*VERSION_NAME\s*:\s*['"]?([^'"\s]+)['"]?\s*$/m, 'android/build-apk.yml')]
];
const parsed = versions.filter(function (entry) { return entry[1]; });
if (parsed.length !== versions.length) {
  fail('version agreement could not be checked; missing: ' +
    versions.filter(function (entry) { return !entry[1]; }).map(function (entry) { return entry[0]; }).join(', '));
} else {
  const distinct = Array.from(new Set(parsed.map(function (entry) { return entry[1]; })));
  if (distinct.length === 1) {
    pass('versions agree at ' + distinct[0] + ' across package.json, app/config.js, android/gen.py and android/build-apk.yml');
  } else {
    fail('versions disagree: ' + parsed.map(function (entry) { return entry[0] + '=' + entry[1]; }).join(', '));
  }
}

// 3. The schema must define the hardened RPCs.
const schema = read('supabase/schema.sql') || '';
const functions = ['consume_ai_credit', 'set_ai_opt_in', 'allocate_share_code', 'admin_update_user', 'app_config_set'];
for (const name of functions) {
  const pattern = new RegExp('\\bcreate\\s+(?:or\\s+replace\\s+)?function\\s+([\\w"]+\\.)?"?' + name + '"?\\s*\\(', 'i');
  if (pattern.test(schema)) pass('supabase/schema.sql defines ' + name + '()');
  else fail('supabase/schema.sql does not define ' + name + '()');
}

// 4. No stale hardcoded deployment URL in the student app.
const appJs = (read('app/app.js') || '').toLowerCase();
if (appJs.includes('melodic-mousse-4aeab3.netlify.app')) {
  fail('app/app.js still contains the hardcoded melodic-mousse-4aeab3.netlify.app URL');
} else {
  pass('app/app.js has no hardcoded melodic-mousse-4aeab3.netlify.app URL');
}

// 5. Offline FILES list must include the admin and alarm pages.
const sw = read('app/sw.js') || '';
const filesStart = sw.indexOf('const FILES');
const bracketStart = filesStart === -1 ? -1 : sw.indexOf('[', filesStart);
const bracketEnd = bracketStart === -1 ? -1 : sw.indexOf(']', bracketStart);
const filesBlock = bracketStart === -1 || bracketEnd === -1 ? '' : sw.slice(bracketStart, bracketEnd + 1);
const quoted = filesBlock.match(/['"`][^'"`]+['"`]/g) || [];
const swEntries = quoted.map(function (entry) { return entry.slice(1, -1).replace(/^\.?\//, ''); });
for (const page of ['admin.html', 'alarm.html']) {
  if (swEntries.includes(page)) pass('app/sw.js FILES includes ' + page);
  else fail('app/sw.js FILES does not include ' + page);
}

if (failures) {
  console.log('\n' + failures + ' smoke check(s) FAILED.');
  process.exitCode = 1;
} else {
  console.log('\nAll smoke checks passed.');
}
