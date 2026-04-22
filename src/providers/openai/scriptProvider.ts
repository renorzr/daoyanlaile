import { assertProviderEnv, env } from "../../config/env.js";
import type { ScriptProvider } from "../types.js";
import type { Character, Prop, RoughScriptAnalysisResult, Scene, ScriptAnalysisResult, ShotDraft } from "../../types.js";
import { openaiClient } from "./client.js";
import { logModelResponse } from "../../utils/modelLog.js";

function extractJsonText(content: unknown) {
  const normalize = (value: string) => {
    const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
    return fenced?.[1]?.trim() || value.trim();
  };

  if (typeof content === "string") {
    return normalize(content);
  }

  if (Array.isArray(content)) {
    const text = content
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }

        if (item && typeof item === "object" && "text" in item && typeof item.text === "string") {
          return item.text;
        }

        return "";
      })
      .join("");

    if (text) {
      return normalize(text);
    }
  }

  throw new Error("OpenAI-compatible provider returned unsupported content format");
}

const EXTRA_DESC_FALLBACKS = [
  "二十多岁，身形清瘦，衣着普通，神情拘谨，习惯低头观察周围。",
  "三十岁上下，个子中等，穿深色便装，说话谨慎，动作利落。",
  "中年模样，稍微发福，衣服整洁，表情木讷，站着时总把手拢在身前。",
  "年轻人，短发，穿旧外套，眼神机敏，遇事会下意识后退半步。",
  "中年妇人，发髻利落，穿素色衣裙，神情紧张，习惯把东西抱在怀里。",
  "壮实汉子，肩背微驼，穿粗布衣，脸上带倦意，动作慢半拍。",
];

const GENERIC_PROP_NAMES = [
  "剑",
  "刀",
  "书",
  "本子",
  "笔记本",
  "包袱",
  "包",
  "衣服",
  "工具",
  "信",
  "令牌",
  "药",
  "箱子",
  "灯",
  "伞",
];

const PROP_DESC_FALLBACKS = [
  "符合剧中时代背景的随身道具，材质朴素但结实，边角有长期使用留下的磨损痕迹，便于人物贴身携带。",
  "符合剧中身份和情节需求的实用器物，外观简洁耐用，表面有反复使用形成的旧痕，拿在手里有明确年代感。",
  "带有明确时代风格的日常物件，做工不算华贵，但形制完整、材料真实，能看出被频繁携带和使用的痕迹。",
  "适合影视美术设定的具体道具，外观有材质层次和边缘磨损，既符合时代气质，也能直接用于人物动作和场面调度。",
];

function looksLikeCollectiveExtra(name: string) {
  return /(甲|乙|丙|丁|戊|己|庚|辛|壬|癸|[0-9]+)$/.test(name) || /乘客|路人|士兵|侍从|仆从|百姓|伙计|差役/.test(name);
}

function isSparseDescription(desc: string) {
  const normalized = desc.replace(/\s+/g, "").trim();
  return !normalized || normalized.length < 10 || /^(普通|一般|若干|众人|路人|乘客|士兵)/.test(normalized);
}

function normalizeCharacterDesc(name: string, desc: unknown, index: number) {
  const resolved = String(desc ?? "").trim();

  if (!looksLikeCollectiveExtra(name) || !isSparseDescription(resolved)) {
    return resolved;
  }

  return EXTRA_DESC_FALLBACKS[index % EXTRA_DESC_FALLBACKS.length];
}

function isSparsePropDescription(name: string, desc: string) {
  const normalizedName = name.replace(/\s+/g, "").trim();
  const normalizedDesc = desc.replace(/\s+/g, "").trim();

  if (!normalizedDesc || normalizedDesc.length < 12) {
    return true;
  }

  if (normalizedDesc === normalizedName) {
    return true;
  }

  return GENERIC_PROP_NAMES.some((item) => normalizedName === item || normalizedDesc === item);
}

function normalizePropDesc(name: string, desc: unknown, index: number) {
  const resolved = String(desc ?? "").trim();

  if (!isSparsePropDescription(name, resolved)) {
    return resolved;
  }

  return `${name}。${PROP_DESC_FALLBACKS[index % PROP_DESC_FALLBACKS.length]}`;
}

function normalizeCharacters(data: unknown): Character[] {
  if (!Array.isArray(data)) {
    throw new Error("Character analysis result is not an array");
  }

  return data.map((item, index) => {
    const record = item as Record<string, unknown>;
    const name = String(record.name ?? `角色${index + 1}`);
    return {
      id: Number(record.id ?? index + 1),
      name,
      desc: normalizeCharacterDesc(name, record.desc ?? record.description ?? "", index),
      img: typeof record.img === "string" ? record.img : undefined,
      propIds: Array.isArray(record.propIds) ? record.propIds.map((value) => Number(value)) : [],
    };
  });
}

function normalizeScenes(data: unknown): Scene[] {
  if (!Array.isArray(data)) {
    throw new Error("Scene analysis result is not an array");
  }

  return data.map((item, index) => {
    const record = item as Record<string, unknown>;
    return {
      id: Number(record.id ?? index + 1),
      name: typeof record.name === "string" ? record.name : undefined,
      desc: String(record.desc ?? record.description ?? `场景${index + 1}`),
      environmentDesc: String(record.environmentDesc ?? record.environmentDescription ?? record.desc ?? record.description ?? `场景${index + 1}`),
      img: typeof record.img === "string" ? record.img : undefined,
      characterIds: Array.isArray(record.characterIds) ? record.characterIds.map((value) => Number(value)) : [],
      propIds: Array.isArray(record.propIds) ? record.propIds.map((value) => Number(value)) : [],
    };
  });
}

function normalizeProps(data: unknown): Prop[] {
  if (!Array.isArray(data)) {
    throw new Error("Prop analysis result is not an array");
  }

  return data.map((item, index) => {
    const record = item as Record<string, unknown>;
    const name = String(record.name ?? `道具${index + 1}`);
    return {
      id: Number(record.id ?? index + 1),
      name,
      desc: normalizePropDesc(name, record.desc ?? record.description ?? "", index),
      img: typeof record.img === "string" ? record.img : undefined,
    };
  });
}

function normalizeShots(data: unknown): ShotDraft[] {
  if (!Array.isArray(data)) {
    throw new Error("Shot analysis result is not an array");
  }

  return data.map((item, index) => {
    const record = item as Record<string, unknown>;
    const normalizedId = Number(record.id ?? index + 1);
    return {
      id: Number.isFinite(normalizedId) && normalizedId > 0 ? normalizedId : index + 1,
      order: Number(record.order ?? index + 1),
      description: String(record.description ?? record.text ?? ""),
      dialogue: String(record.dialogue ?? ""),
      camera: String(record.camera ?? ""),
      referenceFrameDescription: String(record.referenceFrameDescription ?? record.referenceDescription ?? record.description ?? record.text ?? ""),
      firstFrameDescription: String(record.firstFrameDescription ?? record.startFrameDescription ?? ""),
      lastFrameDescription: String(record.lastFrameDescription ?? record.endFrameDescription ?? ""),
      sceneId: Number(record.sceneId ?? 1),
      characterIds: Array.isArray(record.characterIds) ? record.characterIds.map((value) => Number(value)) : [],
      propIds: Array.isArray(record.propIds) ? record.propIds.map((value) => Number(value)) : [],
    };
  });
}

function normalizeAnalysis(data: unknown): ScriptAnalysisResult {
  if (!data || typeof data !== "object") {
    throw new Error("Script analysis result is not an object");
  }

  const result = data as Record<string, unknown>;
  const characters = Array.isArray(result.characters) ? result.characters : [];
  const scenes = Array.isArray(result.scenes) ? result.scenes : [];
  const props = Array.isArray(result.props) ? result.props : [];
  const shots = Array.isArray(result.shots) ? result.shots : [];

  if (characters.length === 0 || scenes.length === 0) {
    throw new Error("Script analysis result is missing characters or scenes");
  }

  return {
    characters: normalizeCharacters(characters),
    scenes: normalizeScenes(scenes),
    props: normalizeProps(props),
    shots: normalizeShots(shots),
  };
}

function normalizeRoughAnalysis(data: unknown): RoughScriptAnalysisResult {
  if (!data || typeof data !== "object") {
    throw new Error("Rough script analysis result is not an object");
  }

  const result = data as Record<string, unknown>;
  const characters = normalizeCharacters(Array.isArray(result.characters) ? result.characters : []);
  const scenes = normalizeScenes(Array.isArray(result.scenes) ? result.scenes : []);
  const props = normalizeProps(Array.isArray(result.props) ? result.props : []);

  if (characters.length === 0 || scenes.length === 0) {
    throw new Error("Rough script analysis result is missing characters or scenes");
  }

  return { characters, scenes, props };
}

async function requestJson(systemPrompt: string, userContent: string, operation: string) {
  const response = await openaiClient.chat.completions.create({
    model: env.openaiModel,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
  });

  logModelResponse(
    {
      provider: "openai",
      operation,
      model: env.openaiModel,
    },
    response,
  );

  const content = response.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`${operation} provider returned empty content`);
  }

  return JSON.parse(extractJsonText(content));
}

export class OpenAIScriptProvider implements ScriptProvider {
  async analyzeScriptRough(script: string): Promise<RoughScriptAnalysisResult> {
    assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);
    const parsed = await requestJson(
      "你是短剧导演助理。请只做剧本粗拆解，并严格返回 JSON。返回 characters、scenes、props 三个数组。每个 character 只包含 id,name,desc；每个 scene 只包含 id,name,desc,environmentDesc；每个 prop 只包含 id,name,desc。scene.desc 表示场景整体描述，scene.environmentDesc 表示纯环境描述，用于生成场景环境图，重点描述空间、地形、建筑、材质、光线、天气和氛围，不写人物动作。一个 character 只能对应一个具体的人，绝对不能把若干人、众人、乘客们、几个士兵之类群体合并成一个角色；如果剧本里出现群体人物，必须拆成多个具体人物，例如乘客甲、乘客乙、乘客丙。拆分后的群演也必须有简短但具体且彼此不同的特征描述，至少体现年龄段/体态/衣着/神情/举止中的两项。每个 prop.desc 必须按影视美术设定写得具体、可视化，不能只写泛称。必须尽量结合剧本时代背景、人物身份和剧情用途，描述道具的时代风格、材质、外观形制、新旧状态、携带方式或使用场景，至少覆盖其中三项。例如不要只写“剑”，而要写“楚国样式的青铜长剑，剑鞘旧，适合腰间佩带”；不要只写“笔记本”，而要写“随身携带的线装抄写本，纸页发黄，边角卷起，常用于背书记录”。此阶段不要返回任何角色与道具、场景与人物/道具、分镜关系。不要输出 markdown，不要输出额外解释。",
      script,
      "script-analysis-rough",
    );

    return normalizeRoughAnalysis(parsed);
  }

  async analyzeCharacters(script: string, roughCharacters: Character[], props: Prop[]): Promise<Character[]> {
    assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);
    const parsed = await requestJson(
      "你是短剧导演助理。请基于给定剧本、人物草稿和已入库道具，补完人物分析，并严格返回 JSON，格式为 {\"characters\":[...] }。每个 character 必须包含 id,name,desc,propIds。propIds 必须从已给道具 id 中选择，用于表示该人物常带、固定佩带、反复出现或身份强关联的道具。一个人物只能对应一个具体的人，不能把群体合并。群演也必须有简短但具体且彼此不同的特征描述。不要输出 markdown，不要输出额外解释。",
      JSON.stringify({ script, roughCharacters, props }),
      "script-analysis-characters",
    );

    return normalizeCharacters((parsed as Record<string, unknown>).characters ?? []);
  }

  async analyzePropsDetailed(
    script: string,
    roughProps: Prop[],
    roughCharacters: Character[],
    roughScenes: Scene[],
  ): Promise<Prop[]> {
    assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);
    const parsed = await requestJson(
      "你是短剧导演助理。请基于给定剧本、粗拆解道具、人物草稿和场景草稿，细化道具描述，并严格返回 JSON，格式为 {\"props\":[...] }。每个 prop 必须包含 id,name,desc。desc 必须是已经完成的影视美术设定描述，不要输出元指令，不要使用‘请设计’、‘需要体现’、‘应突出’之类措辞。每个道具描述要尽量结合剧本时代背景、人物身份和剧情用途，描述其时代风格、材质、外观形制、新旧状态、携带方式或使用场景，至少覆盖其中三项。不要只写泛称，例如不要只写‘剑’、‘笔记本’、‘包袱’。不要输出 markdown，不要输出额外解释。",
      JSON.stringify({ script, roughProps, roughCharacters, roughScenes }),
      "script-analysis-props-detail",
    );

    return normalizeProps((parsed as Record<string, unknown>).props ?? []);
  }

  async analyzeScenes(script: string, roughScenes: Scene[], characters: Character[], props: Prop[]): Promise<Scene[]> {
    assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);
    const parsed = await requestJson(
      "你是短剧导演助理。请基于给定剧本、场景草稿、已入库人物和道具，补完场景分析，并严格返回 JSON，格式为 {\"scenes\":[...] }。每个 scene 必须包含 id,name,desc,environmentDesc,characterIds,propIds。desc 表示场景整体描述；environmentDesc 表示纯环境描述，用于生成场景环境图，只描述环境空间、地形、建筑、材质、光线、天气和氛围，不要把人物动作写进去。characterIds 和 propIds 必须从给定人物和道具 id 中选择，填写该场景里明确出现、需要出现或构成关键动作关系的人物与道具。不要输出 markdown，不要输出额外解释。",
      JSON.stringify({ script, roughScenes, characters, props }),
      "script-analysis-scenes",
    );

    return normalizeScenes((parsed as Record<string, unknown>).scenes ?? []);
  }

  async analyzeSceneShots(script: string, scene: Scene, characters: Character[], props: Prop[]): Promise<ShotDraft[]> {
    assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);
    const allowedCharacterIds = new Set(characters.map((item) => item.id));
    const allowedPropIds = new Set(props.map((item) => item.id));
    const parsed = await requestJson(
      "你是短剧导演助理。请只为当前这个单独场景拆解分镜，并严格返回 JSON，格式为 {\"shots\":[...] }。每个 shot 必须包含 id,description,dialogue,camera,referenceFrameDescription,firstFrameDescription,lastFrameDescription,sceneId,characterIds,propIds。referenceFrameDescription 表示该分镜最有代表性的一帧，firstFrameDescription 表示该分镜动作开始时的画面，lastFrameDescription 表示该分镜动作结束时的画面。三种画面描述都必须可视化、适合直接用于生图，且不要把人物对白写进画面描述。sceneId 必须等于给定场景 id。characterIds 和 propIds 只能从给定场景已关联的人物和道具中选择。禁止输出属于其他场景的镜头，禁止引用当前场景之后才发生的事件，禁止补写后续剧情。只根据当前场景描述、当前场景人物、当前场景道具来拆分镜头；如果信息不足，也只能拆当前场景内部成立的镜头，不要扩写别的场景。不要输出 markdown，不要输出额外解释。",
      JSON.stringify({
        scene,
        characters,
        props,
        currentSceneContext: {
          sceneName: scene.name,
          sceneDescription: scene.desc,
          sceneEnvironment: scene.environmentDesc,
        },
      }),
      "scene-shot-analysis",
    );

    return normalizeShots((parsed as Record<string, unknown>).shots ?? [])
      .filter((shot) => shot.characterIds.every((id) => allowedCharacterIds.has(id)) && shot.propIds.every((id) => allowedPropIds.has(id)))
      .map((shot) => ({
        ...shot,
        sceneId: scene.id,
      }));
  }

  async analyzeScript(script: string): Promise<ScriptAnalysisResult> {
    assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);

    try {
      const rough = await this.analyzeScriptRough(script);
      const props = await this.analyzePropsDetailed(script, rough.props, rough.characters, rough.scenes);
      const characters = await this.analyzeCharacters(script, rough.characters, props);
      const scenes = await this.analyzeScenes(script, rough.scenes, characters, props);
      return { characters, scenes, props, shots: [] };
    } catch (error) {
      if (error instanceof Error) {
        const status = "status" in error ? String(error.status ?? "") : "";
        throw new Error(
          `Script analysis request failed${status ? ` (${status})` : ""}: ${error.message}`,
        );
      }

      throw error;
    }
  }
}
