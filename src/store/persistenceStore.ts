import type { ProjectState, Task } from "../types.js";
import { getProjectDb } from "../db/projectDatabase.js";

function getStatements(projectId: string) {
  const db = getProjectDb(projectId);

  return {
    getAppStateStmt: db.prepare("SELECT value FROM app_state WHERE key = ?"),
    upsertAppStateStmt: db.prepare(`
      INSERT INTO app_state (key, value, updated_at)
      VALUES (@key, @value, @updatedAt)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `),
    selectTasksStmt: db.prepare("SELECT payload FROM tasks"),
    selectTaskStmt: db.prepare("SELECT payload FROM tasks WHERE id = ?"),
    upsertTaskStmt: db.prepare(`
      INSERT INTO tasks (id, payload, updated_at)
      VALUES (@id, @payload, @updatedAt)
      ON CONFLICT(id) DO UPDATE SET
        payload = excluded.payload,
        updated_at = excluded.updated_at
    `),
  };
}

export function readProjectState(projectId: string): ProjectState | undefined {
  const row = getStatements(projectId).getAppStateStmt.get("project_state") as { value: string } | undefined;
  if (!row) {
    return undefined;
  }

  return JSON.parse(row.value) as ProjectState;
}

export function writeProjectState(projectId: string, project: ProjectState) {
  getStatements(projectId).upsertAppStateStmt.run({
    key: "project_state",
    value: JSON.stringify(project),
    updatedAt: Date.now(),
  });
}

export function readTasks(projectId: string): Task[] {
  const rows = getStatements(projectId).selectTasksStmt.all() as Array<{ payload: string }>;
  return rows.map((row) => JSON.parse(row.payload) as Task);
}

export function readTask(projectId: string, taskId: string) {
  const row = getStatements(projectId).selectTaskStmt.get(taskId) as { payload: string } | undefined;
  return row ? (JSON.parse(row.payload) as Task) : undefined;
}

export function upsertTask(projectId: string, task: Task) {
  getStatements(projectId).upsertTaskStmt.run({
    id: task.id,
    payload: JSON.stringify(task),
    updatedAt: Date.now(),
  });
}
