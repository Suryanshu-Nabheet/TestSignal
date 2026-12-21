# TestSignal

TestSignal stores JUnit results from any CI provider and makes run history, failures, and test outcome variation easy to inspect. It uses a local SQLite database and makes no AI or paid service calls. A flaky label means observed mixed outcomes across at least three stored observations; it is evidence, not a root cause.

## Run locally

Prerequisites: Node.js 20 or newer and npm. SQLite is embedded; no database service is needed.

```sh
npm install
npm run dev
```

Open http://localhost:3000. `GET /health` returns `{"status":"ok"}`. The database defaults to `./data/testsignal.db`; set `DATABASE_PATH` to change it and `PORT` to change the port. Back up the database by stopping the server and copying that file. TestSignal does not delete old data automatically.

Create a project (the token is returned once; save it in your CI secret store):

```sh
curl -sS -X POST http://localhost:3000/api/projects \
  -H 'content-type: application/json' -d '{"name":"checkout"}'
```

Ingest a JUnit report from any CI job:

```sh
curl -sS -X POST http://localhost:3000/api/ingest \
  -H "Authorization: Bearer $TESTSIGNAL_TOKEN" -H 'content-type: application/json' \
  -d "$(node -e 'const fs=require("fs"); console.log(JSON.stringify({xml:fs.readFileSync("reports/junit.xml","utf8"),branch:process.env.BRANCH_NAME||"unknown",commitSha:process.env.GIT_SHA,ciRunId:process.env.CI_RUN_ID}))')"
```

The report payload is limited to 2 MiB. Supported JUnit structures include nested suites, namespace prefixes, skipped tests, failures, errors and per-case `time` values in seconds. Re-submitting the same project and `ciRunId` replaces its cases. Project creation returns a project-scoped random bearer token; only its SHA-256 hash is stored. Keep the token private and rotate it by deleting the old token row and creating an operational replacement (token rotation UI is not yet available).

## API and interface

- `POST /api/projects` with `{ "name": "..." }` creates a project and returns its ID and one-time token.
- `POST /api/ingest` requires that token and `{ "xml": "...", "branch": "...", "commitSha": "...", "ciRunId": "..." }`.
- `GET /api/projects`, `GET /api/runs`, `GET /api/runs/:id`, and `GET /api/tests?q=...` expose saved data.
- `/` shows recent run totals and a searchable test inventory. Run links expose run details as JSON.

The interface uses real stored results and has a clear empty state. Current v1 limitations: authentication is required for ingestion but there are no user accounts or browser upload form; reads are workspace-wide in this single-workspace local deployment. Duration regression helper uses a three-sample median baseline and requires both 50% and 1 second growth; per-test historical regression display is not yet wired into the UI. Retention is unlimited. No uploaded report is logged.

## Development

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

SQLite schema is created on startup. `examples/sample.xml` is a small example report. To ingest it, use the API steps above with its contents as `xml`. This project is licensed under the MIT License.
