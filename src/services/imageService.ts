import { env } from "../config/env.js";
import { getProjectById } from "../db/projectsIndex.js";
import { GeminiImageProvider } from "../providers/gemini/imageProvider.js";
import { OpenAIImageProvider } from "../providers/openai/imageProvider.js";
import type { ImageProvider } from "../providers/types.js";
import type { ImageJobInput } from "../types.js";
import { signAssetUrl } from "../utils/objectStorage.js";
import { pollProviderTask } from "./providerPolling.js";
import { setTaskProviderMeta } from "../store/taskStore.js";

function getImageProvider(): {
  provider: ImageProvider;
  providerName: "openai" | "gemini";
  providerModel: string;
  providerBaseUrl?: string;
} {
  if (env.imageProvider === "gemini") {
    return {
      provider: new GeminiImageProvider(),
      providerName: "gemini",
      providerModel: env.geminiImageModel,
      providerBaseUrl: env.geminiBaseUrl || undefined,
    };
  }

  if (env.imageProvider !== "openai") {
    throw new Error(`Unsupported IMAGE_PROVIDER: ${env.imageProvider}`);
  }

  return {
    provider: new OpenAIImageProvider(),
    providerName: "openai",
    providerModel: env.openaiImageModel ?? "",
    providerBaseUrl: env.openaiImageBaseUrl,
  };
}

export async function generateImageAsset(
  projectId: string,
  localTaskId: string,
  input: ImageJobInput,
  onProgress?: (progress: number) => void,
) {
  const project = getProjectById(projectId);
  if (!project) {
    throw new Error("Project not found");
  }

  const { provider: imageProvider, providerName, providerModel, providerBaseUrl } = getImageProvider();
  const normalizedInput: ImageJobInput = {
    ...input,
    projectCode: project.code,
    referenceImages: await Promise.all(
      (input.referenceImages ?? []).map(async (image) => ({
        ...image,
        imageUrl: image.storageKey ? await signAssetUrl(image.storageKey) : image.imageUrl,
      })),
    ),
  };
  const submitted = await imageProvider.submit(normalizedInput);

  setTaskProviderMeta(projectId, localTaskId, {
    provider: providerName,
    providerModel,
    providerBaseUrl,
    providerTaskId: submitted.mode === "async" ? submitted.taskId : undefined,
    providerStatus: submitted.mode === "async" ? submitted.status : "done",
  });

  if (submitted.mode === "immediate") {
    onProgress?.(1);
    return { url: submitted.url, storageKey: submitted.storageKey };
  }

  const result = await pollProviderTask(submitted.taskId, (taskId) => imageProvider.getStatus(taskId), (status) => {
    setTaskProviderMeta(projectId, localTaskId, {
      providerStatus: status.status,
    });

    if (typeof status.progress === "number") {
      onProgress?.(status.progress);
    }
  });

  if (result.status !== "done" || !result.url) {
    throw new Error(result.error ?? `${providerName} image generation task failed`);
  }

  return {
    url: result.url,
    storageKey: result.storageKey,
  };
}
