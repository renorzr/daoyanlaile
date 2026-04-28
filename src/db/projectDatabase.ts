import Database from "better-sqlite3";

import { getProjectById } from "./projectsIndex.js";

const projectDbs = new Map<string, Database.Database>();

function hasColumn(db: Database.Database, tableName: string, columnName: string) {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === columnName);
}

function initializeProjectDb(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      script_text TEXT NOT NULL DEFAULT '',
      style_guide TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scenes (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      desc TEXT NOT NULL DEFAULT '',
      environment_desc TEXT NOT NULL DEFAULT '',
      selected_reference_asset_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS characters (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      desc TEXT NOT NULL DEFAULT '',
      selected_reference_asset_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS props (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      desc TEXT NOT NULL DEFAULT '',
      selected_reference_asset_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS environments (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      desc TEXT NOT NULL DEFAULT '',
      panorama_prompt_description TEXT NOT NULL DEFAULT '',
      selected_panorama_asset_id TEXT,
      selected_reference_asset_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shots (
      id INTEGER PRIMARY KEY,
      scene_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      dialogue TEXT NOT NULL DEFAULT '',
      camera TEXT NOT NULL DEFAULT '',
      reference_frame_description TEXT NOT NULL DEFAULT '',
      first_frame_description TEXT NOT NULL DEFAULT '',
      last_frame_description TEXT NOT NULL DEFAULT '',
      selected_reference_asset_id TEXT,
      selected_first_frame_asset_id TEXT,
      selected_last_frame_asset_id TEXT,
      selected_video_asset_id TEXT,
      use_last_frame_as_first_frame_reference INTEGER NOT NULL DEFAULT 0,
      use_first_frame_as_last_frame_reference INTEGER NOT NULL DEFAULT 0,
      video_image_mode TEXT NOT NULL DEFAULT 'reference',
      video_prompt TEXT NOT NULL DEFAULT '',
      video_mode TEXT NOT NULL DEFAULT 'std',
      video_duration TEXT NOT NULL DEFAULT '5',
      video_aspect_ratio TEXT NOT NULL DEFAULT '16:9',
      video_sound TEXT NOT NULL DEFAULT 'off',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scene_characters (
      scene_id INTEGER NOT NULL,
      character_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (scene_id, character_id)
    );

    CREATE TABLE IF NOT EXISTS scene_props (
      scene_id INTEGER NOT NULL,
      prop_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (scene_id, prop_id)
    );

    CREATE TABLE IF NOT EXISTS character_props (
      character_id INTEGER NOT NULL,
      prop_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (character_id, prop_id)
    );

    CREATE TABLE IF NOT EXISTS shot_characters (
      shot_id INTEGER NOT NULL,
      character_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (shot_id, character_id)
    );

    CREATE TABLE IF NOT EXISTS shot_props (
      shot_id INTEGER NOT NULL,
      prop_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (shot_id, prop_id)
    );

    CREATE TABLE IF NOT EXISTS shot_environment_images (
      shot_id INTEGER NOT NULL,
      asset_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (shot_id, asset_id)
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      asset_type TEXT NOT NULL,
      storage_key TEXT,
      status TEXT NOT NULL,
      progress REAL NOT NULL DEFAULT 0,
      has_audio INTEGER NOT NULL DEFAULT 0,
      task_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  if (!hasColumn(db, "scenes", "environment_id")) {
    db.exec("ALTER TABLE scenes ADD COLUMN environment_id INTEGER");
  }

  if (!hasColumn(db, "shots", "video_image_mode")) {
    db.exec("ALTER TABLE shots ADD COLUMN video_image_mode TEXT NOT NULL DEFAULT 'reference'");
  }

  if (!hasColumn(db, "shots", "use_last_frame_as_first_frame_reference")) {
    db.exec("ALTER TABLE shots ADD COLUMN use_last_frame_as_first_frame_reference INTEGER NOT NULL DEFAULT 0");
  }

  if (!hasColumn(db, "shots", "use_first_frame_as_last_frame_reference")) {
    db.exec("ALTER TABLE shots ADD COLUMN use_first_frame_as_last_frame_reference INTEGER NOT NULL DEFAULT 0");
  }

  if (!hasColumn(db, "assets", "has_audio")) {
    db.exec("ALTER TABLE assets ADD COLUMN has_audio INTEGER NOT NULL DEFAULT 0");
  }

  if (!hasColumn(db, "environments", "selected_panorama_asset_id")) {
    db.exec("ALTER TABLE environments ADD COLUMN selected_panorama_asset_id TEXT");
  }

  if (!hasColumn(db, "environments", "panorama_prompt_description")) {
    db.exec("ALTER TABLE environments ADD COLUMN panorama_prompt_description TEXT NOT NULL DEFAULT ''");
  }

  db.prepare(
    `INSERT INTO project_meta (id, script_text, style_guide, updated_at)
     VALUES (1, '', '', @updatedAt)
     ON CONFLICT(id) DO NOTHING`,
  ).run({ updatedAt: Date.now() });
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
