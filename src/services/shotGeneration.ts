import { getProjectState } from "../store/projectStore.js";
import type { Asset, ImageJobInput, ProjectShot, VideoJobInput } from "../types.js";
import { signAssetUrl } from "../utils/objectStorage.js";

type VideoPreviewImage = {
  imageUrl: string;
  storageKey?: string;
  role: "reference" | "first_frame" | "end_frame";
  name?: string;
};

function getProjectEntities(projectId: string, shotId: number) {
  const project = getProjectState(projectId);
  const shot = project.shots.find((item) => item.id === shotId);

  if (!shot) {
    throw new Error("Shot not found");
  }

  const scene = project.scenes.find((item) => item.id === shot.sceneId);
  if (!scene) {
    throw new Error("Scene not found");
  }

  const environment = project.environments.find((item) => item.id === scene.environmentId);
  const characters = project.characters.filter((item) => shot.characterIds.includes(item.id));
  const props = project.props.filter((item) => shot.propIds.includes(item.id));

  return {
    project,
    shot,
    scene,
    environment,
    characters,
    props,
  };
}

async function toSignedImageUrl(asset: Asset) {
  if (asset.storageKey) {
    return signAssetUrl(asset.storageKey);
  }

  if (asset.url) {
    return asset.url;
  }

  throw new Error("Asset URL not found");
}

function getSelectedDoneAsset(assets: Asset[] = [], assetId?: string) {
  if (!assetId) {
    return undefined;
  }

  return assets.find((asset) => asset.id === assetId && asset.status === "done" && (asset.storageKey || asset.url));
}

async function buildSignedReferenceImage(asset: Asset, role: "environment" | "character" | "prop" | "shot", name?: string, desc?: string) {
  return {
    imageUrl: await toSignedImageUrl(asset),
    storageKey: asset.storageKey,
    role,
    name,
    desc,
  };
}

async function buildSignedVideoImage(asset: Asset, role: "reference" | "first_frame" | "end_frame", name?: string): Promise<VideoPreviewImage> {
  return {
    imageUrl: await toSignedImageUrl(asset),
    storageKey: asset.storageKey,
    role,
    name,
  };
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}

function getAnyShotImageAsset(shots: ProjectShot[], assetId?: string) {
  if (!assetId) {
    return undefined;
  }

  for (const shot of shots) {
    const asset = getSelectedDoneAsset(shot.images, assetId);
    if (asset) {
      return { shot, asset };
    }
  }

  return undefined;
}

async function resolveImageReference(projectId: string, shotId: number, assetId: string) {
  const { project, scene } = getProjectEntities(projectId, shotId);
  const shotMatch = getAnyShotImageAsset(project.shots, assetId);
  if (shotMatch) {
    const shotScene = project.scenes.find((item) => item.id === shotMatch.shot.sceneId);
    return buildSignedReferenceImage(
      shotMatch.asset,
      "shot",
      `${shotScene?.name ?? scene.name ?? "场景"} / 分镜${shotMatch.shot.order}`,
      undefined,
    );
  }

  for (const environment of project.environments ?? []) {
    const asset = getSelectedDoneAsset(environment.referenceImages, assetId);
    if (asset) {
      return buildSignedReferenceImage(asset, "environment", environment.name, environment.desc);
    }
  }

  for (const character of project.characters) {
    const asset = getSelectedDoneAsset(character.referenceImages, assetId);
    if (asset) {
      return buildSignedReferenceImage(asset, "character", character.name, character.desc);
    }
  }

  for (const prop of project.props) {
    const asset = getSelectedDoneAsset(prop.referenceImages, assetId);
    if (asset) {
      return buildSignedReferenceImage(asset, "prop", prop.name, prop.desc);
    }
  }

  throw new Error("Reference asset not found");
}

export async function buildShotImageJobInput(
  projectId: string,
  shotId: number,
  description: string,
  referenceAssetIds: string[] = [],
): Promise<ImageJobInput> {
  const { project } = getProjectEntities(projectId, shotId);
  if (!description.trim()) {
    throw new Error("请先填写画面描述后再生成图片。");
  }

  const referenceImages = await Promise.all(referenceAssetIds.map((assetId) => resolveImageReference(projectId, shotId, assetId)));

  return {
    styleGuide: project.styleGuide,
    shotText: [
      `画面描述：${description.trim()}`,
      "画面中不要出现任何文字、字幕、对白气泡、标题、标注、旁白、水印或 logo，只生成纯视觉画面。",
    ]
      .filter(Boolean)
      .join("\n"),
    scene: "",
    characters: [],
    props: [],
    referenceImages,
  };
}

export async function buildShotVideoJobInput(
  projectId: string,
  shotId: number,
  overrides?: {
    videoPrompt?: string;
    firstFrameAssetId?: string;
    lastFrameAssetId?: string;
    videoMode?: VideoJobInput["mode"];
    videoDuration?: string;
    videoAspectRatio?: VideoJobInput["aspectRatio"];
    videoSound?: VideoJobInput["sound"];
  },
): Promise<VideoJobInput> {
  const { project, shot, scene } = getProjectEntities(projectId, shotId);
  const videoPrompt = overrides?.videoPrompt?.trim() || shot.videoPrompt?.trim();

  if (!videoPrompt) {
    throw new Error("请先填写视频提示词");
  }

  const selectedFirstFrame = getAnyShotImageAsset(project.shots, overrides?.firstFrameAssetId ?? shot.selectedFirstFrameImageId);
  const selectedLastFrame = getAnyShotImageAsset(project.shots, overrides?.lastFrameAssetId ?? shot.selectedLastFrameImageId);

  if (!selectedFirstFrame || !selectedLastFrame) {
    throw new Error("生成视频前必须先同时指定首帧和尾帧。");
  }

  return {
    prompt: videoPrompt,
    styleGuide: project.styleGuide,
    mode: overrides?.videoMode ?? shot.videoMode,
    duration: overrides?.videoDuration ?? shot.videoDuration,
    aspectRatio: overrides?.videoAspectRatio ?? shot.videoAspectRatio,
    sound: overrides?.videoSound ?? shot.videoSound,
    imageList: [
      await buildSignedVideoImage(selectedFirstFrame.asset, "first_frame", `${scene.name ?? "场景"} / 首帧`),
      await buildSignedVideoImage(selectedLastFrame.asset, "end_frame", `${scene.name ?? "场景"} / 尾帧`),
    ],
  };
}
