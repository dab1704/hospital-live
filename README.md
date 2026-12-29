# HospitalLive

The Live hospital bed availability for ambulances in Bengaluru.

A V-semester mini project (BCS506), BMSIT&M CSE, 2026-27, by Debangshu Banerjee and Swabhiman Swain.

> **This is a prototype with sample data.** Hospital names are real Bengaluru hospitals, but every bed count, update time and trust score is invented. HospitalLive is not connected to any hospital system, and nothing here should be used to make real medical decisions.

**The problem:** an ambulance crew often phones hospital after hospital to find a free ICU bed or ventilator, and the numbers they hear can be hours old.

**The idea:** bed counts update from each hospital's admit and discharge events, or with one tap on a Telegram bot. Crews see hospitals ranked for their patient, with the age of every number, and send a pre-alert that holds a bed for 15 minutes while they drive. If the hospital declines, the app re-routes to the next one automatically.

## What's inside

| Part         | Where                | What it is                                                                                        |
| ------------ | -------------------- | ------------------------------------------------------------------------------------------------- |
| Landing page | `client/index.html`  | Answer a 108 call, pick the patient, then ride the 3D ambulance to the hospital the ranking picks |
| App          | `client/app.html`    | Ambulance crew, hospital desk and city command screens, plus a 25-second demo                     |
| Server       | `server/`            | Node.js + Express REST API, MySQL, logins with roles, Socket.io live updates                      |
| Shared logic | `client/src/shared/` | The ranking engine, used by both the app and the server                                           |

Read **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for diagrams of how it all fits together, and **[docs/API.md](docs/API.md)** for the API.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer and [MySQL 8](https://dev.mysql.com/downloads/mysql/).

```bash
git clone https://github.com/dab1704/hospital-live.git
cd hospital-live/server
npm install
cp .env.example .env     # then put your MySQL password in .env
npm start
```

On first start the server creates the `hospital_live` database and its tables, and loads the sample hospitals and demo accounts. `npm run db:reset` puts everything back to the sample data.

No MySQL yet? Set `DB_DRIVER=memory` in `.env` (or skip the `.env` file). Everything works the same, but changes are lost when the server stops. The server says which one it is using when it starts.

Open **http://localhost:3000** for the landing page, and **http://localhost:3000/app.html** for the app. The header clock says **Live** when the app is connected to the server.

### Sign in

In live mode each screen signs in as one role. Use the quick buttons in the **Sign in** dialog. Every demo account's password is `hospitallive`.

| Role           | Username                                       | Can                                                   |
| -------------- | ---------------------------------------------- | ----------------------------------------------------- |
| Ambulance crew | `crew` or `crew2`                              | Send pre-alerts, cancel, mark arrived                 |
| Hospital desk  | `desk-stj`, `desk-man`, ... (one per hospital) | Update its own beds, accept or decline its pre-alerts |
| City command   | `command`                                      | See everything, correct any hospital's counts         |

**Two-screen demo (phone = ambulance, laptop = hospital):**

1. Laptop, tab 1: `http://localhost:3000/app.html?login=desk-man#desk` (Manipal desk). Tab 2: `http://localhost:3000/app.html?login=desk-sak#desk` (Sakra desk). Click once on each tab so the alarm can play.
2. Phone, on the same Wi-Fi: `http://<laptop Wi-Fi address>:3000/app.html?login=crew#crew` (the server prints this address when it starts, and **Pair a phone** shows it as a QR code).
3. Phone: pick **Stroke**, pickup **Whitefield**, tap **Pre-alert** on Manipal. The laptop is taken over by an incoming-ambulance screen with an alarm; the phone shows "Seen by the hospital desk".
4. Laptop: decline with a reason. The phone flashes red, vibrates and re-routes to Sakra. Accept on the Sakra tab and the phone turns green: bed locked.

The `?login=` links only work for the demo accounts.

**Without the server:** run any static server in `client/`, for example `npx serve client`, and the app runs in **Demo** mode with simulated bed changes and no login.

## How a bed is held

Sending a pre-alert takes the bed out of the hospital's free count straight away, so no other ambulance is sent to it. A decline, a cancel or 15 minutes without arrival gives it back. If two ambulances ask for the last ICU bed at the same moment, the database lets exactly one of them have it; the other gets "No ICU bed left" and re-routes. Details in [ARCHITECTURE.md](docs/ARCHITECTURE.md#6-bed-holds-and-simultaneous-requests).

## Tests

```bash
cd server
npm test                                                      # in-memory store
DB_DRIVER=mysql MYSQL_DATABASE=hospital_live_test npm test     # against MySQL (wipes that test database)
```

The tests cover the ranking rules, every API endpoint, who may do what for each role, and bed holds under load (ten requests at once for three beds give exactly three holds). GitHub Actions runs them on every push, both in memory and against a real MySQL 8 server.

## Put it online for free

The site runs on GitHub Pages in demo mode (no server needed).

1. Go to **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and click **Save**.
3. After a minute it is live at **https://dab1704.github.io/hospital-live/** (the root page forwards to `client/`).

## Tech

- **Frontend:** HTML, CSS, JavaScript ES modules, a canvas + SVG map on real OpenStreetMap roads, Three.js (3D), Web Audio API (sound). No framework, no build step.
- **Backend:** Node.js, Express, Socket.io, MySQL 8 (`mysql2`), JWT logins with scrypt-hashed passwords.
- **Tests:** Node's built-in test runner.

## Data

The Hospital names are real Bengaluru hospitals. All bed numbers, update times and trust scores are **sample data** for this prototype. There is no live connection to any hospital: a real rollout would need each hospital's agreement and a feed from its admission system.

## Credits

- **Map roads:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database Licence (ODbL). The arterial road skeleton (`client/src/app/data/roads.json`) is a compacted copy of the one exported by Aureon. The landing page uses the fuller network in `client/assets/data/bengaluru-roads.bin` (packed by `scripts/make-road-data.mjs`, see `client/assets/data/README.md`).
- **Map style and sound:** after [Aureon](https://github.com/RMP2005/Aureon) by Mayank Prakash (MIT licence): the dark road-network map look and the drone-and-distant-siren ambience (`client/src/app/utils/ambience.js` in the app, `client/src/landing/audio/sound-engine.js` on the landing page).
