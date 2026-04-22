import type { Task } from "../types.js";
import { getProjectDb } from "../db/projectDatabase.js";

function getStatements(projectId: string) {
  const db = getProjectDb(projectId);

  return {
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
