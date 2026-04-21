import type { FastifyInstance } from "fastify";

import { createProject, getProjectById, listProjects, touchProject } from "../db/projectsIndex.js";

type CreateProjectBody = {
  code?: string;
  name?: string;
};

export async function registerProjectsRoutes(app: FastifyInstance) {
  app.get("/api/projects", async () => {
    return { projects: listProjects() };
  });

  app.post<{ Body: CreateProjectBody }>("/api/projects", async (request, reply) => {
    const code = String(request.body?.code ?? "").trim();
    const name = String(request.body?.name ?? "").trim();
    if (!code || !name) {
      return reply.code(400).send({ error: "code and name are required" });
    }

    const project = createProject(code, name);
    touchProject(project.id);
    return reply.code(201).send(project);
  });

  app.get<{ Params: { id: string } }>("/api/projects/:id", async (request, reply) => {
    const project = getProjectById(request.params.id);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }

    return reply.send(project);
  });
}
