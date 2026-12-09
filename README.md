# Forke Status

Public status page for Forke at https://status.forke.space.

- `monitor/components.json` lists the groups and components. Each component has a `url`, checked over HTTPS from GitHub Actions.
- `monitor/check.mjs` runs every 5 minutes (`.github/workflows/monitor.yml`) and keeps `status.json` on the `data` branch: each component's state, 366 days of daily check counts and incidents. Each target gets three tries over 30 seconds; if every target fails and the runner cannot reach Google, GitHub or Cloudflare either, the run is discarded as a runner network problem. Incidents open after two bad runs in a row (about 10 minutes) and close on the next good one.
- `monitor/false-alarms.json` lists ISO time prefixes (such as `"2026-11-23T09:1"`) of runs that were false alarms. The monitor removes incidents that started then and the failed checks recorded then.
- `monitor/notes.json` adds a write-up to an incident: `{ "<incident id>": { "title": "...", "note": "..." } }`.
- `site/build.mjs` pre-renders `index.html`, `history/`, `status.json`, `llms.txt`, `robots.txt` and `sitemap.xml` from that data, so search engines and link previews see the current status. `.github/workflows/pages.yml` publishes it every 30 minutes and whenever the monitor sees the status change. In the browser, `site/app.mjs` refreshes from the data branch every minute.

Preview locally: `node site/build.mjs <status.json> .preview`, then open `.preview/index.html` through any static server, adding `?data=/status.json` to read the local file.

GitHub throttles scheduled workflows, so `/etc/cron.d/forke-status-trigger` on the Forke server runs `/opt/forke/scripts/status-trigger.sh` every 5 minutes to dispatch `monitor.yml`. It does nothing until `/opt/forke/env/status-trigger.env` holds `GITHUB_TOKEN` (a fine-grained token for this repository with Actions read and write).

Every `/status` path on Forke's domains redirects here.
