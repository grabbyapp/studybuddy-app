# Study Buddy – Android app (v2.9.0)

This is a **custom WebView wrapper**, not Capacitor. The web app lives in `../app/`; `npm run sync:android` copies it into `source/www/`.

- `source/` – the shipped native Android project: Java WebView wrapper, manifest, resources, `patch.py`, `sounds.py` and native alarm code.
- `gen.py` / `build-apk.yml` – run `npm run gen:android` (or `python android/gen.py`) after changing `app/` to regenerate `android/build-apk.yml`. Build the APK from `source/` with that GitHub Actions workflow, or with Android Studio / Gradle (Android Studio or cmdline-tools). Share the APK directly; no Play Store account is needed.
- `github-download-page/` – the download page + README on github.com/grabbyapp/studybuddy-app, plus the build workflow (only added to GitHub while a build runs).

Alarms are scheduled natively, so they still ring when the app is closed. In-app updates verify the GitHub asset's SHA-256 digest when GitHub provides one.
