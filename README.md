# Paycheck Forecast

A mobile-first PWA that answers one question: **"Will my money cover my bills until my next paycheck — and how much is safe to spend right now?"**

Unlike traditional budget apps, Paycheck Forecast doesn't just categorize spending. It projects your balance forward through every upcoming bill and paycheck, and warns you *before* you're short.

## Features

- **Safe to spend** — one big number showing what you can spend until your next payday
- **Shortfall alerts** — a red warning when your balance won't cover the bills due before your next paycheck
- **Bills before payday** — a day-by-day list with the running balance after each bill
- **60-day forecast** — balance chart and timeline across the next several pay cycles, with the lowest projected balance highlighted
- **Flexible pay schedules** — weekly, biweekly, twice a month, or monthly
- **Cushion** — keep a buffer untouched so you never cut it to exactly zero
- **Private by design** — everything is stored on your device (localStorage). No account, no cloud, no tracking.
- **Installable** — works offline after the first load; add it to your home screen like a native app

## Getting it on your phone

1. Open the deployed site (GitHub Pages URL) in Chrome or Safari.
2. **Android (Chrome):** tap the three-dot menu → *Add to Home screen* / *Install app*.
3. **iPhone (Safari):** tap Share → *Add to Home Screen*.

The app then runs fullscreen, offline, like a regular app.

## Managing your data

- **Export backup** (Settings) downloads a JSON file you can import on another device.
- **Reset everything** wipes local data. There is no server-side copy, so export before switching phones.

## Development

No build step — plain HTML/CSS/JS ES modules.

```bash
npm test        # run projection logic tests (node --test)
```

Serve locally with any static server, e.g. `python3 -m http.server`, then open http://localhost:8000.

## Project structure

```
index.html          app shell
styles.css          dark mobile-first theme
js/dates.js         pure date helpers (UTC-anchored)
js/projection.js    paycheck/bill math, timeline, paycycle summary
js/storage.js       localStorage persistence
js/app.js           UI rendering and forms
sw.js               offline cache
tests/              unit tests for the projection logic
```
