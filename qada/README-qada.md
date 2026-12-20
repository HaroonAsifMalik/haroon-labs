# Qada Salah Tracker

A free, private app to track your missed prayers (qada) and your daily prayers.
Works on phone and web, installs to your home screen, and works offline.

- No account, no server, no ads, no cost.
- Your data is saved **only on your device** (browser storage). Nothing is uploaded, and this repository contains no personal data.
- English and Urdu (right to left), light and dark mode.

## What it does

- **Setup (once):** enter the age you became baligh, your age now, and any years you did pray. It counts 354 days per lunar year and 6 prayers a day (Fajr, Zuhr, Asr, Maghrib, Isha and Witr, which is wajib in the Hanafi school). You can edit every total by hand. If you are unsure, tick "lean towards the higher number".
- **Today:** tick your 5 daily prayers and Witr, and tap a big **+1** for each qada prayer. **-1** and **Undo** fix mistakes.
- **Progress:** remaining per prayer and in total, percentage, streak, average pace and estimated finish date.
- **Daily goal:** set a number of qada per day. See today's progress, a gentle in-app reminder in the late afternoon if you are behind, and finish times at 1, 2 and 3 days' worth a day.
- **History:** a log by date and a weekly chart.
- **Help:** intentions, forbidden times, no sunnahs for qada, no tartib when more than 5 are missed, and a note to confirm with a local scholar.
- **Settings:** language, theme, goal, edit numbers, export and import, reset.

This app is a helper, not a fatwa. Please confirm details with a trusted local scholar.

## Install on your phone

Open the live link in your phone browser first.

**Android (Chrome)**
1. Tap the menu (three dots) at the top right.
2. Tap **Install app** (or **Add to Home screen**).
3. Tap **Install**. The Qada icon appears on your home screen.

**iPhone or iPad (Safari)**
1. Open the link in **Safari** (not Chrome).
2. Tap the **Share** button (square with an arrow).
3. Scroll down and tap **Add to Home Screen**, then **Add**.

After the first visit it works offline.

## Backup and restore your data

Your data lives only on the device. Back it up now and then, in **Settings, Backup and restore**:

- **Export backup file** saves a `.json` file. Keep it somewhere safe (Files, Drive, email to yourself).
- **Show and copy backup code** gives a text code you can paste into a note or message.
- To restore on any device (phone or web): **Import backup file**, or paste the code and tap **Import code**.

Tip: to move from phone to computer, export on one and import on the other.

Note that browser data can be lost if you clear site data or uninstall the browser, so keep a backup. On iPhone, Safari may clear data for sites unused for a long time unless the app is added to the Home Screen.

## Run it on your computer

No build step. Any static server works:

```
npm run serve      # then open http://localhost:8080
npm test           # runs the logic tests (Node 18+)
```

## Files

```
index.html            app shell
css/styles.css        styles (light, dark, RTL)
js/logic.js           all the maths: totals, undo, streaks, estimates, backup (tested)
js/i18n.js            English and Urdu text
js/app.js             screens and interactions
sw.js                 offline cache (bump CACHE when you change files)
manifest.webmanifest  install info
icons/                app icons
tests/logic.test.js   tests
```

## Publish with GitHub Pages

Settings, Pages, Source: **Deploy from a branch**, Branch: `main`, folder `/ (root)`. The site appears at
`https://<your-username>.github.io/qada-salah-tracker/`.

## Privacy

There is no backend and no tracking. `.gitignore` excludes backup files so personal data is never committed by accident.
