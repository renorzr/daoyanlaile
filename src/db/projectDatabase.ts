import Database from "better-sqlite3";

import { getProjectById } from "./projectsIndex.js";

const projectDbs = new Map<string, Database.Database>();

function initializeProjectDb(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

export function getProjectDb(projectId: string) {
  const existing = projectDbs.get(projectId);
  if (existing) {
    return existing;
  }

  const project = getProjectById(projectId);
  if (!project) {
    throw new Error("Project not found");
  }

  const db = new Database(project.dbPath);
  initializeProjectDb(db);
  projectDbs.set(projectId, db);
  return db;
}
