import path from "node:path";

import Database from "better-sqlite3";

type ProjectRow = {
  id: string;
  code: string;
  name: string;
  dbPath: string;
};

type SceneRow = {
  id: number;
  name: string;
  desc: string;
  environmentDesc: string;
  selectedReferenceAssetId?: string | null;
  environmentId?: number | null;
};

type ExistingEnvironmentRow = {
  id: number;
};

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const projectIndex = args.indexOf("--project");
const projectFilter = projectIndex >= 0 ? args[projectIndex + 1] : undefined;

const rootDir = process.cwd();
const projectsIndexPath = path.join(rootDir, "data", "projects.db");
const indexDb = new Database(projectsIndexPath, { readonly: true });

function hasColumn(db: Database.Database, tableName: string, columnName: string) {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === columnName);
}

function ensureSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS environments (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      desc TEXT NOT NULL DEFAULT '',
      selected_reference_asset_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shot_environment_images (
      shot_id INTEGER NOT NULL,
      asset_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (shot_id, asset_id)
    );
  `);

  if (!hasColumn(db, "scenes", "environment_id")) {
    db.exec("ALTER TABLE scenes ADD COLUMN environment_id INTEGER");
  }
}

function buildEnvironmentName(scene: SceneRow) {
  const base = (scene.name || "场景").trim();
  return base.endsWith("环境") ? base : `${base}环境`;
}

function migrateProject(project: ProjectRow) {
  const db = new Database(project.dbPath);
  const now = Date.now();
  const summary = {
    createdEnvironments: 0,
    movedAssets: 0,
    linkedShots: 0,
    skippedScenes: 0,
  };

  console.log(`\n[project] ${project.code} (${project.id}) ${apply ? "apply" : "dry-run"}`);

  const transaction = db.transaction(() => {
    ensureSchema(db);

    const scenes = db.prepare(
      `SELECT id, name, desc, environment_desc as environmentDesc,
              selected_reference_asset_id as selectedReferenceAssetId,
              environment_id as environmentId
       FROM scenes
       ORDER BY id ASC`,
    ).all() as SceneRow[];

    const insertEnvironmentStmt = db.prepare(
      `INSERT INTO environments (id, name, desc, selected_reference_asset_id, created_at, updated_at)
       VALUES (@id, @name, @desc, @selectedReferenceAssetId, @createdAt, @updatedAt)`,
    );
    const updateSceneEnvironmentStmt = db.prepare(
      `UPDATE scenes
       SET environment_id = @environmentId,
           updated_at = @updatedAt
       WHERE id = @sceneId`,
    );
    const moveSceneAssetsStmt = db.prepare(
      `UPDATE assets
       SET entity_type = 'environment',
           entity_id = @environmentId,
           updated_at = @updatedAt
       WHERE entity_type = 'scene'
         AND entity_id = @sceneId
         AND asset_type = 'reference'`,
    );
    const insertShotEnvironmentImageStmt = db.prepare(
      `INSERT OR IGNORE INTO shot_environment_images (shot_id, asset_id, sort_order)
       VALUES (@shotId, @assetId, @sortOrder)`,
    );
    let nextEnvironmentId = (
      db.prepare("SELECT COALESCE(MAX(id), 0) + 1 as nextId FROM environments").get() as { nextId: number }
    ).nextId;

    for (const scene of scenes) {
      if (scene.environmentId) {
        console.log(`  [skip] scene#${scene.id} already linked to environment#${scene.environmentId}`);
        summary.skippedScenes += 1;
        continue;
      }

      const sceneAssetIds = db.prepare(
        `SELECT id
         FROM assets
         WHERE entity_type = 'scene'
           AND entity_id = ?
           AND asset_type = 'reference'
         ORDER BY created_at ASC, id ASC`,
      ).all(scene.id) as Array<{ id: string }>;

      const environmentId = nextEnvironmentId;
      nextEnvironmentId += 1;
      const selectedReferenceAssetId = scene.selectedReferenceAssetId ?? sceneAssetIds[0]?.id ?? null;
      const environmentName = buildEnvironmentName(scene);

      console.log(
        `  [migrate] scene#${scene.id} ${scene.name || "(unnamed)"} -> environment#${environmentId} ${environmentName}`,
      );

      summary.createdEnvironments += 1;

      if (apply) {
        insertEnvironmentStmt.run({
          id: environmentId,
          name: environmentName,
          desc: scene.environmentDesc ?? "",
          selectedReferenceAssetId,
          createdAt: now,
          updatedAt: now,
        });
        updateSceneEnvironmentStmt.run({ sceneId: scene.id, environmentId, updatedAt: now });
      }

      if (sceneAssetIds.length > 0) {
        console.log(`    [assets] move ${sceneAssetIds.length} reference image(s) to environment#${environmentId}`);
        summary.movedAssets += sceneAssetIds.length;
        if (apply) {
          moveSceneAssetsStmt.run({ sceneId: scene.id, environmentId, updatedAt: now });
        }
      }

      if (selectedReferenceAssetId) {
        const shotRows = db.prepare("SELECT id FROM shots WHERE scene_id = ? ORDER BY sort_order ASC, id ASC").all(scene.id) as Array<{ id: number }>;
        if (shotRows.length > 0) {
          console.log(`    [shots] link ${shotRows.length} shot(s) to default environment image ${selectedReferenceAssetId}`);
          summary.linkedShots += shotRows.length;
          if (apply) {
            shotRows.forEach((shotRow) => {
              insertShotEnvironmentImageStmt.run({ shotId: shotRow.id, assetId: selectedReferenceAssetId, sortOrder: 1 });
            });
          }
        }
      }
    }
  });

  transaction();

  console.log(
    `  [summary] environments=${summary.createdEnvironments}, movedAssets=${summary.movedAssets}, linkedShots=${summary.linkedShots}, skippedScenes=${summary.skippedScenes}`,
  );
  db.close();
}

const projects = indexDb
  .prepare(
    `SELECT id, code, name, db_path as dbPath
     FROM projects
     ${projectFilter ? "WHERE id = @projectId" : ""}
     ORDER BY updated_at DESC, created_at DESC`,
  )
  .all(projectFilter ? { projectId: projectFilter } : {}) as ProjectRow[];

if (projects.length === 0) {
  console.log(projectFilter ? `No project found for id ${projectFilter}` : "No projects found");
  indexDb.close();
  process.exit(0);
}

for (const project of projects) {
  migrateProject(project);
}

indexDb.close();
