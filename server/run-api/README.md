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

## Rebuilding the page as soon as a run arrives

GitHub runs the scheduled build only every few hours, so the API starts the deploy itself
after every saved or removed workout (sends within 30 seconds of each other make one
build). The page then updates in about 2 minutes. This needs a GitHub token on the server:

1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token.
   Repository access: only `rajilsaj/rajilsaj.github.io`. Permissions: **Actions: Read and
   write** (nothing else).
2. On the server, add it to `/etc/rajil-run-api.env` (never paste it anywhere else):
   `RUN_API_GITHUB_TOKEN=github_pat_...`
3. Update and restart: `sudo bash setup.sh`, then check
   `journalctl -u rajil-run-api -f` while you run the Shortcut: you should see
   `rebuild: started`.

Without the token everything works as before; the page waits for the scheduled build.

The answer to the Shortcut also says when the workout it sent is an older run that was
already saved (`warning`): that means today's run is not in Apple Health yet.

## More details a workout can carry

Besides the fields above, the API accepts:

| Field | Example | Notes |
| --- | --- | --- |
| `effort` | `6` | 1 to 10 |
| `notes` | `Easy laps downtown.` | up to 600 characters |
| `location` | `Fayetteville` | defaults to `RUN_API_PLACE` |
| `steps` | `13800` | steps taken during the workout; becomes steps per minute |
| `elevationFt` or `elevationM` | `434` | |
| `tempF` or `tempC`, `humidityPct` | `33`, `97` | looked up when left out (see below) |
| `hrSamples` | one heart rate per line | becomes the time in zones 1 to 5 |
| `hrTimes` | one date per line, same order | makes the zones exact, adds heart rate to each split |
| `distSamples`, `distTimes` | one distance and one date per line | become the mile splits |

Sending a workout again keeps the details the new copy leaves out.

What the API works out itself:

- **Weather.** With no temperature sent, it asks [Open-Meteo](https://open-meteo.com) for
  the temperature and humidity at the hour the workout started, at `RUN_API_LAT` /
  `RUN_API_LON` (or the `lat` / `lon` sent with the workout). Works for the last 90 days.
- **Heart-rate zones.** From `hrSamples`, with the limits in `RUN_API_ZONES`
  (default `132,145,157,170`, the same zones as the page).
- **Mile splits.** From `distSamples` and `distTimes`. The samples are scaled to add up
  to the workout distance, so their unit does not matter.
- **Cadence.** From `steps` and the workout time.

The place defaults (`RUN_API_PLACE`, `RUN_API_LAT`, `RUN_API_LON`) live in
`/etc/rajil-run-api.env`; restart with `systemctl restart rajil-run-api` after a change.

## When Caddy runs in Docker (this server)

Caddy is the container `n8n-caddy-1`, with its config in `/opt/n8n/Caddyfile`. A
container cannot reach `127.0.0.1` on the host, so the API listens on the Docker
network's gateway (`RUN_API_HOST=172.18.0.1` in `/etc/rajil-run-api.env`), the firewall
lets the containers in (`ufw allow from 172.18.0.0/16 to any port 8788 proto tcp`), and
the Caddy line is `reverse_proxy /api/run/* 172.18.0.1:8788`. Reload with:

```bash
docker exec n8n-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Edit the Caddyfile in place, not with `sed -i`: Docker mounts that single file, and a
replaced file is not seen by the container.

## Sending a whole day of samples

The Shortcuts "Find Health Samples" action can only filter by day, not by time of day
("is between" two moments of the same day finds nothing). So the Shortcut asks for the
samples of the workout's day (`Start Date is on` the workout's start date) and sends each
list together with its times: `hrSamples` + `hrTimes`, `distSamples` + `distTimes`,
`stepSamples` + `stepTimes`. The API keeps only the samples recorded between the
workout's `start` and `end`, so `start` must carry its time zone offset
(`2026-12-21T04:53:50-05:00`).

## Filling in an earlier run

The Actions "Find Workout" action can only filter by workout type, not by date, so the
Shortcut always finds the latest run. To fill in an earlier run that is already saved
(zones, cadence, splits), send that day's samples: in a copy of the Shortcut, set the
three "Find Health Samples" boxes to `Start Date is on <that day>` and run it. When none
of the samples falls inside the workout that was sent, the API adds them to the run(s)
saved for the day the samples were recorded, and says so in `info`. The latest run is
left as it was.
