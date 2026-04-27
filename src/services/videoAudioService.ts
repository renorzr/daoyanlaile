import { env } from "../config/env.js";
import { getProjectById } from "../db/projectsIndex.js";
import { KlingVideoToAudioProvider } from "../providers/kling/videoToAudioProvider.js";
import { setTaskProviderMeta } from "../store/taskStore.js";
import { getProjectState } from "../store/projectStore.js";
import type { VideoAudioJobInput } from "../types.js";
import { saveBufferAsset, saveRemoteAsset } from "../utils/assetStorage.js";
import { signAssetUrl } from "../utils/objectStorage.js";
import { mergeVideoWithAudio } from "../utils/videoAudioMerge.js";
import { pollProviderTask } from "./providerPolling.js";

const videoToAudioProvider = new KlingVideoToAudioProvider();

function getSourceVideo(projectId: string, input: VideoAudioJobInput) {
  const project = getProjectState(projectId);
  const shot = project.shots.find((item) => item.id === input.shotId);
  const asset = shot?.videos.find((item) => item.id === input.videoAssetId);

  if (!shot || !asset?.storageKey || asset.status !== "done") {
    throw new Error("请先选择一个已生成完成的视频候选再生成音效。");
  }

  return asset;
}

export async function finalizeVideoAudioTask(
  projectId: string,
  localTaskId: string,
  input: VideoAudioJobInput,
  audioUrl: string,
  onProgress?: (progress: number) => void,
) {
  const projectMeta = getProjectById(projectId);
  if (!projectMeta) {
    throw new Error("Project not found");
  }

  const sourceVideo = getSourceVideo(projectId, input);
  onProgress?.(0.75);
  const audioAsset = await saveRemoteAsset(audioUrl, "audios", projectMeta.code, /\.wav(?:$|\?)/i.test(audioUrl) ? "audio/wav" : undefined);
  onProgress?.(0.88);
  const signedVideoUrl = await signAssetUrl(sourceVideo.storageKey!);
  const mergedVideoBuffer = await mergeVideoWithAudio(signedVideoUrl, audioUrl);
  onProgress?.(0.96);
  const mergedVideo = await saveBufferAsset(mergedVideoBuffer, "video/mp4", "videos", projectMeta.code);

  setTaskProviderMeta(projectId, localTaskId, {
    provider: "kling",
    providerBaseUrl: env.klingBaseUrl,
    providerStatus: "done",
  });

  return {
    storageKey: mergedVideo.storageKey,
    audioStorageKey: audioAsset.storageKey,
  };
}

async function pollVideoAudioTask(
  projectId: string,
  localTaskId: string,
  providerTaskId: string,
  onProgress?: (progress: number) => void,
) {
  const submittedTask = await pollProviderTask(
    providerTaskId,
    (taskId) => videoToAudioProvider.getStatus(taskId),
    (status) => {
      setTaskProviderMeta(projectId, localTaskId, {
        providerStatus: status.status,
      });

      if (typeof status.progress === "number") {
        onProgress?.(status.progress);
      }
    },
  );

  if (submittedTask.status !== "done" || !submittedTask.audioUrl) {
    throw new Error(submittedTask.error ?? "Kling video-to-audio task failed");
  }

  return submittedTask.audioUrl;
}

export async function generateVideoAudioAsset(projectId: string, localTaskId: string, input: VideoAudioJobInput, onProgress?: (progress: number) => void) {
  const sourceVideo = getSourceVideo(projectId, input);
  const signedVideoUrl = await signAssetUrl(sourceVideo.storageKey!);
  const submitted = await videoToAudioProvider.submit({
    ...input,
    videoUrl: signedVideoUrl,
  });

  setTaskProviderMeta(projectId, localTaskId, {
    provider: "kling",
    providerBaseUrl: env.klingBaseUrl,
    providerTaskId: submitted.mode === "async" ? submitted.taskId : undefined,
    providerStatus: submitted.mode === "async" ? submitted.status : "done",
  });

  if (submitted.mode !== "async") {
    throw new Error("Kling video-to-audio must return an async task");
  }

  const audioUrl = await pollVideoAudioTask(projectId, localTaskId, submitted.taskId, onProgress);
  return finalizeVideoAudioTask(projectId, localTaskId, input, audioUrl, onProgress);
}
