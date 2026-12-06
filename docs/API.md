# HospitalLive REST API

Base URL: `http://localhost:3000/api`. All bodies are JSON.

## Hospitals

| Method | Path | What it does |
|---|---|---|
| GET | `/hospitals` | List every hospital with free and total beds |
| GET | `/hospitals/:id` | One hospital |
| GET | `/hospitals/ranking?patient=stroke&area=wf&night=false` | Hospitals ranked for a patient |
| PATCH | `/hospitals/:id/beds` | Set free bed counts |
| POST | `/hospitals/:id/confirm` | "Nothing changed": refresh the timestamp |
| PATCH | `/hospitals/:id/diverting` | Set which specialties are diverting |

Example: set ICU beds at Manipal to 2 from the desk.

```http
PATCH /api/hospitals/man/beds
{ "free": { "icu": 2 }, "source": "Desk" }
```

`source` is one of `HMS feed`, `Desk`, `Telegram`, `Manual`. Counts must be whole numbers from 0 to the hospital's total.

## Pre-alerts

| Method | Path | What it does |
|---|---|---|
| GET | `/alerts` | Recent pre-alerts, newest first |
| POST | `/alerts` | Create a pre-alert that holds a bed for 15 minutes |
| PATCH | `/alerts/:id` | Hospital accepts or declines (only once) |

```http
POST /api/alerts
{ "hospitalId": "stj", "patient": "cardiac", "unit": "KA-53-G-1087" }

PATCH /api/alerts/<id>
{ "accepted": false, "reason": "Cath lab busy" }
```

## Live events (Socket.io)

| Event | Sent when |
|---|---|
| `hospital:updated` | Beds, diverting list or timestamp changed |
| `alert:created` | A crew sent a pre-alert |
| `alert:answered` | A hospital accepted or declined |

## Errors

Errors come back as `{ "error": "message" }` with status 400 (bad input), 404 (not found) or 409 (alert already answered).

Patient keys: `stroke`, `cardiac`, `trauma`, `burns`, `child`, `breath`. Area keys: `wf`, `jn`, `hb`, `ec`, `mj`, `yl`, `kr`.
