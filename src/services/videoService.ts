import { env } from "../config/env.js";
import { getProjectById } from "../db/projectsIndex.js";
import { KlingVideoProvider } from "../providers/kling/videoProvider.js";
import { setTaskProviderMeta } from "../store/taskStore.js";
import { saveRemoteAsset } from "../utils/assetStorage.js";
import { signAssetUrl } from "../utils/objectStorage.js";
import { pollProviderTask } from "./providerPolling.js";

const videoProvider = new KlingVideoProvider();

export async function generateVideoAsset(
  projectId: string,
  localTaskId: string,
  input: {
    prompt: string;
    mode?: "std" | "pro";
    duration?: string;
    aspectRatio?: "16:9" | "9:16" | "1:1";
    sound?: "on" | "off";
    projectCode?: string;
    imageList?: Array<{
      imageUrl: string;
      storageKey?: string;
      role: "reference" | "first_frame" | "end_frame";
      name?: string;
    }>;
  },
  onProgress?: (progress: number) => void,
) {
  const project = getProjectById(projectId);
  if (!project) {
    throw new Error("Project not found");
  }

  const submitted = await videoProvider.submit({
    ...input,
    projectCode: project.code,
    imageList: await Promise.all(
      (input.imageList ?? []).map(async (item) => ({
        ...item,
        imageUrl: item.storageKey ? await signAssetUrl(item.storageKey) : item.imageUrl,
      })),
    ),
  });

  setTaskProviderMeta(projectId, localTaskId, {
    provider: "kling",
    providerModel: env.klingOmniVideoModel,
    providerBaseUrl: env.klingBaseUrl,
    providerTaskId: submitted.mode === "async" ? submitted.taskId : undefined,
    providerStatus: submitted.mode === "async" ? submitted.status : "done",
  });

  if (submitted.mode === "immediate") {
    onProgress?.(1);
    const saved = await saveRemoteAsset(submitted.url, "videos", project.code, "video/mp4");
    return { url: saved.publicUrl, storageKey: saved.storageKey };
  }

  const result = await pollProviderTask(submitted.taskId, (taskId) => videoProvider.getStatus(taskId), (status) => {
    setTaskProviderMeta(projectId, localTaskId, {
      providerStatus: status.status,
    });

    if (typeof status.progress === "number") {
      onProgress?.(status.progress);
    }
  });

  if (result.status !== "done" || !result.url) {
    throw new Error(result.error ?? "Kling OmniVideo task failed");
  }

  return {
    ...(await saveRemoteAsset(result.url, "videos", project.code, "video/mp4")),
  };
}
