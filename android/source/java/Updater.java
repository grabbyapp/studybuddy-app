package com.grabbyapp.studybuddy;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Checks GitHub for a newer Study Buddy, downloads it and installs it over the current app.
 * Updates install in place (no uninstall, nothing lost) because every release is signed with the same key.
 */
public class Updater {
    static final String LATEST = "https://api.github.com/repos/grabbyapp/studybuddy-app/releases/latest";
    static final long AUTO_EVERY_MS = 6L * 60 * 60 * 1000;   // automatic check at most every 6 hours

    static boolean busy;
    static File pendingApk;                                   // waiting for "install unknown apps" permission
    static String pendingSha;                                 // sha256 hex of pendingApk, when GitHub supplied one

    static SharedPreferences prefs(Activity a) { return a.getSharedPreferences("updates", Activity.MODE_PRIVATE); }

    static String currentVersion(Activity a) {
        try {
            PackageInfo p = a.getPackageManager().getPackageInfo(a.getPackageName(), 0);
            return p.versionName == null ? "0" : p.versionName;
        } catch (Exception e) { return "0"; }
    }

    /** true when version a is newer than version b ("2.10.0" > "2.9.3"). */
    static boolean newer(String a, String b) {
        String[] x = a.replaceAll("[^0-9.]", "").split("\\.");
        String[] y = b.replaceAll("[^0-9.]", "").split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length && !x[i].isEmpty() ? Integer.parseInt(x[i]) : 0;
            int q = i < y.length && !y[i].isEmpty() ? Integer.parseInt(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }

    /** manual = the user tapped "Check for updates" (always answers, ignores "later"). */
    public static void check(Activity a, boolean manual) {
        if (busy) return;
        SharedPreferences sp = prefs(a);
        long now = System.currentTimeMillis();
        if (!manual && now - sp.getLong("lastCheck", 0) < AUTO_EVERY_MS) return;
        sp.edit().putLong("lastCheck", now).apply();
        busy = true;
        Handler ui = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(LATEST).openConnection();
                c.setConnectTimeout(10000); c.setReadTimeout(15000);
                c.setRequestProperty("Accept", "application/vnd.github+json");
                c.setRequestProperty("User-Agent", "StudyBuddy-Android");
                if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
                    String line; while ((line = r.readLine()) != null) sb.append(line);
                }
                JSONObject rel = new JSONObject(sb.toString());
                String latest = rel.optString("tag_name", "").replaceFirst("^v", "");
                String url = null, sha = ""; long size = 0;
                JSONArray assets = rel.optJSONArray("assets");
                for (int i = 0; assets != null && i < assets.length(); i++) {
                    JSONObject as = assets.getJSONObject(i);
                    if (as.optString("name").endsWith(".apk")) {
                        url = as.optString("browser_download_url");
                        size = as.optLong("size");
                        String digest = as.optString("digest", "");
                        if (digest.startsWith("sha256:")) sha = digest.substring(7).trim();
                        break;
                    }
                }
                String notes = rel.optString("body", "");
                String cur = currentVersion(a);
                final String fUrl = url, fSha = sha; final long fSize = size;
                ui.post(() -> {
                    busy = false;
                    if (a.isFinishing()) return;
                    if (fUrl != null && newer(latest, cur)) {
                        if (!manual && latest.equals(sp.getString("later", ""))
                                && System.currentTimeMillis() - sp.getLong("laterAt", 0) < 24L * 60 * 60 * 1000) return;
                        offer(a, latest, cur, fUrl, fSize, notes, fSha);
                    } else if (manual) {
                        Toast.makeText(a, "You have the newest Study Buddy (" + cur + ") 🎉", Toast.LENGTH_LONG).show();
                    }
                });
            } catch (Exception e) {
                ui.post(() -> {
                    busy = false;
                    if (manual) Toast.makeText(a, "Couldn't check for updates. Check your internet.", Toast.LENGTH_LONG).show();
                });
            }
        }).start();
    }

    static void offer(Activity a, String latest, String cur, String url, long size, String notes, String sha) {
        String mb = size > 0 ? String.format(" (%.1f MB)", size / 1048576.0) : "";
        String msg = "Grabby has a new version for you! 🎓\n\nYou have " + cur + ". New: " + latest + mb + ".\n\n"
                + "It installs over this one. Your decks, progress and settings stay.";
        String first = notes.split("\n")[0].trim();
        if (!first.isEmpty() && first.length() < 240) msg += "\n\n" + first;
        new AlertDialog.Builder(a)
                .setTitle("Update available ✨")
                .setMessage(msg)
                .setPositiveButton("Update now", (d, w) -> download(a, latest, url, size, sha))
                .setNegativeButton("Later", (d, w) -> prefs(a).edit()
                        .putString("later", latest).putLong("laterAt", System.currentTimeMillis()).apply())
                .show();
    }

    static void download(Activity a, String version, String url, long size, String sha) {
        LinearLayout box = new LinearLayout(a);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (20 * a.getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad / 2);
        TextView label = new TextView(a);
        label.setText("Downloading Study Buddy " + version + "…");
        ProgressBar bar = new ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        box.addView(label); box.addView(bar);
        AlertDialog dlg = new AlertDialog.Builder(a).setTitle("Updating").setView(box).setCancelable(false).show();
        Handler ui = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            File dir = new File(a.getCacheDir(), "updates");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            dir.mkdirs();
            File out = new File(dir, "StudyBuddy-" + version + ".apk");
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(15000); c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", "StudyBuddy-Android");
                // GitHub sends release files from another address: follow that hop by hand
                int code = c.getResponseCode();
                for (int hops = 0; (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && hops < 5; hops++) {
                    String next = c.getHeaderField("Location");
                    c.disconnect();
                    c = (HttpURLConnection) new URL(new URL(url), next).openConnection();
                    c.setConnectTimeout(15000); c.setReadTimeout(30000);
                    code = c.getResponseCode();
                }
                if (code != 200) throw new Exception("HTTP " + code);
                long total = c.getContentLengthLong() > 0 ? c.getContentLengthLong() : size;
                long got = 0; int lastPct = -1;
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024]; int n;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n); got += n;
                        if (total > 0) {
                            int pct = (int) (got * 100 / total);
                            if (pct != lastPct) { lastPct = pct; ui.post(() -> bar.setProgress(pct)); }
                        }
                    }
                }
                if (size > 0 && out.length() != size) throw new Exception("incomplete download");
                if (sha != null && !sha.isEmpty()) {
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    byte[] hash;
                    try (InputStream in = new FileInputStream(out)) {
                        byte[] buf = new byte[64 * 1024]; int n;
                        while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
                        hash = md.digest();
                    }
                    StringBuilder hex = new StringBuilder(hash.length * 2);
                    char[] digits = "0123456789abcdef".toCharArray();
                    for (byte b : hash) {
                        hex.append(digits[(b >> 4) & 0x0f]).append(digits[b & 0x0f]);
                    }
                    if (!sha.equalsIgnoreCase(hex.toString())) throw new Exception("SHA-256 mismatch");
                }
                ui.post(() -> { dlg.dismiss(); install(a, out, sha); });
            } catch (Exception e) {
                out.delete();
                ui.post(() -> {
                    dlg.dismiss();
                    new AlertDialog.Builder(a).setTitle("Download stopped")
                            .setMessage("The update couldn't download. Check your internet and try again.")
                            .setPositiveButton("Try again", (d, w) -> download(a, version, url, size, sha))
                            .setNegativeButton("Later", null).show();
                });
            }
        }).start();
    }

    static void install(Activity a, File apk, String sha) {
        if (Build.VERSION.SDK_INT >= 26 && !a.getPackageManager().canRequestPackageInstalls()) {
            pendingApk = apk;
            pendingSha = sha;
            new AlertDialog.Builder(a)
                    .setTitle("One-time permission")
                    .setMessage("To install updates, allow Study Buddy to install apps.\n\nOn the next screen turn on \"Allow from this source\", then come back.")
                    .setPositiveButton("Open settings", (d, w) -> {
                        try {
                            a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + a.getPackageName())));
                        } catch (Exception e) {
                            a.startActivity(new Intent(Settings.ACTION_SETTINGS));
                        }
                    })
                    .setNegativeButton("Later", null).show();
            return;
        }
        pendingApk = null;
        pendingSha = null;
        try {
            Uri uri = FileProvider.getUriForFile(a, a.getPackageName() + ".files", apk);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            a.startActivity(i);
        } catch (Exception e) {
            Toast.makeText(a, "Couldn't open the installer: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    /** Called from onResume: finish an install that was waiting for the permission. */
    public static void resume(Activity a) {
        if (pendingApk != null && pendingApk.exists()
                && (Build.VERSION.SDK_INT < 26 || a.getPackageManager().canRequestPackageInstalls())) {
            install(a, pendingApk, pendingSha);
        }
    }
}
