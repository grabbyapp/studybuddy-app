// ============================================================
// Study Buddy settings — the only file you need to edit.
// Leave SUPABASE_URL empty to run in DEMO MODE (data stays in this browser only).
// ============================================================
export const CONFIG = {
  APP_NAME: 'Study Buddy',
  APP_VERSION: '2.9.4',            // bump on every release: open apps see 'New version' and refresh
  MASCOT_NAME: 'Grabby',

  // Shown at the bottom of the login screen
  CREATOR: 'Ronie Fuentenegra',
  CREATOR_ROLE: "BSIT Student · Saint Mary's College of Labason, Inc.",

  // Secret way to open the admin dashboard (admins only):
  //   tap Grabby on the Profile screen 5 times fast, or press Ctrl + Shift + A
  ADMIN_SHORTCUT_TAPS: 5,

  // From Supabase Dashboard → Project Settings → API
  SUPABASE_URL: 'https://axeqkkneshwoxgwysoha.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_EeneB3FFmc0KPHyhMKTBAw_f7aqpF20', // public key (safe here; security rules protect the data)

  // Smart AI flashcards using Google Gemini's FREE tier (no credit card).
  // This is the feature flag. Each student still has to turn AI on in Settings.
  // Offline / over quota / turned off → Grabby's offline brain makes cards.
  AI_CARDS: true,

  // Public link used in challenge messages. Change this when you deploy your own copy of the app.
  PUBLIC_APP_URL: 'https://grabbyapp.github.io/studybuddy-app/app/',

  // Who to contact about privacy (shown on the consent screen)
  PRIVACY_CONTACT: 'roney06232004@gmail.com',

  // "Report a problem" sends students here
  CONTACT_FACEBOOK: 'https://www.facebook.com/ronie.fuentenegra.2025',
  CONTACT_EMAIL: 'roney06232004@gmail.com',
};

export const DEMO = !CONFIG.SUPABASE_URL;
