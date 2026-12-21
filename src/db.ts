import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export const db = (path = process.env.DATABASE_PATH ?? './data/testsignal.db') => {
  mkdirSync(dirname(path), { recursive: true }); const d = new Database(path); d.pragma('journal_mode = WAL'); d.pragma('foreign_keys = ON');
  d.exec(`CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL); CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id)); CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id), branch TEXT NOT NULL, commit_sha TEXT, ci_run_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(project_id,ci_run_id)); CREATE TABLE IF NOT EXISTS test_cases(id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE, name TEXT NOT NULL, classname TEXT NOT NULL, outcome TEXT NOT NULL, duration REAL NOT NULL, message TEXT);`); return d;
};
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export function createProject(d: Database.Database, name: string) { const result = d.prepare('INSERT INTO projects(name) VALUES (?)').run(name); const token = `ts_${randomBytes(24).toString('base64url')}`; d.prepare('INSERT INTO tokens(hash,project_id) VALUES (?,?)').run(tokenHash(token), result.lastInsertRowid); return { id: Number(result.lastInsertRowid), token }; }
