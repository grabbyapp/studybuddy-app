"""Adapts the Study Buddy web files so they run from inside the APK.

Run from the folder that holds the app files (assets/www). Every change is checked:
if the app code changed and a patch no longer fits, the build stops with a clear error.
"""
import pathlib
import sys

SITE = "https://grabbyapp.github.io/studybuddy-app/app/"
root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")


def patch(name, old, new, count=1):
    p = root / name
    s = p.read_text(encoding="utf-8")
    n = s.count(old)
    if n != count:
        sys.exit(f"patch failed: {name}: expected {count} of {old!r}, found {n}")
    p.write_text(s.replace(old, new), encoding="utf-8")
    print(f"patched {name}: {old[:60]!r}")


# Supabase library comes from the APK instead of the internet
patch("data.js",
      "await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')",
      "await window.__loadSupabase()")
# Email links (confirm account, reset password) open the website version
patch("data.js", "location.origin + location.pathname", f"'{SITE}'", count=2)

# Share links point to the public website (they open in the app too if it is installed)
patch("app.js", "`${location.origin}${location.pathname}#import/${code}`", "`" + SITE + "#import/${code}`")
patch("app.js", "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", "vendor/qrcode.js")

# File readers bundled in the APK
patch("importer.js", "'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'", "'vendor/pdf.min.js'")
patch("importer.js", "'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'",
      "new URL('vendor/pdf.worker.min.js', location.href).href")
patch("importer.js", "'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'", "'vendor/jszip.min.js'")
patch("importer.js", "'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'", "'vendor/tesseract/tesseract.min.js'")
patch("importer.js", "worker = await T.createWorker('eng', 1, {\n      logger:",
      "worker = await T.createWorker('eng', 1, {\n"
      "      workerPath: new URL('vendor/tesseract/worker.min.js', location.href).href,\n"
      "      corePath: new URL('vendor/tesseract/', location.href).href,\n"
      "      langPath: new URL('vendor/tesseract/lang', location.href).href,\n"
      "      workerBlobURL: false,\n"
      "      logger:")

# Pages: bundled font + phone helpers (loaded before the app starts)
for page, module in (("index.html", '<script type="module" src="app.js"></script>'),
                     ("admin.html", '<script type="module" src="admin.js"></script>')):
    patch(page, "https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap", "vendor/fonts.css")
    patch(page, module, '<script src="android.js"></script>\n  ' + module)
patch("index.html", '<link rel="preconnect" href="https://fonts.googleapis.com">', "")
# The phone's alarm screen (shown over the lock screen)
patch("alarm.html", "https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap", "vendor/fonts.css")

# Remove what the web host adds to its pages (a comment and a toolbar script that cannot load in the app)
import re
for page in ("index.html", "admin.html", "alarm.html"):
    q = root / page
    t = q.read_text(encoding="utf-8")
    t2 = re.sub(r"<!-- This site is hosted on Netlify.*?-->\n?", "", t, flags=re.S)
    t2 = re.sub(r'<script[^>]*/\.netlify/scripts/[^>]*></script>\n?', "", t2)
    q.write_text(t2, encoding="utf-8")
    print(f"cleaned {page}: {len(t) - len(t2)} chars of host extras removed")

print("all patches applied")
