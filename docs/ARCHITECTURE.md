# HospitalLive architecture

HospitalLive helps an ambulance crew find a hospital that can actually take their patient right now, and holds the bed while they drive. This document explains how the code is organised and how data moves through it.

## 1. The big picture

```mermaid
flowchart LR
  subgraph Users
    crew[Ambulance crew<br/>phone or tablet]
    desk[Hospital desk<br/>browser]
    nurse[Nurse<br/>Telegram]
    command[City command<br/>browser]
  end

  subgraph Client["client/ (browser)"]
    landing[Landing page<br/>index.html]
    app[App<br/>app.html]
  end

  subgraph Server["server/ (Node.js)"]
    api[Express REST API<br/>/api/...]
    rt[Socket.io<br/>live updates]
    repo[(Repositories<br/>MySQL, or memory)]
  end

  shared[[client/src/shared<br/>ranking + domain rules]]
  hms[Hospital HMS<br/>admit / discharge events]

  crew --> app
  desk --> app
  command --> app
  nurse -. bot, planned .-> api
  app -- fetch --> api
  api --> repo
  api -- broadcast --> rt
  rt -- push --> app
  hms -. planned .-> api
  app --- shared
  api --- shared
```

- **Client** is plain HTML, CSS and JavaScript ES modules. No framework and no build step, so every file you see is the file the browser runs.
- **Server** is Node.js with Express for the REST API and Socket.io to push changes to every open screen instantly.
- **Shared** code (the ranking engine and the domain constants) is written once and imported by both the browser and the server, so they can never disagree about which hospital is best.

## 2. Folder structure

```
hospital-live/
├── client/                      everything the browser loads
│   ├── index.html               landing page (3D ambulance story)
│   ├── app.html                 the app: crew, hospital desk, city command
│   ├── assets/css/              landing.css, app.css
│   └── src/
│       ├── shared/              used by browser AND server
│       │   ├── constants.js     bed types, specialties, patient types, areas
│       │   ├── geo.js           distance and drive-time estimates
│       │   ├── ranking.js       the ranking engine (the core idea)
│       │   └── seed-hospitals.js sample hospitals
│       ├── app/
│       │   ├── main.js          entry point: wires everything, routing, loops
│       │   ├── state.js         single source of truth + change notification
│       │   ├── data/            static map geometry
│       │   ├── services/        business logic, no HTML in here
│       │   │   ├── api.js       talks to the server (live mode) or no-ops (demo mode)
│       │   │   ├── trips.js     pre-alert → accept/decline → drive → arrive
│       │   │   ├── hospitals.js desk updates: beds, confirm, divert, trust
│       │   │   ├── telegram-bot.js  parses /icu 2, /same, /divert stroke
│       │   │   ├── admit-discharge-simulator.js  fake HMS events in demo mode
│       │   │   ├── ranking-context.js  ranks using what the crew picked
│       │   │   ├── activity-log.js
│       │   │   └── demo.js      the scripted 25-second demo
│       │   ├── views/           turn state into HTML, wire button clicks
│       │   │   ├── crew-view.js, map-view.js, desk-view.js, command-view.js
│       │   │   ├── sign-in.js   live mode login dialog
│       │   │   └── pair-phone.js QR code to open the crew screen on a phone
│       │   └── utils/           dom.js, time.js, animate.js
│       └── landing/
│           ├── main.js          108 call → patient → story → scene + sound
│           ├── call-screen.js   the incoming 108 call and patient picker
│           ├── story.js         runs the real ranking for the chosen patient; what happens along the scroll
│           ├── audio/sound-engine.js  siren, horn, screech (Web Audio API)
│           ├── scene/           Three.js world: road, city, hospitals, ambulance, camera
│           └── vendor/three.js  pins the Three.js version in one place
├── server/
│   ├── src/
│   ├── .env.example             copy to .env: MySQL login, JWT secret
│   ├── src/
│   │   ├── index.js             opens the database, starts HTTP + Socket.io + hold sweeper
│   │   ├── app.js               Express app: middleware, routes, static client
│   │   ├── config.js            environment settings
│   │   ├── realtime.js          Socket.io rooms per hospital, ambulance and command
│   │   ├── auth/                passwords (scrypt), tokens (JWT), roles and route guards
│   │   ├── routes/              URL → guard → controller function
│   │   ├── controllers/         validate input, call repository, broadcast, reply
│   │   ├── services/            hold-sweeper.js: gives back beds after 15 minutes
│   │   ├── repositories/        the only code that touches stored data
│   │   │   ├── index.js         picks MySQL or memory; documents the functions both provide
│   │   │   ├── mysql/           mysql2 queries and transactions; creates tables on first run
│   │   │   └── memory/          plain objects, no database needed
│   │   └── middleware/          error handling
│   ├── db/schema.sql            MySQL tables
│   └── test/                    node:test: ranking, API, logins, bed holds under load
└── docs/                        this file, API.md
```

## 3. Layers and their one job each

| Layer         | Folder                    | Its one job                                                         | Must not                    |
| ------------- | ------------------------- | ------------------------------------------------------------------- | --------------------------- |
| View          | `client/src/app/views`    | Draw state as HTML; turn clicks into service calls                  | Change data directly        |
| Service       | `client/src/app/services` | Business rules: what happens when a desk declines, how a trip moves | Touch the DOM               |
| State         | `client/src/app/state.js` | Hold all data; tell views to re-render                              | Contain rules               |
| Shared domain | `client/src/shared`       | Ranking and vocabulary used on both sides                           | Import browser or Node APIs |
| Route         | `server/src/routes`       | Map a URL and method to a controller, behind a role guard           | Contain logic               |
| Controller    | `server/src/controllers`  | Validate, call the repository, broadcast, respond                   | Know how data is stored     |
| Repository    | `server/src/repositories` | Read and write data                                                 | Know about HTTP             |

Keeping these boundaries is what makes the code easy to change. For example, MySQL and the in-memory store are two folders inside `repositories/`; no controller knows which one is running.

## 4. How one change flows through the app

The browser app uses a simple one-way data flow:

```mermaid
flowchart LR
  click[User clicks<br/>'Pre-alert'] --> view[crew-view.js]
  view --> service[trips.sendPreAlert]
  service --> state[(state.js)]
  service --> api[api.js → server]
  state -- notifyChange --> render[renderAll:<br/>crew, desk, command views]
```

## 5. A pre-alert, end to end (live mode)

```mermaid
sequenceDiagram
  participant Crew as Crew screen (crew login)
  participant API as Express API
  participant DB as MySQL
  participant RT as Socket.io
  participant Desk as Hospital desk (desk login)

  Crew->>Crew: rankHospitals(patient, pickup)
  Crew->>API: POST /api/alerts {hospitalId, patient}
  API->>DB: UPDATE bed_counts SET free = free - 1 WHERE free > 0
  alt a bed was free
    DB-->>API: 1 row changed, alert saved as pending
    API->>RT: hospital:updated (everyone), alert:created (that desk + command)
    RT-->>Desk: shows patient, ETA, Accept / Decline
    Desk->>API: PATCH /api/alerts/:id {accepted:false, reason}
    API->>DB: lock alert row, check still pending, set declined, free + 1
    API->>RT: alert:answered (that ambulance + desk + command)
    Crew->>Crew: rerouteToNextHospital() → new pre-alert
  else no bed left
    DB-->>API: 0 rows changed
    API-->>Crew: 409 "No ICU bed left", crew re-routes
  end
```

## 6. Bed holds and simultaneous requests

A pre-alert **holds** a bed: the bed leaves `free_count` the moment the alert is created, so the ranking stops sending other ambulances to it. What happens next:

| Alert becomes | When                                                 | The held bed                                     |
| ------------- | ---------------------------------------------------- | ------------------------------------------------ |
| `accepted`    | the desk accepts                                     | stays held                                       |
| `used`        | the crew arrives                                     | now has the patient                              |
| `declined`    | the desk declines                                    | goes back to free                                |
| `cancelled`   | the crew cancels, or the desk didn't answer in 45 s  | goes back to free                                |
| `expired`     | 15 minutes pass without arrival (checked every 30 s) | goes back to free                                |
| `missing`     | the crew arrives and there is no bed                 | not given back; the hospital's trust score drops |

**Two ambulances, one last ICU bed.** The hold is a single conditional `UPDATE ... WHERE free_count > 0`. MySQL locks the row while it runs, so the second request waits, sees 0 and changes nothing; it gets `409 No ICU bed left`. In the in-memory store, the check and the change run with no `await` between them, and Node runs one piece of JavaScript at a time, so the same is true.

**A desk clicking Accept twice, or Accept and Decline together.** Answering locks the alert row with `SELECT ... FOR UPDATE` inside a transaction and only proceeds if the alert is still `pending`. The second click gets `409`.

`server/test/bed-holds.test.js` proves both: ten requests at once for three beds give exactly three holds, and the count never goes below zero. GitHub Actions runs these tests against a real MySQL 8 server on every push.

## 7. Logins and roles

| Role      | Account                                        | May                                                                                   |
| --------- | ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| `crew`    | one per ambulance (`crew`, `crew2`)            | send pre-alerts for its own unit; cancel or close its own alerts                      |
| `desk`    | one per hospital (`desk-stj`, `desk-man`, ...) | update that hospital's beds; accept or decline its pre-alerts                         |
| `command` | `command`                                      | see every alert; correct any hospital's counts; cannot accept patients for a hospital |

Reading hospitals and the ranking needs no login. Passwords are hashed with scrypt; a login returns a JWT that the browser sends as `Authorization: Bearer ...`. Socket.io screens join a room for their role, so a desk only receives its own hospital's pre-alerts. Guards live in `server/src/auth/roles.js`.

## 8. The ranking engine

`client/src/shared/ranking.js` decides the order. For each hospital:

1. **Exclude** it if it lacks the specialty, is diverting that specialty, has no free bed of the needed type, or already declined this patient.
2. **Score** the rest:

   `score = bedScore × freshness × trust × 25 / (driveMinutes + 25)`
   - `bedScore` = 0.55 + 0.15 × min(freeBeds, 3)
   - `freshness` = 1 for data under 15 minutes old, falling to 0.35
   - `trust` drops by 0.15 each time a crew reports "bed wasn't there"

3. **Sort** best first and show `match` as a percentage of the best score.

Stale data is not hidden, only ranked lower, so a crew still sees every option.

## 9. Demo mode and live mode

|                   | Demo mode                             | Live mode                                    |
| ----------------- | ------------------------------------- | -------------------------------------------- |
| How to start      | open `client/` with any static server | `cd server && npm start`                     |
| Data              | sample hospitals in the browser       | sample hospitals in MySQL (or server memory) |
| Login             | none                                  | crew, hospital desk or command account       |
| Bed changes       | simulated admit/discharge every 4.5 s | from desk screens, shared across all screens |
| Header clock says | `Demo`                                | `Live`                                       |

`services/api.js` decides this at startup by calling `GET /api/hospitals`. If the server answers, the app is live; otherwise every API call quietly does nothing.

## 10. Next steps

- **HMS feed:** a `POST /api/events/adt` endpoint that hospital systems call on every admit and discharge.
- **Telegram bot:** move `telegram-bot.js` logic to the server using the grammY library.
- **Maps and routing:** Leaflet with OpenStreetMap tiles, and OSRM for real drive times.
- **Accounts:** real user management (today the demo accounts are created from the sample data), HTTPS, and rate limits on login.
- **Abuse checks:** flag an ambulance that holds beds at many hospitals at once (the `alerts` table already has an index for this).
