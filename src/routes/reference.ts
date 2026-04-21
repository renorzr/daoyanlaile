import type { FastifyInstance } from "fastify";

import { touchProject } from "../db/projectsIndex.js";
import { buildReferencePrompt, type ReferencePromptBody, validateSceneReferenceBody } from "../services/referencePrompt.js";
import { enqueueImageTask } from "../services/taskService.js";

type GenerateReferenceImageBody = ReferencePromptBody;
type ReferenceQuery = { projectId?: string };

export async function registerReferenceRoutes(app: FastifyInstance) {
  app.post<{ Querystring: ReferenceQuery; Body: GenerateReferenceImageBody }>("/api/generate-reference-image", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const { entityType, name, desc, styleGuide, characters, props } = request.body ?? {};

    if (!entityType || !name || !desc) {
      return reply.code(400).send({
        error: "entityType, name, desc are required",
      });
    }

    if (entityType === "scene") {
      const validationError = validateSceneReferenceBody(characters, props);
      if (validationError) {
        return reply.code(400).send({ error: validationError });
      }
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, styleGuide, characters, props });

    touchProject(projectId);
    const taskId = await enqueueImageTask(projectId, {
      styleGuide,
      shotText: prompt.shotText,
      scene: prompt.scene,
      characters: prompt.characters,
      props: prompt.props,
      referenceImages: prompt.referenceImages,
    });

    return reply.code(202).send({ taskId });
  });

  app.post<{ Querystring: ReferenceQuery; Body: GenerateReferenceImageBody }>("/api/preview-reference-prompt", async (request, reply) => {
    if (!request.query.projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const { entityType, name, desc, styleGuide, characters, props } = request.body ?? {};

    if (!entityType || !name || !desc) {
      return reply.code(400).send({ error: "entityType, name, desc are required" });
    }

    if (entityType === "scene") {
      const validationError = validateSceneReferenceBody(characters, props, desc);
      if (validationError) {
        return reply.code(400).send({ error: validationError });
      }
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, styleGuide, characters, props });
    return reply.send({ prompt: prompt.shotText });
  });
}
