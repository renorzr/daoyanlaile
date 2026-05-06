import { create } from "zustand";

import {
  analyzeScript,
  copyEnvironmentImageToShot as requestCopyEnvironmentImageToShot,
  cropShotImage as requestCropShotImage,
  createEnvironmentBackgroundImage,
  createProject as requestCreateProject,
  createShot as requestCreateShot,
  deleteAsset as requestDeleteAsset,
  deleteShot as requestDeleteShot,
  generateImage,
  generateReferenceImage,
  generateSceneShots as requestSceneShots,
  generateVideoAudio,
  generateVideo,
  getEnvironmentPanoramaRegenerateConfig as requestEnvironmentPanoramaRegenerateConfig,
  getProject,
  getProjects,
  getShotImageRegenerateConfig as requestShotImageRegenerateConfig,
  moveShotImage as requestMoveShotImage,
  moveShotDown as requestMoveShotDown,
  moveShotUp as requestMoveShotUp,
  pollTask,
  previewImagePrompt as requestImagePromptPreview,
  previewReferencePrompt,
  previewVideoPrompt as requestVideoPromptPreview,
  getTask as requestTask,
  retryShotImage as requestRetryShotImage,
  retryEnvironmentPanorama as requestRetryEnvironmentPanorama,
  selectEnvironmentPanorama as requestSelectEnvironmentPanorama,
  selectEnvironmentReference as requestSelectEnvironmentReference,
  selectCharacterReference as requestSelectCharacterReference,
  selectPropReference as requestSelectPropReference,
  selectShotFirstFrame as requestSelectShotFirstFrame,
  selectShotLastFrame as requestSelectShotLastFrame,
  selectShotVideo as requestSelectShotVideo,
  setCharacterProps as requestSetCharacterProps,
  setSceneCharacters as requestSetSceneCharacters,
  setSceneProps as requestSetSceneProps,
  setShotCharacters as requestSetShotCharacters,
  setShotEnvironmentImages as requestSetShotEnvironmentImages,
  setShotProps as requestSetShotProps,
  updateEnvironment as requestUpdateEnvironment,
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

function patchEnvironmentPanoramaAssetLocal(set, entityId, assetId, patch) {
  set((state) => ({
    environments: updateEntity(state.environments, entityId, (entity) => ({
      ...entity,
      panoramaImages: patchAsset(entity.panoramaImages ?? [], assetId, patch),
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

function addEnvironmentPanoramaAssetLocal(set, entityId, asset) {
  set((state) => ({
    environments: updateEntity(state.environments, entityId, (entity) => ({
      ...entity,
      panoramaImages: [...(entity.panoramaImages ?? []), asset],
      selectedPanoramaImageId: entity.selectedPanoramaImageId ?? asset.id,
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
  awaitCompletion = true,
}) {
  let createdAssetId;
  let createdTaskId;

  try {
    const response = await requestTask();
    const { taskId, asset } = response;
    createdAssetId = asset.id;
    createdTaskId = taskId;
    addLocalAsset(asset);

    patchLocalAsset(asset.id, {
      taskId,
      status: "running",
      progress: 0.05,
    });
    useTaskProgressStore.getState().setTaskProgress(taskId, {
      status: "running",
      progress: 0.05,
      startedAt: Date.now(),
    });

    const monitorTask = async () => {
      const result = await pollTask(projectId, taskId, (task) => {
        useTaskProgressStore.getState().setTaskProgress(taskId, {
          status: task.status,
          progress: typeof task.progress === "number" ? task.progress : 0,
          message: task.message,
          error: task.error,
        });

        const patch = {
          status: task.status,
          progress: task.status === "done" || task.status === "failed" ? typeof task.progress === "number" ? task.progress : 0 : 0.05,
          error: task.status === "failed" ? task.error : undefined,
        };

        if (task.status === "done") {
          patch.url = task.output?.url ?? "";
          patch.storageKey = task.output?.storageKey;
          patch.progress = 1;
          useTaskProgressStore.getState().clearTaskProgress(taskId);
        }

        patchLocalAsset(asset.id, patch);

        if (task.status === "done") {
          onDone?.(asset, task);
        }
      });

      if (result.timedOut) {
        useTaskProgressStore.getState().setTaskProgress(taskId, {
          status: result.task?.status ?? "running",
          progress: typeof result.task?.progress === "number" ? result.task.progress : 0,
          message: "任务仍在后端处理中，请稍后查看最新状态。",
          error: result.task?.error,
        });
      }
    };

    if (awaitCompletion) {
      await monitorTask();
    } else {
      void monitorTask().catch((error) => {
        useTaskProgressStore.getState().setTaskProgress(taskId, {
          status: "running",
          message: error instanceof Error ? error.message : "获取任务状态失败，请稍后查看最新状态。",
        });
        console.error(error);
      });
    }
  } catch (error) {
    if (createdTaskId) {
      useTaskProgressStore.getState().setTaskProgress(createdTaskId, {
        status: "running",
        message: error instanceof Error ? error.message : "获取任务状态失败，请稍后查看最新状态。",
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
  isGeneratingSceneShots: false,
  generatingSceneId: undefined,
  sceneShotsStep: "",
  bulkReferenceProgressLabel: "",
  analysisStep: "",
  scriptError: "",
  environments: [],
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

      const result = await pollTask(projectId, taskId, (task) => {
        set({ analysisStep: task.message ?? "" });
      });
      const task = result.task;

      if (result.timedOut) {
        throw new Error("剧本解析仍在后端处理中，请稍后查看结果");
      }

      if (!task || task.status === "failed") {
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

    set({ isGeneratingSceneShots: true, generatingSceneId: sceneId, sceneShotsStep: "" });

    try {
      const { taskId } = await requestSceneShots(projectId, { sceneId });
      const result = await pollTask(projectId, taskId, (task) => {
        set({ sceneShotsStep: task.message ?? "" });
      });
      const task = result.task;

      if (result.timedOut) {
        throw new Error("生成分镜仍在后端处理中，请稍后查看结果");
      }

      if (!task || task.status === "failed") {
        throw new Error(task?.error ?? "生成分镜失败");
      }

      const project = await getProject(projectId);
      const normalized = normalizeProject(project);
      set((state) => ({
        ...normalized,
        currentProjectId: state.currentProjectId,
        currentProjectMeta: state.currentProjectMeta,
        isGeneratingSceneShots: false,
        generatingSceneId: undefined,
        sceneShotsStep: "",
      }));
    } catch (error) {
      set({
        isGeneratingSceneShots: false,
        generatingSceneId: undefined,
        sceneShotsStep: "",
      });
      throw error;
    }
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

  updateShotEnvironmentImages: (shotId, environmentImageIds) => {
    const projectId = get().currentProjectId;
    set((state) => ({ shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, environmentImageIds })) }));
    if (!projectId) {
      return;
    }

    void requestSetShotEnvironmentImages(projectId, shotId, environmentImageIds).then((project) => {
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
            : (entityType === "scene"
                ? requestUpdateScene
                : entityType === "environment"
                  ? requestUpdateEnvironment
                  : entityType === "character"
                    ? requestUpdateCharacter
                    : requestUpdateProp)(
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
    const requestFn = entityType === "environment"
      ? requestSelectEnvironmentReference
      : entityType === "character"
          ? requestSelectCharacterReference
          : requestSelectPropReference;
    void requestFn(projectId, entityId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  selectEnvironmentPanoramaAsset: (environmentId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestSelectEnvironmentPanorama(projectId, environmentId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  createEnvironmentBackgroundImage: async (environmentId, imageBase64) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const project = await createEnvironmentBackgroundImage(projectId, environmentId, { imageBase64 });
    replaceWithServerProject(set, project);
  },

  previewEnvironmentPanoramaPrompt: async (environmentId, desc, referenceAssetIds = []) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const environment = state.environments.find((item) => item.id === environmentId);
    if (!environment) {
      throw new Error("Environment not found");
    }

    const environmentReferences = state.environments
      .filter((item) => item.id !== environmentId)
      .flatMap((item) =>
        (item.referenceImages ?? [])
          .filter((asset) => referenceAssetIds.includes(asset.id) && asset.status === "done" && asset.url)
          .map((asset) => ({ id: item.id, name: item.name, desc: item.desc, imageUrl: asset.url })),
      );

    return previewReferencePrompt(projectId, {
      entityType: "environment",
      name: environment.name ?? `entity-${environment.id}`,
      desc,
      styleGuide: state.styleGuide,
      characters: [],
      props: [],
      environmentReferences,
    });
  },

  generateEnvironmentPanorama: async (environmentId, desc, referenceAssetIds = []) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const environment = state.environments.find((item) => item.id === environmentId);
    if (!environment) {
      throw new Error("Environment not found");
    }

    const pending = (environment.panoramaImages ?? []).some((asset) => asset.status === "pending" || asset.status === "running");
    if (pending) {
      return;
    }

    set((currentState) => ({
      environments: updateEntity(currentState.environments, environmentId, (item) => ({
        ...item,
        lastPanoramaDescription: desc,
      })),
    }));

    const persistedProject = await requestUpdateEnvironment(projectId, environmentId, { lastPanoramaDescription: desc });
    replaceWithServerProject(set, persistedProject);

    const environmentReferences = state.environments
      .filter((item) => item.id !== environmentId)
      .flatMap((item) =>
        (item.referenceImages ?? [])
          .filter((asset) => referenceAssetIds.includes(asset.id) && asset.status === "done" && asset.url)
          .map((asset) => ({ id: item.id, name: item.name, desc: item.desc, imageUrl: asset.url })),
      );

    await runGeneratedAssetTask({
      projectId,
      requestTask: () =>
        generateReferenceImage(projectId, {
          entityId: environmentId,
          entityType: "environment",
          name: environment.name ?? `entity-${environment.id}`,
          desc,
          styleGuide: state.styleGuide,
          characters: [],
          props: [],
          environmentReferences,
        }),
      addLocalAsset: (asset) => addEnvironmentPanoramaAssetLocal(set, environmentId, asset),
      patchLocalAsset: (assetId, patch) => patchEnvironmentPanoramaAssetLocal(set, environmentId, assetId, patch),
      awaitCompletion: false,
    });
  },

  retryEnvironmentPanorama: async (environmentId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const project = await requestRetryEnvironmentPanorama(projectId, environmentId, assetId);
    replaceWithServerProject(set, project);
  },

  getEnvironmentPanoramaRegenerateConfig: async (environmentId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    return requestEnvironmentPanoramaRegenerateConfig(projectId, environmentId, assetId);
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

    if (entityType === "environment" && !(entity.desc ?? "").trim()) {
      console.warn("生成环境图前，请先填写环境描述。");
      return;
    }

    await runGeneratedAssetTask({
      projectId,
      requestTask: () =>
        generateReferenceImage(projectId, {
          entityId,
          entityType,
          name: entity.name ?? `entity-${entity.id}`,
        desc: entity.desc,
        styleGuide: state.styleGuide,
        characters: [],
        props:
          entityType === "character"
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
      addLocalAsset: (asset) =>
        entityType === "environment"
          ? addEnvironmentPanoramaAssetLocal(set, entityId, asset)
          : addEntityReferenceAssetLocal(set, entityType, entityId, asset),
      patchLocalAsset: (assetId, patch) =>
        entityType === "environment"
          ? patchEnvironmentPanoramaAssetLocal(set, entityId, assetId, patch)
          : patchEntityReferenceAssetLocal(set, entityType, entityId, assetId, patch),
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
        entityType: "environment",
        items: get().environments,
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

  cropShotImage: async (shotId, sourceAssetId, imageBase64) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const project = await requestCropShotImage(projectId, shotId, { sourceAssetId, imageBase64 });
    replaceWithServerProject(set, project);
  },

  getShotImageRegenerateConfig: async (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    return requestShotImageRegenerateConfig(projectId, shotId, assetId);
  },

  moveShotImage: async (shotId, assetId, targetShotId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const project = await requestMoveShotImage(projectId, shotId, assetId, { targetShotId });
    replaceWithServerProject(set, project);
  },

  copyEnvironmentImageToShot: async (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const project = await requestCopyEnvironmentImageToShot(projectId, shotId, assetId);
    replaceWithServerProject(set, project);
  },

  retryShotImage: async (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const project = await requestRetryShotImage(projectId, shotId, assetId);
    replaceWithServerProject(set, project);
  },

  selectShotFirstFrame: (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestSelectShotFirstFrame(projectId, shotId, assetId).then((project) => replaceWithServerProject(set, project));
  },

  selectShotLastFrame: (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }
    void requestSelectShotLastFrame(projectId, shotId, assetId).then((project) => replaceWithServerProject(set, project));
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

  refreshVideoTask: async (shotId, assetId) => {
    const projectId = get().currentProjectId;
    if (!projectId) {
      return;
    }

    const shot = get().shots.find((item) => item.id === shotId);
    const asset = shot?.videos.find((item) => item.id === assetId);
    if (!asset?.taskId) {
      return;
    }

    useTaskProgressStore.getState().setTaskProgress(asset.taskId, {
      status: asset.status === "failed" ? "failed" : "running",
      progress: typeof asset.progress === "number" ? asset.progress : 0,
      message: "正在向平台重新查询任务状态...",
      error: asset.error,
    });

    try {
      const task = await requestTask(projectId, asset.taskId);
      useTaskProgressStore.getState().setTaskProgress(asset.taskId, {
        status: task.status,
        progress: typeof task.progress === "number" ? task.progress : 0,
        message: task.message,
        error: task.error,
      });

      const patch = {
        status: task.status,
        progress: task.status === "done" ? 1 : typeof task.progress === "number" ? task.progress : asset.progress ?? 0,
        error: task.status === "failed" ? task.error : undefined,
        url: task.output?.url,
        storageKey: task.output?.storageKey,
      };

      patchShotVideoAssetLocal(set, shotId, assetId, patch);

      if (task.status === "done") {
        useTaskProgressStore.getState().clearTaskProgress(asset.taskId);
      }
    } catch (error) {
      useTaskProgressStore.getState().setTaskProgress(asset.taskId, {
        status: asset.status === "failed" ? "failed" : "running",
        progress: typeof asset.progress === "number" ? asset.progress : 0,
        message: error instanceof Error ? error.message : "重新查询失败",
        error: asset.error,
      });
      throw error;
    }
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

  generateShotImage: async (shotId, description, referenceAssetIds = []) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }
    const shot = state.shots.find((item) => item.id === shotId);

    if (!shot) {
      return;
    }

    if (!description?.trim()) {
      throw new Error("请先填写画面描述后再生成图片。");
    }

    const existingPending = shot.images.some((asset) => asset.status === "pending" || asset.status === "running");

    if (existingPending) {
      return;
    }

    await runGeneratedAssetTask({
      projectId,
      requestTask: () => generateImage(projectId, { shotId, description, referenceAssetIds }),
      addLocalAsset: (asset) => addShotImageAssetLocal(set, shotId, asset),
      patchLocalAsset: (assetId, patch) => patchShotImageAssetLocal(set, shotId, assetId, patch),
      awaitCompletion: false,
    });
  },

  generateVideo: async (shotId, config = {}) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }
    const shot = state.shots.find((item) => item.id === shotId);

    if (!shot) {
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
      requestTask: () => generateVideo(projectId, { shotId, ...config }),
      addLocalAsset: (asset) => addShotVideoAssetLocal(set, shotId, asset),
      patchLocalAsset: (assetId, patch) => patchShotVideoAssetLocal(set, shotId, assetId, patch),
      awaitCompletion: false,
    });
  },

  generateVideoAudio: async (shotId, videoAssetId, soundEffectPrompt = "") => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    const shot = state.shots.find((item) => item.id === shotId);
    const videoAsset = shot?.videos.find((item) => item.id === videoAssetId);
    if (!shot || !videoAsset) {
      throw new Error("视频候选不存在");
    }

    await runGeneratedAssetTask({
      projectId,
      requestTask: () => generateVideoAudio(projectId, { shotId, videoAssetId, soundEffectPrompt }),
      addLocalAsset: (asset) => addShotVideoAssetLocal(set, shotId, asset),
      patchLocalAsset: (assetId, patch) => patchShotVideoAssetLocal(set, shotId, assetId, patch),
    });
  },

  previewImagePrompt: async (shotId, description, referenceAssetIds = []) => {
    const projectId = get().currentProjectId;

    if (!projectId) {
      throw new Error("分镜不存在");
    }

    return requestImagePromptPreview(projectId, { shotId, description, referenceAssetIds });
  },

  previewVideoPrompt: async (shotId, config = {}) => {
    const projectId = get().currentProjectId;

    if (!projectId) {
      throw new Error("请先选择短剧项目");
    }

    return requestVideoPromptPreview(projectId, { shotId, ...config });
  },
}));

function normalizeProject(project) {
  const environments = (project.environments ?? []).map((environment, index) => ({
    id: Number(environment.id ?? index + 1),
    name: environment.name ?? `环境${index + 1}`,
    desc: environment.desc ?? "",
    lastPanoramaDescription: environment.lastPanoramaDescription ?? "",
    panoramaImages: (environment.panoramaImages ?? []).map((asset) => ({ ...asset })) ?? [],
    selectedPanoramaImageId:
      environment.selectedPanoramaImageId ??
      (environment.panoramaImages ?? []).filter((asset) => asset.status === "done" && asset.url)[0]?.id,
    referenceImages: (environment.referenceImages ?? []).map((asset) => ({ ...asset })) ?? [],
    selectedReferenceImageId:
      environment.selectedReferenceImageId ??
      (environment.referenceImages ?? []).filter((asset) => asset.status === "done" && asset.url)[0]?.id,
  }));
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
    environmentId: scene.environmentId ? Number(scene.environmentId) : undefined,
    referenceImages: [],
    characterIds: Array.isArray(scene.characterIds) ? scene.characterIds.map((value) => Number(value)) : [],
    propIds: Array.isArray(scene.propIds) ? scene.propIds.map((value) => Number(value)) : [],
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
    const images = (shot.images ?? []).map((asset) => ({ ...asset }));
    const selectedReferenceImage = images.find(
      (asset) => asset.id === shot.selectedReferenceImageId && asset.shotImageType === "reference" && asset.status === "done" && asset.url,
    );
    const selectedFirstFrameImageId = typeof shot.selectedFirstFrameImageId === "string" ? shot.selectedFirstFrameImageId : undefined;
    const selectedLastFrameImageId = typeof shot.selectedLastFrameImageId === "string" ? shot.selectedLastFrameImageId : undefined;

    return {
      id: Number.isFinite(normalizedId) && normalizedId > 0 ? normalizedId : index + 1,
      order: Number(shot.order ?? index + 1),
      description: shot.description ?? "",
      dialogue: shot.dialogue ?? "",
      camera: shot.camera ?? "",
      referenceFrameDescription: shot.referenceFrameDescription ?? "",
      firstFrameDescription: shot.firstFrameDescription ?? "",
      lastFrameDescription: shot.lastFrameDescription ?? "",
      sceneId: Number(shot.sceneId ?? scenes[0]?.id ?? 1),
      characterIds: Array.isArray(shot.characterIds) ? shot.characterIds.map((value) => Number(value)) : [],
      propIds: Array.isArray(shot.propIds) ? shot.propIds.map((value) => Number(value)) : [],
      environmentImageIds: Array.isArray(shot.environmentImageIds) ? shot.environmentImageIds.map(String).slice(0, 1) : [],
      images,
      videos: shot.videos ?? [],
      selectedReferenceImageId:
        selectedReferenceImage?.id ?? images.find((asset) => asset.shotImageType === "reference" && asset.status === "done" && asset.url)?.id,
      selectedVideoId: shot.selectedVideoId,
      selectedFirstFrameImageId,
      selectedLastFrameImageId,
      useLastFrameAsFirstFrameReference: Boolean(shot.useLastFrameAsFirstFrameReference),
      useFirstFrameAsLastFrameReference: Boolean(shot.useFirstFrameAsLastFrameReference),
      videoImageMode: shot.videoImageMode === "frame_pair" ? "frame_pair" : "reference",
      videoMode: shot.videoMode ?? "std",
      videoDuration: shot.videoDuration ?? "5",
      videoAspectRatio: shot.videoAspectRatio ?? "16:9",
      videoSound: shot.videoSound ?? "off",
      videoPrompt: shot.videoPrompt ?? "",
    };
  });

  return {
    scriptText: project.scriptText ?? "",
    styleGuide: project.styleGuide ?? "",
    environments,
    characters,
    scenes,
    props,
    shots,
  };
}
