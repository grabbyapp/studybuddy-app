# Study Buddy — full guide

Study Buddy is a cartoon blue-and-white study app. Students scan their notes, and the app turns them into flashcards and quizzes. It has a surprise study alarm, a study timer, streaks, a timed mock exam, and a mascot named Grabby. It is made for students only. You, the admin, get a dashboard that shows every user by name and what they do in the app.

---

## 1. Try it in 1 minute (no setup)

1. Open the `app` folder in VS Code, right-click `index.html`, and choose **Open with Live Server**. Or, in a terminal inside `app/`, run `python -m http.server 8000` and open http://localhost:8000.
2. Sign up. In demo mode **the first account you create becomes the admin**.
3. Try every screen, then open **Profile → Open Admin Dashboard**.

Demo mode keeps data only in that one browser. For real users, follow section 4.

---

## 2. What to use — 100% free

| Part | What we use | Cost |
|---|---|---|
| App (phones + laptops) | Plain HTML, CSS and JavaScript, set up as a **PWA** that students install with "Add to Home Screen" | **Free** |
| Database + logins + admin monitoring | **Supabase Free plan**: 50,000 monthly active users, 500 MB database, 2 projects | **Free** |
| Reading photos (OCR) | **Tesseract.js**, which runs on the student's own phone | **Free** |
| Turning notes into flashcards | **Grabby's brain** (`brain.js`), a smart card maker that runs on the phone with no internet. Optional **AI mode** uses Google Gemini's free tier | **Free** |
| Quizzes, alarm, timer, streaks, mascot, sounds | All built into the code, with no paid services or sound files | **Free** |
| Hosting | **Netlify**, **Vercel** or **GitHub Pages** | **Free** |
| Keep the database awake | **GitHub Actions**, which pings it every 3 days | **Free** |
| Android app with real alarms (optional) | **Custom WebView wrapper** built from `android/source/` with Android Studio or the Android cmdline-tools. Share the APK file directly instead of using the Play Store. | **Free** |

**No paywall, no ads, no premium tier.** Every feature is free for every student.

### What the free card maker understands
| Notes written like… | Card it makes |
|---|---|
| `Scaffolding – temporary support from the teacher` | What is Scaffolding? → Temporary support… (plus the reverse card) |
| `Formative assessment is assessment during instruction` | What is formative assessment? → … |
| `Vygotsky proposed the Zone of Proximal Development` | Who proposed the Zone of Proximal Development? → Vygotsky |
| `John Dewey is the father of progressive education` | Who is the father of progressive education? → John Dewey |
| `Domains of learning:` followed by bullet lines | What are the domains of learning? → Cognitive, Affective, Psychomotor |
| `Types of assessment: diagnostic, formative, summative` | What are the types of assessment? → … |
| Any other fact sentence | Fill in the blank (it blanks out a law number, a name, a year or a key word) |

Students can edit, delete or add cards before saving.

### The only paid things (both OFF and optional)
- **AI flashcards with Claude** are paid. The free choice is **Gemini** (Step 4b), and without either one Grabby's brain still makes the cards.
- **Google Play Store listing** costs a one-time $25 developer fee. You don't need it: the PWA installs from your link, and an Android APK can be shared directly.
- **Supabase Pro** ($25/month) is only needed if you pass the free limits. That means more than 50,000 active users a month or more than 500 MB of data. A whole school stays well under both.

---

## 3. How the app works (full flow)

```
SIGN UP ─► Privacy notice + consent (guardian consent if under 18)
   │
   ▼
ONBOARDING ─► 1. Welcome  2. Surprise alarm window  3. Daily goal
              3. Alarm window, days, blocked times, intensity  4. Daily goal
   │
   ▼
HOME ─► mascot greeting · streak · today's progress ring · next alarm · Mock Exam · quick actions
   │
   ├─► SCAN ─► photo(s) or typed text ─► OCR on the phone ─► check text ─► free card maker ─► edit ─► save to deck
   ├─► MY NOTES ─► decks ─► deck ─► Study / Quiz / Share / add-edit cards / import by code
   ├─► FLASHCARDS ─► due cards first (spaced repetition) ─► tap to flip ─► Again/Hard/Good/Easy
   ├─► QUIZ ─► 10 multiple-choice questions from your cards ─► results ─► review mistakes
   ├─► TIMER ─► Pomodoro 25/5 (or 50/10, 15/3) ─► long break every 4 ─► focus mode ─► rain sound
   ├─► PROGRESS ─► streak, this week, achievements, decks that need practice
   ├─► SHARE ─► 6-letter code + QR + link ─► classmate opens link ─► deck copied to their account
   ├─► MOCK EXAM ─► pick decks · 20/50/100 questions · 1 minute per question · score + mistakes to review
   └─► PROFILE ─► edit info, alarm settings, privacy, admin dashboard (admins), log out

SURPRISE ALARM (runs in the background of the whole app)
   Each day ─► picks random time(s) inside the study window, skipping blocked times
           ─► rings (sound + notification + shaking mascot)
           ─► answer 3 cards right to stop it (Gentle: 1 · Hardcore: 5, no dismiss)
           ─► Snooze 15 min (max 2) ─► "Keep going": start timer or review cards
         ─► alarms you never opened are logged as "missed" (the admin can see this)

ADMIN DASHBOARD (admin.html)
   Totals ─► users, online now, active today/week, study hours, average quiz score
   Table  ─► every user by NAME, email, school, role/track, streak, minutes, cards, quiz %, alarms, last seen
   Click  ─► full profile, 14-day study chart, alarm responses, sessions, decks, consent status
   Manage ─► change role (student / admin) · disable or enable account
   Also   ─► live activity feed · search and filters · export to CSV (Excel)
```

### How the random alarm picks its times
- The student sets a window (for example 6:00–9:00 PM), the days, and blocked times.
- Every day the app picks random 5-minute slots inside the window, at least 30 minutes apart.
- It uses the user ID plus the date as a "seed", so the times stay the same if the app reloads, but every day and every student gets different times.
- In `alarm.js`, `alarmsFor()` does the picking.

### How spaced repetition works
- **Again**: the card comes back in 10 minutes, and its ease goes down.
- **Hard / Good / Easy**: the card comes back in 1–3 days, then each gap is the last gap × ease. Easy cards spread out fast; hard ones keep coming back.

### Mock Exam
Pick any of your decks and a length (20, 50 or 100 questions). Questions are multiple choice, mixed from those decks, and timed at 1 minute per question. You get your score and a list of the questions you missed.

---

## 4. Go live (real users + admin monitoring)

### Step 1 — Create the database
1. Go to https://supabase.com and create a free project.
2. Open **SQL Editor → New query**, paste the whole `supabase/schema.sql` file, and click **Run**.
3. Open **Authentication → Providers → Email**. For a fast class rollout, you can turn **Confirm email** off; otherwise students confirm by email first.

### Step 2 — Connect the app
Open `app/config.js` and fill in the two values from **Project Settings → API**:
```js
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJ...',
PRIVACY_CONTACT: 'your-email@school.edu.ph',
```
The anon key is safe to put in the app because the security rules in the database protect the data.

### Step 3 — Make yourself admin
1. Open the app and sign up with your own email.
2. In Supabase **SQL Editor**, run:
```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```
3. Refresh the app. **Profile → Open Admin Dashboard** now appears. You can also go directly to `/admin.html`.

You can then promote other admins or instructors from the dashboard itself.

### Step 4 — Keep the free plan running (free)
Free Supabase projects **pause after about a week of low activity**, for example during sembreak. To stop that:
1. In **SQL Editor**, run `supabase/free-tier.sql`.
2. Put this project on GitHub, which is free.
3. In the GitHub repo, go to **Settings → Secrets and variables → Actions** and add `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

The workflow in `.github/workflows/keep-alive.yml` then pings the database every 3 days at no cost. GitHub can turn off scheduled workflows in repos with no activity for a long time. If you get an email about it, open the **Actions** tab and re-enable it.

To stay under the 500 MB database limit, `free-tier.sql` also includes a weekly cleanup that deletes activity-feed rows older than 6 months. Turn on the free `pg_cron` extension first; the steps are inside the file.

If a project does pause, open it in the Supabase dashboard and click **Restore**. No data is lost.

**Email confirmations:** Supabase's built-in email sender has a very low hourly limit on the free plan. For a class sign-up day, turn off **Confirm email** under **Authentication → Providers → Email**.

### Step 4b — Smart AI flashcards (OPTIONAL, FREE with Gemini)
You can skip this step: **Grabby's brain** (`app/brain.js`) already makes good cards on the phone, for free, even offline.
It understands definitions, acronyms ("ZPD" → Zone of Proximal Development), "also known as", lists and stages,
who-proposed-what, years and laws, where/when/why, cause → effect, and the purpose of things. It also picks
believable wrong answers for quizzes (a year for a year, a name for a name).

To add AI on top (it writes cards like a teacher would, and also handles messy notes and notes in Filipino):
1. Get a **free** Gemini API key at https://aistudio.google.com/apikey. You need a Google account, but no credit card.
2. Install the Supabase CLI (https://supabase.com/docs/guides/cli), then in the project folder run:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set GEMINI_API_KEY=your-gemini-key
supabase secrets set ALLOWED_ORIGINS=https://your-site.netlify.app,https://www.your-site.example
supabase functions deploy generate-cards
```
`ALLOWED_ORIGINS` is a comma-separated list of your app origins and is required for the deployed Edge Function. If it's unset, localhost dev origins are allowed, so set it before you share the app.
3. Set `AI_CARDS: true` in `app/config.js` and upload the app again. This only makes the feature available: **AI stays off until each student turns it on** in **Settings → ✨ Smart AI cards**.

How it behaves:
- **AI is off by default for every student.** Grabby's brain keeps making cards for free until a student opts in.
- Students under 18 can't use AI without guardian consent, and an admin can switch AI off globally in Admin Controls.
- Each student gets 30 AI scans a day. The `consume_ai_credit()` RPC enforces that quota atomically, so quick double-taps can't slip past it.
- If the AI is busy, over the limit, offline or slow (more than 25 seconds), the app quietly uses Grabby's brain instead.
- The key stays on the Supabase server and is never in the app files.
- Gemini's free tier may use what is sent to it to improve Google's products. Don't scan private student records.
- To use Claude instead (paid), set `ANTHROPIC_API_KEY` and leave `GEMINI_API_KEY` unset.

### Step 5 — Put it online
- **Netlify:** go to https://app.netlify.com/drop and drag the `app` folder onto the page. You'll get a link like `studybuddy.netlify.app`.
- Share the link. On a phone, students open it and choose **Add to Home Screen**, and it works like a normal app.

### Step 6 (optional, free) — Android app with real alarms
1. After editing anything in `app/`, run `npm run sync:android` to copy it into `android/source/www/`, then run `npm run gen:android` (or `python android/gen.py`) to write `android/build-apk.yml`.
2. Build the APK from `android/source/` using the `android/build-apk.yml` GitHub Actions workflow, or with Android Studio / Gradle (Android Studio or the Android cmdline-tools). In Android Studio, choose **Build → Build APK**. The alarm is scheduled natively, so it rings even when the app is closed.
3. Share the `.apk` file in your group chat or on Google Drive. Students tap it and allow "Install unknown apps".

No Play Store account is needed. This is a custom WebView wrapper, not Capacitor.

---

## 5. Files

```
studybuddy/
├── README.md                     ← this guide
├── app/                          ← the whole app (upload this folder to host it)
│   ├── index.html                ← student app page
│   ├── admin.html / admin.js     ← admin dashboard
│   ├── app.js                    ← all student screens + study logic + alarm screen
│   ├── alarm.js                  ← random alarm time picker + notifications
│   ├── data.js                   ← talks to Supabase (or saves locally in demo mode)
│   ├── ui.js                     ← mascot drawing, confetti, sounds, icons
│   ├── styles.css                ← cartoon blue & white theme + all animations
│   ├── config.js                 ← YOUR SETTINGS (Supabase keys, names, AI on/off, PUBLIC_APP_URL for challenge links)
│   ├── brain.js                  ← Grabby's brain: free offline card + quiz maker
│   ├── manifest.json, sw.js      ← make it installable + work offline
│   └── icon.svg                  ← app icon
├── supabase/
│   ├── schema.sql                ← tables, security rules, admin view (run once)
│   ├── free-tier.sql             ← keep-alive + auto-cleanup for the free plan
│   └── functions/generate-cards/ ← OPTIONAL AI card maker (free with Gemini, off by default)
├── android/source/               ← shipped native WebView wrapper (the APK build project, not Capacitor)
├── android/gen.py / android/build-apk.yml ← regenerate and build the APK from source/
├── .github/workflows/keep-alive.yml ← free ping so the database never sleeps
└── scripts/smoke.js              ← npm test (dependency-free static checks)
```

### Database tables
| Table | Holds |
|---|---|
| `profiles` | name, email, school, role, alarm settings, streak, consent |
| `decks`, `cards` | flashcards with spaced-repetition data |
| `study_sessions` | every flashcard, quiz, mock exam, timer and alarm session (minutes, scores) |
| `alarm_events` | each alarm: studied, dismissed, snoozed or missed |
| `activity_log` | sign-ups, logins, scans, shares and more (the dashboard's live feed) |
| `lesson_plans`, `journal_entries` | TEP tools |
| `classes`, `class_members` | instructors can see students who joined their class |
| `admin_user_overview` (view) | one row per user with totals, used by the dashboard |

### Who can see what (enforced by the database, not just the app)
- **Students** see only their own data. They cannot make themselves admin.
- **Instructors** see students who joined their class.
- **Admins** see everyone and can change roles or disable accounts.

---

## 6. Privacy and legal checklist (Philippines)

Because you collect names and activity, the **Data Privacy Act of 2012 (RA 10173)** applies.
- ✅ A consent screen at sign-up says what is collected, why, who sees it, and how to ask for deletion. The database records the consent version, text hash and guardian details so consent is auditable.
- ✅ Under-18 users must confirm guardian consent; a database trigger enforces this at sign-up, and the admin can see who is a minor.
- ✅ AI cards stay off until a student opts in, are blocked for minors without guardian consent, and can be switched off globally by an admin.
- ✅ Only the admin and the user's own instructors can see data.
- ☐ Put your real contact in `PRIVACY_CONTACT`.
- ☐ If you roll this out through a school, ask the school's Data Protection Officer to review it.
- ☐ To delete a user, delete them in **Supabase → Authentication → Users**. All of their data is removed automatically.

---

## 7. Importing files
On the **Add Notes** screen (the camera button), choose **📄 File**:
| File | What happens |
|---|---|
| PDF | The text is read. Scanned PDFs (pictures of pages) are read with OCR, up to 15 pages. |
| PowerPoint (.pptx) | Each slide's title and points are read. |
| Word (.docx) | Paragraphs are read. A 2-column table becomes ready-made cards. |
| Excel (.xlsx) / CSV | Column A = question, column B = answer, so you get ready-made cards. |
| TXT / MD | Read as is. |
| Photos | Read with OCR. |
| Old .ppt / .doc / .xls | Open it and use "Save as" to save it in the new format first. |

Everything runs on the phone for free (pdf.js, JSZip, Tesseract.js).

## 8. Admin shortcut (hidden)
The admin button is hidden from the app. To open the dashboard:
- **Phone:** go to **Profile** and tap Grabby **5 times quickly**.
- **Laptop:** press **Ctrl + Shift + A** anywhere in the app.

This only works for admin accounts. For everyone else, nothing happens. You can also open `/admin.html` directly.
The bar at the bottom of your site with **Private / Share / Make public** comes from Netlify. Only you see it while you're logged in to Netlify, and students never see it.

## 9. Changing the look
- **Colors:** edit the top of `styles.css` (`--blue`, `--navy`, `--sky`).
- **Mascot name:** `MASCOT_NAME` in `config.js`.
- **Credit line on the login screen:** `CREATOR` and `CREATOR_ROLE` in `config.js`.
- **School list:** `app/schools.js`. Add a line to add a school.
- **Mascot drawing:** `mascot()` in `ui.js`. It's an SVG with moods: happy, wink, sleepy, cheer, alarm, think.
- **Animations:** in `styles.css`, including bobbing, blinking, waving, tassel swing, card flip, confetti, flame flicker, ring fill, and button squish. They turn off automatically for users who set "reduce motion" on their phone.
