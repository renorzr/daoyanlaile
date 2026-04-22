import type { FastifyInstance } from "fastify";

import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildReferencePrompt, type ReferencePromptBody, validateSceneReferenceBody } from "../services/referencePrompt.js";
import { enqueueImageTask } from "../services/taskService.js";

type GenerateReferenceImageBody = ReferencePromptBody & { entityId?: number };
type ReferenceQuery = { projectId?: string };

export async function registerReferenceRoutes(app: FastifyInstance) {
  app.post<{ Querystring: ReferenceQuery; Body: GenerateReferenceImageBody }>("/api/generate-reference-image", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const { entityId, entityType, name, desc, environmentDesc, styleGuide, characters, props } = request.body ?? {};

    if (!Number.isFinite(Number(entityId)) || !entityType || !name || (entityType === "scene" ? !environmentDesc : !desc)) {
      return reply.code(400).send({
        error: entityType === "scene" ? "entityId, entityType, name, environmentDesc are required" : "entityId, entityType, name, desc are required",
      });
    }

    if (entityType === "scene") {
      const validationError = validateSceneReferenceBody(characters, props, environmentDesc);
      if (validationError) {
        return reply.code(400).send({ error: validationError });
      }
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, environmentDesc, styleGuide, characters, props });

    try {
      const result = await createPendingGenerationTask({
        projectId,
        entityType,
        entityId: Number(entityId),
        assetType: "reference",
        asset: {
          status: "pending",
          progress: 0,
          kind: "reference",
        },
        enqueue: (assetId) =>
          enqueueImageTask(
            projectId,
            {
              styleGuide,
              shotText: prompt.shotText,
              scene: prompt.scene,
              characters: prompt.characters,
              props: prompt.props,
              referenceImages: prompt.referenceImages,
            },
            assetId,
          ),
      });

      return reply.code(202).send(result);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "生成参考图失败" });
    }
  });

  app.post<{ Querystring: ReferenceQuery; Body: GenerateReferenceImageBody }>("/api/preview-reference-prompt", async (request, reply) => {
    if (!request.query.projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const { entityType, name, desc, environmentDesc, styleGuide, characters, props } = request.body ?? {};

    if (!entityType || !name || (entityType === "scene" ? !environmentDesc : !desc)) {
      return reply.code(400).send({ error: entityType === "scene" ? "entityType, name, environmentDesc are required" : "entityType, name, desc are required" });
    }

    if (entityType === "scene") {
      const validationError = validateSceneReferenceBody(characters, props, environmentDesc);
      if (validationError) {
        return reply.code(400).send({ error: validationError });
      }
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, environmentDesc, styleGuide, characters, props });
    return reply.send({ prompt: prompt.shotText });
  });
}
