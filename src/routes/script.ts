import type { FastifyInstance } from "fastify";

import { touchProject } from "../db/projectsIndex.js";
import { startSceneShotsTask, startScriptAnalysisTask } from "../services/scriptService.js";

type AnalyzeScriptBody = {
  script?: string;
};

type ScriptQuery = {
  projectId?: string;
};

type GenerateSceneShotsBody = {
  sceneId?: number;
};

export async function registerScriptRoutes(app: FastifyInstance) {
  app.post<{ Querystring: ScriptQuery; Body: AnalyzeScriptBody }>("/api/analyze-script", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const script = request.body?.script?.trim();

    if (!script) {
      return reply.code(400).send({
        error: "script is required",
      });
    }

    touchProject(projectId);
    const taskId = await startScriptAnalysisTask(projectId, script);
    return reply.code(202).send({ taskId });
  });

  app.post<{ Querystring: ScriptQuery; Body: GenerateSceneShotsBody }>("/api/generate-scene-shots", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const sceneId = Number(request.body?.sceneId);

    if (!Number.isFinite(sceneId) || sceneId <= 0) {
      return reply.code(400).send({ error: "sceneId is required" });
    }

    touchProject(projectId);
    const taskId = await startSceneShotsTask(projectId, sceneId);
    return reply.code(202).send({ taskId });
  });
}
