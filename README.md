# RepFuel · Personal fitness app (PWA)

A free, offline-capable, installable Samsung/Android nutrition and training tracker.

## What's in version 1

- **Nutrition:** personal food library, kcal and protein per 100 g, adjustable portions, quick entries that do not enter the saved food library, daily totals, user-defined daily goals, date selection, delete entries.
- **Training:** personal exercise library, configurable rep ranges and weight increments, active workouts saved on every action/change, any number of exercises and sets, history of finished sessions, best heaviest weight, estimated 1RM, next-session weight suggestion.
- **Storage:** IndexedDB on this specific device/browser. Nothing syncs to the internet. Export and import JSON backups under Settings.
- **Deployment:** static HTML, JavaScript, CSS, manifest, service worker and two PNG icons. No packages, backend, API keys, subscriptions or build commands.

Everything in the personal food and exercise libraries begins empty; there are no default records.

## Try it on your computer

1. Unzip the project.
2. Install Python 3 if needed (free, https://www.python.org/downloads/).
3. Open a terminal (Windows PowerShell or macOS/Linux Terminal) **inside** the folder containing `index.html`.
4. Run: `python -m http.server 8000` (on Windows, `py -m http.server 8000` also works).
5. Visit `http://localhost:8000` in Chrome.
6. Stop the server with Ctrl+C. The data entered in that browser stays there; data does not automatically transfer to the phone. To move it, export a backup and import the file on the phone after installation.

Opening `index.html` directly as a `file://` page is **not** the supported installation/preview method because service workers require HTTP localhost or HTTPS.

## Publish FREE with GitHub Pages

This uses a **public repository** on the GitHub Free plan. Your app's source code is public; **your fitness entries remain locally stored in each user's browser and are not uploaded**. Never commit your exported `.json` backup to the public repo.

1. Create a free account at https://github.com (if needed).
2. Click **New repository**. Use the name `repfuel` and set visibility **Public**.
3. Create the repository. On its main page choose **Add file → Upload files**.
4. Drag the *contents* of this unzipped folder into the upload area: `index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, `.nojekyll`, `README.md`, `CODEX_PROMPT.md`, and the `icons` folder containing the two images. The site files must be at the repository root. Commit the files.
5. Open repository **Settings → Pages**. Under **Build and deployment**, select **Deploy from a branch**, `main`, and `/(root)`, then **Save**.
6. Open the GitHub Pages URL shown in Settings → Pages. It normally looks like `https://YOUR-USERNAME.github.io/repfuel/`.
7. On your Samsung, open this HTTPS URL in **Chrome**. In Chrome's **⋮ menu**, select **Install app** (or **Add to Home screen**) and confirm.
8. Launch RepFuel using its home-screen icon. After first use while online, the app is cached for offline access; test by switching on airplane mode and opening it again.
9. Go to **Settings → Download backup** periodically and save the `.json` backup to a safe place outside the app.

Note: GitHub Pages' public website address can be visited by anyone, but no one else automatically sees your stored data. Each browser/device has a separate IndexedDB. Your private backup files should never be put in the public GitHub repository.

## How the strength recommendations work

For each exercise, choose `repMin`, `repMax`, and `increment` in kilograms (defaults: 6–10 reps, +2.5 kg). We check the **most recent completed workout containing that exercise**:

- If every set uses the same top working weight and every set has at least `repMax` reps, recommend **that weight + increment** next time.
- Otherwise recommend **repeating the heaviest weight** recorded in that workout.
- No workout history → no numeric recommendation until you record a workout.

The algorithm treats **all sets as working sets**, not warm-ups. Only increase a weight when your form and recovery make it sensible; you can always override the suggestion. This is a simple recommendation, not a training prescription.

Personal records:
- **Heaviest weight** = maximum completed-session set weight.
- **Estimated 1RM** = highest `weight × (1 + reps / 30)` for completed sets with 1–12 repetitions (Epley estimate; not a measured max).

## Nutrition calculation

`amount consumed = per-100-g value × grams eaten ÷ 100`

Example: 150 kcal, 12 g protein per 100 g; eat 180 g → 270 kcal and 21.6 g protein.

Quick logs save to the date chosen on screen without creating a food library entry. If you later edit a saved food, past logs retain their originally logged nutrition values.

## Data safety and limitations

- Browser-stored data can be deleted if you clear browser/site data, uninstall the app, change the website URL, or your device evicts storage. **Export backups regularly.** Settings includes a best-effort request for persistent storage, but it is not guaranteed.
- There is no online account, cloud sync, or automatic cross-device sharing. Importing a backup **replaces** the local data on the target device.
- This starter works in kilograms and grams and focuses only on calories/protein, not carbs/fat.
- This version has no workout templates, rest timer, warm-up set distinction, barcode scan, graphs, editing of completed workouts, or push notifications. These could be implemented later with Codex.
- GitHub Pages serves code to your device; it does not store your fitness records. GitHub (as the website host) may still log standard website access details.

## Continue with Codex

Once the repo is on GitHub, open https://chatgpt.com/codex, connect the same GitHub repository (or open the folder in a local Codex-capable editor), and use the request in `CODEX_PROMPT.md`. Ask for **one feature at a time**. Before deploying changes, export a backup and ensure Codex preserves the IndexedDB data schema; if schema changes are needed, they must include a migration. To refresh offline files reliably, update the service worker cache name.

This app is an original, simplified training logger inspired by common strength-training workflows; it does not reuse Strong's branding, assets, or code.
