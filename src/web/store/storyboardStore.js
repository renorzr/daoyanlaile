import { create } from "zustand";

import {
  analyzeScript,
  createProject as requestCreateProject,
  createShot as requestCreateShot,
  deleteAsset as requestDeleteAsset,
  deleteShot as requestDeleteShot,
  generateImage,
  generateReferenceImage,
  generateSceneShots as requestSceneShots,
  generateVideo,
  getProject,
  getProjects,
  moveShotDown as requestMoveShotDown,
  moveShotUp as requestMoveShotUp,
  pollTask,
  previewImagePrompt as requestImagePromptPreview,
  previewReferencePrompt,
  previewVideoPrompt as requestVideoPromptPreview,
  selectCharacterReference as requestSelectCharacterReference,
  selectPropReference as requestSelectPropReference,
  selectSceneReference as requestSelectSceneReference,
  selectShotFirstFrame as requestSelectShotFirstFrame,
  selectShotLastFrame as requestSelectShotLastFrame,
  selectShotReferenceImage as requestSelectShotReferenceImage,
  selectShotVideo as requestSelectShotVideo,
  setCharacterProps as requestSetCharacterProps,
  setSceneCharacters as requestSetSceneCharacters,
  setSceneProps as requestSetSceneProps,
  setShotCharacters as requestSetShotCharacters,
  setShotProps as requestSetShotProps,
  updateCharacter as requestUpdateCharacter,
  updateProjectMeta as requestUpdateProjectMeta,
  updateProp as requestUpdateProp,
  updateScene as requestUpdateScene,
  updateAsset as requestUpdateAsset,
  updateShot as requestUpdateShot,
} from "../lib/taskApi.js";
import { useTaskProgressStore } from "./taskProgressStore.js";

function patchAsset(list, assetId, patch) {
  return list.map((asset) => (asset.id === assetId ? { ...asset, ...patch } : asset));
}

function updateShot(shots, shotId, updater) {
  return shots.map((shot) => (shot.id === shotId ? updater(shot) : shot));
}

function updateEntity(entities, entityId, updater) {
  return entities.map((entity) => (entity.id === entityId ? updater(entity) : entity));
}

function replaceWithServerProject(set, project) {
  const normalized = normalizeProject(project);
  set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
}

function patchEntityReferenceAssetLocal(set, entityType, entityId, assetId, patch) {
  set((state) => ({
    [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
      ...entity,
      referenceImages: patchAsset(entity.referenceImages ?? [], assetId, patch),
    })),
  }));
}

function patchShotImageAssetLocal(set, shotId, assetId, patch) {
  set((state) => ({
    shots: updateShot(state.shots, shotId, (shot) => ({
      ...shot,
      images: patchAsset(shot.images, assetId, patch),
    })),
  }));
}

function patchShotVideoAssetLocal(set, shotId, assetId, patch) {
  set((state) => ({
    shots: updateShot(state.shots, shotId, (shot) => ({
      ...shot,
      videos: patchAsset(shot.videos, assetId, patch),
    })),
  }));
}

function addEntityReferenceAssetLocal(set, entityType, entityId, asset) {
  set((state) => ({
    [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
      ...entity,
      referenceImages: [...(entity.referenceImages ?? []), asset],
      selectedReferenceImageId: entity.selectedReferenceImageId ?? asset.id,
    })),
  }));
}

function addShotImageAssetLocal(set, shotId, asset) {
  set((state) => ({
    shots: updateShot(state.shots, shotId, (shot) => ({
      ...shot,
      images: [...shot.images, asset],
    })),
  }));
}

function addShotVideoAssetLocal(set, shotId, asset) {
  set((state) => ({
    shots: updateShot(state.shots, shotId, (shot) => ({
      ...shot,
      videos: [...shot.videos, asset],
    })),
  }));
}

async function runGeneratedAssetTask({
  projectId,
  requestTask,
  addLocalAsset,
  patchLocalAsset,
  onDone,
  onTimeout,
}) {
  let createdAssetId;

  try {
    const response = await requestTask();
    const { taskId, asset } = response;
    createdAssetId = asset.id;
    addLocalAsset(asset);

    patchLocalAsset(asset.id, {
      taskId,
      status: "running",
      progress: 0.05,
    });

    await pollTask(projectId, taskId, (task) => {
      useTaskProgressStore.getState().setTaskProgress(taskId, {
        status: task.status,
        progress: typeof task.progress === "number" ? task.progress : 0,
        message: task.message,
        error: task.error,
      });

      const patch = {
        status: task.status,
        progress: task.status === "done" || task.status === "failed" ? typeof task.progress === "number" ? task.progress : 0 : 0.05,
      };

      if (task.status === "done") {
        patch.url = task.output?.url ?? "";
        patch.storageKey = task.output?.storageKey;
        patch.progress = 1;
        useTaskProgressStore.getState().clearTaskProgress(taskId);
      }

      if (task.status === "failed") {
        useTaskProgressStore.getState().clearTaskProgress(taskId);
      }

      patchLocalAsset(asset.id, patch);

      if (task.status === "done") {
        onDone?.(asset, task);
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (message === "Task polling timed out") {
      onTimeout?.(createdAssetId);
    } else if (createdAssetId) {
      patchLocalAsset(createdAssetId, {
        status: "failed",
        progress: 1,
      });
    }

    console.error(error);
  }
}

export const useStoryboardStore = create((set, get) => ({
  projects: [],
  currentProjectId: undefined,
  currentProjectMeta: undefined,
  scriptText: "",
  styleGuide: "",
  isLoadingProject: false,
  isAnalyzingScript: false,
  isGeneratingAllReferences: false,
  bulkReferenceProgressLabel: "",
  analysisStep: "",
  scriptError: "",
  characters: [],
  scenes: [],
  props: [],
  shots: [],

  loadProjects: async () => {
    const result = await getProjects();
    const projects = result.projects ?? [];
    const currentProjectId = get().currentProjectId ?? projects[0]?.id;
    const currentProjectMeta = projects.find((project) => project.id === currentProjectId) ?? projects[0];
    set({ projects, currentProjectId: currentProjectMeta?.id, currentProjectMeta });
    return currentProjectMeta;
  },

  createProject: async ({ code, name }) => {
    const project = await requestCreateProject({ code, name });
    const projects = [project, ...get().projects.filter((item) => item.id !== project.id)];
    set({ projects, currentProjectId: project.id, currentProjectMeta: project });
    await get().loadProject(project.id);
    return project;
  },

  switchProject: async (projectId) => {
    const projectMeta = get().projects.find((project) => project.id === projectId);
    set({ currentProjectId: projectId, currentProjectMeta: projectMeta });
    await get().loadProject(projectId);
  },

  loadProject: async (projectId = get().currentProjectId) => {
    if (!projectId) {
      set({ isLoadingProject: false });
      return;
    }

    set({ isLoadingProject: true });

    try {
      const project = await getProject(projectId);
      const normalized = normalizeProject(project);
      const currentProjectMeta = get().projects.find((item) => item.id === projectId) ?? get().currentProjectMeta;
      set({ ...normalized, currentProjectId: projectId, currentProjectMeta, isLoadingProject: false, scriptError: "" });
    } catch (error) {
      set({
        isLoadingProject: false,
        scriptError: error instanceof Error ? error.message : "加载项目失败",
      });
    }
  },

  setScriptText: (scriptText) => {
    set({ scriptText });
  },

  setStyleGuide: (styleGuide) => {
    set({ styleGuide });
  },

  commitStyleGuide: () => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }

    const styleGuide = get().styleGuide;

    void requestUpdateProjectMeta(projectId, { styleGuide }).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  analyzeScript: async () => {
    const scriptText = get().scriptText.trim();
    const projectId = get().currentProjectId;

    if (!projectId) {
      set({ scriptError: "请先创建或选择短剧项目", isAnalyzingScript: false });
      return;
    }

    if (!scriptText) {
      set({ scriptError: "请输入剧本文本", isAnalyzingScript: false });
      return;
    }

    set({ isAnalyzingScript: true, scriptError: "" });

    try {
      const { taskId } = await analyzeScript(projectId, { script: scriptText });

      const task = await pollTask(projectId, taskId, (task) => {
        set({ analysisStep: task.message ?? "" });
      });

      if (task.status === "failed") {
        throw new Error(task.error ?? "剧本解析失败");
      }

      const project = await getProject(projectId);
      const normalized = normalizeProject(project);
      set({ ...normalized, isAnalyzingScript: false, analysisStep: "", scriptError: "" });
    } catch (error) {
      set({
        isAnalyzingScript: false,
        analysisStep: "",
        scriptError: error instanceof Error ? error.message : "剧本解析失败",
      });
    }
  },

  generateSceneShots: async (sceneId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    await requestSceneShots(projectId, { sceneId });
    const project = await getProject(projectId);
    const normalized = normalizeProject(project);
    set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
  },

  updateShotScript: (shotId, field, value) => {
    set((state) => ({ shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, [field]: value })) }));
  },

  commitShotScript: (shotId, field) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }

    const shot = get().shots.find((item) => item.id === shotId);
    if (!shot) {
      return;
    }

    const value = shot[field];

    void requestUpdateShot(projectId, shotId, { [field]: value }).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  updateShotScene: (shotId, sceneId) => {
    const projectId = get().currentProjectId;
    set((state) => ({ shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, sceneId })) }));
    if (!projectId) {
      return;
    }

    void requestUpdateShot(projectId, shotId, { sceneId }).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  addShot: (sceneId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return undefined;
    }

    void requestCreateShot(projectId, sceneId).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });

    return undefined;
  },

  removeShot: (shotId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }

    void requestDeleteShot(projectId, shotId).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  updateShotCharacters: (shotId, characterIds) => {
    const projectId = get().currentProjectId;
    set((state) => ({ shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, characterIds })) }));
    if (!projectId) {
      return;
    }

    void requestSetShotCharacters(projectId, shotId, characterIds).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  updateShotProps: (shotId, propIds) => {
    const projectId = get().currentProjectId;
    set((state) => ({ shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, propIds })) }));
    if (!projectId) {
      return;
    }

    void requestSetShotProps(projectId, shotId, propIds).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  moveShotUp: (shotId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestMoveShotUp(projectId, shotId).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  moveShotDown: (shotId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestMoveShotDown(projectId, shotId).then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  updateEntityField: (entityType, entityId, field, value) => {
    set((state) => ({
      [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
        ...entity,
        [field]: value,
      })),
    }));
  },

  commitEntityField: (entityType, entityId, field) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }

    const entity = (get()[`${entityType}s`] ?? []).find((item) => item.id === entityId);
    if (!entity) {
      return;
    }

    const value = entity[field];

    const requestPromise =
      entityType === "scene" && field === "characterIds"
        ? requestSetSceneCharacters(projectId, entityId, value)
        : entityType === "scene" && field === "propIds"
          ? requestSetSceneProps(projectId, entityId, value)
          : entityType === "character" && field === "propIds"
            ? requestSetCharacterProps(projectId, entityId, value)
            : (entityType === "scene" ? requestUpdateScene : entityType === "character" ? requestUpdateCharacter : requestUpdateProp)(
                projectId,
                entityId,
                { [field]: value },
              );

    void requestPromise.then((project) => {
      const normalized = normalizeProject(project);
      set((state) => ({ ...normalized, currentProjectId: state.currentProjectId, currentProjectMeta: state.currentProjectMeta }));
    });
  },

  updateEntityReferenceAsset: (entityType, entityId, assetId, patch) => {
    patchEntityReferenceAssetLocal(set, entityType, entityId, assetId, patch);
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestUpdateAsset(projectId, assetId, patch).then((project) => replaceWithServerProject(set, project));
  },

  removeEntityReferenceAsset: (entityType, entityId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestDeleteAsset(projectId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  selectEntityReferenceAsset: (entityType, entityId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    const requestFn = entityType === "scene" ? requestSelectSceneReference : entityType === "character" ? requestSelectCharacterReference : requestSelectPropReference;
    void requestFn(projectId, entityId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  generateEntityReferenceImage: async (entityType, entityId) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }
    const collection = state[`${entityType}s`] ?? [];
    const entity = collection.find((item) => item.id === entityId);

    if (!entity) {
      return;
    }

    const pending = (entity.referenceImages ?? []).some(
      (asset) => asset.status === "pending" || asset.status === "running",
    );

    if (pending) {
      return;
    }

    if (entityType === "scene" && !(entity.environmentDesc ?? "").trim()) {
      console.warn("生成场景环境图前，请先填写环境描述。");
      return;
    }

    await runGeneratedAssetTask({
      projectId,
      requestTask: () =>
        generateReferenceImage(projectId, {
          entityId,
          entityType,
          name: entity.name ?? `entity-${entity.id}`,
        desc: entityType === "scene" ? undefined : entity.desc,
        environmentDesc: entityType === "scene" ? entity.environmentDesc ?? "" : undefined,
        styleGuide: state.styleGuide,
        characters:
          entityType === "scene"
            ? (entity.characterIds ?? []).map((characterId) => {
                const character = state.characters.find((item) => item.id === characterId);
                const selectedReference = character?.referenceImages?.find(
                  (asset) => asset.id === character?.selectedReferenceImageId,
                );

                return {
                  id: character?.id,
                  name: character?.name ?? "",
                  desc: character?.desc ?? "",
                  imageUrl: selectedReference?.status === "done" ? selectedReference.url : undefined,
                };
              })
            : [],
        props:
          entityType === "scene"
            ? (entity.propIds ?? []).map((propId) => {
                const prop = state.props.find((item) => item.id === propId);
                const selectedReference = prop?.referenceImages?.find((asset) => asset.id === prop?.selectedReferenceImageId);

                return {
                  id: prop?.id,
                  name: prop?.name ?? "",
                  desc: prop?.desc ?? "",
                  imageUrl: selectedReference?.status === "done" ? selectedReference.url : undefined,
                };
              })
            : entityType === "character"
              ? (entity.propIds ?? []).map((propId) => {
                  const prop = state.props.find((item) => item.id === propId);
                  const selectedReference = prop?.referenceImages?.find((asset) => asset.id === prop?.selectedReferenceImageId);

                  return {
                    id: prop?.id,
                    name: prop?.name ?? "",
                    desc: prop?.desc ?? "",
                    imageUrl: selectedReference?.status === "done" ? selectedReference.url : undefined,
                  };
                })
            : [],
        }),
      addLocalAsset: (asset) => addEntityReferenceAssetLocal(set, entityType, entityId, asset),
      patchLocalAsset: (assetId, patch) => patchEntityReferenceAssetLocal(set, entityType, entityId, assetId, patch),
    });
  },

  generateAllReferenceImages: async () => {
    if (get().isGeneratingAllReferences) {
      return;
    }

    const phaseItems = [
      {
        label: "道具",
        entityType: "prop",
        items: get().props,
      },
      {
        label: "人物",
        entityType: "character",
        items: get().characters,
      },
      {
        label: "场景",
        entityType: "scene",
        items: get().scenes,
      },
    ];

    set({ isGeneratingAllReferences: true, bulkReferenceProgressLabel: "准备开始批量生成参考图" });

    try {
      for (const phase of phaseItems) {
        for (let index = 0; index < phase.items.length; index += 1) {
          const entity = phase.items[index];
          const currentState = get();
          const latestEntity = (currentState[`${phase.entityType}s`] ?? []).find((item) => item.id === entity.id);

          if (!latestEntity) {
            continue;
          }

          const hasDoneReference = (latestEntity.referenceImages ?? []).some((asset) => asset.status === "done" && asset.url);
          const hasRunningReference = (latestEntity.referenceImages ?? []).some(
            (asset) => asset.status === "pending" || asset.status === "running",
          );

          set({
            bulkReferenceProgressLabel: `正在处理${phase.label} ${index + 1}/${phase.items.length}：${latestEntity.name ?? latestEntity.desc}`,
          });

          if (hasDoneReference || hasRunningReference) {
            continue;
          }

          try {
            await get().generateEntityReferenceImage(phase.entityType, latestEntity.id);
          } catch (error) {
            console.error(error);
          }
        }
      }

      set({ bulkReferenceProgressLabel: "批量参考图生成已完成" });
    } finally {
      set({ isGeneratingAllReferences: false });
      window.setTimeout(() => {
        if (!get().isGeneratingAllReferences) {
          set({ bulkReferenceProgressLabel: "" });
        }
      }, 2000);
    }
  },

  updateImageAsset: (shotId, assetId, patch) => {
    patchShotImageAssetLocal(set, shotId, assetId, patch);
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestUpdateAsset(projectId, assetId, patch).then((project) => replaceWithServerProject(set, project));
  },

  removeImageAsset: (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestDeleteAsset(projectId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  selectShotImageAsset: (shotId, shotImageType, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    const requestFn = shotImageType === "reference" ? requestSelectShotReferenceImage : shotImageType === "first_frame" ? requestSelectShotFirstFrame : requestSelectShotLastFrame;
    void requestFn(projectId, shotId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  updateVideoAsset: (shotId, assetId, patch) => {
    patchShotVideoAssetLocal(set, shotId, assetId, patch);
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestUpdateAsset(projectId, assetId, patch).then((project) => replaceWithServerProject(set, project));
  },

  removeVideoAsset: (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestDeleteAsset(projectId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  selectVideoAsset: (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestSelectShotVideo(projectId, shotId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  updateVideoOptions: (shotId, patch) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        ...patch,
      })),
    }));
  },

  commitVideoOptions: (shotId, patch) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }

    void requestUpdateShot(projectId, shotId, patch).then((project) => replaceWithServerProject(set, project));
  },

  generateShotImage: async (shotId, shotImageType) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }
    const shot = state.shots.find((item) => item.id === shotId);

    if (!shot) {
      return;
    }

    const description =
      shotImageType === "reference"
        ? shot.referenceFrameDescription ?? shot.description ?? ""
        : shotImageType === "first_frame"
          ? shot.firstFrameDescription ?? ""
          : shot.lastFrameDescription ?? "";

    if (!description.trim()) {
      throw new Error("请先补充分镜对应的画面描述后再生成图片。");
    }

    const existingPending = shot.images.some(
      (asset) => asset.shotImageType === shotImageType && (asset.status === "pending" || asset.status === "running"),
    );

    if (existingPending) {
      return;
    }

    await runGeneratedAssetTask({
      projectId,
      requestTask: () => generateImage(projectId, { shotId, shotImageType }),
      addLocalAsset: (asset) => addShotImageAssetLocal(set, shotId, asset),
      patchLocalAsset: (assetId, patch) => patchShotImageAssetLocal(set, shotId, assetId, patch),
      onDone: (asset) => {
        const currentShot = get().shots.find((item) => item.id === shotId);
        const selectedId =
          shotImageType === "reference"
            ? currentShot?.selectedReferenceImageId
            : shotImageType === "first_frame"
              ? currentShot?.selectedFirstFrameImageId
              : currentShot?.selectedLastFrameImageId;

        if (!selectedId) {
          get().selectShotImageAsset(shotId, shotImageType, asset.id);
        }
      },
    });
  },

  generateVideo: async (shotId) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }
    const shot = state.shots.find((item) => item.id === shotId);

    if (!shot || !(shot.videoPrompt ?? "").trim()) {
      return;
    }

    const existingPending = shot.videos.some(
      (asset) => asset.status === "pending" || asset.status === "running",
    );

    if (existingPending) {
      return;
    }

    await runGeneratedAssetTask({
      projectId,
      requestTask: () => generateVideo(projectId, { shotId }),
      addLocalAsset: (asset) => addShotVideoAssetLocal(set, shotId, asset),
      patchLocalAsset: (assetId, patch) => patchShotVideoAssetLocal(set, shotId, assetId, patch),
      onTimeout: (assetId) => {
        if (assetId) {
          patchShotVideoAssetLocal(set, shotId, assetId, {
            status: "running",
            progress: 0.95,
          });
        }
      },
    });
  },

  previewImagePrompt: async (shotId, shotImageType) => {
    const projectId = get().currentProjectId;

    if (!projectId) {
      throw new Error("分镜不存在");
    }

    return requestImagePromptPreview(projectId, { shotId, shotImageType });
  },

  previewVideoPrompt: async (shotId) => {
    const projectId = get().currentProjectId;

    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    return requestVideoPromptPreview(projectId, { shotId });
  },
}));

function normalizeProject(project) {
  const characters = (project.characters ?? []).map((character, index) => ({
    id: Number(character.id ?? index + 1),
    name: character.name ?? `角色${index + 1}`,
    desc: character.desc ?? "",
    referenceImages: (character.referenceImages ?? []).map((asset) => ({ ...asset })) ?? [],
    propIds: Array.isArray(character.propIds) ? character.propIds.map((value) => Number(value)) : [],
    selectedReferenceImageId:
      character.selectedReferenceImageId ??
      (character.referenceImages ?? []).filter((asset) => asset.status === "done" && asset.url)[0]?.id,
  }));
  const scenes = (project.scenes ?? []).map((scene, index) => ({
    id: Number(scene.id ?? index + 1),
    name: scene.name ?? `场景${index + 1}`,
    desc: scene.desc ?? `场景${index + 1}`,
    environmentDesc: scene.environmentDesc ?? scene.desc ?? `场景${index + 1}`,
    referenceImages: (scene.referenceImages ?? []).map((asset) => ({ ...asset })) ?? [],
    characterIds: Array.isArray(scene.characterIds) ? scene.characterIds.map((value) => Number(value)) : [],
    propIds: Array.isArray(scene.propIds) ? scene.propIds.map((value) => Number(value)) : [],
    selectedReferenceImageId:
      scene.selectedReferenceImageId ??
      (scene.referenceImages ?? []).filter((asset) => asset.status === "done" && asset.url)[0]?.id,
  }));
  const props = (project.props ?? []).map((prop, index) => ({
    id: Number(prop.id ?? index + 1),
    name: prop.name ?? `道具${index + 1}`,
    desc: prop.desc ?? "",
    referenceImages: (prop.referenceImages ?? []).map((asset) => ({ ...asset })) ?? [],
    selectedReferenceImageId:
      prop.selectedReferenceImageId ??
      (prop.referenceImages ?? []).filter((asset) => asset.status === "done" && asset.url)[0]?.id,
  }));
  const shots = (project.shots ?? []).map((shot, index) => {
    const normalizedId = Number(shot.id);

    return {
      id: Number.isFinite(normalizedId) && normalizedId > 0 ? normalizedId : index + 1,
      order: Number(shot.order ?? index + 1),
      description: shot.description ?? "",
      dialogue: shot.dialogue ?? "",
      camera: shot.camera ?? "",
      referenceFrameDescription: shot.referenceFrameDescription ?? shot.description ?? "",
      firstFrameDescription: shot.firstFrameDescription ?? "",
      lastFrameDescription: shot.lastFrameDescription ?? "",
      sceneId: Number(shot.sceneId ?? scenes[0]?.id ?? 1),
      characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map((value) => Number(value)) : [],
      propIds: Array.isArray(shot.propIds) ? shot.propIds.map((value) => Number(value)) : [],
      images: shot.images ?? [],
      videos: shot.videos ?? [],
      selectedReferenceImageId:
        shot.selectedReferenceImageId ??
        (shot.images ?? []).find((asset) => asset.shotImageType === "reference" && asset.status === "done" && asset.url)?.id,
      selectedVideoId: shot.selectedVideoId,
      selectedFirstFrameImageId: shot.selectedFirstFrameImageId,
      selectedLastFrameImageId: shot.selectedLastFrameImageId,
      videoMode: shot.videoMode ?? "std",
      videoDuration: shot.videoDuration ?? "5",
      videoAspectRatio: shot.videoAspectRatio ?? "16:9",
      videoSound: shot.videoSound ?? "off",
      videoPrompt: shot.videoPrompt ?? [shot.description, shot.dialogue, shot.camera].filter(Boolean).join("\n"),
    };
  });

  return {
    scriptText: project.scriptText ?? "",
    styleGuide: project.styleGuide ?? "",
    characters,
    scenes,
    props,
    shots,
  };
}
