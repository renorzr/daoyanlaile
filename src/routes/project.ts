import type { FastifyInstance } from "fastify";

import { hydrateProjectState } from "../services/assetModel.js";
import { getProjectState } from "../store/projectStore.js";

type ProjectQuery = {
  projectId?: string;
};

export async function registerProjectRoutes(app: FastifyInstance) {
  app.get<{ Querystring: ProjectQuery }>("/api/project", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    return hydrateProjectState(getProjectState(projectId));
  });
}
