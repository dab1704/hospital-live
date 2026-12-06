# HospitalLive REST API

Base URL: `http://localhost:3000/api`. All bodies are JSON.

## Logging in

```http
POST /api/auth/login
{ "username": "desk-stj", "password": "hospitallive" }

→ { "token": "eyJ...", "user": { "username": "desk-stj", "role": "desk", "hospitalId": "stj", ... } }
```

Send the token with every request that changes data:

```http
Authorization: Bearer eyJ...
```

| Role      | Demo accounts                                     | May                                            |
| --------- | ------------------------------------------------- | ---------------------------------------------- |
| `crew`    | `crew` (KA-53-G-1087), `crew2` (KA-01-G-1080)     | Send and close its own pre-alerts              |
| `desk`    | `desk-<hospital id>`, e.g. `desk-stj`, `desk-man` | Change its own hospital; answer its pre-alerts |
| `command` | `command`                                         | See all alerts; change any hospital's counts   |

Every demo account uses the password `hospitallive` (set `DEMO_PASSWORD` to change it). `GET /api/auth/me` returns the logged-in user.

## Hospitals

| Method | Path                                                    | Who                | What it does                             |
| ------ | ------------------------------------------------------- | ------------------ | ---------------------------------------- |
| GET    | `/hospitals`                                            | anyone             | Every hospital with free and total beds  |
| GET    | `/hospitals/:id`                                        | anyone             | One hospital                             |
| GET    | `/hospitals/ranking?patient=stroke&area=wf&night=false` | anyone             | Hospitals ranked for a patient           |
| PATCH  | `/hospitals/:id/beds`                                   | that desk, command | Set free bed counts                      |
| POST   | `/hospitals/:id/confirm`                                | that desk, command | "Nothing changed": refresh the timestamp |
| PATCH  | `/hospitals/:id/diverting`                              | that desk, command | Set which specialties are diverting      |

```http
PATCH /api/hospitals/man/beds
{ "free": { "icu": 2 }, "source": "Desk" }
```

`free` counts beds that are empty **and not held** for an incoming ambulance. `source` is one of `HMS feed`, `Desk`, `Telegram`, `Manual`.

## Pre-alerts (bed holds)

| Method | Path                      | Who                   | What it does                                                           |
| ------ | ------------------------- | --------------------- | ---------------------------------------------------------------------- |
| GET    | `/alerts`                 | any login             | Recent alerts: a desk sees its hospital's, a crew its own, command all |
| POST   | `/alerts`                 | crew                  | Hold one bed for 15 minutes and alert the hospital                     |
| PATCH  | `/alerts/:id`             | that hospital's desk  | Accept or decline (only while pending)                                 |
| POST   | `/alerts/:id/cancel`      | the crew that sent it | Give the bed back                                                      |
| POST   | `/alerts/:id/arrived`     | the crew that sent it | Patient handed over; the bed is now used                               |
| POST   | `/alerts/:id/bed-missing` | the crew that sent it | No bed on arrival; lowers the hospital's trust                         |

```http
POST /api/alerts
{ "hospitalId": "stj", "patient": "cardiac", "pickup": "kr", "etaMinutes": 12 }
→ 201 { "id": "...", "status": "pending", "unit": "KA-53-G-1087", "holdUntil": 1765050000000, ... }
→ 409 { "error": "No ICU bed left at St. John's Medical College. Another ambulance may have just taken it." }

PATCH /api/alerts/<id>
{ "accepted": false, "reason": "Cath lab busy" }
```

The ambulance number comes from the crew's login, not the request. Holds that are neither used nor answered within 15 minutes expire and the bed goes back. See [ARCHITECTURE.md](ARCHITECTURE.md#6-bed-holds-and-simultaneous-requests) for how simultaneous requests are handled.

## Live events (Socket.io)

Connect with `io({ auth: { token } })` to receive the events meant for your role.

| Event              | Goes to                            | Sent when                                                     |
| ------------------ | ---------------------------------- | ------------------------------------------------------------- |
| `hospital:updated` | everyone                           | Beds, diverting list or timestamp changed                     |
| `alert:created`    | that hospital's desk, command      | A crew sent a pre-alert                                       |
| `alert:answered`   | that ambulance, that desk, command | An alert was accepted, declined, cancelled, expired or closed |

## Other

| Method | Path      | What it does                                                                                          |
| ------ | --------- | ----------------------------------------------------------------------------------------------------- |
| GET    | `/health` | `{ ok: true }`                                                                                        |
| GET    | `/info`   | Wi-Fi addresses for pairing a phone, the storage in use (`mysql` or `memory`), and `sampleData: true` |

## Errors

Errors come back as `{ "error": "message" }`:

| Status | Meaning                                                                      |
| ------ | ---------------------------------------------------------------------------- |
| 400    | Bad input                                                                    |
| 401    | Not logged in, or wrong password                                             |
| 403    | Logged in, but this role or account may not do this                          |
| 404    | Not found                                                                    |
| 409    | Someone else got there first: no bed left, or the alert was already answered |

Patient keys: `stroke`, `cardiac`, `trauma`, `burns`, `child`, `breath`. Area keys: `wf`, `jn`, `hb`, `ec`, `mj`, `yl`, `kr`.
