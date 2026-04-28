import type Database from "better-sqlite3";

import type { Asset, ProjectState, ScriptAnalysisResult, ShotDraft } from "../types.js";
import { getProjectDb } from "../db/projectDatabase.js";
import { sanitizeProjectState } from "../services/assetModel.js";

const projectCache = new Map<string, ProjectState>();

function now() {
  return Date.now();
}

function mapRowsById<T extends number | string>(rows: Array<Record<string, number | string>>, keyField: string, valueField: string) {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const key = Number(row[keyField]);
    const current = map.get(key) ?? [];
    current.push(row[valueField] as T);
    map.set(key, current);
  }
  return map;
}

function loadAssets(db: Database.Database, entityType: string, assetType: string) {
  const rows = db
    .prepare(
      `SELECT id, entity_id as entityId, storage_key as storageKey, status, progress, has_audio as hasAudio, task_id as taskId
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
      hasAudio: number;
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
      hasAudio: Boolean(row.hasAudio),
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

function patchAssets(list: Asset[], assetId: string, patch: Partial<Pick<Asset, "taskId" | "storageKey" | "status" | "progress" | "hasAudio">>) {
  return list.map((asset) => (asset.id === assetId ? { ...asset, ...patch } : asset));
}

function patchAssetInProject(project: ProjectState, assetId: string, patch: Partial<Pick<Asset, "taskId" | "storageKey" | "status" | "progress" | "hasAudio">>) {
    return {
      ...project,
      environments: (project.environments ?? []).map((environment) => ({
        ...environment,
        panoramaImages: patchAssets(environment.panoramaImages ?? [], assetId, patch),
        referenceImages: patchAssets(environment.referenceImages ?? [], assetId, patch),
      })),
    characters: project.characters.map((character) => ({
      ...character,
      referenceImages: patchAssets(character.referenceImages ?? [], assetId, patch),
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
  entityType: "environment" | "character" | "prop",
  entityId: number,
  assetId: string,
) {
  if (entityType === "environment") {
    return {
      ...project,
      environments: (project.environments ?? []).map((environment) =>
        environment.id === entityId ? { ...environment, selectedReferenceImageId: environment.selectedReferenceImageId ?? assetId } : environment,
      ),
    };
  }

  if (entityType === "character") {
    return {
      ...project,
      characters: project.characters.map((character) =>
        character.id === entityId ? { ...character, selectedReferenceImageId: character.selectedReferenceImageId ?? assetId } : character,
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

function patchEnvironmentSelectedPanoramaInProject(project: ProjectState, entityId: number, assetId: string) {
  return {
    ...project,
    environments: (project.environments ?? []).map((environment) =>
      environment.id === entityId ? { ...environment, selectedPanoramaImageId: environment.selectedPanoramaImageId ?? assetId } : environment,
    ),
  };
}

function appendAssetToProject(project: ProjectState, entityType: string, entityId: number, assetType: string, asset: Asset) {
  if (entityType === "environment") {
    return {
      ...project,
      environments: (project.environments ?? []).map((environment) =>
        environment.id === entityId
          ? {
              ...environment,
              panoramaImages:
                assetType === "environment_panorama" ? [...(environment.panoramaImages ?? []), asset] : (environment.panoramaImages ?? []),
              referenceImages:
                assetType === "environment_panorama" ? (environment.referenceImages ?? []) : [...(environment.referenceImages ?? []), asset],
            }
          : environment,
      ),
    };
  }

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
  const shotEnvironmentImages = mapRowsById(
    db.prepare("SELECT shot_id as shotId, asset_id as assetId FROM shot_environment_images ORDER BY sort_order ASC").all() as Array<Record<string, number | string>>,
    "shotId",
    "assetId",
  );

  const environmentReferenceAssets = loadAssets(db, "environment", "reference");
  const environmentBackgroundAssets = loadAssets(db, "environment", "environment_background");
  const environmentPanoramaAssets = loadAssets(db, "environment", "environment_panorama");
  const characterReferenceAssets = loadAssets(db, "character", "reference");
  const propReferenceAssets = loadAssets(db, "prop", "reference");
  const shotReferenceAssets = loadAssets(db, "shot", "shot_reference");
  const shotFirstFrameAssets = loadAssets(db, "shot", "shot_first_frame");
  const shotLastFrameAssets = loadAssets(db, "shot", "shot_last_frame");
  const shotVideoAssets = loadAssets(db, "shot", "generated_video");

  const environments = (
    db
      .prepare("SELECT id, name, desc, panorama_prompt_description as lastPanoramaDescription, selected_panorama_asset_id as selectedPanoramaAssetId, selected_reference_asset_id as selectedReferenceAssetId FROM environments ORDER BY id ASC")
      .all() as Array<{ id: number; name: string; desc: string; lastPanoramaDescription?: string; selectedPanoramaAssetId?: string; selectedReferenceAssetId?: string }>
  ).map((row) => ({
    id: row.id,
    name: row.name,
    desc: row.desc,
    lastPanoramaDescription: row.lastPanoramaDescription ?? "",
    panoramaImages: environmentPanoramaAssets.get(row.id) ?? [],
    selectedPanoramaImageId: row.selectedPanoramaAssetId ?? undefined,
    referenceImages: [...(environmentBackgroundAssets.get(row.id) ?? []), ...(environmentReferenceAssets.get(row.id) ?? [])],
    selectedReferenceImageId: row.selectedReferenceAssetId ?? undefined,
  }));

  const characters = (
    db
      .prepare("SELECT id, name, desc, selected_reference_asset_id as selectedReferenceAssetId FROM characters ORDER BY id ASC")
      .all() as Array<{ id: number; name: string; desc: string; selectedReferenceAssetId?: string }>
  ).map((row) => ({
      id: row.id,
      name: row.name,
      desc: row.desc,
      propIds: (characterProps.get(row.id) ?? []) as number[],
      referenceImages: characterReferenceAssets.get(row.id) ?? [],
      selectedReferenceImageId: row.selectedReferenceAssetId ?? undefined,
    }));

  const scenes = (
    db
      .prepare("SELECT id, name, desc, environment_desc as environmentDesc, environment_id as environmentId FROM scenes ORDER BY id ASC")
      .all() as Array<{ id: number; name: string; desc: string; environmentDesc: string; environmentId?: number }>
  ).map((row) => ({
      id: row.id,
      name: row.name,
      desc: row.desc,
      environmentId: row.environmentId ?? undefined,
      characterIds: (sceneCharacters.get(row.id) ?? []) as number[],
      propIds: (sceneProps.get(row.id) ?? []) as number[],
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
              use_last_frame_as_first_frame_reference as useLastFrameAsFirstFrameReference,
              use_first_frame_as_last_frame_reference as useFirstFrameAsLastFrameReference,
              video_image_mode as videoImageMode,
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
      useLastFrameAsFirstFrameReference: number;
      useFirstFrameAsLastFrameReference: number;
      videoImageMode: string;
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
      environmentImageIds: (shotEnvironmentImages.get(row.id) ?? []) as string[],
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
      useLastFrameAsFirstFrameReference: Boolean(row.useLastFrameAsFirstFrameReference),
      useFirstFrameAsLastFrameReference: Boolean(row.useFirstFrameAsLastFrameReference),
      videoImageMode: row.videoImageMode === "frame_pair" ? "frame_pair" : "reference",
      videoMode: row.videoMode === "pro" ? "pro" : "std",
      videoDuration: row.videoDuration,
      videoAspectRatio: row.videoAspectRatio === "9:16" || row.videoAspectRatio === "1:1" ? row.videoAspectRatio : "16:9",
      videoSound: row.videoSound === "on" ? "on" : "off",
      videoPrompt: row.videoPrompt,
    })) as ProjectState["shots"];

  return {
    scriptText: meta?.scriptText ?? "",
    styleGuide: meta?.styleGuide ?? "",
    environments,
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
    DELETE FROM shot_environment_images;
    DELETE FROM assets;
    DELETE FROM shots;
    DELETE FROM scenes;
    DELETE FROM environments;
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
    `INSERT INTO ${tableName} (id, name, desc, ${tableName === "scenes" ? "environment_desc, environment_id, " : tableName === "environments" ? "panorama_prompt_description, selected_panorama_asset_id, " : ""}selected_reference_asset_id, created_at, updated_at)
     VALUES (@id, @name, @desc, ${tableName === "scenes" ? "@environmentDesc, @environmentId, " : tableName === "environments" ? "@lastPanoramaDescription, @selectedPanoramaAssetId, " : ""}@selectedReferenceAssetId, @createdAt, @updatedAt)`,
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

function refreshProjectCache(projectId: string) {
  const project = aggregateProjectState(projectId);
  projectCache.set(projectId, project);
  return project;
}

export function refreshProjectState(projectId: string) {
  return refreshProjectCache(projectId);
}

function insertShotRelations(db: Database.Database, shotId: number, characterIds: number[], propIds: number[]) {
  const insertShotCharacterStmt = db.prepare(
    "INSERT INTO shot_characters (shot_id, character_id, sort_order) VALUES (@shotId, @characterId, @sortOrder)",
  );
  const insertShotPropStmt = db.prepare(
    "INSERT INTO shot_props (shot_id, prop_id, sort_order) VALUES (@shotId, @propId, @sortOrder)",
  );

  characterIds.forEach((characterId, index) => {
    insertShotCharacterStmt.run({ shotId, characterId, sortOrder: index + 1 });
  });
  propIds.forEach((propId, index) => {
    insertShotPropStmt.run({ shotId, propId, sortOrder: index + 1 });
  });
}

function insertShotEnvironmentImages(db: Database.Database, shotId: number, assetIds: string[]) {
  const stmt = db.prepare("INSERT INTO shot_environment_images (shot_id, asset_id, sort_order) VALUES (@shotId, @assetId, @sortOrder)");
  assetIds.forEach((assetId, index) => {
    stmt.run({ shotId, assetId, sortOrder: index + 1 });
  });
}

function insertShotRecord(
  db: Database.Database,
  input: Omit<ProjectState["shots"][number], "id" | "images" | "videos"> & { order: number },
) {
  const result = db.prepare(
    `INSERT INTO shots (
      scene_id, sort_order, description, dialogue, camera,
      reference_frame_description, first_frame_description, last_frame_description,
      selected_reference_asset_id, selected_first_frame_asset_id, selected_last_frame_asset_id, selected_video_asset_id,
      use_last_frame_as_first_frame_reference, use_first_frame_as_last_frame_reference,
      video_image_mode, video_prompt, video_mode, video_duration, video_aspect_ratio, video_sound,
      created_at, updated_at
    ) VALUES (
      @sceneId, @sortOrder, @description, @dialogue, @camera,
      @referenceFrameDescription, @firstFrameDescription, @lastFrameDescription,
      @selectedReferenceImageId, @selectedFirstFrameImageId, @selectedLastFrameImageId, @selectedVideoId,
      @useLastFrameAsFirstFrameReference, @useFirstFrameAsLastFrameReference,
      @videoImageMode, @videoPrompt, @videoMode, @videoDuration, @videoAspectRatio, @videoSound,
      @createdAt, @updatedAt
    )`,
  ).run({
    sceneId: input.sceneId,
    sortOrder: input.order,
    description: input.description ?? "",
    dialogue: input.dialogue ?? "",
    camera: input.camera ?? "",
    referenceFrameDescription: input.referenceFrameDescription ?? "",
    firstFrameDescription: input.firstFrameDescription ?? "",
    lastFrameDescription: input.lastFrameDescription ?? "",
    selectedReferenceImageId: input.selectedReferenceImageId ?? null,
    selectedFirstFrameImageId: input.selectedFirstFrameImageId ?? null,
    selectedLastFrameImageId: input.selectedLastFrameImageId ?? null,
    selectedVideoId: input.selectedVideoId ?? null,
    useLastFrameAsFirstFrameReference: input.useLastFrameAsFirstFrameReference ? 1 : 0,
    useFirstFrameAsLastFrameReference: input.useFirstFrameAsLastFrameReference ? 1 : 0,
    videoImageMode: input.videoImageMode === "frame_pair" ? "frame_pair" : "reference",
    videoPrompt: input.videoPrompt ?? "",
    videoMode: input.videoMode === "pro" ? "pro" : "std",
    videoDuration: input.videoDuration ?? "5",
    videoAspectRatio: input.videoAspectRatio === "9:16" || input.videoAspectRatio === "1:1" ? input.videoAspectRatio : "16:9",
    videoSound: input.videoSound === "on" ? "on" : "off",
    createdAt: now(),
    updatedAt: now(),
  });

  return Number(result.lastInsertRowid);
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

export function createProjectShot(projectId: string, sceneId: number) {
  const project = getProjectState(projectId);
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene) {
    throw new Error("Scene not found");
  }
  const defaultEnvironmentImageIds = scene.environmentId
    ? (() => {
        const environment = project.environments.find((item) => item.id === scene.environmentId);
        return environment?.selectedReferenceImageId ? [environment.selectedReferenceImageId] : [];
      })()
    : [];

  const db = getProjectDb(projectId);
  const transaction = db.transaction(() => {
    const row = db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 as nextOrder FROM shots WHERE scene_id = ?")
      .get(sceneId) as { nextOrder: number };
    const shotId = insertShotRecord(db, {
      order: row.nextOrder,
      description: "",
      dialogue: "",
      camera: "",
      referenceFrameDescription: "",
      firstFrameDescription: "",
      lastFrameDescription: "",
      sceneId,
      characterIds: scene.characterIds ?? [],
      propIds: scene.propIds ?? [],
      environmentImageIds: defaultEnvironmentImageIds,
      selectedReferenceImageId: undefined,
      selectedVideoId: undefined,
      selectedFirstFrameImageId: undefined,
      selectedLastFrameImageId: undefined,
      useLastFrameAsFirstFrameReference: false,
      useFirstFrameAsLastFrameReference: false,
      videoImageMode: "reference",
      videoMode: "std",
      videoDuration: "5",
      videoAspectRatio: "16:9",
      videoSound: "off",
      videoPrompt: "",
    });
    insertShotRelations(db, shotId, scene.characterIds ?? [], scene.propIds ?? []);
    insertShotEnvironmentImages(db, shotId, defaultEnvironmentImageIds);
  });

  transaction();
  return refreshProjectCache(projectId);
}

function writeProjectSnapshotForImport(projectId: string, project: ProjectState) {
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

    insertBaseEntities(db, "environments", normalized.environments ?? [], (environment) => ({
      id: environment.id,
      name: environment.name ?? "",
      desc: environment.desc ?? "",
      lastPanoramaDescription: environment.lastPanoramaDescription ?? "",
      selectedPanoramaAssetId: environment.selectedPanoramaImageId ?? null,
      selectedReferenceAssetId: environment.selectedReferenceImageId ?? null,
      createdAt: now(),
      updatedAt: now(),
    }));

    insertBaseEntities(db, "scenes", normalized.scenes, (scene) => ({
      id: scene.id,
      name: scene.name ?? "",
      desc: scene.desc ?? "",
      environmentDesc: "",
      environmentId: scene.environmentId ?? null,
      selectedReferenceAssetId: null,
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
        use_last_frame_as_first_frame_reference, use_first_frame_as_last_frame_reference,
        video_image_mode, video_prompt, video_mode, video_duration, video_aspect_ratio, video_sound,
        created_at, updated_at
      ) VALUES (
        @id, @sceneId, @sortOrder, @description, @dialogue, @camera,
        @referenceFrameDescription, @firstFrameDescription, @lastFrameDescription,
        @selectedReferenceImageId, @selectedFirstFrameImageId, @selectedLastFrameImageId, @selectedVideoId,
        @useLastFrameAsFirstFrameReference, @useFirstFrameAsLastFrameReference,
        @videoImageMode, @videoPrompt, @videoMode, @videoDuration, @videoAspectRatio, @videoSound,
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
        useLastFrameAsFirstFrameReference: shot.useLastFrameAsFirstFrameReference ? 1 : 0,
        useFirstFrameAsLastFrameReference: shot.useFirstFrameAsLastFrameReference ? 1 : 0,
        videoImageMode: shot.videoImageMode === "frame_pair" ? "frame_pair" : "reference",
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
      `INSERT INTO assets (id, entity_type, entity_id, asset_type, storage_key, status, progress, has_audio, task_id, created_at, updated_at)
       VALUES (@id, @entityType, @entityId, @assetType, @storageKey, @status, @progress, @hasAudio, @taskId, @createdAt, @updatedAt)`,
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
          hasAudio: asset.hasAudio ? 1 : 0,
          taskId: asset.taskId ?? null,
          createdAt: now(),
          updatedAt: now(),
        });
      });
    };
    normalized.characters.forEach((character) => writeAssets("character", character.id, "reference", character.referenceImages ?? []));
    normalized.environments.forEach((environment) => {
      writeAssets("environment", environment.id, "environment_panorama", environment.panoramaImages ?? []);
      writeAssets("environment", environment.id, "environment_background", environment.referenceImages ?? []);
    });
    normalized.props.forEach((prop) => writeAssets("prop", prop.id, "reference", prop.referenceImages ?? []));
    normalized.shots.forEach((shot) => {
      insertShotEnvironmentImages(db, shot.id, shot.environmentImageIds ?? []);
      writeAssets("shot", shot.id, "shot_reference", (shot.images ?? []).filter((asset) => !asset.shotImageType || asset.shotImageType === "reference"));
      writeAssets("shot", shot.id, "shot_first_frame", (shot.images ?? []).filter((asset) => asset.shotImageType === "first_frame"));
      writeAssets("shot", shot.id, "shot_last_frame", (shot.images ?? []).filter((asset) => asset.shotImageType === "last_frame"));
      writeAssets("shot", shot.id, "generated_video", shot.videos ?? []);
    });
  });

  transaction();
  projectCache.set(projectId, normalized);
  return normalized;
}

export function replaceProjectStateSnapshotForTests(projectId: string, project: ProjectState) {
  return writeProjectSnapshotForImport(projectId, project);
}

export function replaceProjectEntitiesFromAnalysis(projectId: string, scriptText: string, result: Pick<ScriptAnalysisResult, "characters" | "scenes" | "props">) {
  const environments = result.scenes.map((scene) => ({
    id: Number(scene.id),
    name: `${scene.name ?? "场景"}环境`,
    desc: scene.environmentDesc ?? scene.desc ?? "",
    lastPanoramaDescription: "",
    panoramaImages: [],
    selectedPanoramaImageId: undefined,
    referenceImages: [],
    selectedReferenceImageId: undefined,
  }));
  const currentProject = getProjectState(projectId);
  return writeProjectSnapshotForImport(projectId, {
    ...currentProject,
    scriptText,
    environments,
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
      environmentId: Number(scene.id),
      characterIds: Array.isArray(scene.characterIds) ? scene.characterIds.map(Number) : [],
      propIds: Array.isArray(scene.propIds) ? scene.propIds.map(Number) : [],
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
  const project = getProjectState(projectId);
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene) {
    throw new Error("Scene not found");
  }
  const defaultEnvironmentImageIds = scene.environmentId
    ? (() => {
        const environment = project.environments.find((item) => item.id === scene.environmentId);
        return environment?.selectedReferenceImageId ? [environment.selectedReferenceImageId] : [];
      })()
    : [];

  const db = getProjectDb(projectId);
  const transaction = db.transaction(() => {
    db.prepare(
      `DELETE FROM assets
       WHERE entity_type = 'shot'
         AND entity_id IN (SELECT id FROM shots WHERE scene_id = ?)`,
    ).run(sceneId);
    db.prepare(
      `DELETE FROM shot_characters
       WHERE shot_id IN (SELECT id FROM shots WHERE scene_id = ?)`,
    ).run(sceneId);
    db.prepare(
      `DELETE FROM shot_props
       WHERE shot_id IN (SELECT id FROM shots WHERE scene_id = ?)`,
    ).run(sceneId);
    db.prepare(
      `DELETE FROM shot_environment_images
       WHERE shot_id IN (SELECT id FROM shots WHERE scene_id = ?)`,
    ).run(sceneId);
    db.prepare("DELETE FROM shots WHERE scene_id = ?").run(sceneId);

    shots.forEach((shot, index) => {
      const shotId = insertShotRecord(db, {
        order: index + 1,
        description: shot.description ?? "",
        dialogue: shot.dialogue ?? "",
        camera: shot.camera ?? "",
        referenceFrameDescription: shot.referenceFrameDescription ?? "",
        firstFrameDescription: shot.firstFrameDescription ?? "",
        lastFrameDescription: shot.lastFrameDescription ?? "",
        sceneId,
        characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map(Number) : [],
        propIds: Array.isArray(shot.propIds) ? shot.propIds.map(Number) : [],
        environmentImageIds: defaultEnvironmentImageIds,
        selectedReferenceImageId: undefined,
        selectedVideoId: undefined,
        selectedFirstFrameImageId: undefined,
        selectedLastFrameImageId: undefined,
        useLastFrameAsFirstFrameReference: false,
        useFirstFrameAsLastFrameReference: false,
        videoImageMode: "reference",
        videoMode: "std",
        videoDuration: "5",
        videoAspectRatio: "16:9",
        videoSound: "off",
        videoPrompt: "",
      });

      insertShotRelations(
        db,
        shotId,
        Array.isArray(shot.characterIds) ? shot.characterIds.map(Number) : [],
        Array.isArray(shot.propIds) ? shot.propIds.map(Number) : [],
      );
      insertShotEnvironmentImages(db, shotId, defaultEnvironmentImageIds);
    });
  });

  transaction();
  return refreshProjectCache(projectId);
}

export function replaceProjectFromAnalysis(projectId: string, scriptText: string, result: ScriptAnalysisResult) {
  const baseProject = replaceProjectEntitiesFromAnalysis(projectId, scriptText, result);
  return writeProjectSnapshotForImport(projectId, {
    ...baseProject,
    shots: result.shots.map((shot, index) => ({
      id: Number(shot.id),
      order: Number(shot.order ?? index + 1),
      description: shot.description ?? "",
      dialogue: shot.dialogue ?? "",
      camera: shot.camera ?? "",
      referenceFrameDescription: shot.referenceFrameDescription ?? "",
      firstFrameDescription: shot.firstFrameDescription ?? "",
      lastFrameDescription: shot.lastFrameDescription ?? "",
      sceneId: Number(shot.sceneId),
      characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map(Number) : [],
      propIds: Array.isArray(shot.propIds) ? shot.propIds.map(Number) : [],
      environmentImageIds: [],
      images: [],
      videos: [],
      selectedReferenceImageId: undefined,
      selectedVideoId: undefined,
      selectedFirstFrameImageId: undefined,
      selectedLastFrameImageId: undefined,
      useLastFrameAsFirstFrameReference: false,
      useFirstFrameAsLastFrameReference: false,
      videoImageMode: "reference",
      videoMode: "std",
      videoDuration: "5",
      videoAspectRatio: "16:9",
      videoSound: "off",
      videoPrompt: "",
    })) as ProjectState["shots"],
  });
}

export function updateProjectAsset(
  projectId: string,
  assetId: string,
  patch: Partial<Pick<Asset, "taskId" | "storageKey" | "status" | "progress" | "hasAudio">>,
) {
  const db = getProjectDb(projectId);
  const row = db
    .prepare("SELECT id, storage_key as storageKey, status, progress, has_audio as hasAudio, task_id as taskId FROM assets WHERE id = ?")
    .get(assetId) as { id: string; storageKey?: string | null; status: string; progress: number; hasAudio: number; taskId?: string | null } | undefined;

  if (!row) {
    return undefined;
  }

  const next = {
    storageKey: Object.prototype.hasOwnProperty.call(patch, "storageKey") ? patch.storageKey ?? null : row.storageKey ?? null,
    status: Object.prototype.hasOwnProperty.call(patch, "status") ? patch.status ?? row.status : row.status,
    progress: Object.prototype.hasOwnProperty.call(patch, "progress") ? patch.progress ?? row.progress : row.progress,
    hasAudio: Object.prototype.hasOwnProperty.call(patch, "hasAudio") ? (patch.hasAudio ? 1 : 0) : row.hasAudio,
    taskId: Object.prototype.hasOwnProperty.call(patch, "taskId") ? patch.taskId ?? null : row.taskId ?? null,
  };

  db.prepare(
    `UPDATE assets
     SET storage_key = @storageKey,
         status = @status,
         progress = @progress,
         has_audio = @hasAudio,
         task_id = @taskId,
         updated_at = @updatedAt
     WHERE id = @id`,
  ).run({
    id: assetId,
    storageKey: next.storageKey,
    status: next.status,
    progress: next.progress,
    hasAudio: next.hasAudio,
    taskId: next.taskId,
    updatedAt: now(),
  });

  const cached = projectCache.get(projectId);
  if (cached) {
    projectCache.set(projectId, patchAssetInProject(cached, assetId, {
      storageKey: next.storageKey ?? undefined,
      status: next.status as Asset["status"],
      progress: next.progress,
      hasAudio: Boolean(next.hasAudio),
      taskId: next.taskId ?? undefined,
    }));
  }

  return getProjectState(projectId);
}

export function createProjectAsset(projectId: string, entityType: string, entityId: number, assetType: string, asset: Asset) {
  const db = getProjectDb(projectId);
  db.prepare(
    `INSERT INTO assets (id, entity_type, entity_id, asset_type, storage_key, status, progress, has_audio, task_id, created_at, updated_at)
     VALUES (@id, @entityType, @entityId, @assetType, @storageKey, @status, @progress, @hasAudio, @taskId, @createdAt, @updatedAt)`,
  ).run({
    id: asset.id,
    entityType,
    entityId,
    assetType,
    storageKey: asset.storageKey ?? null,
    status: asset.status,
    progress: asset.progress ?? 0,
    hasAudio: asset.hasAudio ? 1 : 0,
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

export function deleteProjectAsset(projectId: string, assetId: string) {
  const db = getProjectDb(projectId);
  db.prepare("DELETE FROM assets WHERE id = ?").run(assetId);
  db.prepare("DELETE FROM shot_environment_images WHERE asset_id = ?").run(assetId);

  const cached = projectCache.get(projectId);
  if (cached) {
    const nextProject = sanitizeProjectState({
      ...cached,
      environments: (cached.environments ?? []).map((item) => ({
        ...item,
        panoramaImages: (item.panoramaImages ?? []).filter((asset) => asset.id !== assetId),
        referenceImages: (item.referenceImages ?? []).filter((asset) => asset.id !== assetId),
        selectedPanoramaImageId: item.selectedPanoramaImageId === assetId ? undefined : item.selectedPanoramaImageId,
        selectedReferenceImageId: item.selectedReferenceImageId === assetId ? undefined : item.selectedReferenceImageId,
      })),
      characters: cached.characters.map((item) => ({
        ...item,
        referenceImages: (item.referenceImages ?? []).filter((asset) => asset.id !== assetId),
        selectedReferenceImageId: item.selectedReferenceImageId === assetId ? undefined : item.selectedReferenceImageId,
      })),
      props: cached.props.map((item) => ({
        ...item,
        referenceImages: (item.referenceImages ?? []).filter((asset) => asset.id !== assetId),
        selectedReferenceImageId: item.selectedReferenceImageId === assetId ? undefined : item.selectedReferenceImageId,
      })),
      shots: cached.shots.map((shot) => ({
        ...shot,
        images: (shot.images ?? []).filter((asset) => asset.id !== assetId),
        videos: (shot.videos ?? []).filter((asset) => asset.id !== assetId),
        environmentImageIds: (shot.environmentImageIds ?? []).filter((id) => id !== assetId),
        selectedFirstFrameImageId: shot.selectedFirstFrameImageId === assetId ? undefined : shot.selectedFirstFrameImageId,
        selectedLastFrameImageId: shot.selectedLastFrameImageId === assetId ? undefined : shot.selectedLastFrameImageId,
        selectedVideoId: shot.selectedVideoId === assetId ? undefined : shot.selectedVideoId,
      })),
    });
    projectCache.set(projectId, nextProject);
  }

  return refreshProjectCache(projectId);
}

function buildDynamicUpdate(tableName: string, idColumn: string, id: number, patch: Record<string, unknown>, columnMap: Record<string, string>) {
  const entries = Object.entries(columnMap).filter(([key]) => Object.prototype.hasOwnProperty.call(patch, key));
  if (entries.length === 0) {
    return null;
  }

  const assignments = entries.map(([, column]) => `${column} = @${column}`);
  const values: Record<string, unknown> = { id, updated_at: now() };
  for (const [key, column] of entries) {
    values[column] = patch[key];
  }

  const sql = `UPDATE ${tableName} SET ${assignments.join(", ")}, updated_at = @updated_at WHERE ${idColumn} = @id`;
  return { sql, values };
}

export function updateProjectMetaFields(projectId: string, patch: { scriptText?: string; styleGuide?: string }) {
  const db = getProjectDb(projectId);
  const update = buildDynamicUpdate("project_meta", "id", 1, patch, {
    scriptText: "script_text",
    styleGuide: "style_guide",
  });
  if (update) {
    db.prepare(update.sql).run(update.values);
  }
  return refreshProjectCache(projectId);
}

export function updateSceneFields(projectId: string, sceneId: number, patch: { name?: string; desc?: string; environmentId?: number | null }) {
  const db = getProjectDb(projectId);
  const update = buildDynamicUpdate("scenes", "id", sceneId, patch, {
    name: "name",
    desc: "desc",
    environmentId: "environment_id",
  });
  if (update) {
    db.prepare(update.sql).run(update.values);
  }
  return refreshProjectCache(projectId);
}

export function updateEnvironmentFields(projectId: string, environmentId: number, patch: { name?: string; desc?: string; lastPanoramaDescription?: string }) {
  const db = getProjectDb(projectId);
  const update = buildDynamicUpdate("environments", "id", environmentId, patch, {
    name: "name",
    desc: "desc",
    lastPanoramaDescription: "panorama_prompt_description",
  });
  if (update) {
    db.prepare(update.sql).run(update.values);
  }
  return refreshProjectCache(projectId);
}

export function updateCharacterFields(projectId: string, characterId: number, patch: { name?: string; desc?: string }) {
  const db = getProjectDb(projectId);
  const update = buildDynamicUpdate("characters", "id", characterId, patch, {
    name: "name",
    desc: "desc",
  });
  if (update) {
    db.prepare(update.sql).run(update.values);
  }
  return refreshProjectCache(projectId);
}

export function updatePropFields(projectId: string, propId: number, patch: { name?: string; desc?: string }) {
  const db = getProjectDb(projectId);
  const update = buildDynamicUpdate("props", "id", propId, patch, {
    name: "name",
    desc: "desc",
  });
  if (update) {
    db.prepare(update.sql).run(update.values);
  }
  return refreshProjectCache(projectId);
}

export function updateShotFields(
  projectId: string,
  shotId: number,
  patch: {
    description?: string;
    dialogue?: string;
    camera?: string;
    referenceFrameDescription?: string;
    firstFrameDescription?: string;
    lastFrameDescription?: string;
    videoPrompt?: string;
    videoMode?: string;
    videoDuration?: string;
    videoAspectRatio?: string;
    videoSound?: string;
  },
) {
  const db = getProjectDb(projectId);
  const update = buildDynamicUpdate("shots", "id", shotId, patch, {
    description: "description",
    dialogue: "dialogue",
    camera: "camera",
    referenceFrameDescription: "reference_frame_description",
    firstFrameDescription: "first_frame_description",
    lastFrameDescription: "last_frame_description",
    videoPrompt: "video_prompt",
    videoMode: "video_mode",
    videoDuration: "video_duration",
    videoAspectRatio: "video_aspect_ratio",
    videoSound: "video_sound",
  });
  if (update) {
    db.prepare(update.sql).run(update.values);
  }
  return refreshProjectCache(projectId);
}

function replaceOrderedRelation(
  projectId: string,
  tableName: string,
  ownerColumn: string,
  relatedColumn: string,
  ownerId: number,
  values: Array<number | string>,
) {
  const db = getProjectDb(projectId);
  const transaction = db.transaction(() => {
    db.prepare(`DELETE FROM ${tableName} WHERE ${ownerColumn} = ?`).run(ownerId);
    const insert = db.prepare(`INSERT INTO ${tableName} (${ownerColumn}, ${relatedColumn}, sort_order) VALUES (@ownerId, @relatedId, @sortOrder)`);
    values.forEach((value, index) => {
      insert.run({ ownerId, relatedId: value, sortOrder: index + 1 });
    });
  });
  transaction();
  return refreshProjectCache(projectId);
}

export function replaceSceneCharacters(projectId: string, sceneId: number, characterIds: number[]) {
  return replaceOrderedRelation(projectId, "scene_characters", "scene_id", "character_id", sceneId, characterIds);
}

export function replaceSceneProps(projectId: string, sceneId: number, propIds: number[]) {
  return replaceOrderedRelation(projectId, "scene_props", "scene_id", "prop_id", sceneId, propIds);
}

export function replaceCharacterProps(projectId: string, characterId: number, propIds: number[]) {
  return replaceOrderedRelation(projectId, "character_props", "character_id", "prop_id", characterId, propIds);
}

export function replaceShotCharacters(projectId: string, shotId: number, characterIds: number[]) {
  return replaceOrderedRelation(projectId, "shot_characters", "shot_id", "character_id", shotId, characterIds);
}

export function replaceShotProps(projectId: string, shotId: number, propIds: number[]) {
  return replaceOrderedRelation(projectId, "shot_props", "shot_id", "prop_id", shotId, propIds);
}

export function replaceShotEnvironmentImages(projectId: string, shotId: number, assetIds: string[]) {
  return replaceOrderedRelation(projectId, "shot_environment_images", "shot_id", "asset_id", shotId, assetIds);
}

export function moveShotImageAsset(projectId: string, sourceShotId: number, targetShotId: number, assetId: string) {
  const db = getProjectDb(projectId);
  const sourceShot = db.prepare("SELECT id FROM shots WHERE id = ?").get(sourceShotId) as { id: number } | undefined;
  const targetShot = db.prepare("SELECT id FROM shots WHERE id = ?").get(targetShotId) as { id: number } | undefined;
  if (!sourceShot || !targetShot) {
    throw new Error("Shot not found");
  }

  const asset = db.prepare(
    "SELECT id FROM assets WHERE id = ? AND entity_type = 'shot' AND entity_id = ? AND asset_type = 'shot_reference'",
  ).get(assetId, sourceShotId) as { id: string } | undefined;
  if (!asset) {
    throw new Error("Shot image not found");
  }

  const transaction = db.transaction(() => {
    db.prepare("UPDATE assets SET entity_id = ?, updated_at = ? WHERE id = ?").run(targetShotId, now(), assetId);
    db.prepare(
      `UPDATE shots
       SET selected_first_frame_asset_id = CASE WHEN selected_first_frame_asset_id = @assetId THEN NULL ELSE selected_first_frame_asset_id END,
           selected_last_frame_asset_id = CASE WHEN selected_last_frame_asset_id = @assetId THEN NULL ELSE selected_last_frame_asset_id END,
           updated_at = @updatedAt
       WHERE id = @shotId`,
    ).run({ assetId, updatedAt: now(), shotId: sourceShotId });
  });
  transaction();

  return refreshProjectCache(projectId);
}

export function selectEnvironmentPanoramaAsset(projectId: string, environmentId: number, assetId: string | null) {
  const db = getProjectDb(projectId);
  db.prepare("UPDATE environments SET selected_panorama_asset_id = ?, updated_at = ? WHERE id = ?").run(assetId, now(), environmentId);
  return refreshProjectCache(projectId);
}

export function selectEnvironmentReferenceAsset(projectId: string, environmentId: number, assetId: string | null) {
  const db = getProjectDb(projectId);
  db.prepare("UPDATE environments SET selected_reference_asset_id = ?, updated_at = ? WHERE id = ?").run(assetId, now(), environmentId);
  return refreshProjectCache(projectId);
}

export function selectCharacterReferenceAsset(projectId: string, characterId: number, assetId: string | null) {
  const db = getProjectDb(projectId);
  db.prepare("UPDATE characters SET selected_reference_asset_id = ?, updated_at = ? WHERE id = ?").run(assetId, now(), characterId);
  return refreshProjectCache(projectId);
}

export function selectPropReferenceAsset(projectId: string, propId: number, assetId: string | null) {
  const db = getProjectDb(projectId);
  db.prepare("UPDATE props SET selected_reference_asset_id = ?, updated_at = ? WHERE id = ?").run(assetId, now(), propId);
  return refreshProjectCache(projectId);
}

export function selectShotFrameAsset(projectId: string, shotId: number, frameType: "first" | "last", assetId: string | null) {
  const db = getProjectDb(projectId);
  const column = frameType === "first" ? "selected_first_frame_asset_id" : "selected_last_frame_asset_id";
  db.prepare(`UPDATE shots SET ${column} = ?, updated_at = ? WHERE id = ?`).run(assetId, now(), shotId);
  return refreshProjectCache(projectId);
}

export function selectShotVideoAsset(projectId: string, shotId: number, assetId: string | null) {
  const db = getProjectDb(projectId);
  db.prepare("UPDATE shots SET selected_video_asset_id = ?, updated_at = ? WHERE id = ?").run(assetId, now(), shotId);
  return refreshProjectCache(projectId);
}

export function deleteShotById(projectId: string, shotId: number) {
  const db = getProjectDb(projectId);
  const shot = db.prepare("SELECT scene_id as sceneId, sort_order as sortOrder FROM shots WHERE id = ?").get(shotId) as { sceneId: number; sortOrder: number } | undefined;
  if (!shot) {
    throw new Error("Shot not found");
  }

  const transaction = db.transaction(() => {
    db.prepare("DELETE FROM assets WHERE entity_type = 'shot' AND entity_id = ?").run(shotId);
    db.prepare("DELETE FROM shot_characters WHERE shot_id = ?").run(shotId);
    db.prepare("DELETE FROM shot_props WHERE shot_id = ?").run(shotId);
    db.prepare("DELETE FROM shot_environment_images WHERE shot_id = ?").run(shotId);
    db.prepare("DELETE FROM shots WHERE id = ?").run(shotId);
    db.prepare("UPDATE shots SET sort_order = sort_order - 1, updated_at = ? WHERE scene_id = ? AND sort_order > ?").run(now(), shot.sceneId, shot.sortOrder);
  });
  transaction();
  return refreshProjectCache(projectId);
}

export function moveShotOrder(projectId: string, shotId: number, direction: "up" | "down") {
  const db = getProjectDb(projectId);
  const target = db.prepare("SELECT id, scene_id as sceneId, sort_order as sortOrder FROM shots WHERE id = ?").get(shotId) as
    | { id: number; sceneId: number; sortOrder: number }
    | undefined;
  if (!target) {
    throw new Error("Shot not found");
  }

  const other = db.prepare(
    `SELECT id, sort_order as sortOrder FROM shots WHERE scene_id = ? AND sort_order ${direction === "up" ? "<" : ">"} ? ORDER BY sort_order ${direction === "up" ? "DESC" : "ASC"} LIMIT 1`,
  ).get(target.sceneId, target.sortOrder) as { id: number; sortOrder: number } | undefined;
  if (!other) {
    return refreshProjectCache(projectId);
  }

  const transaction = db.transaction(() => {
    db.prepare("UPDATE shots SET sort_order = ?, updated_at = ? WHERE id = ?").run(other.sortOrder, now(), target.id);
    db.prepare("UPDATE shots SET sort_order = ?, updated_at = ? WHERE id = ?").run(target.sortOrder, now(), other.id);
  });
  transaction();
  return refreshProjectCache(projectId);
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

  if (!asset || asset.status !== "done") {
    return getProjectState(projectId);
  }

  if (asset.assetType === "environment_panorama" && asset.entityType === "environment") {
    const result = db
      .prepare(
        `UPDATE environments
         SET selected_panorama_asset_id = @assetId,
             updated_at = @updatedAt
         WHERE id = @entityId
           AND selected_panorama_asset_id IS NULL`,
      )
      .run({
        assetId,
        entityId: asset.entityId,
        updatedAt: now(),
      });

    if (result.changes > 0) {
      const cached = projectCache.get(projectId);
      if (cached) {
        projectCache.set(projectId, patchEnvironmentSelectedPanoramaInProject(cached, asset.entityId, assetId));
      }
    }

    return getProjectState(projectId);
  }

  if (!["reference", "environment_background"].includes(asset.assetType)) {
    return getProjectState(projectId);
  }

  if (asset.entityType !== "environment" && asset.entityType !== "character" && asset.entityType !== "prop") {
    return getProjectState(projectId);
  }

  const tableName = asset.entityType === "environment" ? "environments" : asset.entityType === "character" ? "characters" : "props";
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
