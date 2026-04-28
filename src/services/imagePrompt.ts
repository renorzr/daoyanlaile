import type { ImageJobInput } from "../types.js";

export function buildImagePrompt(input: ImageJobInput) {
  return [
    input.styleGuide ? `整体风格：${input.styleGuide}` : "",
    input.scene ? `场景环境：${input.scene}` : "",
    input.shotText,
    ...input.characters.map((value) => `人物：${value}`),
    ...input.props.map((value) => `道具：${value}`),
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildImagePromptPreview(input: ImageJobInput) {
  const referenceLines = (input.referenceImages ?? []).map((image, index) => {
    const roleLabel = image.role === "environment" ? "环境" : image.role === "character" ? "人物" : image.role === "prop" ? "道具" : "分镜图";
    const name = image.name ?? `未命名${roleLabel}`;
    return `图片${index + 1}: ${name}（${roleLabel}）`;
  });

  return [
    referenceLines.length > 0 ? "参考图顺序：" : "",
    ...referenceLines,
    referenceLines.length > 0 ? "" : "",
    buildImagePrompt(input),
  ]
    .filter(Boolean)
    .join("\n");
}
