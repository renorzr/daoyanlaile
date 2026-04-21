import type { ImageJobInput, TaskType, VideoJobInput } from "../types.js";
import { imageQueue, videoQueue } from "../queue/index.js";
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

export async function enqueueImageTask(projectId: string, input: ImageJobInput) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "image", input });
  await imageQueue.add("generate-image", { taskId, projectId, input });
  return taskId;
}

export async function enqueueVideoTask(projectId: string, input: VideoJobInput) {
  const taskId = createId();
  createTask({ id: taskId, projectId, type: "video", input });
  await videoQueue.add("generate-video", { taskId, projectId, input });
  return taskId;
}

export function getTaskById(projectId: string, taskId: string) {
  return getTask(projectId, taskId);
}

export function setTaskRunning(projectId: string, taskId: string, progress?: number) {
  return markTaskRunning(projectId, taskId, progress);
}

export function setTaskProgress(projectId: string, taskId: string, progress: number, message?: string) {
  return markTaskProgress(projectId, taskId, progress, message);
}

export function setTaskDone(projectId: string, taskId: string, output: Record<string, unknown> = {}) {
  return markTaskDone(projectId, taskId, output);
}

export function setTaskFailed(projectId: string, taskId: string, error: string) {
  return markTaskFailed(projectId, taskId, error);
}

export function assertTaskType(projectId: string, taskId: string, type: TaskType) {
  const task = getTask(projectId, taskId);
  return task?.type === type;
}

export function setTaskProvider(projectId: string, taskId: string, patch: Parameters<typeof setTaskProviderMeta>[2]) {
  return setTaskProviderMeta(projectId, taskId, patch);
}
