import { create } from "zustand";

import {
  analyzeScript,
  createProject as requestCreateProject,
  generateImage,
  generateReferenceImage,
  generateSceneShots as requestSceneShots,
  generateVideo,
  getProject,
  getProjects,
  pollTask,
  previewImagePrompt as requestImagePromptPreview,
  previewReferencePrompt,
  previewVideoPrompt as requestVideoPromptPreview,
} from "../lib/taskApi.js";

function createLocalAsset(prefix) {
  return {
    id: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    url: "",
    status: "pending",
    progress: 0,
  };
}

function patchAsset(list, assetId, patch) {
  return list.map((asset) => (asset.id === assetId ? { ...asset, ...patch } : asset));
}

function updateShot(shots, shotId, updater) {
  return shots.map((shot) => (shot.id === shotId ? updater(shot) : shot));
}

function updateEntity(entities, entityId, updater) {
  return entities.map((entity) => (entity.id === entityId ? updater(entity) : entity));
}

function createPendingReferenceAsset(prefix) {
  return {
    ...createLocalAsset(prefix),
    kind: "reference",
  };
}

function getSceneReferenceValidation(state, scene) {
  const characterIds = scene?.characterIds ?? [];
  const propIds = scene?.propIds ?? [];

  if (characterIds.length === 0 && propIds.length === 0) {
    return { valid: false, message: "生成场景图前，至少要关联一个人物或道具。" };
  }

  const missingCharacters = characterIds.flatMap((characterId) => {
    const character = state.characters.find((item) => item.id === characterId);
    const selectedReference = character?.referenceImages?.find(
      (asset) => asset.id === character?.selectedReferenceImageId && asset.status === "done" && asset.url,
    );

    return selectedReference ? [] : [character?.name ?? `人物${characterId}`];
  });

  const missingProps = propIds.flatMap((propId) => {
    const prop = state.props.find((item) => item.id === propId);
    const selectedReference = prop?.referenceImages?.find(
      (asset) => asset.id === prop?.selectedReferenceImageId && asset.status === "done" && asset.url,
    );

    return selectedReference ? [] : [prop?.name ?? `道具${propId}`];
  });

  const missingNames = [...missingCharacters, ...missingProps];
  if (missingNames.length > 0) {
    return {
      valid: false,
      message: `这些关联实体还没有已应用参考图：${missingNames.join("、")}`,
    };
  }

  return { valid: true, message: "" };
}

function buildShotImagePayload(state, shot, shotImageType) {
  const scene = state.scenes.find((item) => item.id === shot.sceneId);
  const relatedCharacters = state.characters.filter((item) => shot.characterIds.includes(item.id));
  const relatedProps = state.props.filter((item) => {
    const linkedFromCharacter = relatedCharacters.some((character) => (character.propIds ?? []).includes(item.id));
    return shot.propIds.includes(item.id) || linkedFromCharacter;
  });
  const characters = relatedCharacters.map((item) => item.desc);
  const props = relatedProps.map((item) => item.desc);
  const sceneReferenceImages = (scene?.referenceImages ?? [])
    .filter((asset) => asset.id === scene?.selectedReferenceImageId && asset.status === "done" && asset.url)
    .map((asset) => ({
      imageUrl: asset.url,
      role: "scene",
      name: scene?.name,
      desc: scene?.desc,
    }));
  const characterReferenceImages = relatedCharacters.flatMap((character) => {
    const selectedReference = (character.referenceImages ?? []).find(
      (asset) => asset.id === character.selectedReferenceImageId && asset.status === "done" && asset.url,
    );

    return selectedReference
      ? [
          {
            imageUrl: selectedReference.url,
            role: "character",
            name: character.name,
            desc: character.desc,
          },
        ]
      : [];
  });
  const propReferenceImages = relatedProps.flatMap((prop) => {
    const selectedReference = (prop.referenceImages ?? []).find(
      (asset) => asset.id === prop.selectedReferenceImageId && asset.status === "done" && asset.url,
    );

    return selectedReference
      ? [
          {
            imageUrl: selectedReference.url,
            role: "prop",
            name: prop.name,
            desc: prop.desc,
          },
        ]
      : [];
  });
  const frameDescription =
    shotImageType === "reference"
      ? shot.referenceFrameDescription ?? shot.description ?? ""
      : shotImageType === "first_frame"
        ? shot.firstFrameDescription ?? ""
        : shot.lastFrameDescription ?? "";
  const shotText = [
    `画面目标：${shotImageType === "reference" ? "该分镜最有代表性的一帧" : shotImageType === "first_frame" ? "该分镜动作开始时的画面" : "该分镜动作结束时的画面"}`,
    `画面描述：${frameDescription}`,
    `分镜描述：${shot.description ?? ""}`,
    shot.camera ? `运镜：${shot.camera}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    styleGuide: state.styleGuide,
    shotText,
    scene: scene?.desc ?? "",
    characters,
    props,
    referenceImages: [...sceneReferenceImages, ...characterReferenceImages, ...propReferenceImages],
  };
}

function buildVideoGenerationPayload(state, shot) {
  const scene = state.scenes.find((item) => item.id === shot.sceneId);
  const sceneReferenceImages = (scene?.referenceImages ?? [])
    .filter((asset) => asset.id === scene.selectedReferenceImageId && asset.status === "done" && asset.url)
    .map((asset) => ({ imageUrl: asset.url, role: "reference", name: scene?.name ?? scene?.desc ?? "场景参考图" }));
  const relatedCharacters = state.characters.filter((item) => shot.characterIds.includes(item.id));
  const characterReferenceImages = shot.characterIds.flatMap((characterId) => {
    const character = state.characters.find((item) => item.id === characterId);
    const asset = character?.referenceImages?.find((reference) => reference.id === character?.selectedReferenceImageId);
    return asset?.status === "done" && asset.url
      ? [{ imageUrl: asset.url, role: "reference", name: character?.name ?? `人物${characterId}` }]
      : [];
  });
  const relatedPropIds = Array.from(new Set([...shot.propIds, ...relatedCharacters.flatMap((character) => character.propIds ?? [])]));
  const propReferenceImages = relatedPropIds.flatMap((propId) => {
    const prop = state.props.find((item) => item.id === propId);
    const asset = prop?.referenceImages?.find((reference) => reference.id === prop?.selectedReferenceImageId);
    return asset?.status === "done" && asset.url
      ? [{ imageUrl: asset.url, role: "reference", name: prop?.name ?? `道具${propId}` }]
      : [];
  });
  const selectedReferenceImage = shot.images.find((asset) => asset.id === shot.selectedReferenceImageId && asset.status === "done" && asset.url);
  const firstFrameImage = shot.images.find((asset) => asset.id === shot.selectedFirstFrameImageId && asset.status === "done" && asset.url);
  const lastFrameImage = shot.images.find((asset) => asset.id === shot.selectedLastFrameImageId && asset.status === "done" && asset.url);

  if (!selectedReferenceImage || !firstFrameImage || !lastFrameImage) {
    throw new Error("生成视频前，必须先设置该分镜的参考图、首帧和尾帧。",
    );
  }

  return {
    prompt: shot.videoPrompt,
    styleGuide: state.styleGuide,
    mode: shot.videoMode,
    duration: shot.videoDuration,
    aspectRatio: shot.videoAspectRatio,
    sound: shot.videoSound,
    imageList: [
      ...sceneReferenceImages,
      ...characterReferenceImages,
      ...propReferenceImages,
      { imageUrl: selectedReferenceImage.url, role: "reference", name: "分镜参考图" },
      { imageUrl: firstFrameImage.url, role: "first_frame", name: "首帧" },
      { imageUrl: lastFrameImage.url, role: "end_frame", name: "尾帧" },
    ],
  };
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
  selectedShotId: undefined,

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
    set((state) => ({
      ...normalized,
      selectedShotId: normalized.shots.find((shot) => shot.sceneId === sceneId)?.id ?? state.selectedShotId,
    }));
  },

  selectShot: (id) => {
    set({ selectedShotId: id });
  },

  updateShotScript: (shotId, field, value) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, [field]: value })),
    }));
  },

  updateShotScene: (shotId, sceneId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({ ...shot, sceneId })),
    }));
  },

  updateEntityField: (entityType, entityId, field, value) => {
    set((state) => ({
      [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
        ...entity,
        [field]: value,
      })),
    }));
  },

  addEntityReferenceAsset: (entityType, entityId, asset) => {
    set((state) => ({
      [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
        ...entity,
        referenceImages: [...(entity.referenceImages ?? []), asset],
        selectedReferenceImageId: entity.selectedReferenceImageId ?? asset.id,
      })),
    }));
  },

  updateEntityReferenceAsset: (entityType, entityId, assetId, patch) => {
    set((state) => ({
      [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
        ...entity,
        referenceImages: patchAsset(entity.referenceImages ?? [], assetId, patch),
      })),
    }));
  },

  removeEntityReferenceAsset: (entityType, entityId, assetId) => {
    set((state) => ({
      [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
        ...entity,
        referenceImages: (entity.referenceImages ?? []).filter((asset) => asset.id !== assetId),
        selectedReferenceImageId:
          entity.selectedReferenceImageId === assetId
            ? (entity.referenceImages ?? []).filter((asset) => asset.id !== assetId)[0]?.id
            : entity.selectedReferenceImageId,
      })),
    }));
  },

  selectEntityReferenceAsset: (entityType, entityId, assetId) => {
    set((state) => ({
      [`${entityType}s`]: updateEntity(state[`${entityType}s`], entityId, (entity) => ({
        ...entity,
        selectedReferenceImageId: assetId,
      })),
    }));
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

    if (entityType === "scene") {
      const validation = getSceneReferenceValidation(state, entity);
      if (!validation.valid) {
        console.warn(validation.message);
        return;
      }
    }

    const asset = createPendingReferenceAsset(`${entityType}-reference`);
    state.addEntityReferenceAsset(entityType, entityId, asset);

    try {
      const { taskId } = await generateReferenceImage(projectId, {
        entityType,
        name: entity.name ?? `entity-${entity.id}`,
        desc: entity.desc,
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
      });

      get().updateEntityReferenceAsset(entityType, entityId, asset.id, {
        taskId,
        status: "running",
        progress: 0.05,
      });

      await pollTask(projectId, taskId, (task) => {
        const patch = {
          status: task.status,
          progress: typeof task.progress === "number" ? task.progress : 0,
        };

        if (task.status === "done") {
          patch.url = task.output?.url ?? "";
          patch.progress = 1;
        }

        get().updateEntityReferenceAsset(entityType, entityId, asset.id, patch);
      });
    } catch (error) {
      get().updateEntityReferenceAsset(entityType, entityId, asset.id, {
        status: "failed",
        progress: 1,
      });
      console.error(error);
    }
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

  addImageAsset: (shotId, asset) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        images: [...shot.images, asset],
      })),
    }));
  },

  updateImageAsset: (shotId, assetId, patch) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        images: patchAsset(shot.images, assetId, patch),
      })),
    }));
  },

  removeImageAsset: (shotId, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        images: shot.images.filter((asset) => asset.id !== assetId),
        selectedImageId: shot.selectedImageId === assetId ? undefined : shot.selectedImageId,
        selectedReferenceImageId: shot.selectedReferenceImageId === assetId ? undefined : shot.selectedReferenceImageId,
        videoReferenceImageIds: (shot.videoReferenceImageIds ?? []).filter((id) => id !== assetId),
        selectedFirstFrameImageId:
          shot.selectedFirstFrameImageId === assetId ? undefined : shot.selectedFirstFrameImageId,
        selectedLastFrameImageId:
          shot.selectedLastFrameImageId === assetId ? undefined : shot.selectedLastFrameImageId,
      })),
    }));
  },

  selectImageAsset: (shotId, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        selectedImageId: assetId,
      })),
    }));
  },

  selectShotImageAsset: (shotId, shotImageType, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        selectedReferenceImageId: shotImageType === "reference" ? assetId : shot.selectedReferenceImageId,
        selectedFirstFrameImageId: shotImageType === "first_frame" ? assetId : shot.selectedFirstFrameImageId,
        selectedLastFrameImageId: shotImageType === "last_frame" ? assetId : shot.selectedLastFrameImageId,
      })),
    }));
  },

  addVideoAsset: (shotId, asset) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        videos: [...shot.videos, asset],
      })),
    }));
  },

  updateVideoAsset: (shotId, assetId, patch) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        videos: patchAsset(shot.videos, assetId, patch),
      })),
    }));
  },

  removeVideoAsset: (shotId, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        videos: shot.videos.filter((asset) => asset.id !== assetId),
        selectedVideoId: shot.selectedVideoId === assetId ? undefined : shot.selectedVideoId,
      })),
    }));
  },

  selectVideoAsset: (shotId, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        selectedVideoId: assetId,
      })),
    }));
  },

  setVideoGuideImage: (shotId, field, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        [field]: assetId,
      })),
    }));
  },

  toggleVideoReferenceImage: (shotId, assetId) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => {
        const current = shot.videoReferenceImageIds ?? [];
        return {
          ...shot,
          videoReferenceImageIds: current.includes(assetId)
            ? current.filter((id) => id !== assetId)
            : [...current, assetId],
        };
      }),
    }));
  },

  updateVideoOptions: (shotId, patch) => {
    set((state) => ({
      shots: updateShot(state.shots, shotId, (shot) => ({
        ...shot,
        ...patch,
      })),
    }));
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

    const asset = { ...createLocalAsset("image"), shotImageType };
    state.addImageAsset(shotId, asset);

    try {
      const { taskId } = await generateImage(projectId, buildShotImagePayload(state, shot, shotImageType));

      get().updateImageAsset(shotId, asset.id, {
        taskId,
        status: "running",
        progress: 0.05,
      });

      await pollTask(projectId, taskId, (task) => {
        const patch = {
          status: task.status,
          progress: typeof task.progress === "number" ? task.progress : 0,
        };

        if (task.status === "done") {
          patch.url = task.output?.url ?? "";
          patch.progress = 1;
        }

        get().updateImageAsset(shotId, asset.id, patch);

        if (task.status === "done") {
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
        }
      });
    } catch (error) {
      get().updateImageAsset(shotId, asset.id, {
        status: "failed",
        progress: 1,
      });
      console.error(error);
    }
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

    const asset = createLocalAsset("video");
    state.addVideoAsset(shotId, asset);

    try {
      const { taskId } = await generateVideo(projectId, buildVideoGenerationPayload(state, shot));

      get().updateVideoAsset(shotId, asset.id, {
        taskId,
        status: "running",
        progress: 0.05,
      });

      await pollTask(projectId, taskId, (task) => {
        const patch = {
          status: task.status,
          progress: typeof task.progress === "number" ? task.progress : 0,
        };

        if (task.status === "done") {
          patch.url = task.output?.url ?? "";
          patch.progress = 1;
        }

        get().updateVideoAsset(shotId, asset.id, patch);
      });
    } catch (error) {
      get().updateVideoAsset(shotId, asset.id, {
        status: "failed",
        progress: 1,
      });
      console.error(error);
    }
  },

  previewImagePrompt: async (shotId, shotImageType) => {
    const state = get();
    const projectId = state.currentProjectId;
    const shot = state.shots.find((item) => item.id === shotId);

    if (!projectId || !shot) {
      throw new Error("分镜不存在");
    }

    return requestImagePromptPreview(projectId, buildShotImagePayload(state, shot, shotImageType));
  },

  previewVideoPrompt: async (shotId) => {
    const state = get();
    const projectId = state.currentProjectId;
    const shot = state.shots.find((item) => item.id === shotId);

    if (!projectId || !shot || !(shot.videoPrompt ?? "").trim()) {
      throw new Error("请先填写视频提示词");
    }

    return requestVideoPromptPreview(projectId, buildVideoGenerationPayload(state, shot));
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
      selectedImageId: shot.selectedImageId,
      selectedReferenceImageId:
        shot.selectedReferenceImageId ??
        (shot.images ?? []).find((asset) => asset.shotImageType === "reference" && asset.status === "done" && asset.url)?.id,
      selectedVideoId: shot.selectedVideoId,
      videoReferenceImageIds: shot.videoReferenceImageIds ?? [],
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
    selectedShotId: shots[0]?.id,
  };
}
