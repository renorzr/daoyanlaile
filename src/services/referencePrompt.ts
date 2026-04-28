import type { ImageJobInput } from "../types.js";

export type ReferenceEntityPayload = {
  id?: number;
  name?: string;
  desc?: string;
  imageUrl?: string;
};

export type ReferencePromptBody = {
  entityType?: "character" | "prop" | "environment";
  name?: string;
  desc?: string;
  styleGuide?: string;
  characters?: ReferenceEntityPayload[];
  props?: ReferenceEntityPayload[];
  environmentReferences?: ReferenceEntityPayload[];
};

const SCENE_ENTITY_MARKER = /\[@(char|prop):(\d+)\]/g;

function normalizeSceneEntities(items: ReferenceEntityPayload[] = []) {
  return items.filter((item) => item?.id || item?.name || item?.desc);
}

function formatEntityLabel(item: ReferenceEntityPayload, fallback: string) {
  return item.name ?? fallback;
}

function buildSceneReferenceOrder(
  desc: string,
  characters: ReferenceEntityPayload[],
  props: ReferenceEntityPayload[],
) {
  const orderedKeys: string[] = [];
  const keyToEntity = new Map<string, { role: "character" | "prop"; entity: ReferenceEntityPayload }>();

  for (const item of characters) {
    if (typeof item.id === "number") {
      keyToEntity.set(`char:${item.id}`, { role: "character", entity: item });
    }
  }

  for (const item of props) {
    if (typeof item.id === "number") {
      keyToEntity.set(`prop:${item.id}`, { role: "prop", entity: item });
    }
  }

  for (const match of desc.matchAll(SCENE_ENTITY_MARKER)) {
    const key = `${match[1]}:${match[2]}`;
    if (!orderedKeys.includes(key) && keyToEntity.has(key)) {
      orderedKeys.push(key);
    }
  }

  for (const item of characters) {
    if (typeof item.id === "number") {
      const key = `char:${item.id}`;
      if (!orderedKeys.includes(key)) {
        orderedKeys.push(key);
      }
    }
  }

  for (const item of props) {
    if (typeof item.id === "number") {
      const key = `prop:${item.id}`;
      if (!orderedKeys.includes(key)) {
        orderedKeys.push(key);
      }
    }
  }

  return orderedKeys.map((key) => keyToEntity.get(key)).filter(Boolean) as Array<{
    role: "character" | "prop";
    entity: ReferenceEntityPayload;
  }>;
}

function renderSceneDescription(desc: string, characters: ReferenceEntityPayload[], props: ReferenceEntityPayload[]) {
  return desc.replaceAll(SCENE_ENTITY_MARKER, (_match, kind, rawId) => {
    const id = Number(rawId);
    const entity = (kind === "char" ? characters : props).find((item) => item.id === id);
    return entity?.name ?? (kind === "char" ? `人物${id}` : `道具${id}`);
  });
}

export function buildReferencePrompt(body: ReferencePromptBody): ImageJobInput {
  const { entityType, name = "", desc = "", styleGuide } = body;
  const styleLine = styleGuide?.trim() ? `整体美术风格：${styleGuide.trim()}` : "";
  const linkedProps = normalizeSceneEntities(body.props);
  const environmentReferences = normalizeSceneEntities(body.environmentReferences);

  if (entityType === "character") {
    const propReferenceLabels = linkedProps.map((item, index) => `图片${index + 1}:${formatEntityLabel(item, "未命名道具")}`);
    const propReferenceRules = linkedProps.map(
      (item, index) => `图片${index + 1}对应道具${formatEntityLabel(item, "未命名道具")}`,
    );

    return {
      styleGuide,
      shotText: [
        styleLine,
        ...propReferenceLabels,
        propReferenceRules.length > 0 ? `请严格使用这些图片关联：${propReferenceRules.join("；")}` : "",
        "人物设定三视图，同一张图内展示正面、侧面、背面。",
        "白色纯背景，无场景元素，无文字标注，无水印。",
        "角色造型、服装、比例在三个视角中保持一致。",
        `角色名称：${name}。`,
        `角色描述：${desc}`,
        linkedProps.length > 0
          ? `该人物固定关联并携带这些道具，请一并表现且外观优先遵循参考图：${linkedProps
              .map((item) => `${formatEntityLabel(item, "未命名道具")}（${item?.desc ?? ""}）`)
              .join("；")}`
          : "",
      ].join("\n"),
      scene: "character turnaround sheet, white background",
      characters: [desc],
      props: linkedProps.map((item) => `${item?.name ?? ""} ${item?.desc ?? ""}`.trim()).filter(Boolean),
      referenceImages: linkedProps
        .filter((item) => item.imageUrl)
        .map((item) => ({ imageUrl: String(item.imageUrl), role: "prop" as const, name: item.name, desc: item.desc })),
    };
  }

  if (entityType === "prop") {
    return {
      styleGuide,
      shotText: [
        styleLine,
        "道具设定三视图，同一张图内展示正面、侧面、俯视。",
        "白色纯背景，无场景元素，无文字标注，无水印。",
        "道具结构、材质、比例在三个视角中保持一致。",
        `道具名称：${name}。`,
        `道具描述：${desc}`,
      ].join("\n"),
      scene: "prop turnaround sheet, white background",
      characters: [],
      props: [desc],
    };
  }

  if (entityType === "environment") {
    const environmentReferenceLabels = environmentReferences.map((item, index) => `图片${index + 1}:${formatEntityLabel(item, "未命名环境背景")}`);
    const environmentReferenceRules = environmentReferences.map(
      (item, index) => `图片${index + 1}对应环境背景${formatEntityLabel(item, "未命名环境背景")}`,
    );

    return {
      styleGuide,
      shotText: [
        styleLine,
        ...environmentReferenceLabels,
        environmentReferenceRules.length > 0 ? `请参考这些环境背景图：${environmentReferenceRules.join("；")}` : "",
        `环境描述：${desc}`,
        "生成单张 equirectangular 360 panorama，全景无缝衔接，覆盖完整水平视角。",
        environmentReferences.length > 0 ? "参考图仅用于空间结构、材质、光线和氛围参考，最终画面仍必须输出完整的360度全景环境。" : "",
        "只表现环境本身，重点描述空间结构、地形、建筑、材质、光线、天气和氛围。",
        "不要出现人物，不要出现道具主体，不要出现文字、标识、边框、分屏或水印。",
      ]
        .filter(Boolean)
        .join("\n"),
      scene: `360 panorama environment: ${desc}`,
      characters: [],
      props: [],
      referenceImages: environmentReferences
        .filter((item) => item.imageUrl)
        .map((item) => ({ imageUrl: String(item.imageUrl), role: "environment" as const, name: item.name, desc: item.desc })),
    };
  }

  throw new Error("Unsupported reference entity type");
}
