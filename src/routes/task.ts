import type { FastifyInstance } from "fastify";

import { getTaskById } from "../services/taskService.js";

type TaskQuery = {
  projectId?: string;
};

export async function registerTaskRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string }; Querystring: TaskQuery }>("/api/task/:id", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const task = getTaskById(projectId, request.params.id);

    if (!task) {
      return reply.code(404).send({
        error: "Task not found",
      });
    }

    return reply.send(task);
  });
}
