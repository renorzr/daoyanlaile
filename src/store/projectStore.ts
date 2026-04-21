import type { ProjectState, ScriptAnalysisResult, ShotDraft } from "../types.js";
import { readProjectState, writeProjectState } from "./persistenceStore.js";

const emptyProject: ProjectState = {
  scriptText: "",
  styleGuide: "",
  characters: [],
  scenes: [],
  props: [],
  shots: [],
};

const projectCache = new Map<string, ProjectState>();

function createReferenceAsset(id: string, url?: string) {
  if (!url) {
    return [];
  }

  return [
    {
      id,
      url,
      status: "done" as const,
      progress: 1,
      kind: "reference" as const,
    },
  ];
}

function mapProjectShots(shots: ShotDraft[], fallbackSceneId?: number) {
  return shots.map((shot, index) => {
    const normalizedId = Number(shot.id);

    return {
      id: Number.isFinite(normalizedId) && normalizedId > 0 ? normalizedId : index + 1,
      description: shot.description ?? "",
      dialogue: shot.dialogue ?? "",
      camera: shot.camera ?? "",
      referenceFrameDescription: shot.referenceFrameDescription ?? shot.description ?? "",
      firstFrameDescription: shot.firstFrameDescription ?? "",
      lastFrameDescription: shot.lastFrameDescription ?? "",
      sceneId: Number(shot.sceneId ?? fallbackSceneId ?? 1),
      characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map((value) => Number(value)) : [],
      propIds: Array.isArray(shot.propIds) ? shot.propIds.map((value) => Number(value)) : [],
      images: [],
      videos: [],
      selectedImageId: undefined,
      selectedReferenceImageId: undefined,
      selectedVideoId: undefined,
      videoReferenceImageIds: [],
      selectedFirstFrameImageId: undefined,
      selectedLastFrameImageId: undefined,
      videoMode: "std" as const,
      videoDuration: "5",
      videoAspectRatio: "16:9" as const,
      videoSound: "off" as const,
      videoPrompt: [shot.description, shot.dialogue, shot.camera].filter(Boolean).join("\n"),
    };
  });
}

function getCachedProject(projectId: string) {
  const cached = projectCache.get(projectId);
  if (cached) {
    return cached;
  }

  const project = readProjectState(projectId) ?? emptyProject;
  projectCache.set(projectId, project);
  return project;
}

export function getProjectState(projectId: string) {
  return getCachedProject(projectId);
}

export function setProjectState(projectId: string, project: ProjectState) {
  projectCache.set(projectId, project);
  writeProjectState(projectId, project);
  return project;
}

export function setProjectEntities(projectId: string, scriptText: string, result: Pick<ScriptAnalysisResult, "characters" | "scenes" | "props">) {
  const currentProject = getCachedProject(projectId);

  const nextProject: ProjectState = {
    scriptText,
    styleGuide: currentProject.styleGuide ?? "",
    characters: result.characters.map((character, index) => {
      const referenceImages = createReferenceAsset(`character-${character.id ?? index + 1}-ref-1`, character.img);
      return {
        id: Number(character.id ?? index + 1),
        name: character.name ?? `角色${index + 1}`,
        desc: character.desc ?? "",
        referenceImages,
        selectedReferenceImageId: referenceImages[0]?.id,
        propIds: Array.isArray(character.propIds) ? character.propIds.map((value) => Number(value)) : [],
      };
    }),
    scenes: result.scenes.map((scene, index) => {
      const referenceImages = createReferenceAsset(`scene-${scene.id ?? index + 1}-ref-1`, scene.img);
      return {
        id: Number(scene.id ?? index + 1),
        name: scene.name ?? `场景${index + 1}`,
        desc: scene.desc ?? `场景${index + 1}`,
        referenceImages,
        selectedReferenceImageId: referenceImages[0]?.id,
        characterIds: Array.isArray(scene.characterIds) ? scene.characterIds.map((value) => Number(value)) : [],
        propIds: Array.isArray(scene.propIds) ? scene.propIds.map((value) => Number(value)) : [],
      };
    }),
    props: result.props.map((prop, index) => {
      const referenceImages = createReferenceAsset(`prop-${prop.id ?? index + 1}-ref-1`, prop.img);
      return {
        id: Number(prop.id ?? index + 1),
        name: prop.name ?? `道具${index + 1}`,
        desc: prop.desc ?? "",
        referenceImages,
        selectedReferenceImageId: referenceImages[0]?.id,
      };
    }),
    shots: [],
  };

  return setProjectState(projectId, nextProject);
}

export function replaceSceneShots(projectId: string, sceneId: number, shots: ShotDraft[]) {
  const currentProject = getCachedProject(projectId);
  const preservedShots = currentProject.shots.filter((shot) => shot.sceneId !== sceneId);
  const nextShots = mapProjectShots(shots, sceneId);

  return setProjectState(projectId, {
    ...currentProject,
    shots: [...preservedShots, ...nextShots].sort((a, b) => a.sceneId - b.sceneId || a.id - b.id),
  });
}

export function setProjectFromAnalysis(projectId: string, scriptText: string, result: ScriptAnalysisResult) {
  const baseProject = setProjectEntities(projectId, scriptText, result);
  return setProjectState(projectId, {
    ...baseProject,
    shots: mapProjectShots(result.shots),
  });
}
