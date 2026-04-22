import type Database from "better-sqlite3";

import type { Asset, ProjectState, ScriptAnalysisResult, ShotDraft } from "../types.js";
import { getProjectDb } from "../db/projectDatabase.js";
import { sanitizeProjectState } from "../services/assetModel.js";

const projectCache = new Map<string, ProjectState>();

function now() {
  return Date.now();
}

function mapRowsById(rows: Array<Record<string, number>>, keyField: string, valueField: string) {
  const map = new Map();
  for (const row of rows) {
    const key = row[keyField];
    const current = map.get(key) ?? [];
    current.push(row[valueField]);
    map.set(key, current);
  }
  return map;
}

function loadAssets(db: Database.Database, entityType: string, assetType: string) {
  const rows = db
    .prepare(
      `SELECT id, entity_id as entityId, storage_key as storageKey, status, progress, task_id as taskId
       FROM assets
       WHERE entity_type = ? AND asset_type = ?
       ORDER BY created_at ASC`,
    )
    .all(entityType, assetType) as Array<{
      id: string;
      entityId: number;
      storageKey?: string;
      status: string;
      progress: number;
      taskId?: string;
    }>;

  const grouped = new Map();
  for (const row of rows) {
    const list = grouped.get(row.entityId) ?? [];
    list.push({
      id: row.id,
      storageKey: row.storageKey ?? undefined,
      status: row.status,
      progress: row.progress,
      taskId: row.taskId ?? undefined,
      kind: assetType === "reference" ? "reference" : "generated",
      shotImageType:
        assetType === "shot_reference"
          ? "reference"
          : assetType === "shot_first_frame"
            ? "first_frame"
            : assetType === "shot_last_frame"
              ? "last_frame"
              : undefined,
    });
    grouped.set(row.entityId, list);
  }
  return grouped;
}

function patchAssets(list: Asset[], assetId: string, patch: Partial<Pick<Asset, "taskId" | "storageKey" | "status" | "progress">>) {
  return list.map((asset) => (asset.id === assetId ? { ...asset, ...patch } : asset));
}

function patchAssetInProject(project: ProjectState, assetId: string, patch: Partial<Pick<Asset, "taskId" | "storageKey" | "status" | "progress">>) {
  return {
    ...project,
    characters: project.characters.map((character) => ({
      ...character,
      referenceImages: patchAssets(character.referenceImages ?? [], assetId, patch),
    })),
    scenes: project.scenes.map((scene) => ({
      ...scene,
      referenceImages: patchAssets(scene.referenceImages ?? [], assetId, patch),
    })),
    props: project.props.map((prop) => ({
      ...prop,
      referenceImages: patchAssets(prop.referenceImages ?? [], assetId, patch),
    })),
    shots: project.shots.map((shot) => ({
      ...shot,
      images: patchAssets(shot.images ?? [], assetId, patch),
      videos: patchAssets(shot.videos ?? [], assetId, patch),
    })),
  };
}

function patchEntitySelectedReferenceInProject(
  project: ProjectState,
  entityType: "character" | "scene" | "prop",
  entityId: number,
  assetId: string,
) {
  if (entityType === "character") {
    return {
      ...project,
      characters: project.characters.map((character) =>
        character.id === entityId ? { ...character, selectedReferenceImageId: character.selectedReferenceImageId ?? assetId } : character,
      ),
    };
  }

  if (entityType === "scene") {
    return {
      ...project,
      scenes: project.scenes.map((scene) =>
        scene.id === entityId ? { ...scene, selectedReferenceImageId: scene.selectedReferenceImageId ?? assetId } : scene,
      ),
    };
  }

  return {
    ...project,
    props: project.props.map((prop) =>
      prop.id === entityId ? { ...prop, selectedReferenceImageId: prop.selectedReferenceImageId ?? assetId } : prop,
    ),
  };
}

function appendAssetToProject(project: ProjectState, entityType: string, entityId: number, assetType: string, asset: Asset) {
  if (entityType === "character") {
    return {
      ...project,
      characters: project.characters.map((character) =>
        character.id === entityId
          ? {
              ...character,
              referenceImages: [...(character.referenceImages ?? []), asset],
            }
          : character,
      ),
    };
  }

  if (entityType === "scene") {
    return {
      ...project,
      scenes: project.scenes.map((scene) =>
        scene.id === entityId
          ? {
              ...scene,
              referenceImages: [...(scene.referenceImages ?? []), asset],
            }
          : scene,
      ),
    };
  }

  if (entityType === "prop") {
    return {
      ...project,
      props: project.props.map((prop) =>
        prop.id === entityId
          ? {
              ...prop,
              referenceImages: [...(prop.referenceImages ?? []), asset],
            }
          : prop,
      ),
    };
  }

  if (entityType === "shot") {
    return {
      ...project,
      shots: project.shots.map((shot) =>
        shot.id === entityId
          ? {
              ...shot,
              images: assetType === "generated_video" ? shot.images : [...(shot.images ?? []), asset],
              videos: assetType === "generated_video" ? [...(shot.videos ?? []), asset] : shot.videos,
            }
          : shot,
      ),
    };
  }

  return project;
}

function aggregateProjectState(projectId: string): ProjectState {
  const db = getProjectDb(projectId);
  const meta = db.prepare("SELECT script_text as scriptText, style_guide as styleGuide FROM project_meta WHERE id = 1").get() as
    | { scriptText: string; styleGuide: string }
    | undefined;

  const sceneCharacters = mapRowsById(
    db.prepare("SELECT scene_id as sceneId, character_id as characterId FROM scene_characters ORDER BY sort_order ASC").all() as Array<Record<string, number>>,
    "sceneId",
    "characterId",
  );
  const sceneProps = mapRowsById(
    db.prepare("SELECT scene_id as sceneId, prop_id as propId FROM scene_props ORDER BY sort_order ASC").all() as Array<Record<string, number>>,
    "sceneId",
    "propId",
  );
  const characterProps = mapRowsById(
    db.prepare("SELECT character_id as characterId, prop_id as propId FROM character_props ORDER BY sort_order ASC").all() as Array<Record<string, number>>,
    "characterId",
    "propId",
  );
  const shotCharacters = mapRowsById(
    db.prepare("SELECT shot_id as shotId, character_id as characterId FROM shot_characters ORDER BY sort_order ASC").all() as Array<Record<string, number>>,
    "shotId",
    "characterId",
  );
  const shotProps = mapRowsById(
    db.prepare("SELECT shot_id as shotId, prop_id as propId FROM shot_props ORDER BY sort_order ASC").all() as Array<Record<string, number>>,
    "shotId",
    "propId",
  );

  const characterReferenceAssets = loadAssets(db, "character", "reference");
  const sceneReferenceAssets = loadAssets(db, "scene", "reference");
  const propReferenceAssets = loadAssets(db, "prop", "reference");
  const shotReferenceAssets = loadAssets(db, "shot", "shot_reference");
  const shotFirstFrameAssets = loadAssets(db, "shot", "shot_first_frame");
  const shotLastFrameAssets = loadAssets(db, "shot", "shot_last_frame");
  const shotVideoAssets = loadAssets(db, "shot", "generated_video");

  const characters = (
    db
      .prepare("SELECT id, name, desc, selected_reference_asset_id as selectedReferenceAssetId FROM characters ORDER BY id ASC")
      .all() as Array<{ id: number; name: string; desc: string; selectedReferenceAssetId?: string }>
  ).map((row) => ({
      id: row.id,
      name: row.name,
      desc: row.desc,
      propIds: characterProps.get(row.id) ?? [],
      referenceImages: characterReferenceAssets.get(row.id) ?? [],
      selectedReferenceImageId: row.selectedReferenceAssetId ?? undefined,
    }));

  const scenes = (
    db
      .prepare(
        "SELECT id, name, desc, environment_desc as environmentDesc, selected_reference_asset_id as selectedReferenceAssetId FROM scenes ORDER BY id ASC",
      )
      .all() as Array<{ id: number; name: string; desc: string; environmentDesc: string; selectedReferenceAssetId?: string }>
  ).map((row) => ({
      id: row.id,
      name: row.name,
      desc: row.desc,
      environmentDesc: row.environmentDesc,
      characterIds: sceneCharacters.get(row.id) ?? [],
      propIds: sceneProps.get(row.id) ?? [],
      referenceImages: sceneReferenceAssets.get(row.id) ?? [],
      selectedReferenceImageId: row.selectedReferenceAssetId ?? undefined,
    }));

  const props = (
    db
      .prepare("SELECT id, name, desc, selected_reference_asset_id as selectedReferenceAssetId FROM props ORDER BY id ASC")
      .all() as Array<{ id: number; name: string; desc: string; selectedReferenceAssetId?: string }>
  ).map((row) => ({
      id: row.id,
      name: row.name,
      desc: row.desc,
      referenceImages: propReferenceAssets.get(row.id) ?? [],
      selectedReferenceImageId: row.selectedReferenceAssetId ?? undefined,
    }));

  const shots: ProjectState["shots"] = (
    db
      .prepare(
        `SELECT id, scene_id as sceneId, sort_order as sortOrder, description, dialogue, camera,
              reference_frame_description as referenceFrameDescription,
              first_frame_description as firstFrameDescription,
              last_frame_description as lastFrameDescription,
              selected_reference_asset_id as selectedReferenceImageId,
              selected_first_frame_asset_id as selectedFirstFrameImageId,
              selected_last_frame_asset_id as selectedLastFrameImageId,
              selected_video_asset_id as selectedVideoId,
              video_prompt as videoPrompt,
              video_mode as videoMode,
              video_duration as videoDuration,
              video_aspect_ratio as videoAspectRatio,
              video_sound as videoSound
       FROM shots
       ORDER BY scene_id ASC, sort_order ASC, id ASC`,
      )
      .all() as Array<{
      id: number;
      sceneId: number;
      sortOrder: number;
      description: string;
      dialogue: string;
      camera: string;
      referenceFrameDescription: string;
      firstFrameDescription: string;
      lastFrameDescription: string;
      selectedReferenceImageId?: string;
      selectedFirstFrameImageId?: string;
      selectedLastFrameImageId?: string;
      selectedVideoId?: string;
      videoPrompt: string;
      videoMode: string;
      videoDuration: string;
      videoAspectRatio: string;
      videoSound: string;
    }>
  ).map((row) => ({
      id: row.id,
      order: row.sortOrder,
      description: row.description,
      dialogue: row.dialogue,
      camera: row.camera,
      referenceFrameDescription: row.referenceFrameDescription,
      firstFrameDescription: row.firstFrameDescription,
      lastFrameDescription: row.lastFrameDescription,
      sceneId: row.sceneId,
      characterIds: shotCharacters.get(row.id) ?? [],
      propIds: shotProps.get(row.id) ?? [],
      images: [
        ...(shotReferenceAssets.get(row.id) ?? []),
        ...(shotFirstFrameAssets.get(row.id) ?? []),
        ...(shotLastFrameAssets.get(row.id) ?? []),
      ],
      videos: shotVideoAssets.get(row.id) ?? [],
      selectedReferenceImageId: row.selectedReferenceImageId ?? undefined,
      selectedVideoId: row.selectedVideoId ?? undefined,
      selectedFirstFrameImageId: row.selectedFirstFrameImageId ?? undefined,
      selectedLastFrameImageId: row.selectedLastFrameImageId ?? undefined,
      videoMode: row.videoMode === "pro" ? "pro" : "std",
      videoDuration: row.videoDuration,
      videoAspectRatio: row.videoAspectRatio === "9:16" || row.videoAspectRatio === "1:1" ? row.videoAspectRatio : "16:9",
      videoSound: row.videoSound === "on" ? "on" : "off",
      videoPrompt: row.videoPrompt,
    })) as ProjectState["shots"];

  return {
    scriptText: meta?.scriptText ?? "",
    styleGuide: meta?.styleGuide ?? "",
    characters,
    scenes,
    props,
    shots,
  };
}

function clearProjectData(db: Database.Database) {
  db.exec(`
    DELETE FROM scene_characters;
    DELETE FROM scene_props;
    DELETE FROM character_props;
    DELETE FROM shot_characters;
    DELETE FROM shot_props;
    DELETE FROM assets;
    DELETE FROM shots;
    DELETE FROM scenes;
    DELETE FROM characters;
    DELETE FROM props;
  `);
}

function upsertProjectMeta(db: Database.Database, project: ProjectState) {
  db.prepare(
    `INSERT INTO project_meta (id, script_text, style_guide, updated_at)
     VALUES (1, @scriptText, @styleGuide, @updatedAt)
     ON CONFLICT(id) DO UPDATE SET script_text = excluded.script_text, style_guide = excluded.style_guide, updated_at = excluded.updated_at`,
  ).run({ scriptText: project.scriptText ?? "", styleGuide: project.styleGuide ?? "", updatedAt: now() });
}

function insertBaseEntities(
  db: Database.Database,
  tableName: string,
  rows: any[],
  mapRow: (row: any, index: number) => Record<string, unknown>,
) {
  const statement = db.prepare(
    `INSERT INTO ${tableName} (id, name, desc, ${tableName === "scenes" ? "environment_desc, " : ""}selected_reference_asset_id, created_at, updated_at)
     VALUES (@id, @name, @desc, ${tableName === "scenes" ? "@environmentDesc, " : ""}@selectedReferenceAssetId, @createdAt, @updatedAt)`,
  );
  rows.forEach((row, index) => statement.run(mapRow(row, index)));
}

function insertRelations(
  db: Database.Database,
  tableName: string,
  ownerField: string,
  relatedField: string,
  valuesByOwner: Map<number, number[]>,
) {
  const stmt = db.prepare(
    `INSERT INTO ${tableName} (${ownerField}, ${relatedField}, sort_order) VALUES (@ownerId, @relatedId, @sortOrder)`,
  );
  valuesByOwner.forEach((values, ownerId) => {
    values.forEach((relatedId, index) => {
      stmt.run({ ownerId, relatedId, sortOrder: index + 1 });
    });
  });
}

export function getProjectState(projectId: string) {
  const cached = projectCache.get(projectId);
  if (cached) {
    return cached;
  }

  const project = aggregateProjectState(projectId);
  projectCache.set(projectId, project);
  return project;
}

export function setProjectState(projectId: string, project: ProjectState) {
  const db = getProjectDb(projectId);
  const normalized = sanitizeProjectState(project);
  const transaction = db.transaction(() => {
    upsertProjectMeta(db, normalized);
    clearProjectData(db);

    insertBaseEntities(db, "characters", normalized.characters, (character) => ({
      id: character.id,
      name: character.name ?? "",
      desc: character.desc ?? "",
      selectedReferenceAssetId: character.selectedReferenceImageId ?? null,
      createdAt: now(),
      updatedAt: now(),
    }));

    insertBaseEntities(db, "props", normalized.props, (prop) => ({
      id: prop.id,
      name: prop.name ?? "",
      desc: prop.desc ?? "",
      selectedReferenceAssetId: prop.selectedReferenceImageId ?? null,
      createdAt: now(),
      updatedAt: now(),
    }));

    insertBaseEntities(db, "scenes", normalized.scenes, (scene) => ({
      id: scene.id,
      name: scene.name ?? "",
      desc: scene.desc ?? "",
      environmentDesc: scene.environmentDesc ?? "",
      selectedReferenceAssetId: scene.selectedReferenceImageId ?? null,
      createdAt: now(),
      updatedAt: now(),
    }));

    const sceneCharacters = new Map(normalized.scenes.map((scene) => [scene.id, scene.characterIds ?? []]));
    const sceneProps = new Map(normalized.scenes.map((scene) => [scene.id, scene.propIds ?? []]));
    const characterProps = new Map(normalized.characters.map((character) => [character.id, character.propIds ?? []]));
    insertRelations(db, "scene_characters", "scene_id", "character_id", sceneCharacters);
    insertRelations(db, "scene_props", "scene_id", "prop_id", sceneProps);
    insertRelations(db, "character_props", "character_id", "prop_id", characterProps);

    const insertShotStmt = db.prepare(
      `INSERT INTO shots (
        id, scene_id, sort_order, description, dialogue, camera,
        reference_frame_description, first_frame_description, last_frame_description,
        selected_reference_asset_id, selected_first_frame_asset_id, selected_last_frame_asset_id, selected_video_asset_id,
        video_prompt, video_mode, video_duration, video_aspect_ratio, video_sound,
        created_at, updated_at
      ) VALUES (
        @id, @sceneId, @sortOrder, @description, @dialogue, @camera,
        @referenceFrameDescription, @firstFrameDescription, @lastFrameDescription,
        @selectedReferenceImageId, @selectedFirstFrameImageId, @selectedLastFrameImageId, @selectedVideoId,
        @videoPrompt, @videoMode, @videoDuration, @videoAspectRatio, @videoSound,
        @createdAt, @updatedAt
      )`,
    );
    normalized.shots.forEach((shot, index) => {
      insertShotStmt.run({
        id: shot.id,
        sceneId: shot.sceneId,
        sortOrder: shot.order ?? index + 1,
        description: shot.description ?? "",
        dialogue: shot.dialogue ?? "",
        camera: shot.camera ?? "",
        referenceFrameDescription: shot.referenceFrameDescription ?? "",
        firstFrameDescription: shot.firstFrameDescription ?? "",
        lastFrameDescription: shot.lastFrameDescription ?? "",
        selectedReferenceImageId: shot.selectedReferenceImageId ?? null,
        selectedFirstFrameImageId: shot.selectedFirstFrameImageId ?? null,
        selectedLastFrameImageId: shot.selectedLastFrameImageId ?? null,
        selectedVideoId: shot.selectedVideoId ?? null,
        videoPrompt: shot.videoPrompt ?? "",
        videoMode: shot.videoMode === "pro" ? "pro" : "std",
        videoDuration: shot.videoDuration ?? "5",
        videoAspectRatio: shot.videoAspectRatio === "9:16" || shot.videoAspectRatio === "1:1" ? shot.videoAspectRatio : "16:9",
        videoSound: shot.videoSound === "on" ? "on" : "off",
        createdAt: now(),
        updatedAt: now(),
      });
    });

    insertRelations(db, "shot_characters", "shot_id", "character_id", new Map(normalized.shots.map((shot) => [shot.id, shot.characterIds ?? []])));
    insertRelations(db, "shot_props", "shot_id", "prop_id", new Map(normalized.shots.map((shot) => [shot.id, shot.propIds ?? []])));

    const insertAssetStmt = db.prepare(
      `INSERT INTO assets (id, entity_type, entity_id, asset_type, storage_key, status, progress, task_id, created_at, updated_at)
       VALUES (@id, @entityType, @entityId, @assetType, @storageKey, @status, @progress, @taskId, @createdAt, @updatedAt)`,
    );
    const writeAssets = (entityType: string, entityId: number, assetType: string, assets: any[]) => {
      assets.forEach((asset) => {
        insertAssetStmt.run({
          id: asset.id,
          entityType,
          entityId,
          assetType,
          storageKey: asset.storageKey ?? null,
          status: asset.status,
          progress: asset.progress ?? 0,
          taskId: asset.taskId ?? null,
          createdAt: now(),
          updatedAt: now(),
        });
      });
    };
    normalized.characters.forEach((character) => writeAssets("character", character.id, "reference", character.referenceImages ?? []));
    normalized.scenes.forEach((scene) => writeAssets("scene", scene.id, "reference", scene.referenceImages ?? []));
    normalized.props.forEach((prop) => writeAssets("prop", prop.id, "reference", prop.referenceImages ?? []));
    normalized.shots.forEach((shot) => {
      writeAssets("shot", shot.id, "shot_reference", (shot.images ?? []).filter((asset) => asset.shotImageType === "reference"));
      writeAssets("shot", shot.id, "shot_first_frame", (shot.images ?? []).filter((asset) => asset.shotImageType === "first_frame"));
      writeAssets("shot", shot.id, "shot_last_frame", (shot.images ?? []).filter((asset) => asset.shotImageType === "last_frame"));
      writeAssets("shot", shot.id, "generated_video", shot.videos ?? []);
    });
  });

  transaction();
  projectCache.set(projectId, normalized);
  return normalized;
}

export function setProjectEntities(projectId: string, scriptText: string, result: Pick<ScriptAnalysisResult, "characters" | "scenes" | "props">) {
  const currentProject = getProjectState(projectId);
  return setProjectState(projectId, {
    ...currentProject,
    scriptText,
    characters: result.characters.map((character) => ({
      id: Number(character.id),
      name: character.name ?? "",
      desc: character.desc ?? "",
      propIds: Array.isArray(character.propIds) ? character.propIds.map(Number) : [],
      referenceImages: [],
      selectedReferenceImageId: undefined,
    })),
    scenes: result.scenes.map((scene) => ({
      id: Number(scene.id),
      name: scene.name ?? "",
      desc: scene.desc ?? "",
      environmentDesc: scene.environmentDesc ?? scene.desc ?? "",
      characterIds: Array.isArray(scene.characterIds) ? scene.characterIds.map(Number) : [],
      propIds: Array.isArray(scene.propIds) ? scene.propIds.map(Number) : [],
      referenceImages: [],
      selectedReferenceImageId: undefined,
    })),
    props: result.props.map((prop) => ({
      id: Number(prop.id),
      name: prop.name ?? "",
      desc: prop.desc ?? "",
      referenceImages: [],
      selectedReferenceImageId: undefined,
    })),
    shots: [],
  });
}

export function replaceSceneShots(projectId: string, sceneId: number, shots: ShotDraft[]) {
  const currentProject = getProjectState(projectId);
  const preservedShots = currentProject.shots.filter((shot) => shot.sceneId !== sceneId);
  const nextShots: ProjectState["shots"] = shots.map((shot, index) => ({
    id: Number(shot.id),
    order: index + 1,
    description: shot.description ?? "",
    dialogue: shot.dialogue ?? "",
    camera: shot.camera ?? "",
    referenceFrameDescription: shot.referenceFrameDescription ?? shot.description ?? "",
    firstFrameDescription: shot.firstFrameDescription ?? "",
    lastFrameDescription: shot.lastFrameDescription ?? "",
    sceneId,
    characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map(Number) : [],
    propIds: Array.isArray(shot.propIds) ? shot.propIds.map(Number) : [],
    images: [],
    videos: [],
    selectedReferenceImageId: undefined,
    selectedVideoId: undefined,
    selectedFirstFrameImageId: undefined,
    selectedLastFrameImageId: undefined,
    videoMode: "std",
    videoDuration: "5",
    videoAspectRatio: "16:9",
    videoSound: "off",
    videoPrompt: [shot.description, shot.dialogue, shot.camera].filter(Boolean).join("\n"),
  }));
  return setProjectState(projectId, {
    ...currentProject,
    shots: [...preservedShots, ...nextShots].sort((a, b) => a.sceneId - b.sceneId || (a.order ?? a.id) - (b.order ?? b.id)),
  });
}

export function setProjectFromAnalysis(projectId: string, scriptText: string, result: ScriptAnalysisResult) {
  const baseProject = setProjectEntities(projectId, scriptText, result);
  return setProjectState(projectId, {
    ...baseProject,
    shots: result.shots.map((shot, index) => ({
      id: Number(shot.id),
      order: Number(shot.order ?? index + 1),
      description: shot.description ?? "",
      dialogue: shot.dialogue ?? "",
      camera: shot.camera ?? "",
      referenceFrameDescription: shot.referenceFrameDescription ?? shot.description ?? "",
      firstFrameDescription: shot.firstFrameDescription ?? "",
      lastFrameDescription: shot.lastFrameDescription ?? "",
      sceneId: Number(shot.sceneId),
      characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map(Number) : [],
      propIds: Array.isArray(shot.propIds) ? shot.propIds.map(Number) : [],
      images: [],
      videos: [],
      selectedReferenceImageId: undefined,
      selectedVideoId: undefined,
      selectedFirstFrameImageId: undefined,
      selectedLastFrameImageId: undefined,
      videoMode: "std",
      videoDuration: "5",
      videoAspectRatio: "16:9",
      videoSound: "off",
      videoPrompt: [shot.description, shot.dialogue, shot.camera].filter(Boolean).join("\n"),
    })) as ProjectState["shots"],
  });
}

export function updateProjectAsset(
  projectId: string,
  assetId: string,
  patch: Partial<Pick<Asset, "taskId" | "storageKey" | "status" | "progress">>,
) {
  const db = getProjectDb(projectId);
  const row = db
    .prepare("SELECT id, storage_key as storageKey, status, progress, task_id as taskId FROM assets WHERE id = ?")
    .get(assetId) as { id: string; storageKey?: string | null; status: string; progress: number; taskId?: string | null } | undefined;

  if (!row) {
    return undefined;
  }

  const next = {
    storageKey: Object.prototype.hasOwnProperty.call(patch, "storageKey") ? patch.storageKey ?? null : row.storageKey ?? null,
    status: Object.prototype.hasOwnProperty.call(patch, "status") ? patch.status ?? row.status : row.status,
    progress: Object.prototype.hasOwnProperty.call(patch, "progress") ? patch.progress ?? row.progress : row.progress,
    taskId: Object.prototype.hasOwnProperty.call(patch, "taskId") ? patch.taskId ?? null : row.taskId ?? null,
  };

  db.prepare(
    `UPDATE assets
     SET storage_key = @storageKey,
         status = @status,
         progress = @progress,
         task_id = @taskId,
         updated_at = @updatedAt
     WHERE id = @id`,
  ).run({
    id: assetId,
    storageKey: next.storageKey,
    status: next.status,
    progress: next.progress,
    taskId: next.taskId,
    updatedAt: now(),
  });

  const cached = projectCache.get(projectId);
  if (cached) {
    projectCache.set(projectId, patchAssetInProject(cached, assetId, {
      storageKey: next.storageKey ?? undefined,
      status: next.status as Asset["status"],
      progress: next.progress,
      taskId: next.taskId ?? undefined,
    }));
  }

  return getProjectState(projectId);
}

export function createProjectAsset(projectId: string, entityType: string, entityId: number, assetType: string, asset: Asset) {
  const db = getProjectDb(projectId);
  db.prepare(
    `INSERT INTO assets (id, entity_type, entity_id, asset_type, storage_key, status, progress, task_id, created_at, updated_at)
     VALUES (@id, @entityType, @entityId, @assetType, @storageKey, @status, @progress, @taskId, @createdAt, @updatedAt)`,
  ).run({
    id: asset.id,
    entityType,
    entityId,
    assetType,
    storageKey: asset.storageKey ?? null,
    status: asset.status,
    progress: asset.progress ?? 0,
    taskId: asset.taskId ?? null,
    createdAt: now(),
    updatedAt: now(),
  });

  const cached = projectCache.get(projectId);
  if (cached) {
    projectCache.set(projectId, appendAssetToProject(cached, entityType, entityId, assetType, asset));
  }

  return getProjectState(projectId);
}

export function selectEntityReferenceAssetIfUnset(projectId: string, assetId: string) {
  const db = getProjectDb(projectId);
  const asset = db
    .prepare(
      `SELECT entity_type as entityType, entity_id as entityId, asset_type as assetType, status
       FROM assets
       WHERE id = ?`,
    )
    .get(assetId) as { entityType: string; entityId: number; assetType: string; status: string } | undefined;

  if (!asset || asset.assetType !== "reference" || asset.status !== "done") {
    return getProjectState(projectId);
  }

  if (asset.entityType !== "character" && asset.entityType !== "scene" && asset.entityType !== "prop") {
    return getProjectState(projectId);
  }

  const tableName = asset.entityType === "character" ? "characters" : asset.entityType === "scene" ? "scenes" : "props";
  const result = db
    .prepare(
      `UPDATE ${tableName}
       SET selected_reference_asset_id = @assetId,
           updated_at = @updatedAt
       WHERE id = @entityId
         AND selected_reference_asset_id IS NULL`,
    )
    .run({
      assetId,
      entityId: asset.entityId,
      updatedAt: now(),
    });

  if (result.changes > 0) {
    const cached = projectCache.get(projectId);
    if (cached) {
      projectCache.set(projectId, patchEntitySelectedReferenceInProject(cached, asset.entityType, asset.entityId, assetId));
    }
  }

  return getProjectState(projectId);
}
