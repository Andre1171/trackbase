# Prompt to give Codex

I have a personal offline-first fitness PWA called trackbase. Please read the existing HTML/CSS/JavaScript source before editing anything. It has two modules: (1) a calorie and protein tracker with only my own saved foods plus quick entries, and (2) a strength-training log with only my own exercises, workouts, sets, reps, progressive overload targets, and PR estimates.

Please help maintain and incrementally extend it while preserving these constraints:

1. The app must remain completely free to build, use, and deploy on GitHub Pages as a static PWA.
2. All personal data stays locally in IndexedDB; never upload it or add third-party analytics or cloud services.
3. The food and exercise databases must start empty and contain only records the user adds.
4. The app must work offline after installation on a Samsung Android phone, with a responsive touch-friendly UI.
5. Backward compatibility with existing backups is critical. For data schema changes, implement and test migrations instead of silently resetting user data.
6. Use no subscription-based APIs, paid components or unnecessary dependencies.
7. Exercise records contain identity, primary muscle-group category, and recommendation-rounding equipment category only. Planned sets and rep ranges belong to workout-template exercise configurations; do not derive progression from legacy exercise-level targets.
8. Keep separate modes for saved-food entries and one-day quick entries.
9. Add automated tests for the calculations and important logging flows.
10. After code changes, explain exactly how to redeploy and update the service worker cache version.

First, inspect the code and provide a short technical summary. Then suggest the most valuable *single* improvement for the current Strong-style training workflow (e.g., rest timer, warm-up-set controls, exercise-history charts, or editing completed workouts). Implement it only when I ask you to.
