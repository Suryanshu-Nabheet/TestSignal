import Database from 'better-sqlite3';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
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
  if (!(d.pragma('table_info(tokens)') as Array<{name:string}>).some(c=>c.name==='id')) d.exec('ALTER TABLE tokens ADD COLUMN id TEXT');
  d.exec("UPDATE tokens SET id=lower(hex(randomblob(16))) WHERE id IS NULL; CREATE UNIQUE INDEX IF NOT EXISTS tokens_id_idx ON tokens(id); INSERT OR IGNORE INTO schema_migrations(version) VALUES(2);");
  d.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); CREATE TABLE IF NOT EXISTS workspace_members(workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('owner','admin','contributor','viewer')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(workspace_id,user_id)); CREATE TABLE IF NOT EXISTS user_sessions(hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at TEXT NOT NULL,revoked_at TEXT); CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions(user_id); CREATE TABLE IF NOT EXISTS workspace_invites(hash TEXT PRIMARY KEY,id TEXT,workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,email TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','contributor','viewer')),created_by INTEGER REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at TEXT NOT NULL,accepted_at TEXT); INSERT OR IGNORE INTO schema_migrations(version) VALUES(3);`);
  if (!(d.pragma('table_info(workspace_invites)') as Array<{name:string}>).some(c=>c.name==='id')) d.exec('ALTER TABLE workspace_invites ADD COLUMN id TEXT');
  d.exec("UPDATE workspace_invites SET id=lower(hex(randomblob(16))) WHERE id IS NULL; CREATE UNIQUE INDEX IF NOT EXISTS workspace_invites_id_idx ON workspace_invites(id); CREATE INDEX IF NOT EXISTS workspace_members_user_idx ON workspace_members(user_id); CREATE INDEX IF NOT EXISTS workspace_invites_workspace_idx ON workspace_invites(workspace_id,accepted_at); CREATE TABLE IF NOT EXISTS auth_attempts(key TEXT PRIMARY KEY,failures INTEGER NOT NULL,window_started_at INTEGER NOT NULL,blocked_until INTEGER); INSERT OR IGNORE INTO schema_migrations(version) VALUES(5);");
  return d;
};
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export function hashPassword(password:string){const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`}
export function passwordMatches(password:string,stored:string){const [salt,expectedHex]=stored.split(':');if(!salt||!expectedHex)return false;const expected=Buffer.from(expectedHex,'hex');const actual=scryptSync(password,salt,64);return expected.length===actual.length&&timingSafeEqual(expected,actual)}
export function createUser(d:Database.Database,email:string,password:string,role:'owner'|'admin'|'contributor'|'viewer'='viewer'){const result=d.prepare('INSERT INTO users(email,password_hash) VALUES(?,?)').run(email.trim().toLowerCase(),hashPassword(password));return {id:Number(result.lastInsertRowid),role}}
export function createSession(d:Database.Database,userId:number,workspaceId:number){const secret=`ts_session_${randomBytes(32).toString('base64url')}`;d.prepare("INSERT INTO user_sessions(hash,user_id,workspace_id,expires_at) VALUES(?,?,?,datetime('now','+12 hours'))").run(tokenHash(secret),userId,workspaceId);return secret}
export function createInvite(d:Database.Database,workspaceId:number,email:string,role:'admin'|'contributor'|'viewer',createdBy:number|null){const secret=`ts_invite_${randomBytes(32).toString('base64url')}`;d.prepare("INSERT INTO workspace_invites(hash,id,workspace_id,email,role,created_by,expires_at) VALUES(?,?,?,?,?,?,datetime('now','+7 days'))").run(tokenHash(secret),randomUUID(),workspaceId,email.trim().toLowerCase(),role,createdBy);return secret}
export function issueToken(d: Database.Database, workspaceId: number, projectId: number | null = null) { const token=`ts_${randomBytes(32).toString('base64url')}`; d.prepare('INSERT INTO tokens(hash,workspace_id,project_id,id,expires_at) VALUES(?,?,?, ?,datetime(\'now\',\'+90 days\'))').run(tokenHash(token),workspaceId,projectId,randomUUID()); return token; }
export function createWorkspace(d: Database.Database,name:string) { const r=d.prepare('INSERT INTO workspaces(name) VALUES(?)').run(name); return {id:Number(r.lastInsertRowid),token:issueToken(d,Number(r.lastInsertRowid))}; }
export function createProject(d: Database.Database, workspaceId:number,name: string) { const result = d.prepare('INSERT INTO projects(workspace_id,name) VALUES (?,?)').run(workspaceId,name); return { id: Number(result.lastInsertRowid), token: issueToken(d,workspaceId,Number(result.lastInsertRowid)) }; }
