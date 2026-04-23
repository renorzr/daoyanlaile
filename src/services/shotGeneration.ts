import { getProjectState } from "../store/projectStore.js";
import type { Asset, ImageJobInput, ProjectShot, VideoJobInput } from "../types.js";
import { signAssetUrl } from "../utils/objectStorage.js";

type ShotImageType = "reference" | "first_frame" | "last_frame";

type VideoPreviewImage = {
  imageUrl: string;
  storageKey?: string;
  role: "reference" | "first_frame" | "end_frame";
  name?: string;
};

function buildShotScriptFallbackText(shot: ProjectShot) {
  return [shot.description ?? "", shot.camera ? `运镜：${shot.camera}` : ""].filter(Boolean).join("\n");
}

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

function getSelectedDoneShotAsset(assets: Asset[] = [], assetId: string | undefined, shotImageType: ShotImageType) {
  const asset = getSelectedDoneAsset(assets, assetId);
  if (!asset || asset.shotImageType !== shotImageType) {
    return undefined;
  }
  return asset;
}

async function buildSignedReferenceImage(asset: Asset, role: "environment" | "character" | "prop", name?: string, desc?: string) {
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

function getShotFrameDescription(shot: ProjectShot, shotImageType: ShotImageType) {
  return shotImageType === "reference"
    ? shot.referenceFrameDescription?.trim() || buildShotScriptFallbackText(shot)
    : shotImageType === "first_frame"
      ? shot.firstFrameDescription ?? ""
      : shot.lastFrameDescription ?? "";
}

export async function buildShotImageJobInput(projectId: string, shotId: number, shotImageType: ShotImageType): Promise<ImageJobInput> {
  const { project, shot, scene, environment, characters, props } = getProjectEntities(projectId, shotId);
  const selectedEnvironmentReferenceImages = (shot.environmentImageIds ?? [])
    .map((assetId) => getSelectedDoneAsset(environment?.referenceImages, assetId))
    .filter(isDefined);
  const fallbackEnvironmentReference = selectedEnvironmentReferenceImages.length === 0
    ? getSelectedDoneAsset(environment?.referenceImages, environment?.selectedReferenceImageId)
    : undefined;

  const characterReferenceImages = await Promise.all(
    characters
      .map((character) => {
        const asset = getSelectedDoneAsset(character.referenceImages, character.selectedReferenceImageId);
        return asset ? buildSignedReferenceImage(asset, "character", character.name, character.desc) : undefined;
      })
      .filter(isDefined),
  );

  const propReferenceImages = await Promise.all(
    props
      .map((prop) => {
        const asset = getSelectedDoneAsset(prop.referenceImages, prop.selectedReferenceImageId);
        return asset ? buildSignedReferenceImage(asset, "prop", prop.name, prop.desc) : undefined;
      })
      .filter(isDefined),
  );

  const frameDescription = getShotFrameDescription(shot, shotImageType);
  if (!frameDescription.trim()) {
    throw new Error("请先补充分镜对应的画面描述后再生成图片。");
  }

  const selectedFirstFrameImage = getSelectedDoneShotAsset(shot.images, shot.selectedFirstFrameImageId, "first_frame");
  const selectedLastFrameImage = getSelectedDoneShotAsset(shot.images, shot.selectedLastFrameImageId, "last_frame");

  if (shotImageType === "first_frame" && shot.useLastFrameAsFirstFrameReference && !selectedLastFrameImage) {
    throw new Error("已勾选参考尾帧，请先应用尾帧图片。");
  }

  if (shotImageType === "last_frame" && shot.useFirstFrameAsLastFrameReference && !selectedFirstFrameImage) {
    throw new Error("已勾选参考首帧，请先应用首帧图片。");
  }

  const oppositeFrameReferences = await Promise.all(
    [
      ...(shotImageType === "first_frame" && shot.useLastFrameAsFirstFrameReference && selectedLastFrameImage
        ? [buildSignedReferenceImage(selectedLastFrameImage, "environment", "尾帧参考图")]
        : []),
      ...(shotImageType === "last_frame" && shot.useFirstFrameAsLastFrameReference && selectedFirstFrameImage
        ? [buildSignedReferenceImage(selectedFirstFrameImage, "environment", "首帧参考图")]
        : []),
    ],
  );

  return {
    styleGuide: project.styleGuide,
    shotText: [
      `画面描述：${frameDescription}`,
      "画面中不要出现任何文字、字幕、对白气泡、标题、标注、旁白、水印或 logo，只生成纯视觉画面。",
    ]
      .filter(Boolean)
      .join("\n"),
    scene: environment?.desc ?? scene.desc ?? "",
    characters: [],
    props: [],
    referenceImages: [
      ...(await Promise.all(
        [...selectedEnvironmentReferenceImages, ...(fallbackEnvironmentReference ? [fallbackEnvironmentReference] : [])].map((asset) =>
          buildSignedReferenceImage(asset, "environment", environment?.name ?? scene.name, environment?.desc ?? scene.desc),
        ),
      )),
      ...characterReferenceImages,
      ...propReferenceImages,
      ...oppositeFrameReferences,
    ],
  };
}

export async function buildShotVideoJobInput(projectId: string, shotId: number): Promise<VideoJobInput> {
  const { project, shot, scene, environment, characters, props } = getProjectEntities(projectId, shotId);
  const videoPrompt = shot.videoPrompt?.trim() || buildShotScriptFallbackText(shot);
  const videoImageMode = shot.videoImageMode ?? "reference";

  if (!videoPrompt) {
    throw new Error("请先填写分镜描述或运镜，或单独填写视频提示词");
  }

  const selectedReferenceImage = getSelectedDoneShotAsset(shot.images, shot.selectedReferenceImageId, "reference");
  const selectedFirstFrameImage = getSelectedDoneShotAsset(shot.images, shot.selectedFirstFrameImageId, "first_frame");
  const selectedLastFrameImage = getSelectedDoneShotAsset(shot.images, shot.selectedLastFrameImageId, "last_frame");

  if (videoImageMode === "reference" && !selectedReferenceImage) {
    throw new Error("参考图模式下，生成视频前必须先应用该分镜的参考图。");
  }

  if (videoImageMode === "frame_pair" && (!selectedFirstFrameImage || !selectedLastFrameImage)) {
    throw new Error("首尾帧模式下，生成视频前必须先同时应用首帧和尾帧。");
  }

  if (videoImageMode === "frame_pair") {
    return {
      prompt: videoPrompt,
      styleGuide: project.styleGuide,
      mode: shot.videoMode,
      duration: shot.videoDuration,
      aspectRatio: shot.videoAspectRatio,
      sound: shot.videoSound,
      imageList: [
        await buildSignedVideoImage(selectedFirstFrameImage!, "first_frame", "首帧"),
        await buildSignedVideoImage(selectedLastFrameImage!, "end_frame", "尾帧"),
      ],
    };
  }

  const selectedEnvironmentReferenceImages = (shot.environmentImageIds ?? [])
    .map((assetId) => getSelectedDoneAsset(environment?.referenceImages, assetId))
    .filter(isDefined);
  const fallbackEnvironmentReference = selectedEnvironmentReferenceImages.length === 0
    ? getSelectedDoneAsset(environment?.referenceImages, environment?.selectedReferenceImageId)
    : undefined;

  const characterReferenceImages = await Promise.all(
    characters
      .map((character) => {
        const asset = getSelectedDoneAsset(character.referenceImages, character.selectedReferenceImageId);
        return asset ? buildSignedVideoImage(asset, "reference", character.name ?? `人物${character.id}`) : undefined;
      })
      .filter(isDefined),
  );

  const propReferenceImages = await Promise.all(
    props
      .map((prop) => {
        const asset = getSelectedDoneAsset(prop.referenceImages, prop.selectedReferenceImageId);
        return asset ? buildSignedVideoImage(asset, "reference", prop.name ?? `道具${prop.id}`) : undefined;
      })
      .filter(isDefined),
  );

  const imageList: VideoJobInput["imageList"] = [
    ...(await Promise.all(
      [...selectedEnvironmentReferenceImages, ...(fallbackEnvironmentReference ? [fallbackEnvironmentReference] : [])].map((asset) =>
        buildSignedVideoImage(asset, "reference", environment?.name ?? scene.name ?? scene.desc ?? "环境参考图"),
      ),
    )),
    ...characterReferenceImages,
    ...propReferenceImages,
    await buildSignedVideoImage(selectedReferenceImage!, "reference", "分镜参考图"),
  ];

  return {
    prompt: videoPrompt,
    styleGuide: project.styleGuide,
    mode: shot.videoMode,
    duration: shot.videoDuration,
    aspectRatio: shot.videoAspectRatio,
    sound: shot.videoSound,
    imageList,
  };
}
