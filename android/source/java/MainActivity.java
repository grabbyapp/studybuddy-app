package com.grabbyapp.studybuddy;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Locale;

/** Study Buddy: the whole app is stored inside the APK (assets/www) and runs on the phone. */
public class MainActivity extends Activity {
    static final String ASSET_HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + ASSET_HOST + "/assets/www/index.html";
    static final String SITE_HOST = "melodic-mousse-4aeab3.netlify.app";
    static final int REQ_FILES = 1, REQ_NOTIF = 2, REQ_RINGTONE = 3, REQ_CAMERA = 4;
    static volatile boolean visible = false;

    WebView web;
    WebViewAssetLoader loader;
    ValueCallback<Uri[]> fileCallback;
    Uri cameraUri;
    PermissionRequest pendingCameraReq;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Notifier.createChannels(this);
        AlarmScheduler.scheduleAll(this);
        ReminderScheduler.schedule(this, false);

        loader = new WebViewAssetLoader.Builder()
                .setDomain(ASSET_HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#EFF6FF"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " StudyBuddyApp/2");

        web.addJavascriptInterface(new Bridge(this), "AndroidApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (ASSET_HOST.equals(u.getHost())) return false;
                String local = localFor(u);
                if (local != null) { view.loadUrl(local); return true; }
                openExternal(u);
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                return chooseFiles(callback, params);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handleWebPermission(request));
            }
        });

        web.loadUrl(startUrl(getIntent()));

        // first launch: ask for notifications right away (alarms and reminders need them)
        SharedPreferences app = getSharedPreferences("app", MODE_PRIVATE);
        if (!app.getBoolean("firstAsk", false)) {
            app.edit().putBoolean("firstAsk", true).apply();
            web.postDelayed(this::requestNotifPermission, 1500);
        }
    }

    /** A Study Buddy web link (like a shared deck) opens inside the app. */
    static String localFor(Uri u) {
        if (u == null || !SITE_HOST.equals(u.getHost())) return null;
        String frag = u.getFragment();
        return HOME + (frag != null && !frag.isEmpty() ? "#" + frag : "");
    }

    String startUrl(Intent intent) {
        String route = intent != null ? intent.getStringExtra("route") : null;
        if (route != null && !route.isEmpty()) return HOME + "#" + route;
        String local = intent != null ? localFor(intent.getData()) : null;
        return local != null ? local : HOME;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String route = intent.getStringExtra("route");
        if (route != null && !route.isEmpty()) { web.loadUrl(HOME + "#" + route); return; }
        String local = localFor(intent.getData());
        if (local != null) web.loadUrl(local);
    }

    @Override
    protected void onResume() {
        super.onResume(); visible = true;
        if (web != null) { web.onResume(); web.evaluateJavascript("window.__sbResume && window.__sbResume()", null); }
        Updater.resume(this);
        if (web != null) web.postDelayed(() -> { if (visible) Updater.check(this, false); }, 4000);
    }

    @Override
    protected void onPause() { visible = false; stopPreview(); stopSpeak(); if (web != null) web.onPause(); super.onPause(); }

    @Override
    protected void onDestroy() {
        stopSpeak();
        if (tts != null) { try { tts.shutdown(); } catch (Exception ignored) { } tts = null; }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    void openExternal(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
        catch (ActivityNotFoundException e) { /* nothing can open it */ }
    }

    // ---------------------------------------------------------------- files and camera
    boolean chooseFiles(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        fileCallback = callback;
        cameraUri = null;

        boolean images = false, anyType = false;
        ArrayList<String> mimes = new ArrayList<>();
        for (String a : params.getAcceptTypes()) {
            if (a == null) continue;
            for (String t : a.split(",")) {
                t = t.trim().toLowerCase();
                if (t.isEmpty()) continue;
                if (t.startsWith(".")) {
                    String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1));
                    if (m != null) mimes.add(m); else anyType = true;
                    if (m != null && m.startsWith("image/")) images = true;
                } else {
                    mimes.add(t);
                    if (t.startsWith("image")) images = true;
                }
            }
        }

        try {
            if (params.isCaptureEnabled() && images) {
                File dir = new File(getCacheDir(), "camera");
                dir.mkdirs();
                File photo = new File(dir, "photo_" + System.currentTimeMillis() + ".jpg");
                cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".files", photo);
                Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(cam, REQ_FILES);
                return true;
            }
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            if (mimes.isEmpty() || anyType) pick.setType("*/*");
            else if (mimes.size() == 1) pick.setType(mimes.get(0));
            else { pick.setType("*/*"); pick.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0])); }
            if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            startActivityForResult(Intent.createChooser(pick, "Choose files"), REQ_FILES);
            return true;
        } catch (Exception e) {
            fileCallback = null;
            cameraUri = null;
            return false;
        }
    }

    // ---------------------------------------------------------------- alarm sounds
    MediaPlayer preview;

    void pickRingtone() {
        Intent i = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM | RingtoneManager.TYPE_RINGTONE | RingtoneManager.TYPE_NOTIFICATION);
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Alarm sound");
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        try { startActivityForResult(i, REQ_RINGTONE); } catch (Exception ignored) { }
    }

    void previewSound(String id) {
        stopPreview();
        try {
            preview = new MediaPlayer();
            preview.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            preview.setDataSource(this, AlarmStore.soundUri(this, id));
            preview.setLooping(true);
            preview.prepare();
            preview.start();
            web.postDelayed(this::stopPreview, 4000);
        } catch (Exception ignored) { stopPreview(); }
    }

    void stopPreview() {
        try { if (preview != null) { preview.stop(); preview.release(); } } catch (Exception ignored) { }
        preview = null;
    }

    // ---------------------------------------------------------------- native TTS for Commute Audio Mode
    TextToSpeech tts;
    boolean ttsReady = false;
    String pendingSpeak = null;
    float pendingRate = 1.0f;

    void speakText(String text, float rate) {
        if (text == null || text.trim().isEmpty()) { notifyTtsDone(); return; }
        final float r = Math.max(0.6f, Math.min(1.6f, rate));
        if (tts == null) {
            pendingSpeak = text;
            pendingRate = r;
            tts = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    ttsReady = true;
                    try { tts.setLanguage(Locale.US); } catch (Exception ignored) { }
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) { }
                        @Override public void onDone(String id) { notifyTtsDone(); }
                        @Override public void onError(String id) { notifyTtsDone(); }
                    });
                    if (pendingSpeak != null) {
                        String p = pendingSpeak; float pr = pendingRate; pendingSpeak = null;
                        runOnUiThread(() -> speakNow(p, pr));
                    }
                } else {
                    pendingSpeak = null;
                    notifyTtsDone();
                }
            });
            return;
        }
        if (!ttsReady) { pendingSpeak = text; pendingRate = r; return; }
        speakNow(text, r);
    }

    private void speakNow(String text, float rate) {
        if (tts == null || !ttsReady) { notifyTtsDone(); return; }
        try {
            tts.setSpeechRate(rate);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "sb_" + System.currentTimeMillis());
        } catch (Exception e) { notifyTtsDone(); }
    }

    void stopSpeak() {
        pendingSpeak = null;
        try { if (tts != null) tts.stop(); } catch (Exception ignored) { }
    }

    void notifyTtsDone() {
        if (web != null) web.post(() -> web.evaluateJavascript("window.__ttsDone && window.__ttsDone()", null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_RINGTONE) {
            if (resultCode == RESULT_OK && data != null) {
                Uri uri = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
                if (uri != null) {
                    String name = "Phone sound";
                    try { Ringtone r = RingtoneManager.getRingtone(this, uri); if (r != null) name = r.getTitle(this); } catch (Exception ignored) { }
                    web.evaluateJavascript("window.__ringtonePicked && window.__ringtonePicked(" + JSONObject.quote(uri.toString()) + "," + JSONObject.quote(name) + ")", null);
                }
            }
            return;
        }
        if (requestCode != REQ_FILES) { super.onActivityResult(requestCode, resultCode, data); return; }
        Uri[] result = null;
        if (resultCode == RESULT_OK) {
            if (cameraUri != null) {
                result = new Uri[]{cameraUri};
            } else if (data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    result = new Uri[clip.getItemCount()];
                    for (int i = 0; i < result.length; i++) result[i] = clip.getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
        }
        if (fileCallback != null) fileCallback.onReceiveValue(result);
        fileCallback = null;
        cameraUri = null;
    }

    // ---------------------------------------------------------------- notification permission
    String notifState() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return "granted";
            return getSharedPreferences("app", MODE_PRIVATE).getBoolean("askedNotif", false) ? "denied" : "default";
        }
        return Notifier.enabled(this) ? "granted" : "denied";
    }

    void requestNotifPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            SharedPreferences.Editor e = getSharedPreferences("app", MODE_PRIVATE).edit();
            e.putBoolean("askedNotif", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        } else {
            sendPermState();
        }
    }

    void handleWebPermission(PermissionRequest request) {
        if (request == null) return;
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    if (pendingCameraReq != null) { try { pendingCameraReq.deny(); } catch (Exception ignored) { } }
                    pendingCameraReq = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                }
                return;
            }
        }
        request.deny();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_NOTIF) { sendPermState(); return; }
        if (requestCode == REQ_CAMERA) {
            boolean ok = grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingCameraReq != null) {
                try {
                    if (ok) pendingCameraReq.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    else pendingCameraReq.deny();
                } catch (Exception ignored) { }
                pendingCameraReq = null;
            }
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    void sendPermState() {
        final String st = notifState();
        web.post(() -> web.evaluateJavascript("window.__notifPermResult && window.__notifPermResult('" + st + "')", null));
    }
}
