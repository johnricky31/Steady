# Steady (web)

A self-care and discipline routine you prove you did. Works on iPhone from the Home Screen, offline, no Mac needed.

Every day starts with Marcus Aurelius: *"In the morning when thou risest unwillingly, let this thought be present: I am rising to the work of a human being."*

## What it does now (v1, data on your phone)

- **Today:** morning line + commit button, today's habits in time order with status (upcoming, now, late, done), streaks, evening review with mood.
- **Proof:** photo, selfie, screenshot, text answer, link, or plain tick, chosen per habit. Photo proofs show a **4-digit challenge code** to write on paper and include in the shot, and are checked on the phone for **darkness, blur and reused photos**. Late proofs are flagged.
- **Habits (fully editable):** name, alarm label, area, every day / specific days / X times a week, time **after waking**, **before sleep** or **fixed**, grace window, follow-up, which profiles it belongs to, proof type and question.
- **Schedule:** **profiles** (e.g. "Part-time job", "After the job") each with their own wake and sleep time; switch in one tap and every relative habit moves. **Plan a day:** override profile, wake, sleep or skip habits for one date. **Alarms list** per day (copy or JSON), ready for the future Sync Alarms shortcut.
- **Week:** balance per area, dot grid per habit, streaks, mood and commitment.
- **More:** export/import backup, delete old photos, reset.

## Put it online (GitHub Pages, free, about 5 minutes)

1. On GitHub, create a new repository, e.g. `steady`.
2. Upload everything in this folder (keep the folders `css`, `js`, `icons`). On the web: **Add file > Upload files**, drag the files in, **Commit**.
3. Repo **Settings > Pages** > Source: **Deploy from a branch** > Branch: `main`, folder `/ (root)` > **Save**.
4. After a minute, open `https://<your-username>.github.io/steady/` on your iPhone in **Safari**.
5. Tap **Share > Add to Home Screen**. Open it from the icon from now on: it runs full screen and works offline.

Your data lives on that iPhone (IndexedDB). Use **More > Export backup** now and then.

## Try it on your computer

Any static server works, e.g. `python -m http.server 8000` in this folder, then open `http://localhost:8000`. (Opening `index.html` directly as a file won't work because it uses JavaScript modules.)

## Files

```
index.html             app shell and bottom tabs
css/style.css          all styling (light and dark mode)
js/app.js              screens, forms, proof flow
js/model.js            data model, starter routine, all schedule logic
js/proof.js            challenge code, brightness, blur, duplicate-photo hash
js/db.js               IndexedDB storage (state + photos)
js/quotes.js           Meditations lines
sw.js                  offline cache
manifest.webmanifest   Home Screen app settings
```

## Next steps (planned)

1. **Supabase:** sign-in (so anyone can use it), database tables with Row Level Security, photo storage, sync between devices.
2. **Server checks:** time window by server clock, duplicate hash, challenge code OCR, final verdict that can't be edited on the phone.
3. **Personal photo model:** per-user sample photos turned into embeddings (pgvector), similarity check per habit.
4. **iPhone integration:** one *Sync Alarms* shortcut (reads the alarms list and creates Clock alarms) and one *Proof* shortcut ("what's due now?").
5. **Accountability friend:** read-only page by invite link.
