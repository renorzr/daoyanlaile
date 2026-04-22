import type { Task, TaskStatus, TaskType } from "../types.js";
import { readTask, upsertTask } from "./persistenceStore.js";

const tasks = new Map<string, Task>();

function taskKey(projectId: string, taskId: string) {
  return `${projectId}:${taskId}`;
}

export function createTask(params: {
  id: string;
  projectId: string;
  type: TaskType;
  input: Record<string, unknown>;
  assetId?: string;
}) {
  const now = Date.now();
  const task: Task = {
    id: params.id,
    projectId: params.projectId,
    type: params.type,
    assetId: params.assetId,
    input: params.input,
    status: "pending",
    progress: 0,
    createdAt: now,
    updatedAt: now,
  };

  tasks.set(taskKey(params.projectId, task.id), task);
  upsertTask(params.projectId, task);
  return task;
}

export function getTask(projectId: string, taskId: string) {
  const key = taskKey(projectId, taskId);
  const cached = tasks.get(key);
  if (cached) {
    return cached;
  }

  const task = readTask(projectId, taskId);
  if (task) {
    tasks.set(key, task);
  }
  return task;
}

export function updateTask(
  projectId: string,
  taskId: string,
  patch: Partial<
    Pick<
      Task,
      | "status"
      | "progress"
      | "message"
      | "output"
      | "error"
      | "provider"
      | "providerModel"
      | "providerBaseUrl"
      | "providerTaskId"
      | "providerStatus"
    >
  >,
) {
  const task = getTask(projectId, taskId);
  if (!task) {
    return undefined;
  }

  const next: Task = { ...task, ...patch, updatedAt: Date.now() };
  tasks.set(taskKey(projectId, taskId), next);
  upsertTask(projectId, next);
  return next;
}

export function markTaskRunning(projectId: string, taskId: string, progress = 0.05) {
  return updateTask(projectId, taskId, { status: "running", progress, message: undefined, error: undefined });
}

export function markTaskProgress(projectId: string, taskId: string, progress: number, message?: string) {
  return updateTask(projectId, taskId, { status: "running", progress, message });
}

export function markTaskDone(projectId: string, taskId: string, output: Record<string, unknown> = {}) {
  return updateTask(projectId, taskId, { status: "done", progress: 1, message: undefined, output, error: undefined });
}

export function setTaskProviderMeta(
  projectId: string,
  taskId: string,
  patch: Partial<Pick<Task, "provider" | "providerModel" | "providerBaseUrl" | "providerTaskId" | "providerStatus">>,
) {
  return updateTask(projectId, taskId, patch);
}

export function markTaskFailed(projectId: string, taskId: string, error: string) {
  return updateTask(projectId, taskId, { status: "failed", progress: 1, message: undefined, error });
}

export function listTasksByStatus(projectId: string, status: TaskStatus) {
  return Array.from(tasks.values()).filter((task) => task.projectId === projectId && task.status === status);
}
