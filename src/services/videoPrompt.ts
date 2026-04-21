import type { VideoJobInput } from "../types.js";

export function buildVideoPrompt(input: VideoJobInput) {
  const referenceItems = (input.imageList ?? []).filter((item) => item.role === "reference");
  const referenceLabelLines = referenceItems.map(
    (item, index) => `<<<image_${index + 1}>>> 对应 ${item.name ?? `参考图${index + 1}`}`,
  );

  return [
    input.styleGuide ? `整体美术风格：${input.styleGuide}` : "",
    referenceLabelLines.length > 0 ? "参考图标签说明：" : "",
    ...referenceLabelLines,
    referenceLabelLines.length > 0 ? "" : "",
    input.prompt,
  ]
    .filter(Boolean)
    .join("\n");
}
