# Easy Dimes NBA Intelligence

A free, static Progressive Web App starter for desktop and mobile.

## Run locally
Open `index.html` in a modern browser. For PWA installation and service-worker caching, serve the folder over HTTPS or localhost.

## Publish free with GitHub Pages
1. Create a **public** GitHub repository (for example `easy-dimes`).
2. Upload all files in this folder to the repository root.
3. In repository Settings → Pages, choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.
4. Open the Pages URL on your computer or phone. In Chrome on Android, use menu → Install app / Add to Home screen.

## Data notes
- Uses ESPN's public, unofficial JSON endpoints for scoreboard, teams, rosters and player game logs.
- These endpoints are not a supported public API contract; ESPN may change or block them. Browser CORS or rate limiting can prevent requests from working in some environments.
- Player log formats may change. The parser is defensive but should be validated against live ESPN payloads.
- The app does not contain fabricated sample player stats. If live data cannot load, it reports the issue.
- No API key or paid service is required by this starter.
- All player/game log analysis happens in your browser. Selections are not saved to a remote account.

## Current prediction method
Projection = 65% last-10 average + 35% last-5 average for the selected stat. Hit rate is the observed fraction of available recent games at/above the chosen line. It is not a calibrated probability. No injury/minutes/role adjustment is currently applied.
