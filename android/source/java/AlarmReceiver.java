package com.grabbyapp.studybuddy;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android calls this at the alarm time: start ringing (even if the app is closed). */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        long time = intent.getLongExtra("time", System.currentTimeMillis());
        try {
            AlarmService.start(c, time, 0, false);
        } catch (Exception e) {
            // Android refused to start the ringing service from the background:
            // show the full-screen alarm notification; the alarm screen starts the ringing.
            AlarmStore.sp(c).edit().putLong("cur_time", time).putBoolean("cur_test", false)
                    .putInt("cur_need", AlarmStore.sp(c).getInt("need", 3)).putLong("cur_fired", System.currentTimeMillis())
                    .putBoolean("active", true).apply();
            Notifier.alarmFallback(c);
        }
    }
}
