# HospitalLive

Live hospital bed availability for ambulances in Bengaluru. A V-semester mini project (BCS506), BMSIT&M CSE, 2026-27, by Debangshu Banerjee and Swabhiman Swain.

**The problem:** an ambulance crew often phones hospital after hospital to find a free ICU bed or ventilator, and the numbers they hear can be hours old.

**The idea:** hospitals update beds, ICU and ventilators (straight from admit/discharge, or with one tap on a Telegram bot). Crews see hospitals ranked for their patient, with the age of every number, and can send a pre-alert that holds a bed for 15 minutes while they drive.

## What's in this repo

| File | What it is |
|---|---|
| `index.html` | Animated landing page: a 3D ambulance drives through the city as you scroll, with siren sounds (Three.js + Web Audio) |
| `app/index.html` | The clickable prototype: ambulance crew screen, hospital desk, city command, and a 25-second demo |

Both are plain HTML, CSS and JavaScript in one file each. No build step, no install.

## Run it on your computer

1. Download or clone this repo.
2. Double-click `index.html` to open it in Chrome or Edge.
3. Click anywhere once to turn on the sound (browsers block audio until you click), then scroll.
4. Press **Open HospitalLive** to go to the app.

You need an internet connection, because the page loads Three.js and the font from a CDN.

## Put it online for free (GitHub Pages)

1. On GitHub, open this repo, then **Settings → Pages**.
2. Under "Build and deployment", pick **Deploy from a branch**, branch `main`, folder `/ (root)`, and press **Save**.
3. After a minute your site is at `https://<your-username>.github.io/hospital-live/`.

## How the landing page works (for learning)

- **3D scene:** `THREE.Scene`, a camera and a renderer draw the city. The road is a `CatmullRomCurve3` (a smooth curve through points); the ambulance is built from boxes and cylinders.
- **Scroll story:** the page reads how far you've scrolled (0 to 1) and moves the ambulance that far along the curve each frame (`requestAnimationFrame`).
- **Sound:** every sound is generated in code with the Web Audio API. The siren is oscillators whose pitch is swept by a slow oscillator (an LFO); the horn, screech and boom are short generated sounds.

## Data

Hospital names are real Bengaluru hospitals; all bed numbers are **sample data** for the demo.

## Next steps (real version)

Node.js + Express + MySQL backend, Socket.io for live updates, Leaflet maps, and a Telegram bot for hospital desks.
