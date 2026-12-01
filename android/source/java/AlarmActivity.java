package com.grabbyapp.studybuddy;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

/**
 * The alarm screen. Shows over the lock screen, turns the screen on,
 * blocks Back and the volume buttons, and only closes after enough
 * correct answers (questions come from the student's own flashcards).
 */
public class AlarmActivity extends Activity {
    static volatile boolean visible = false;
    private WebView web;
    private boolean answered = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.parseColor("#1E3A8A"));
        getWindow().setNavigationBarColor(Color.parseColor("#1E3A8A"));

        // opened from the notification after Android restarted the app: make sure it rings
        if (!AlarmService.ringing && AlarmStore.sp(this).getBoolean("active", false)) {
            try { AlarmService.start(this, AlarmStore.sp(this).getLong("cur_time", System.currentTimeMillis()), 0, AlarmStore.sp(this).getBoolean("cur_test", false)); }
            catch (Exception ignored) { }
        }
        if (!AlarmStore.sp(this).getBoolean("active", false) && !AlarmService.ringing) { finish(); return; }

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(MainActivity.ASSET_HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#1E3A8A"));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new AlarmBridge(), "AlarmBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return loader.shouldInterceptRequest(r.getUrl()); }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !MainActivity.ASSET_HOST.equals(r.getUrl().getHost()); }
        });
        web.loadUrl("https://" + MainActivity.ASSET_HOST + "/assets/www/alarm.html");
    }

    @Override protected void onResume() { super.onResume(); visible = true; }
    @Override protected void onPause() { visible = false; super.onPause(); }

    @Override
    public void onBackPressed() {
        if (answered) { super.onBackPressed(); return; }
        Toast.makeText(this, "🔒 Answer correctly to stop the alarm!", Toast.LENGTH_SHORT).show();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (!answered && (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE)) {
            Toast.makeText(this, "🔊 Nice try! Answer to stop me 😈", Toast.LENGTH_SHORT).show();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    private void openApp(String route) {
        Intent i = new Intent(this, MainActivity.class)
                .putExtra("route", route == null ? "home" : route)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && km != null && km.isKeyguardLocked()) {
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override public void onDismissSucceeded() { startActivity(i); finishAndRemoveTask(); }
                @Override public void onDismissCancelled() { finishAndRemoveTask(); }
                @Override public void onDismissError() { startActivity(i); finishAndRemoveTask(); }
            });
        } else {
            startActivity(i);
            finishAndRemoveTask();
        }
    }

    /** Called by alarm.html */
    class AlarmBridge {
        @JavascriptInterface public String getData() { return AlarmStore.screenData(AlarmActivity.this); }

        @JavascriptInterface public void progress(int correct, int wrong) { /* the screen shows progress itself */ }

        @JavascriptInterface public void done(String json) {
            int correct = 0, total = 0, need = 0, snoozes = 0;
            try {
                JSONObject o = new JSONObject(json);
                correct = o.optInt("correct");
                total = o.optInt("total");
                need = o.optInt("need");
                snoozes = o.optInt("snoozes", 0);
            } catch (Exception ignored) { }
            // the page may be spoofed: only the Java side decides when the alarm is done
            if (need <= 0) need = AlarmStore.sp(AlarmActivity.this).getInt("cur_need", 3);
            if (need < 1 || correct < need) return; // not enough correct answers: keep ringing
            answered = true;
            AlarmStore.addResult(AlarmActivity.this, correct, total, need, snoozes);
            AlarmService.stopNow();
            AlarmScheduler.scheduleAll(AlarmActivity.this);
        }

        @JavascriptInterface public void openApp(String route) { runOnUiThread(() -> AlarmActivity.this.openApp(route)); }

        @JavascriptInterface public void close() { runOnUiThread(() -> { if (answered) finishAndRemoveTask(); }); }
    }
}
