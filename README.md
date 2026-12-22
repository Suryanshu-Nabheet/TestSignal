# TestSignal

TestSignal stores JUnit results from any CI provider and makes run history, failures, and test outcome variation easy to inspect. It uses a local SQLite database and makes no AI or paid service calls. A flaky label means observed mixed outcomes across at least three stored observations; it is evidence, not a root cause.

## Run locally

Prerequisites: Node.js 20 or newer and npm. SQLite is embedded; no database service is needed.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. `GET /health` returns `{"status":"ok"}` for liveness; `GET /health/ready` checks SQLite readiness and returns 503 if the database query fails. The database defaults to `./data/testsignal.db`; set `DATABASE_PATH` to change it and `PORT` to change the port. Back up the database after stopping the server cleanly with Ctrl+C or SIGTERM, then copy the database file. TestSignal closes SQLite cleanly on shutdown so WAL changes are checkpointed before the copy. `GET /api/export.csv` with a workspace bearer token exports case-level history. TestSignal does not delete old data automatically.

On first launch, use the browser setup form to create a workspace owner account and save the one-time workspace API token. The account session is stored in an HttpOnly, SameSite cookie and expires after 12 hours. Use the account for the browser; use project-scoped API tokens for CI. The API setup route is available for scripted provisioning:

```sh
curl -sS -X POST http://localhost:3000/api/setup \
  -H 'content-type: application/json' -d '{"name":"checkout","email":"owner@example.com","password":"use-a-long-unique-password"}'
```

For API provisioning, use the returned workspace token to create a project with `POST /api/projects`; save its project scoped token in your CI secret store. Tokens expire after 90 days. Workspace tokens can create projects, issue tokens with `POST /api/tokens`, and revoke them with `DELETE /api/tokens` and body `{ "token": "..." }`. Workspace tokens can read and administer only their workspace; project tokens can ingest and read only their project. Account sessions can read workspace data according to their membership role.

Ingest a JUnit report from any CI job:

```sh
curl -sS -X POST http://localhost:3000/api/ingest \
  -H "Authorization: Bearer $TESTSIGNAL_TOKEN" -H 'content-type: application/json' \
  -d "$(node -e 'const fs=require("fs"); console.log(JSON.stringify({xml:fs.readFileSync("reports/junit.xml","utf8"),branch:process.env.BRANCH_NAME||"unknown",commitSha:process.env.GIT_SHA,ciRunId:process.env.CI_RUN_ID}))')"
```

The report payload is limited to 2 MiB. Supported JUnit structures include nested suites, namespace prefixes, skipped tests, failures, errors and per-case `time` values in seconds. Re-submitting the same project and `ciRunId` replaces its cases. Project creation returns a project-scoped random bearer token; only its SHA-256 hash is stored. Keep the token private. In the browser, open **API token management**, create a replacement, store it in CI, then revoke the old token. The API also supports `GET /api/tokens`, `POST /api/tokens`, and `DELETE /api/tokens` by opaque token ID or the original raw token.

## API and interface

- `POST /api/setup` creates the first workspace and returns its ID and one-time workspace token; pass both `email` and `password` to create the first owner account. `POST /api/projects` requires a workspace admin account or workspace API token.
- `POST /api/ingest` requires that token and `{ "xml": "...", "branch": "...", "commitSha": "...", "ciRunId": "..." }`.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/session`, and `POST /api/auth/workspace` manage account sessions and workspace selection. `POST /api/auth/accept-invite` accepts a one-time invitation. `GET /api/members`, `POST /api/members/invite`, `PATCH /api/members/:userId`, `DELETE /api/members/:userId`, and the `/api/member-invites` endpoints manage workspace membership. `GET /api/projects`, `GET /api/runs`, `GET /api/runs/:id`, and `GET /api/tests?q=...` accept a bearer token or valid account session and expose only authorized workspace or project data. Run history and test inventory accept optional `project`, `branch`, and `status` query filters. Run history returns up to 100 newest runs; pass the last run ID as `before` to fetch the next older page. CSV export prefixes spreadsheet formula-like values with an apostrophe to keep imported cells inert. Project tokens cannot select another project.
- `POST /api/upload?project=...` accepts raw XML as `application/xml` with a project token or contributor-or-higher workspace account (2 MiB maximum).
- `GET /api/export.csv` exports authorized test-case history.
- `GET /api/test-history?project=...&classname=...&name=...` returns chronological observations for one test, with project-token scope enforced.
- `/` shows recent run totals and a searchable test inventory. Run links open a readable detail page with failure messages and durations.

Workspace setup creates an owner account. Owners and administrators can invite administrators, contributors, and viewers from **Workspace members**; invite links expire after seven days and are shown once. Contributors can upload reports; viewers can inspect results but cannot upload or administer projects and tokens. Administrators can create projects, manage API tokens, and invite members. Project tokens remain restricted to their project. Passwords are salted and stored with scrypt; account sessions use HttpOnly cookies. Workspace switching is supported for accounts with multiple memberships. Duration regression uses the median of up to 19 earlier observations and requires at least three prior observations, 50% growth, and 1 second growth. Retention is unlimited.

## Development

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

SQLite schema migrations run on startup and preserve data from the earlier single-workspace schema. Migration versions are recorded in `schema_migrations`. `examples/sample.xml` is a small example report. To populate a fresh database with five sample runs showing stable outcomes, mixed outcomes, and a duration increase, run `npm run seed`; it prints the workspace and project tokens once. Use the workspace token in the browser API token field to inspect the sample data. Run the seed command only against a fresh database. This project is licensed under the MIT License.

### Browser tests

`npm run e2e` runs Playwright against Chromium. The default runner uses Playwright-managed Chromium. Install it with `npx playwright install chromium`. To use a system browser instead, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its path (for example `/usr/bin/chromium`). CI installs Playwright Chromium and runs the same suite.

### Container deployment

Build and run the provided image with persistent storage:

```sh
docker build -t testsignal .
docker run --name testsignal -p 3000:3000 -v testsignal-data:/data testsignal
```

For direct TLS, mount certificate files read-only and configure the HTTPS port:

```sh
docker run --name testsignal -p 3443:3443 -v testsignal-data:/data -v "$PWD/certs:/run/tls:ro" -e PORT=3443 -e TLS_CERT_PATH=/run/tls/fullchain.pem -e TLS_KEY_PATH=/run/tls/privkey.pem testsignal
```

The container runs as the unprivileged `node` user. `/health` is used by the image health check. Keep the `/data` volume persistent and back it up while the container is stopped. TestSignal can terminate TLS directly when `TLS_CERT_PATH` and `TLS_KEY_PATH` point to readable PEM certificate and private-key files; set both or neither. Mount the files read-only in a container and expose HTTPS on `PORT`. A trusted reverse proxy is also supported; set `TRUST_PROXY=true` when it sends `X-Forwarded-Proto` so account cookies receive the Secure flag. The image is a single-process SQLite deployment and is not intended to share a live SQLite file across replicas.
