package com.grabbyapp.studybuddy;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** Functions the app's JavaScript can call (window.AndroidApp). */
public class Bridge {
    private final MainActivity a;

    Bridge(MainActivity activity) { a = activity; }

    @JavascriptInterface
    public void showNotification(String title, String body) {
        String channel = title != null && title.contains("⏰") ? Notifier.CH_ALARM : Notifier.CH_GENERAL;
        Notifier.show(a, channel, title, body, 2000 + (int) (System.currentTimeMillis() % 1000));
    }

    @JavascriptInterface
    public String notificationPermission() { return a.notifState(); }

    @JavascriptInterface
    public void requestNotificationPermission() { a.runOnUiThread(a::requestNotifPermission); }

    /** JSON list of alarm times (milliseconds). They ring even when the app is closed. */
    @JavascriptInterface
    public void scheduleAlarms(String json) {
        AlarmScheduler.save(a, json);
        AlarmScheduler.scheduleAll(a);
    }

    @JavascriptInterface
    public void vibrate(String json) {
        try {
            Vibrator v = (Vibrator) a.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            String s = json == null ? "" : json.trim();
            if (s.startsWith("[")) {
                JSONArray arr = new JSONArray(s);
                if (arr.length() == 0) { v.cancel(); return; }
                long[] pattern = new long[arr.length() + 1];
                pattern[0] = 0;
                for (int i = 0; i < arr.length(); i++) pattern[i + 1] = Math.max(0, arr.optLong(i, 0));
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
                else v.vibrate(pattern, -1);
            } else {
                long ms = (long) Double.parseDouble(s.isEmpty() ? "0" : s);
                if (ms <= 0) { v.cancel(); return; }
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                else v.vibrate(ms);
            }
        } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void share(String title, String text, String url) {
        String body = ((text == null ? "" : text) + " " + (url == null ? "" : url)).trim();
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
        send.putExtra(Intent.EXTRA_TEXT, body);
        a.runOnUiThread(() -> a.startActivity(Intent.createChooser(send, "Share")));
    }

    @JavascriptInterface
    public void openUrl(String url) {
        a.runOnUiThread(() -> a.openExternal(Uri.parse(url)));
    }

    /** Saves a file the app "downloads" (like My Data export) into the phone's Downloads folder. */
    @JavascriptInterface
    public String saveFile(String name, String mime, String base64) {
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            String safe = name == null || name.isEmpty() ? "studybuddy-file" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                v.put(MediaStore.Downloads.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(MediaStore.Downloads.IS_PENDING, 1);
                ContentResolver r = a.getContentResolver();
                Uri u = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) throw new Exception("no uri");
                try (OutputStream o = r.openOutputStream(u)) { o.write(data); }
                v.clear();
                v.put(MediaStore.Downloads.IS_PENDING, 0);
                r.update(u, v, null, null);
            } else {
                File dir = a.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new Exception("no folder");
                dir.mkdirs();
                try (FileOutputStream o = new FileOutputStream(new File(dir, safe))) { o.write(data); }
            }
            a.runOnUiThread(() -> Toast.makeText(a, "Saved to Downloads: " + safe, Toast.LENGTH_LONG).show());
            return "ok";
        } catch (Exception e) {
            a.runOnUiThread(() -> Toast.makeText(a, "Could not save the file", Toast.LENGTH_LONG).show());
            return "error";
        }
    }

    // ---------------------------------------------------------------- phone alarm
    /** Questions for the alarm screen, made from the student's own cards. */
    @JavascriptInterface
    public void setAlarmCards(String json) { AlarmStore.setCards(a, json); }

    /** {need, sound, loud, name} */
    @JavascriptInterface
    public void setAlarmConfig(String json) { AlarmStore.setConfig(a, json); }

    /** Ring now (test button, or an alarm that is due while the app is open). */
    @JavascriptInterface
    public void startAlarm(String json) {
        long time = System.currentTimeMillis(); int need = 0; boolean test = false;
        try { JSONObject o = new JSONObject(json); time = o.optLong("time", time); need = o.optInt("need", 0); test = o.optBoolean("test", false); } catch (Exception ignored) { }
        final long t = time; final int n = need; final boolean tst = test;
        a.runOnUiThread(() -> { try { AlarmService.start(a, t, n, tst); } catch (Exception e) { Notifier.alarmFallback(a); } });
    }

    /** Alarms answered on the alarm screen since the app last asked. */
    @JavascriptInterface
    public String takeAlarmResults() { return AlarmStore.takeResults(a); }

    @JavascriptInterface
    public void pickRingtone() { a.runOnUiThread(a::pickRingtone); }

    @JavascriptInterface
    public void previewSound(String id) { a.runOnUiThread(() -> a.previewSound(id)); }

    @JavascriptInterface
    public void stopPreview() { a.runOnUiThread(a::stopPreview); }

    /** Is the phone set up so the alarm always rings? */
    @JavascriptInterface
    public String alarmHealth() {
        try {
            JSONObject o = new JSONObject();
            o.put("notifications", Notifier.allowed(a) && Notifier.enabled(a));
            AlarmManager am = a.getSystemService(AlarmManager.class);
            o.put("exact", Build.VERSION.SDK_INT < 31 || (am != null && am.canScheduleExactAlarms()));
            NotificationManager nm = a.getSystemService(NotificationManager.class);
            o.put("fullscreen", Build.VERSION.SDK_INT < 34 || (nm != null && nm.canUseFullScreenIntent()));
            PowerManager pm = (PowerManager) a.getSystemService(Context.POWER_SERVICE);
            o.put("battery", pm == null || pm.isIgnoringBatteryOptimizations(a.getPackageName()));
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    /** Opens the phone setting that fixes one item of alarmHealth(). */
    @JavascriptInterface
    public void fixAlarm(String which) {
        a.runOnUiThread(() -> {
            Uri pkg = Uri.parse("package:" + a.getPackageName());
            Intent i = null;
            if ("notifications".equals(which)) {
                if (Build.VERSION.SDK_INT >= 33 && !Notifier.allowed(a)) { a.requestNotifPermission(); return; }
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName());
            } else if ("exact".equals(which) && Build.VERSION.SDK_INT >= 31) {
                i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
            } else if ("fullscreen".equals(which) && Build.VERSION.SDK_INT >= 34) {
                i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg);
            } else if ("battery".equals(which)) {
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
            }
            if (i == null) i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
            try { a.startActivity(i); }
            catch (Exception e) { try { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)); } catch (Exception ignored) { } }
        });
    }

    // ---------------------------------------------------------------- study reminders
    @JavascriptInterface
    public void setReminders(String items, String settings) { ReminderScheduler.save(a, items, settings); }

    @JavascriptInterface
    public String appVersion() {
        try { return a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
    }

    /** "Check for updates" button in Settings. */
    @JavascriptInterface
    public void checkUpdate() { a.runOnUiThread(() -> Updater.check(a, true)); }

    // ---------------------------------------------------------------- Commute Audio Mode TTS
    @JavascriptInterface
    public void speak(String text, double rate) { a.runOnUiThread(() -> a.speakText(text, (float) rate)); }

    @JavascriptInterface
    public void stopSpeak() { a.runOnUiThread(a::stopSpeak); }
}
