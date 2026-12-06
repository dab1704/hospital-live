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
    repo[(Repositories<br/>memory now, MySQL next)]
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
│       │   └── utils/           dom.js, time.js, animate.js
│       └── landing/
│           ├── main.js          scroll → story → scene + sound
│           ├── story.js         what happens at each point of the scroll
│           ├── audio/sound-engine.js  siren, horn, screech (Web Audio API)
│           ├── scene/           Three.js world: road, city, hospitals, ambulance, camera
│           └── vendor/three.js  pins the Three.js version in one place
├── server/
│   ├── src/
│   │   ├── index.js             starts HTTP + Socket.io
│   │   ├── app.js               Express app: middleware, routes, static client
│   │   ├── config.js            environment settings
│   │   ├── realtime.js          broadcast(event, data) to all screens
│   │   ├── routes/              URL → controller function
│   │   ├── controllers/         validate input, call repository, broadcast, reply
│   │   ├── repositories/        the only code that touches stored data
│   │   └── middleware/          error handling
│   ├── db/schema.sql            MySQL tables for the next step
│   └── test/                    node:test unit + API tests
└── docs/                        this file, API.md
```

## 3. Layers and their one job each

| Layer | Folder | Its one job | Must not |
|---|---|---|---|
| View | `client/src/app/views` | Draw state as HTML; turn clicks into service calls | Change data directly |
| Service | `client/src/app/services` | Business rules: what happens when a desk declines, how a trip moves | Touch the DOM |
| State | `client/src/app/state.js` | Hold all data; tell views to re-render | Contain rules |
| Shared domain | `client/src/shared` | Ranking and vocabulary used on both sides | Import browser or Node APIs |
| Route | `server/src/routes` | Map a URL and method to a controller | Contain logic |
| Controller | `server/src/controllers` | Validate, call the repository, broadcast, respond | Know how data is stored |
| Repository | `server/src/repositories` | Read and write data | Know about HTTP |

Keeping these boundaries is what makes the code easy to change. For example, moving from memory to MySQL only touches `repositories/`.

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
  participant Crew as Crew screen
  participant API as Express API
  participant RT as Socket.io
  participant Desk as Hospital desk screen

  Crew->>Crew: rankHospitals(patient, pickup)
  Crew->>API: POST /api/alerts {hospitalId, patient, unit}
  API->>RT: broadcast alert:created
  RT-->>Desk: alert:created (shows patient, ETA, Accept / Decline)
  Desk->>API: PATCH /api/alerts/:id {accepted:false, reason}
  API->>RT: broadcast alert:answered
  Crew->>Crew: rerouteToNextHospital() → new pre-alert
  Desk->>API: PATCH /api/hospitals/:id/beds {free:{icu:1}}
  API->>RT: broadcast hospital:updated
  RT-->>Crew: every open screen updates its counts
```

## 6. The ranking engine

`client/src/shared/ranking.js` decides the order. For each hospital:

1. **Exclude** it if it lacks the specialty, is diverting that specialty, has no free bed of the needed type, or already declined this patient.
2. **Score** the rest:

   `score = bedScore × freshness × trust × 25 / (driveMinutes + 25)`

   - `bedScore` = 0.55 + 0.15 × min(freeBeds, 3)
   - `freshness` = 1 for data under 15 minutes old, falling to 0.35
   - `trust` drops by 0.15 each time a crew reports "bed wasn't there"
3. **Sort** best first and show `match` as a percentage of the best score.

Stale data is not hidden, only ranked lower, so a crew still sees every option.

## 7. Demo mode and live mode

| | Demo mode | Live mode |
|---|---|---|
| How to start | open `client/` with any static server | `cd server && npm start` |
| Data | sample hospitals in the browser | sample hospitals on the server |
| Bed changes | simulated admit/discharge every 4.5 s | from desk screens, shared across all screens |
| Header clock says | `Demo` | `Live` |

`services/api.js` decides this at startup by calling `GET /api/hospitals`. If the server answers, the app is live; otherwise every API call quietly does nothing.

## 8. Next steps

- **MySQL:** create the tables in `server/db/schema.sql` and reimplement the two repository files with `mysql2`.
- **HMS feed:** a `POST /api/events/adt` endpoint that hospital systems call on every admit and discharge.
- **Telegram bot:** move `telegram-bot.js` logic to the server using the grammY library.
- **Maps and routing:** Leaflet with OpenStreetMap tiles, and OSRM for real drive times.
- **Login:** separate roles for crew, desk and command.
