# trackbase · Personal fitness app (PWA)

A free, offline-capable, installable Samsung/Android nutrition and training tracker.

## What's in version 1

- **Nutrition:** personal food library, kcal and protein per 100 g or 100 ml, weight- and portion-based logging, editable portion entries, quick entries that do not enter the saved food library, daily totals, user-defined daily goals, date selection, delete entries.
- **Overview:** a locally bundled, source-linked David Goggins quote that rotates by the device's local calendar date and remains available offline.
- **Training:** categorized personal exercise library, reusable workout templates, full-screen active workouts with minimize/resume, completed-set tracking, history-based weight suggestions, exercise strength charts, finished-session history, and personal records.
- **Body weight:** dated local measurements, editing/deletion, period statistics, and an interactive progression chart under Personal.
- **Storage:** IndexedDB on this specific device/browser. Nothing syncs to the internet. Export and import JSON backups under Personal → App Settings.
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
2. Click **New repository**. Use the name `trackbase` and set visibility **Public**.
3. Create the repository. On its main page choose **Add file → Upload files**.
4. Drag the *contents* of this unzipped folder into the upload area: `index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, `.nojekyll`, `README.md`, `CODEX_PROMPT.md`, and the `icons` folder containing the two images. The site files must be at the repository root. Commit the files.
5. Open repository **Settings → Pages**. Under **Build and deployment**, select **Deploy from a branch**, `main`, and `/(root)`, then **Save**.
6. Open the GitHub Pages URL shown in Settings → Pages. It normally looks like `https://YOUR-USERNAME.github.io/trackbase/`.
7. On your Samsung, open this HTTPS URL in **Chrome**. In Chrome's **⋮ menu**, select **Install app** (or **Add to Home screen**) and confirm.
8. Launch trackbase using its home-screen icon. After first use while online, the app is cached for offline access; test by switching on airplane mode and opening it again.
9. Go to **Personal → App Settings → Download backup** periodically and save the `.json` backup to a safe place outside the app.

Note: GitHub Pages' public website address can be visited by anyone, but no one else automatically sees your stored data. Each browser/device has a separate IndexedDB. Your private backup files should never be put in the public GitHub repository.

## Exercise categories and progression

Each exercise has one primary muscle-group category. Existing exercises created before categories were introduced remain available as **Uncategorized** until edited.

Exercise-level rep ranges and manual progression increments are not stored in the library. Templates own exercise order, planned working sets, and target rep ranges, so the same exercise can use different targets in different routines. Each exercise has a rounding category (barbell or dumbbell/machine/other), while the increment sizes are adjustable in Personal.

Templates start empty. A template can be created, edited, duplicated, or deleted without changing completed workout history. Starting one creates a session snapshot, so later template edits cannot rewrite an older workout.

Use **Template actions → Archive template** to hide a routine from Training. Tap **Undo** immediately or open **Template archive** below My Templates to restore it later. The archive lets you search by name, sort by archive date, last use or name, and view or edit a routine. **Duplicate** creates a new active copy. Last use comes from the most recent completed workout linked to the template ID.

The existing IndexedDB snapshot and v1 JSON backups store `archived` and `archivedAt` on the template. Older templates without these fields stay active. Restoring clears the timestamp and keeps the original ID and exercise configuration.

Each exercise can have a **reps in reserve (RIR)** target for all working sets. Leave both RIR fields blank to skip tracking, enter only **Target RIR** for a fixed value, or add **Max RIR** for a range. When a target is set, log your actual RIR before checking off each working set. Zero means no reps left, and values outside the target are allowed. RIR is saved in workout history and JSON backups and does not affect strength estimates or weight suggestions.

## Active workout mode

Starting a workout opens a full-screen in-app view. The workout can be minimized into a persistent bar above the main navigation and resumed from any section. Its name, original start timestamp, template snapshot, exercise order, target ranges, sets, entered values, and completion checkmarks are stored in IndexedDB. No workout timer is displayed or run in the background.

Only explicitly checked sets count toward workout volume and PR calculations for newly completed workouts. Historical workouts created before set checkmarks were introduced remain fully counted for backward compatibility.

Personal records:
- **Heaviest weight** = maximum completed-session set weight.
- **Estimated 1RM** = highest `weight × (1 + reps / 30)` for completed sets with 1–12 repetitions (Epley estimate; not a measured max).

Workout suggestions use the best eligible e1RM from each of up to five recent sessions, weighted `5, 4, 3, 2, 1` from newest to oldest. The inverse Epley estimate uses the midpoint of the template rep range. Multiple-set exercises apply the configured factor (default `0.95`) before the result is rounded down to the exercise's configured gym increment. Warm-up, unchecked, zero-load, invalid, and over-12-rep sets are excluded. Suggestions are informational and never fill the weight input.

Exercise detail charts use the actual best eligible e1RM achieved in every completed session rather than the recency-weighted recommendation. Body weight charts use only explicitly recorded measurements; neither chart invents intermediate values.

## Nutrition calculation

Weight-based entries use: `total = per-100-unit value × units consumed ÷ 100`.

Portion-based entries use: `total = per-100-unit value × portion size × number of portions ÷ 100`.

Example: 150 kcal, 12 g protein per 100 g; eat 180 g → 270 kcal and 21.6 g protein.

The selected unit is either grams or milliliters; the app never converts between them. Quick logs remain gram-based and save to the date chosen on screen without creating a food library entry. If you later edit a saved food, past logs retain their originally logged nutrition and portion values.

## Adaptive calorie goal

Nutrition days can be explicitly marked **Day fully tracked**. Adaptive estimates use only marked days with positive logged calories; empty, zero-calorie, and unconfirmed days are never treated as zero intake or silently imputed.

Personal analyzes approximately the latest 28 days once there are at least four weigh-ins spanning 14 days and at least ten overlapping complete nutrition days. Weight change uses the median of all pairwise slopes (Theil–Sen), which is more resistant to individual scale fluctuations than comparing only the first and last weights.

- `estimated maintenance = average complete-day calories − (actual kg/week × 7,700 ÷ 7)`
- `suggested calories = average complete-day calories + ((target kg/week − actual kg/week) × 7,700 ÷ 7)`

The suggestion is rounded to the nearest 10 kcal and remains informational until **Use Suggested Calorie Goal** is pressed. The calculation is an approximation, not a medical measurement.

## Data safety and limitations

- Browser-stored data can be deleted if you clear browser/site data, uninstall the app, change the website URL, or your device evicts storage. **Export backups regularly.** App Settings includes a best-effort request for persistent storage, but it is not guaranteed.
- There is no online account, cloud sync, or automatic cross-device sharing. Importing a backup **replaces** the local data on the target device.
- Training uses kilograms. Nutrition supports grams and milliliters and focuses only on calories/protein, not carbs/fat.
- This version has no rest timer, in-workout warm-up-set editor, barcode scan, editing of completed workouts, or push notifications. Imported historical sets marked as warm-ups are excluded from recommendations and strength charts.
- GitHub Pages serves code to your device; it does not store your fitness records. GitHub (as the website host) may still log standard website access details.

## Continue with Codex

Once the repo is on GitHub, open https://chatgpt.com/codex, connect the same GitHub repository (or open the folder in a local Codex-capable editor), and use the request in `CODEX_PROMPT.md`. Ask for **one feature at a time**. Before deploying changes, export a backup and ensure Codex preserves the IndexedDB data schema; if schema changes are needed, they must include a migration. To refresh offline files reliably, update the service worker cache name.

This app is an original, simplified training logger inspired by common strength-training workflows; it does not reuse Strong's branding, assets, or code.
