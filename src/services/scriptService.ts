import type { Character, Prop, SceneDraft } from "../types.js";

import { OpenAIScriptProvider } from "../providers/openai/scriptProvider.js";
import { createTask, markTaskFailed, markTaskProgress, markTaskRunning, markTaskDone } from "../store/taskStore.js";
import { createId } from "../utils/ids.js";
import { getProjectState, replaceSceneShots, setProjectState } from "../store/projectStore.js";

const scriptProvider = new OpenAIScriptProvider();

function setProjectProps(projectId: string, scriptText: string, props: Prop[]) {
  const current = getProjectState(projectId);
  return setProjectState(projectId, {
    ...current,
    scriptText,
    props: props.map((prop) => ({
      id: prop.id,
      name: prop.name,
      desc: prop.desc,
      img: prop.img,
      referenceImages: [],
      selectedReferenceImageId: undefined,
    })),
    characters: [],
    scenes: [],
    shots: [],
  });
}

function setProjectCharacters(projectId: string, scriptText: string, characters: Character[]) {
  const current = getProjectState(projectId);
  return setProjectState(projectId, {
    ...current,
    scriptText,
    characters: characters.map((character) => ({
      id: character.id,
      name: character.name,
      desc: character.desc,
      img: character.img,
      referenceImages: [],
      selectedReferenceImageId: undefined,
      propIds: character.propIds ?? [],
    })),
    shots: [],
  });
}

function setProjectScenes(projectId: string, scriptText: string, scenes: SceneDraft[]) {
  const current = getProjectState(projectId);
  return setProjectState(projectId, {
    ...current,
    scriptText,
    environments: scenes.map((scene) => ({
      id: scene.id,
      name: `${scene.name ?? "场景"}环境`,
      desc: scene.environmentDesc ?? scene.desc,
      referenceImages: [],
      selectedReferenceImageId: undefined,
    })),
    scenes: scenes.map((scene) => ({
      id: scene.id,
      name: scene.name,
      desc: scene.desc,
      environmentId: scene.id,
      img: scene.img,
      characterIds: scene.characterIds ?? [],
      propIds: scene.propIds ?? [],
    })),
    shots: [],
  });
}

export async function startScriptAnalysisTask(projectId: string, script: string) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "script", input: { script } });

  void (async () => {
    try {
      markTaskRunning(projectId, taskId, 0.05);
      markTaskProgress(projectId, taskId, 0.1, "正在粗拆解剧本");
      const rough = await scriptProvider.analyzeScriptRough(script);

      markTaskProgress(projectId, taskId, 0.25, "正在细化道具设定");
      const props = await scriptProvider.analyzePropsDetailed(script, rough.props, rough.characters, rough.scenes);

      markTaskProgress(projectId, taskId, 0.4, "正在入库道具");
      setProjectProps(projectId, script, props);

      markTaskProgress(projectId, taskId, 0.55, "正在分析人物与道具关系");
      const characters = await scriptProvider.analyzeCharacters(script, rough.characters, props);

      markTaskProgress(projectId, taskId, 0.7, "正在入库人物");
      setProjectCharacters(projectId, script, characters);

      markTaskProgress(projectId, taskId, 0.85, "正在分析场景与实体关系");
      const scenes = await scriptProvider.analyzeScenes(script, rough.scenes, characters, props);

      markTaskProgress(projectId, taskId, 0.95, "正在入库场景");
      setProjectScenes(projectId, script, scenes);

      markTaskDone(projectId, taskId, { projectReady: true });
    } catch (error) {
      markTaskFailed(projectId, taskId, error instanceof Error ? error.message : "剧本解析失败");
    }
  })();

  return taskId;
}

export async function startSceneShotsTask(projectId: string, sceneId: number) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "scene_shots", input: { sceneId } });

  void (async () => {
    try {
      markTaskRunning(projectId, taskId, 0.05);
      const project = getProjectState(projectId);
      const scene = project.scenes.find((item) => item.id === sceneId);
      const environment = project.environments.find((item) => item.id === scene?.environmentId);
      if (!scene) {
        throw new Error("Scene not found");
      }

      markTaskProgress(projectId, taskId, 0.2, "正在分析当前场景分镜");
      const characters = project.characters.filter((item) => (scene.characterIds ?? []).includes(item.id));
      const props = project.props.filter((item) => (scene.propIds ?? []).includes(item.id));
      const shots = await scriptProvider.analyzeSceneShots(project.scriptText, scene, characters, props, environment?.desc ?? scene.desc);

      markTaskProgress(projectId, taskId, 0.85, "正在写入分镜");
      replaceSceneShots(projectId, sceneId, shots);

      markTaskDone(projectId, taskId, { sceneId, shotCount: shots.length });
    } catch (error) {
      markTaskFailed(projectId, taskId, error instanceof Error ? error.message : "生成分镜失败");
    }
  })();

  return taskId;
}

export async function generateSceneShots(projectId: string, sceneId: number) {
  const project = getProjectState(projectId);
  const scene = project.scenes.find((item) => item.id === sceneId);
  const environment = project.environments.find((item) => item.id === scene?.environmentId);
  if (!scene) {
    throw new Error("Scene not found");
  }

  const characters = project.characters.filter((item) => (scene.characterIds ?? []).includes(item.id));
  const props = project.props.filter((item) => (scene.propIds ?? []).includes(item.id));
  const shots = await scriptProvider.analyzeSceneShots(project.scriptText, scene, characters, props, environment?.desc ?? scene.desc);
  replaceSceneShots(projectId, sceneId, shots);
  return shots;
}
