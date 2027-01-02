# Steady

A routine app for students and working students. Your day is a jeepney route: every habit you finish is a passenger who gets on, and good days earn permanent parts for your jeep.

## How it works

- **Setup** asks for your classes, travel, wake and sleep times, and habits. Nothing is added unless you pick it.
- **Today** shows one next thing on the signboard, in three sizes (Full, Short, Minimum). Habits of 5 minutes or less are one tap.
- **Strict** is set per habit. A strict habit needs the camera at every size: counted reps, a live photo or a live selfie. Everything else is one tap. If the camera fails, a strict habit can be finished without it twice a week, but that doesn't count as the strict one for a good day.
- **Good day** = 70% of the habits due, with at least one at Short or Full (a strict one, if you have any). Only Minimums means you kept going: nothing gained, nothing lost. Good days are never taken away.
- **Not today** uses a pass. You hold up to 3, and one comes back after every 7 good days in total.
- **All-day counters** (like 8 glasses of water) have a + button with a set gap between taps.
- **After a miss** the habit comes back at its minimum size. There are no streaks to lose, only the last 30 days.
- **Plan** holds your classes, travel, wake and sleep times. Every time can be changed for one day, for every week on that day, or for every day. A time you set never moves.

- **Full days:** classes never move. Habits change time first, then day (in the same week), then size. Settings > Full days turns this off.

## Reminders

Settings > Reminders. On iPhone this needs iOS 16.4 or later and Steady opened from the Home Screen icon.

The phone uploads the time and text of its next 7 days of reminders. In Supabase (project `steady`), a timer runs every minute and the `push` function in `supabase/` sends what is due. Each device proves itself with its own random key, and the tables are closed to the public.

## Put it online (GitHub Pages)

Upload everything in this folder to the repository root and keep the folders. Data already saved on your phone is upgraded the first time the new version opens. Export a backup first (old app: More > Export backup).

## Try it on your computer

`python -m http.server 8000` in this folder, then open `http://localhost:8000`.

## Files

```
index.html      page shell
css/style.css   all styling, light and dark
js/app.js       screens, forms, actions
js/setup.js     first-time setup
js/model.js     data, scheduling and all rules (no screen code)
js/jeep.js      the jeepney, passengers and parts
js/push.js      reminders (what to send, turning on and off)
js/reps.js      counting reps from body points, and the workout rules
js/camera.js    live camera, trackers, live photos
js/workout.js   the workout screen
track/          Google MediaPipe trackers (run on the phone)
js/proof.js     photo checks
js/db.js        storage on the device (IndexedDB)
sw.js           offline cache
```

Fonts: Passion One and Figtree (SIL Open Font License). Icons: Lucide (ISC). Tracking: Google MediaPipe (Apache 2.0).
