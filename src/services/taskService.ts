import type { ImageJobInput, TaskType, VideoAudioJobInput, VideoJobInput } from "../types.js";
import { getProjectById } from "../db/projectsIndex.js";
import { imageQueue, videoAudioQueue, videoQueue } from "../queue/index.js";
import { KlingVideoToAudioProvider } from "../providers/kling/videoToAudioProvider.js";
import { KlingVideoProvider } from "../providers/kling/videoProvider.js";
import { selectEntityReferenceAssetIfUnset, updateProjectAsset } from "../store/projectStore.js";
import {
  createTask,
  getTask,
  markTaskDone,
  markTaskFailed,
  markTaskProgress,
  markTaskRunning,
  setTaskProviderMeta,
} from "../store/taskStore.js";
import { createId } from "../utils/ids.js";
import { saveRemoteAsset } from "../utils/assetStorage.js";
import { finalizeVideoAudioTask } from "./videoAudioService.js";

const klingVideoProvider = new KlingVideoProvider();
const klingVideoToAudioProvider = new KlingVideoToAudioProvider();

function syncTaskAsset(projectId: string, taskId: string, patch: { taskId?: string; storageKey?: string; status?: "pending" | "running" | "done" | "failed"; progress?: number }) {
  const task = getTask(projectId, taskId);
  if (!task?.assetId) {
    return undefined;
  }

  return updateProjectAsset(projectId, task.assetId, patch);
}

export async function enqueueImageTask(projectId: string, input: ImageJobInput, assetId?: string) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "image", input, assetId });
  syncTaskAsset(projectId, taskId, { taskId, status: "pending", progress: 0 });
  await imageQueue.add("generate-image", { taskId, projectId, input });
  return taskId;
}

export async function retryImageTask(projectId: string, input: ImageJobInput, assetId: string) {
  return enqueueImageTask(projectId, input, assetId);
}

export async function enqueueVideoTask(projectId: string, input: VideoJobInput, assetId?: string) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "video", input, assetId });
  syncTaskAsset(projectId, taskId, { taskId, status: "pending", progress: 0 });
  await videoQueue.add("generate-video", { taskId, projectId, input });
  return taskId;
}

export async function enqueueVideoAudioTask(projectId: string, input: VideoAudioJobInput, assetId?: string) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "video_audio", input, assetId });
  syncTaskAsset(projectId, taskId, { taskId, status: "pending", progress: 0 });
  await videoAudioQueue.add("generate-video-audio", { taskId, projectId, input });
  return taskId;
}

export function getTaskById(projectId: string, taskId: string) {
  return getTask(projectId, taskId);
}

export async function refreshTaskById(projectId: string, taskId: string) {
  const task = getTask(projectId, taskId);
  if (!task?.providerTaskId || task.provider !== "kling") {
    return task;
  }

  if (!(task.status === "running" || (task.status === "failed" && task.error === "Provider task polling timed out"))) {
    return task;
  }

  const status = task.type === "video_audio"
    ? await klingVideoToAudioProvider.getStatus(task.providerTaskId)
    : await klingVideoProvider.getStatus(task.providerTaskId);
  setTaskProvider(projectId, taskId, { providerStatus: status.status });

  if (task.type === "video_audio" && status.status === "done" && status.audioUrl) {
    const output = await finalizeVideoAudioTask(projectId, taskId, task.input as VideoAudioJobInput, status.audioUrl);
    setTaskDone(projectId, taskId, output);
  } else if (status.status === "done" && status.url) {
    const project = getProjectById(projectId);
    if (!project) {
      throw new Error("Project not found");
    }

    const saved = await saveRemoteAsset(status.url, "videos", project.code, "video/mp4");
    setTaskDone(projectId, taskId, { storageKey: saved.storageKey });
  } else if (status.status === "failed") {
    setTaskFailed(projectId, taskId, status.error ?? "Provider task failed");
  } else if (typeof status.progress === "number") {
    setTaskProgress(projectId, taskId, status.progress);
  }

  return getTask(projectId, taskId);
}

export function setTaskRunning(projectId: string, taskId: string, progress?: number) {
  const task = markTaskRunning(projectId, taskId, progress);
  syncTaskAsset(projectId, taskId, { taskId, status: "running", progress: progress ?? 0.05 });
  return task;
}

export function setTaskProgress(projectId: string, taskId: string, progress: number, message?: string) {
  return markTaskProgress(projectId, taskId, progress, message);
}

export function setTaskDone(projectId: string, taskId: string, output: Record<string, unknown> = {}) {
  const task = markTaskDone(projectId, taskId, output);
  syncTaskAsset(projectId, taskId, {
    taskId,
    status: "done",
    progress: 1,
    storageKey: typeof output.storageKey === "string" ? output.storageKey : undefined,
  });
  if (task?.assetId) {
    selectEntityReferenceAssetIfUnset(projectId, task.assetId);
  }
  return task;
}

export function setTaskFailed(projectId: string, taskId: string, error: string) {
  const task = markTaskFailed(projectId, taskId, error);
  syncTaskAsset(projectId, taskId, { taskId, status: "failed", progress: 1 });
  return task;
}

export function assertTaskType(projectId: string, taskId: string, type: TaskType) {
  const task = getTask(projectId, taskId);
  return task?.type === type;
}

export function setTaskProvider(projectId: string, taskId: string, patch: Parameters<typeof setTaskProviderMeta>[2]) {
  return setTaskProviderMeta(projectId, taskId, patch);
}
