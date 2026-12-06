# HospitalLive

Live hospital bed availability for ambulances in Bengaluru.

A V-semester mini project (BCS506), BMSIT&M CSE, 2026-27, by Debangshu Banerjee and Swabhiman Swain.

**The problem:** an ambulance crew often phones hospital after hospital to find a free ICU bed or ventilator, and the numbers they hear can be hours old.

**The idea:** bed counts update from each hospital's admit and discharge events, or with one tap on a Telegram bot. Crews see hospitals ranked for their patient, with the age of every number, and send a pre-alert that holds a bed for 15 minutes while they drive. If the hospital declines, the app re-routes to the next one automatically.

## What's inside

| Part | Where | What it is |
|---|---|---|
| Landing page | `client/index.html` | A 3D ambulance drives through the city as you scroll, with siren sounds |
| App | `client/app.html` | Ambulance crew, hospital desk and city command screens, plus a 25-second demo |
| Server | `server/` | Node.js + Express REST API and Socket.io live updates |
| Shared logic | `client/src/shared/` | The ranking engine, used by both the app and the server |

Read **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for diagrams of how it all fits together, and **[docs/API.md](docs/API.md)** for the API.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
git clone https://github.com/dab1704/hospital-live.git
cd hospital-live/server
npm install
npm start
```

Open **http://localhost:3000** for the landing page, and **http://localhost:3000/app.html** for the app. The header clock says **Live** when the app is connected to the server. Open the app in two browser windows and change a bed count on the Hospital desk: the other window updates instantly.

Click once anywhere on the landing page to turn on the sound (browsers block audio until you click), then scroll.

**Without the server:** the pages use JavaScript modules, which browsers won't load from a double-clicked file. Run any static server in `client/`, for example `npx serve client`, and the app runs in **Demo** mode with simulated bed changes.

## Tests

```bash
cd server
npm test
```

Tests cover the ranking rules (no stroke patient sent to a hospital without a stroke unit, diverting hospitals skipped, best match first) and every API endpoint.

## Put it online for free

The repo includes a GitHub Actions workflow that publishes `client/` to GitHub Pages (demo mode, no server). Pages is free for **public** repos.

1. Make the repo public: **Settings → General → Danger Zone → Change visibility**.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push any change to `main`. Your site appears at `https://dab1704.github.io/hospital-live/`.

## Tech

- **Frontend:** HTML, CSS, JavaScript ES modules, SVG map, Three.js (3D), Web Audio API (sound). No framework, no build step.
- **Backend:** Node.js, Express, Socket.io. Data in memory for now, with the MySQL schema ready in `server/db/schema.sql`.
- **Tests:** Node's built-in test runner.

## Data

Hospital names are real Bengaluru hospitals. All bed numbers, ages and trust scores are **sample data** for the demo.
