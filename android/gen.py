"""Builds .github/workflows/build-apk.yml with all Android and web source files embedded."""
import base64
import io
import pathlib
import tarfile
import textwrap

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "source"
WWW = SRC / "www"
IND = " " * 10

WEB_FILES = [
    "index.html", "admin.html", "alarm.html",
    "app.js", "admin.js", "ui.js", "data.js", "brain.js", "config.js",
    "alarm.js", "importer.js", "schools.js", "drafts.js", "tutorial.js",
    "updates.js", "extras.js", "v2-store.js", "v2-planner.js", "v2-learn.js", "v2-world.js",
    "styles.css", "manifest.json",
    "icon.svg",
]

# Pack all verified web files into a compact tar.gz (base64) so the APK always matches
# this exact codebase and never fails if Netlify hasn't been redeployed yet.
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w:gz", compresslevel=9) as tf:
    for name in WEB_FILES:
        p = WWW / name
        if not p.exists():
            raise SystemExit(f"Missing web file in android/source/www: {name}")
        tf.add(p, arcname=name)
www_b64 = "\n".join(IND + line for line in textwrap.wrap(base64.b64encode(buf.getvalue()).decode("ascii"), 100))

# (path inside the Android project, source file)
FILES = [
    ("app/src/main/AndroidManifest.xml", "AndroidManifest.xml"),
    ("app/src/main/res/values/styles.xml", "res/styles.xml"),
    ("app/src/main/res/drawable/ic_stat.xml", "res/ic_stat.xml"),
    ("app/src/main/res/xml/file_paths.xml", "res/file_paths.xml"),
    ("tools/patch.py", "patch.py"),
    ("tools/sounds.py", "sounds.py"),
    ("tools/android.js", "android.js"),
] + [(f"app/src/main/java/com/grabbyapp/studybuddy/{p.name}", f"java/{p.name}")
     for p in sorted((SRC / "java").glob("*.java"))]


def heredoc(dest, text, tag):
    lines = [f"cat > {dest} <<'{tag}'"] + text.rstrip("\n").split("\n") + [tag]
    return "\n".join((IND + l) if l.strip() else "" for l in lines)


blocks = []
for i, (dest, src) in enumerate(FILES):
    text = (SRC / src).read_text(encoding="utf-8")
    tag = f"SB_FILE_{i}_END"
    assert tag not in text
    blocks.append(heredoc(dest, text, tag))
project_files = "\n\n".join(blocks)

GRADLE = r'''
          cat > settings.gradle <<'SB_END'
          pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
          dependencyResolutionManagement { repositories { google(); mavenCentral() } }
          rootProject.name = "StudyBuddy"
          include ':app'
          SB_END

          cat > build.gradle <<'SB_END'
          plugins { id 'com.android.application' version '8.5.2' apply false }
          SB_END

          cat > gradle.properties <<'SB_END'
          android.useAndroidX=true
          org.gradle.jvmargs=-Xmx3g
          SB_END

          cat > app/build.gradle <<SB_END
          plugins { id 'com.android.application' }
          android {
            namespace 'com.grabbyapp.studybuddy'
            compileSdk 34
            defaultConfig {
              applicationId 'com.grabbyapp.studybuddy'
              minSdk 24
              targetSdk 34
              versionCode ${VERSION_CODE}
              versionName '${VERSION_NAME}'
            }
            signingConfigs {
              release {
                storeFile file(System.getenv('KS_PATH'))
                storePassword System.getenv('KS_PASS')
                keyAlias 'studybuddy'
                keyPassword System.getenv('KS_PASS')
              }
            }
            buildTypes {
              release { minifyEnabled false; signingConfig signingConfigs.release }
            }
            compileOptions {
              sourceCompatibility JavaVersion.VERSION_17
              targetCompatibility JavaVersion.VERSION_17
            }
            lint { checkReleaseBuilds false; abortOnError false }
          }
          dependencies {
            implementation 'androidx.webkit:webkit:1.11.0'
            implementation 'androidx.core:core:1.13.1'
          }
          SB_END
'''.strip("\n")

FONTS = r'''
          python3 - <<'SB_END'
          import re, urllib.request, pathlib
          ua = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36"}
          url = "https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap"
          css = urllib.request.urlopen(urllib.request.Request(url, headers=ua)).read().decode()
          out = pathlib.Path("app/src/main/assets/www/vendor/fonts"); out.mkdir(parents=True, exist_ok=True)
          for i, u in enumerate(dict.fromkeys(re.findall(r"url\((https://fonts\.gstatic\.com/[^)]+)\)", css))):
              (out / f"f{i}.woff2").write_bytes(urllib.request.urlopen(urllib.request.Request(u, headers=ua)).read())
              css = css.replace(u, f"fonts/f{i}.woff2")
          pathlib.Path("app/src/main/assets/www/vendor/fonts.css").write_text(css)
          print("fonts:", len(list(out.iterdir())))
          SB_END
'''.strip("\n")

WORKFLOW = f'''name: Build Study Buddy APK

# Builds the real Study Buddy Android app: every app file is packed inside the APK.
# The app files are downloaded from the live site during the build, so no app code is stored here.

on:
  workflow_dispatch:
  push:
    paths:
      - .github/workflows/build-apk.yml

permissions:
  contents: write

env:
  SITE: https://grabbyapp.github.io/studybuddy-app/app
  VERSION_NAME: "2.9.4"
  VERSION_CODE: "16"

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.9"

      - name: Write the Android app source
        run: |
          mkdir -p sb/tools sb/app/src/main/java/com/grabbyapp/studybuddy sb/app/src/main/res/{{values,drawable,xml}} sb/app/src/main/assets/www/vendor/tesseract/lang
          cd sb

{project_files}

{GRADLE}

      - name: Pack the Study Buddy app files into the APK
        working-directory: sb
        run: |
          set -e
          W=app/src/main/assets/www
          base64 -d <<'SB_WWW_TAR_END' | tar -xzf - -C "$W"
{www_b64}
          SB_WWW_TAR_END
          cp tools/android.js "$W/android.js"

          get() {{ out="$1"; shift; for u in "$@"; do curl -fsSL --retry 3 "$u" -o "$out" && return 0; done; echo "Could not download $out"; exit 1; }}
          V=$W/vendor
          get $V/supabase.js https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js
          get $V/pdf.min.js https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js
          get $V/pdf.worker.min.js https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js
          get $V/jszip.min.js https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js
          get $V/qrcode.js https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js
          get $V/tesseract/tesseract.min.js https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js
          get $V/tesseract/worker.min.js https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js
          for c in tesseract-core-simd-lstm.wasm.js tesseract-core-lstm.wasm.js; do
            get $V/tesseract/$c https://cdn.jsdelivr.net/npm/tesseract.js-core@5/$c https://unpkg.com/tesseract.js-core@5/$c
          done
          get $V/tesseract/lang/eng.traineddata.gz \\
            https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz \\
            https://tessdata.projectnaptha.com/4.0.0_best/eng.traineddata.gz \\
            https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz

{FONTS}

          python3 tools/patch.py $W
          mkdir -p app/src/main/res/raw && python3 tools/sounds.py app/src/main/res/raw && ls -l app/src/main/res/raw
          grep -q 'window.Supabase\\|createClient' $V/supabase.js
          du -sh $W; find $W -type f | sort

      - name: Make the app icons
        working-directory: sb
        run: |
          sudo apt-get update -qq && sudo apt-get install -y -qq librsvg2-bin
          res=app/src/main/res
          for d in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
            name=${{d%%:*}}; size=${{d##*:}}
            mkdir -p $res/mipmap-$name
            rsvg-convert -w $size -h $size app/src/main/assets/www/icon.svg -o $res/mipmap-$name/ic_launcher.png
          done
          rsvg-convert -w 192 -h 192 app/src/main/assets/www/icon.svg -o app/src/main/assets/www/icon-192.png
          rsvg-convert -w 512 -h 512 app/src/main/assets/www/icon.svg -o app/src/main/assets/www/icon-512.png

      - name: Load the permanent signing key
        env:
          KEYSTORE_B64: ${{{{ secrets.KEYSTORE_B64 }}}}
          KEYSTORE_PASSWORD: ${{{{ secrets.KEYSTORE_PASSWORD }}}}
        run: |
          # Every release must use the same key, or phones refuse to update. No key = no build.
          if [ -z "$KEYSTORE_B64" ] || [ -z "$KEYSTORE_PASSWORD" ]; then
            echo "::error::Add the KEYSTORE_B64 and KEYSTORE_PASSWORD secrets to the repository first."
            exit 1
          fi
          # ignore spaces / line breaks that sneak in when the secrets are pasted
          B=$(printf '%s' "$KEYSTORE_B64" | tr -d '[:space:]')
          P=$(printf '%s' "$KEYSTORE_PASSWORD" | tr -d '[:space:]')
          if [ ${{#P}} -gt 200 ] && [ ${{#B}} -lt 200 ]; then
            echo "The two secrets look swapped, using them the other way round."
            T="$B"; B="$P"; P="$T"
          fi
          echo "Key text: ${{#B}} characters (expected 3584). Password: ${{#P}} characters (expected 32)."
          if ! printf '%s' "$B" | base64 -d > release.keystore 2>/dev/null; then
            echo "::error::KEYSTORE_B64 is not the text from KEYSTORE_B64.txt. Paste it again."; exit 1
          fi
          if ! keytool -list -keystore release.keystore -storepass "$P" >/dev/null 2>&1; then
            echo "::error::The key and the password don't match. Re-paste KEYSTORE_PASSWORD from KEYSTORE_PASSWORD.txt."; exit 1
          fi
          KS_PASS="$P"
          echo "::add-mask::$KS_PASS"
          echo "KS_PASS=$KS_PASS" >> $GITHUB_ENV
          echo "KS_PATH=$PWD/release.keystore" >> $GITHUB_ENV
          keytool -list -v -keystore release.keystore -storepass "$KS_PASS" -alias studybuddy | grep 'SHA256:'

      - name: Build the APK
        working-directory: sb
        run: |
          gradle --no-daemon assembleRelease
          cp app/build/outputs/apk/release/app-release.apk ../StudyBuddy.apk
          cd .. && ls -l StudyBuddy.apk
          unzip -l StudyBuddy.apk | grep -c 'assets/www/'

      - name: Publish the release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: v${{{{ env.VERSION_NAME }}}}
          name: Study Buddy ${{{{ env.VERSION_NAME }}}}
          make_latest: "true"
          body: |
            Study Buddy for Android, the full app. Everything is inside the APK and runs on your phone.
            Download **StudyBuddy.apk** below and open it on your phone.
            New in 2.9.4:
            - Sign up with first name, last name, middle initial, course, and year level.
            - Bulk paste notes: add many Question - Answer cards at once (individual add/edit still there).
            - Photo scanning is more reliable: CDN fallback, live progress, and a 3-minute timeout instead of hanging at 2%.
            - Fixed a sync bug that could stop the app from loading a profile, and kept everything student-only.
            - XP Levels, Study Coins, Buddy Evolution (4 paths & 4 stages), Weekly Challenges, and full 16-Achievement Gallery (Common/Rare/Epic/Legendary).
            - Smart Study Planner (tasks, subtasks, priority, due dates) + Study Rescue step-by-step timer + Dream Mode nightly journal.
            - Personal Study Notes (autosave, tags, local summary, 1-tap Make Flashcards) + Brain Vault unified search + Memory Revival hub.
            - Study Universe (Knowledge Galaxy subject planets) + customizable cozy Grabby's Study Room + Ghost Mode distraction-free timer.
            - Focus Center upgraded with 11 offline Web Audio soundscapes, ambient volume slider, custom durations & session tags.
            - Study Friends hub (friend code, local demo buddies, classmate challenges & deck sharing) + Admin Announcements, App Controls & Activity filters.
            - 100% locked to Study Buddy's original cartoon blue-and-white theme!
            If you already have 2.2.0 or newer, the app offers this update by itself and installs it over the old one. Coming from 2.1.0 or older: uninstall first, one last time.
          files: StudyBuddy.apk
'''

targets = [
    ROOT / "build-apk.yml",
    ROOT / "github-download-page" / ".github" / "workflows" / "build-apk.yml",
]
for out in targets:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(WORKFLOW, encoding="utf-8", newline="\n")
    print(f"wrote {out} ({len(WORKFLOW)} bytes)")
