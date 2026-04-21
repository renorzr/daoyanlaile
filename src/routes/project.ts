import type { FastifyInstance } from "fastify";

import type { ProjectState } from "../types.js";
import { touchProject } from "../db/projectsIndex.js";
import { getProjectState, setProjectState } from "../store/projectStore.js";

type ProjectQuery = {
  projectId?: string;
};

export async function registerProjectRoutes(app: FastifyInstance) {
  app.get<{ Querystring: ProjectQuery }>("/api/project", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    return getProjectState(projectId);
  });

  app.put<{ Querystring: ProjectQuery; Body: ProjectState }>("/api/project", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const project = request.body;
    if (!project || typeof project !== "object") {
      return reply.code(400).send({
        error: "invalid project payload",
      });
    }

    touchProject(projectId);
    return reply.send(setProjectState(projectId, project));
  });
}
