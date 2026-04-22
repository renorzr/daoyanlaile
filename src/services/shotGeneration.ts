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

  const characters = project.characters.filter((item) => shot.characterIds.includes(item.id));
  const props = project.props.filter((item) => shot.propIds.includes(item.id));

  return {
    project,
    shot,
    scene,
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

async function buildSignedReferenceImage(asset: Asset, role: "scene" | "character" | "prop", name?: string, desc?: string) {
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
    ? shot.referenceFrameDescription ?? shot.description ?? ""
    : shotImageType === "first_frame"
      ? shot.firstFrameDescription ?? ""
      : shot.lastFrameDescription ?? "";
}

export async function buildShotImageJobInput(projectId: string, shotId: number, shotImageType: ShotImageType): Promise<ImageJobInput> {
  const { project, shot, scene, characters, props } = getProjectEntities(projectId, shotId);
  const sceneReference = getSelectedDoneAsset(scene.referenceImages, scene.selectedReferenceImageId);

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

  return {
    styleGuide: project.styleGuide,
    shotText: [
      `画面目标：${shotImageType === "reference" ? "该分镜最有代表性的一帧" : shotImageType === "first_frame" ? "该分镜动作开始时的画面" : "该分镜动作结束时的画面"}`,
      `画面描述：${frameDescription}`,
      `分镜描述：${shot.description ?? ""}`,
      shot.camera ? `运镜：${shot.camera}` : "",
      "画面中不要出现任何文字、字幕、对白气泡、标题、标注、旁白、水印或 logo，只生成纯视觉画面。",
    ]
      .filter(Boolean)
      .join("\n"),
    scene: scene.environmentDesc ?? scene.desc ?? "",
    characters: characters.map((item) => item.desc),
    props: props.map((item) => item.desc),
    referenceImages: [
      ...(sceneReference ? [await buildSignedReferenceImage(sceneReference, "scene", scene.name, scene.environmentDesc ?? scene.desc)] : []),
      ...characterReferenceImages,
      ...propReferenceImages,
    ],
  };
}

export async function buildShotVideoJobInput(projectId: string, shotId: number): Promise<VideoJobInput> {
  const { project, shot, scene, characters, props } = getProjectEntities(projectId, shotId);

  if (!(shot.videoPrompt ?? "").trim()) {
    throw new Error("请先填写视频提示词");
  }

  const selectedReferenceImage = getSelectedDoneAsset(shot.images, shot.selectedReferenceImageId);
  if (!selectedReferenceImage) {
    throw new Error("生成视频前，必须先应用该分镜的参考图。");
  }

  const selectedFirstFrameImage = getSelectedDoneAsset(shot.images, shot.selectedFirstFrameImageId);
  const selectedLastFrameImage = getSelectedDoneAsset(shot.images, shot.selectedLastFrameImageId);
  const includeLastFrame = Boolean(selectedFirstFrameImage && selectedLastFrameImage);
  const sceneReference = getSelectedDoneAsset(scene.referenceImages, scene.selectedReferenceImageId);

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
    ...(sceneReference ? [await buildSignedVideoImage(sceneReference, "reference", scene.name ?? scene.desc ?? "场景参考图")] : []),
    ...characterReferenceImages,
    ...propReferenceImages,
    await buildSignedVideoImage(selectedReferenceImage, "reference", "分镜参考图"),
    ...(selectedFirstFrameImage ? [await buildSignedVideoImage(selectedFirstFrameImage, "first_frame", "首帧")] : []),
    ...(includeLastFrame && selectedLastFrameImage
      ? [await buildSignedVideoImage(selectedLastFrameImage, "end_frame", "尾帧")]
      : []),
  ];

  return {
    prompt: shot.videoPrompt,
    styleGuide: project.styleGuide,
    mode: shot.videoMode,
    duration: shot.videoDuration,
    aspectRatio: shot.videoAspectRatio,
    sound: shot.videoSound,
    imageList,
  };
}
