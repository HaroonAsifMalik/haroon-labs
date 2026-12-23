# Haroon Labs

A small hub for my personal tools, hosted free on Cloudflare Pages.

- `/` hub page
- `/qada/` Qada Salah Tracker (offline PWA, English and Urdu). See `qada/README-qada.md`.
- `/nook/` Nook, a shelf and reader for your own EPUB and PDF files (offline PWA).
- `/spend/` Spend, an expense and udhaar tracker (offline PWA).
- `/habits/` Habits, a daily habit tracker with streaks (offline PWA).

No personal data is stored in this repository.


## EnvFetch (`/envfetch/`)
Simplified browser-only build of [EnvFetch](https://github.com/HaroonAsifMalik/envfetch). Two parts:
- **Envs:** projects > environments (local, dev, prod...) > groups (db, urls...) > `KEY=value`. Encrypted in the browser with your password (PBKDF2-SHA256, 600k rounds, AES-GCM) and locked after 5 minutes idle. Import the CLI's `projects/*.json` files (envs only; tasks and notes are skipped), paste or copy `.env` text, and download an encrypted backup. There is no password reset.
- **Tasks:** Office and Personal lists with due dates and reminders. Reminders and the 9am / 1pm / 6pm check-ins only fire while the app is open.

Never commit project files or vault backups: they hold secrets.

## Nook (`/nook/`)
A simplified, browser-only version of the Nook reading app. Add EPUB or PDF files, sort them into Reading / Want to read / Finished, and read with paper, sepia or night themes. Your place in each book is saved. Books are stored in the browser's IndexedDB and never uploaded. The 3D library, accounts (Supabase), highlights and notes from the original Next.js app are not part of this build. Reader libraries are vendored in `nook/vendor/` (epub.js 0.3.93, JSZip 3.10.2, pdf.js 6.4.299) with their licenses.

## Spend (`/spend/`)
Add what you spent or got with an amount, category, note and date. Each month shows totals (spent, got, left), a by-category breakdown and a day-by-day list. The Udhaar tab tracks money you lent or borrowed per person until you settle up. Data lives in this browser's localStorage; use Backup to download or restore a JSON file.

## Habits (`/habits/`)
Create habits for every day or chosen weekdays, tick them off for today (or earlier days), and keep streaks. Each habit has a month calendar, current and best streak, and a 30-day completion rate. Data lives in this browser's localStorage; use Backup to download or restore a JSON file.
