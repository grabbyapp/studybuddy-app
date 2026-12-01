// ============================================================
// OPTIONAL: real phone alarms when the app is CLOSED (Android / iPhone app).
//
// A web app can only ring while it is open. To ring when it's closed, wrap the
// app with Capacitor (free) and schedule local notifications ahead of time.
//
// Setup (in the project folder, on your computer):
//   npm init -y
//   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/local-notifications
//   npx cap init "Study Buddy" com.yourschool.studybuddy --web-dir app
//   npx cap add android
//   copy this file into app/ and add to app.js:   import { scheduleNativeAlarms } from './native-alarms.js';
//   then call scheduleNativeAlarms(P, db.userId()) after login and after saving alarm settings.
//   npx cap sync && npx cap open android      (build the APK in Android Studio)
// ============================================================
import { upcoming } from './alarm.js';

export async function scheduleNativeAlarms(profile, userId) {
  const cap = window.Capacitor;
  if (!cap?.isNativePlatform?.()) return; // running as a normal website — skip
  const { LocalNotifications } = cap.Plugins;

  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') return;

  // Android needs a channel for alarm sound + vibration
  await LocalNotifications.createChannel?.({
    id: 'study-alarm', name: 'Surprise study alarm', importance: 5, visibility: 1, vibration: true, sound: 'alarm.wav',
  });

  // Replace whatever was scheduled before
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });

  // Schedule the random times for the next 7 days (same times the app uses)
  const times = upcoming(profile, userId, 7);
  await LocalNotifications.schedule({
    notifications: times.map((t, i) => ({
      id: 1000 + i,
      title: '⏰ Surprise study time!',
      body: 'Open Study Buddy and answer 3 cards to stop the alarm.',
      schedule: { at: t, allowWhileIdle: true },
      channelId: 'study-alarm',
      extra: { alarmAt: t.toISOString() },
    })),
  });
}
