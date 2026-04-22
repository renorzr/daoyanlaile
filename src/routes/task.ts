import type { FastifyInstance } from "fastify";

import { hydrateTask } from "../services/assetModel.js";
import { getTaskById, refreshTaskById } from "../services/taskService.js";

type TaskQuery = {
  projectId?: string;
};

export async function registerTaskRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string }; Querystring: TaskQuery }>("/api/task/:id", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    let task = getTaskById(projectId, request.params.id);

    if (!task) {
      return reply.code(404).send({
        error: "Task not found",
      });
    }

    task = await refreshTaskById(projectId, request.params.id) ?? task;

    return reply.send(await hydrateTask(task));
  });
}
