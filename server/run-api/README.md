# Run API (Hetzner)

A small backend for [rajil.me/run](https://rajil.me/run). It receives workouts from an
iPhone Shortcut and keeps them in one JSON file on the server. The site build reads
that file and adds the workouts to the page.

```
iPhone Shortcut ──POST──► https://rajil.me/api/run/workouts ──► /var/lib/rajil-run-api/workouts.json
                                                                        │
              GitHub Actions build (every 15 min, and on every push) ◄──┘   scripts/run-sync.mjs
                              │
                              ▼
                        rajil.me/run
```

A workout shows up on the page at the next build, so within about 15 minutes.

## One-time setup on the server

Log in to the server, then:

```bash
curl -fsSL https://raw.githubusercontent.com/rajilsaj/rajilsaj.github.io/main/server/run-api/setup.sh -o setup.sh
sudo bash setup.sh
```

The script installs Node.js if it is missing, starts the API as a service
(`rajil-run-api`) that only listens on the server itself, creates a token and prints it
once. Then do the one step it asks for: add this line inside the `rajil.me { ... }`
block of `/etc/caddy/Caddyfile` and reload Caddy.

```
reverse_proxy /api/run/* 127.0.0.1:8788
```

```bash
sudo systemctl reload caddy
curl https://rajil.me/api/run/health     # {"ok":true}
```

Run `setup.sh` again any time to update `server.cjs`. The token and the data are kept.

## The token

Only someone with the token can add or remove workouts. It can do nothing else: it
cannot change the site's code or reach GitHub. It lives in `/etc/rajil-run-api.env`.
To change it, edit that file and run `sudo systemctl restart rajil-run-api`.

## What to send

`POST https://rajil.me/api/run/workouts` with the header
`Authorization: Bearer <token>` and a JSON body:

| Field                                      | Needed | Example                     | Notes                                                  |
| ------------------------------------------ | ------ | --------------------------- | ------------------------------------------------------ |
| `type`                                     | yes    | `Running`                   | anything containing run, walk, hike, cycl, bik or ride |
| `start`                                    | yes    | `2026-12-21T17:05:00-05:00` | ISO 8601; the clock time is kept as written            |
| `end`                                      | no     | `2026-12-21T17:58:10-05:00` |                                                        |
| `durationSec`, `durationMin` or `duration` | yes    | `3144`, `52.4` or `52:24`   | one of them                                            |
| `distanceMi` or `distanceKm`               | no     | `5.21`                      |                                                        |
| `activeCal`, `totalCal`                    | no     | `588`                       |                                                        |
| `avgHr`                                    | no     | `152`                       |                                                        |
| `elevationFt`, `avgCadence`, `avgPower`    | no     |                             |                                                        |

Numbers may arrive with their unit (`"5.21 mi"`); the unit is ignored, so send miles in
`distanceMi` and kilometres in `distanceKm`. Sending the same `start` again replaces
that workout. To remove one:
`DELETE https://rajil.me/api/run/workouts?id=2026-12-21T17:05` with the same header.

## How it meets the hand-written log

`src/data/runs.ts` is still the main log. A received workout is left out when the log
already has an entry of that kind on the same day that starts at the same time (or has
no time). So to add splits, zones or notes, write the full entry in `runs.ts` as before
and the received copy steps aside.

## The Shortcut

1. **Find Health Samples** — Type: Workouts. Sort by Start Date, Latest First. Limit: 1.
2. **Find Health Samples** — Type: Heart Rate. Filter: Start Date is between the
   workout's Start Date and End Date.
3. **Calculate Statistics** — Average, of the heart rate samples.
4. **Format Date** (twice) — the workout's Start Date and End Date, format ISO 8601,
   with time.
5. **Dictionary** — `type` (the workout's type), `start`, `end` (the two formatted
   dates), `durationMin` (the workout's duration in minutes), `distanceMi` (its
   distance in miles), `activeCal` (its active energy), `avgHr` (the average from step 3).
6. **Get Contents of URL** — URL `https://rajil.me/api/run/workouts`, Method POST,
   Headers: `Authorization` = `Bearer <token>`, Request Body: JSON, the dictionary.
7. **Show Notification** — the result of step 6. `"ok": true` means it was saved; the
   `saved` part shows exactly what the server understood.

The names of the workout details differ a little between iOS versions. Step 7 is there
so you can see at once if a value did not come through.
