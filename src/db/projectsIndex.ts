import { mkdirSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import type { ProjectMeta } from "../types.js";
import { createId } from "../utils/ids.js";

const dataDir = path.join(process.cwd(), "data");
mkdirSync(dataDir, { recursive: true });

const indexDbPath = path.join(dataDir, "projects.db");
const indexDb = new Database(indexDbPath);

indexDb.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    db_path TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

const listProjectsStmt = indexDb.prepare(`
  SELECT id, code, name, db_path as dbPath, created_at as createdAt, updated_at as updatedAt
  FROM projects
  ORDER BY updated_at DESC, created_at DESC
`);

const getProjectByIdStmt = indexDb.prepare(`
  SELECT id, code, name, db_path as dbPath, created_at as createdAt, updated_at as updatedAt
  FROM projects WHERE id = ?
`);

const getProjectByCodeStmt = indexDb.prepare(`
  SELECT id, code, name, db_path as dbPath, created_at as createdAt, updated_at as updatedAt
  FROM projects WHERE code = ?
`);

const insertProjectStmt = indexDb.prepare(`
  INSERT INTO projects (id, code, name, db_path, created_at, updated_at)
  VALUES (@id, @code, @name, @dbPath, @createdAt, @updatedAt)
`);

const touchProjectStmt = indexDb.prepare(`
  UPDATE projects SET updated_at = @updatedAt WHERE id = @id
`);

function projectsRootDir() {
  const root = path.join(dataDir, "projects");
  mkdirSync(root, { recursive: true });
  return root;
}

function normalizeCode(code: string) {
  return code.trim().toLowerCase();
}

export function listProjects() {
  return listProjectsStmt.all() as ProjectMeta[];
}

export function getProjectById(projectId: string) {
  return getProjectByIdStmt.get(projectId) as ProjectMeta | undefined;
}

export function createProject(code: string, name: string) {
  const normalizedCode = normalizeCode(code);
  if (!/^[a-z0-9-]+$/.test(normalizedCode)) {
    throw new Error("Project code must match [a-z0-9-]");
  }

  if (getProjectByCodeStmt.get(normalizedCode)) {
    throw new Error("Project code already exists");
  }

  const id = createId();
  const now = Date.now();
  const dbDir = path.join(projectsRootDir(), normalizedCode);
  mkdirSync(dbDir, { recursive: true });
  const dbPath = path.join(dbDir, "app.db");

  insertProjectStmt.run({
    id,
    code: normalizedCode,
    name: name.trim(),
    dbPath,
    createdAt: now,
    updatedAt: now,
  });

  return getProjectById(id) as ProjectMeta;
}

export function touchProject(projectId: string) {
  touchProjectStmt.run({ id: projectId, updatedAt: Date.now() });
}
