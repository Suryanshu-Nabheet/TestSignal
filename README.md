# TestSignal

TestSignal stores JUnit results from any CI provider and makes run history, failures, and test outcome variation easy to inspect. It uses a local SQLite database and makes no AI or paid service calls. A flaky label means observed mixed outcomes across at least three stored observations; it is evidence, not a root cause.

## Run locally

Prerequisites: Node.js 20 or newer and npm. SQLite is embedded; no database service is needed.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. `GET /health` returns `{"status":"ok"}` for liveness; `GET /health/ready` checks SQLite readiness and returns 503 if the database query fails. The database defaults to `./data/testsignal.db`; set `DATABASE_PATH` to change it and `PORT` to change the port. Back up the database after stopping the server cleanly with Ctrl+C or SIGTERM, then copy the database file. TestSignal closes SQLite cleanly on shutdown so WAL changes are checkpointed before the copy. `GET /api/export.csv` with a workspace bearer token exports case-level history. TestSignal does not delete old data automatically.

On first launch, use the browser setup form to create a workspace and save its one-time token. Connect with that workspace token, create a project in the browser, then save the project token for CI. The API setup route is available for scripted provisioning:

```sh
curl -sS -X POST http://localhost:3000/api/setup \
  -H 'content-type: application/json' -d '{"name":"checkout"}'
```

For API provisioning, use the returned workspace token to create a project with `POST /api/projects`; save its project scoped token in your CI secret store. Tokens expire after 90 days. Workspace tokens can create projects, issue tokens with `POST /api/tokens`, and revoke them with `DELETE /api/tokens` and body `{ "token": "..." }`. Workspace tokens can read only their workspace; project tokens can ingest only into their project. All data reads require a bearer token.

Ingest a JUnit report from any CI job:

```sh
curl -sS -X POST http://localhost:3000/api/ingest \
  -H "Authorization: Bearer $TESTSIGNAL_TOKEN" -H 'content-type: application/json' \
  -d "$(node -e 'const fs=require("fs"); console.log(JSON.stringify({xml:fs.readFileSync("reports/junit.xml","utf8"),branch:process.env.BRANCH_NAME||"unknown",commitSha:process.env.GIT_SHA,ciRunId:process.env.CI_RUN_ID}))')"
```

The report payload is limited to 2 MiB. Supported JUnit structures include nested suites, namespace prefixes, skipped tests, failures, errors and per-case `time` values in seconds. Re-submitting the same project and `ciRunId` replaces its cases. Project creation returns a project-scoped random bearer token; only its SHA-256 hash is stored. Keep the token private and rotate it by revoking the old token with `DELETE /api/tokens`, then issuing a replacement with `POST /api/tokens` (token rotation UI is not yet available).

## API and interface

- `POST /api/setup` creates the first workspace and returns its ID and one-time token. `POST /api/projects` requires a workspace token.
- `POST /api/ingest` requires that token and `{ "xml": "...", "branch": "...", "commitSha": "...", "ciRunId": "..." }`.
- `GET /api/projects`, `GET /api/runs`, `GET /api/runs/:id`, and `GET /api/tests?q=...` require a token and expose only its authorized workspace or project data. Run history and test inventory accept optional `project`, `branch`, and `status` query filters. Run history returns up to 100 newest runs; pass the last run ID as `before` to fetch the next older page. CSV export prefixes spreadsheet formula-like values with an apostrophe to keep imported cells inert. Project tokens cannot select another project.
- `POST /api/upload` accepts raw XML as `application/xml` with a project token (2 MiB maximum).
- `GET /api/export.csv` exports authorized test-case history.
- `GET /api/test-history?project=...&classname=...&name=...` returns chronological observations for one test, with project-token scope enforced.
- `/` shows recent run totals and a searchable test inventory. Run links open a readable detail page with failure messages and durations.

The interface has a setup flow, token entry, browser upload, searchable results, and an empty state. There are no user accounts or workspace membership roles; a workspace token is the administrator credential. Duration regression uses the median of up to 19 earlier observations and requires at least three prior observations, 50% growth, and 1 second growth. Retention is unlimited.

## Development

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

SQLite schema migrations run on startup and preserve data from the earlier single-workspace schema. Migration version 1 is recorded in `schema_migrations`. `examples/sample.xml` is a small example report. To populate a fresh database with five sample runs showing stable outcomes, mixed outcomes, and a duration increase, run `npm run seed`; it prints the workspace and project tokens once. Use the workspace token in the browser token field to inspect the sample data. Run the seed command only against a fresh database. This project is licensed under the MIT License.

### Browser tests

`npm run e2e` runs Playwright against Chromium. The default runner uses Playwright-managed Chromium. Install it with `npx playwright install chromium`. To use a system browser instead, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its path (for example `/usr/bin/chromium`). CI installs Playwright Chromium and runs the same suite.

### Container deployment

Build and run the provided image with persistent storage:

```sh
docker build -t testsignal .
docker run --name testsignal -p 3000:3000 -v testsignal-data:/data testsignal
```

The container runs as the unprivileged `node` user. `/health` is used by the image health check. Keep the `/data` volume persistent and back it up while the container is stopped. Put TLS and network access controls in a trusted reverse proxy; TestSignal does not terminate TLS itself. The image is a single-process SQLite deployment and is not intended to share a live SQLite file across replicas.
