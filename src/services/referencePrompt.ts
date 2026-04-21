import type { ImageJobInput } from "../types.js";

export type ReferenceEntityPayload = {
  id?: number;
  name?: string;
  desc?: string;
  imageUrl?: string;
};

export type ReferencePromptBody = {
  entityType?: "character" | "scene" | "prop";
  name?: string;
  desc?: string;
  styleGuide?: string;
  characters?: ReferenceEntityPayload[];
  props?: ReferenceEntityPayload[];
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

export function validateSceneReferenceBody(
  characters: ReferenceEntityPayload[] = [],
  props: ReferenceEntityPayload[] = [],
  desc = "",
) {
  const normalizedCharacters = normalizeSceneEntities(characters);
  const normalizedProps = normalizeSceneEntities(props);

  if (normalizedCharacters.length === 0 && normalizedProps.length === 0) {
    return "scene reference generation requires at least one linked character or prop";
  }

  const missing = [
    ...normalizedCharacters.filter((item) => !item?.imageUrl).map((item) => item?.name ?? "未命名人物"),
    ...normalizedProps.filter((item) => !item?.imageUrl).map((item) => item?.name ?? "未命名道具"),
  ];

  if (missing.length > 0) {
    return `all linked entities must have a selected reference image before generating scene image: ${missing.join(", ")}`;
  }

  const unresolvedMarkers = Array.from(desc.matchAll(SCENE_ENTITY_MARKER)).flatMap((match) => {
    const kind = match[1];
    const id = Number(match[2]);
    const list = kind === "char" ? normalizedCharacters : normalizedProps;
    return list.some((item) => item.id === id) ? [] : [match[0]];
  });

  if (unresolvedMarkers.length > 0) {
    return `scene description contains unresolved entity markers: ${unresolvedMarkers.join(", ")}`;
  }

  return "";
}

export function buildReferencePrompt(body: ReferencePromptBody): ImageJobInput {
  const { entityType, name = "", desc = "", styleGuide } = body;
  const styleLine = styleGuide?.trim() ? `整体美术风格：${styleGuide.trim()}` : "";
  const linkedProps = normalizeSceneEntities(body.props);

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

  const sceneCharacters = normalizeSceneEntities(body.characters);
  const sceneProps = normalizeSceneEntities(body.props);
  const orderedReferences = buildSceneReferenceOrder(desc, sceneCharacters, sceneProps);
  const orderedReferenceLabels = orderedReferences.map((item, index) => `图片${index + 1}:${formatEntityLabel(item.entity, item.role === "character" ? "未命名人物" : "未命名道具")}`);
  const orderedReferenceRules = orderedReferences.map(
    (item, index) =>
      `图片${index + 1}对应${item.role === "character" ? "人物" : "道具"}${formatEntityLabel(item.entity, item.role === "character" ? "未命名人物" : "未命名道具")}`,
  );
  const renderedDesc = renderSceneDescription(desc, sceneCharacters, sceneProps);

  return {
    styleGuide,
    shotText: [
      styleLine,
      ...orderedReferenceLabels,
      orderedReferenceRules.length > 0 ? `请严格使用这些图片关联：${orderedReferenceRules.join("；")}` : "",
      `场景设定参考图，名称：${name}。`,
      `场景描述：${renderedDesc}`,
      "场景环境和空间关系是主体，允许出现指定人物和道具来辅助体现设定。",
      sceneCharacters.length > 0
        ? `请包含这些人物，并让人物外观优先遵循对应参考图：${sceneCharacters
            .map((item) => `${formatEntityLabel(item, "未命名人物")}（${item?.desc ?? ""}）`)
            .join("；")}`
        : "",
      sceneProps.length > 0
        ? `请包含这些道具，并让道具外观优先遵循对应参考图：${sceneProps
            .map((item) => `${formatEntityLabel(item, "未命名道具")}（${item?.desc ?? ""}）`)
            .join("；")}`
        : "",
      "不要出现未指定的关键角色或关键道具，不要出现文字、标识或水印。",
    ]
      .filter(Boolean)
      .join("\n"),
    scene: renderedDesc,
    characters: sceneCharacters.map((item) => `${item?.name ?? ""} ${item?.desc ?? ""}`.trim()).filter(Boolean),
    props: sceneProps.map((item) => `${item?.name ?? ""} ${item?.desc ?? ""}`.trim()).filter(Boolean),
    referenceImages: orderedReferences
      .filter((item) => item.entity.imageUrl)
      .map((item) => ({
        imageUrl: String(item.entity.imageUrl),
        role: item.role,
        name: item.entity.name,
        desc: item.entity.desc,
      })),
  };
}
