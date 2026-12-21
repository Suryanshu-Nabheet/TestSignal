import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export const db = (path = process.env.DATABASE_PATH ?? './data/testsignal.db') => {
  mkdirSync(dirname(path), { recursive: true }); const d = new Database(path); d.pragma('journal_mode = WAL'); d.pragma('foreign_keys = ON');
  const projectCols = d.pragma('table_info(projects)') as Array<{name:string}>;
  if (projectCols.length && !projectCols.some(c=>c.name==='workspace_id')) {
    d.pragma('foreign_keys = OFF');
    try {
      d.exec(`BEGIN IMMEDIATE;
        CREATE TABLE workspaces(id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE);
        INSERT INTO workspaces(id,name) VALUES (1,'Default');
        ALTER TABLE projects RENAME TO projects_legacy;
        ALTER TABLE tokens RENAME TO tokens_legacy;
        ALTER TABLE runs RENAME TO runs_legacy;
        ALTER TABLE test_cases RENAME TO test_cases_legacy;
        CREATE TABLE projects(id INTEGER PRIMARY KEY,workspace_id INTEGER NOT NULL REFERENCES workspaces(id),name TEXT NOT NULL,UNIQUE(workspace_id,name));
        INSERT INTO projects(id,workspace_id,name) SELECT id,1,name FROM projects_legacy;
        CREATE TABLE tokens(hash TEXT PRIMARY KEY,workspace_id INTEGER NOT NULL REFERENCES workspaces(id),project_id INTEGER REFERENCES projects(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at TEXT,revoked_at TEXT);
        INSERT INTO tokens(hash,workspace_id,project_id,expires_at) SELECT hash,1,project_id,datetime('now','+90 days') FROM tokens_legacy;
        CREATE TABLE runs(id INTEGER PRIMARY KEY,project_id INTEGER NOT NULL REFERENCES projects(id),branch TEXT NOT NULL,commit_sha TEXT,ci_run_id TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(project_id,ci_run_id));
        INSERT INTO runs(id,project_id,branch,commit_sha,ci_run_id,created_at) SELECT id,project_id,branch,commit_sha,ci_run_id,created_at FROM runs_legacy;
        CREATE TABLE test_cases(id INTEGER PRIMARY KEY,run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,name TEXT NOT NULL,classname TEXT NOT NULL,outcome TEXT NOT NULL,duration REAL NOT NULL,message TEXT);
        INSERT INTO test_cases(id,run_id,name,classname,outcome,duration,message) SELECT id,run_id,name,classname,outcome,duration,message FROM test_cases_legacy;
        DROP TABLE test_cases_legacy; DROP TABLE runs_legacy; DROP TABLE tokens_legacy; DROP TABLE projects_legacy;
        COMMIT;`);
    } catch (error) {
      d.exec('ROLLBACK');
      throw error;
    } finally {
      d.pragma('foreign_keys = ON');
    }
  } else {
    d.exec(`CREATE TABLE IF NOT EXISTS workspaces(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE); CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL, UNIQUE(workspace_id,name)); CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id), project_id INTEGER REFERENCES projects(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at TEXT, revoked_at TEXT);`);
  }
  d.exec(`CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id), branch TEXT NOT NULL, commit_sha TEXT, ci_run_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(project_id,ci_run_id)); CREATE TABLE IF NOT EXISTS test_cases(id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE, name TEXT NOT NULL, classname TEXT NOT NULL, outcome TEXT NOT NULL, duration REAL NOT NULL, message TEXT); INSERT OR IGNORE INTO schema_migrations(version) VALUES(1);`);
  return d;
};
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export function issueToken(d: Database.Database, workspaceId: number, projectId: number | null = null) { const token=`ts_${randomBytes(32).toString('base64url')}`; d.prepare('INSERT INTO tokens(hash,workspace_id,project_id,expires_at) VALUES(?,?,?,datetime(\'now\',\'+90 days\'))').run(tokenHash(token),workspaceId,projectId); return token; }
export function createWorkspace(d: Database.Database,name:string) { const r=d.prepare('INSERT INTO workspaces(name) VALUES(?)').run(name); return {id:Number(r.lastInsertRowid),token:issueToken(d,Number(r.lastInsertRowid))}; }
export function createProject(d: Database.Database, workspaceId:number,name: string) { const result = d.prepare('INSERT INTO projects(workspace_id,name) VALUES (?,?)').run(workspaceId,name); return { id: Number(result.lastInsertRowid), token: issueToken(d,workspaceId,Number(result.lastInsertRowid)) }; }
