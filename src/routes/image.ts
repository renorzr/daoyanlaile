import type { FastifyInstance } from "fastify";

import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildImagePromptPreview } from "../services/imagePrompt.js";
import { buildShotImageJobInput } from "../services/shotGeneration.js";
import { enqueueImageTask } from "../services/taskService.js";

type GenerateImageBody = {
  shotId?: number;
  shotImageType?: "reference" | "first_frame" | "last_frame";
};

type ImageQuery = {
  projectId?: string;
};

export async function registerImageRoutes(app: FastifyInstance) {
  function normalizePreviewInput(body: GenerateImageBody = {}) {
    const shotId = Number(body.shotId);
    const shotImageType = body.shotImageType;

    if (!Number.isFinite(shotId) || !shotImageType) {
      return undefined;
    }

    return {
      shotId,
      shotImageType,
    };
  }

  function sendRouteError(reply: { code: (statusCode: number) => { send: (body: { error: string }) => unknown } }, error: unknown) {
    const message = error instanceof Error ? error.message : "Invalid request";
    const statusCode = message.endsWith("not found") ? 404 : 400;
    return reply.code(statusCode).send({ error: message });
  }

  app.post<{ Querystring: ImageQuery; Body: GenerateImageBody }>("/api/generate-image", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizePreviewInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({
        error: "shotId and shotImageType are required",
      });
    }

    try {
      const jobInput = await buildShotImageJobInput(projectId, input.shotId, input.shotImageType);
      const result = await createPendingGenerationTask({
        projectId,
        entityType: "shot",
        entityId: input.shotId,
        assetType: input.shotImageType === "reference" ? "shot_reference" : input.shotImageType === "first_frame" ? "shot_first_frame" : "shot_last_frame",
        asset: {
          status: "pending",
          progress: 0,
          shotImageType: input.shotImageType,
        },
        enqueue: (assetId) => enqueueImageTask(projectId, jobInput, assetId),
      });
      return reply.code(202).send(result);
    } catch (error) {
      return sendRouteError(reply, error);
    }
  });

  app.post<{ Querystring: ImageQuery; Body: GenerateImageBody }>("/api/preview-image-prompt", async (request, reply) => {
    if (!request.query.projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizePreviewInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({ error: "shotId and shotImageType are required" });
    }

    try {
      const jobInput = await buildShotImageJobInput(request.query.projectId, input.shotId, input.shotImageType);
      return reply.send({
        prompt: buildImagePromptPreview(jobInput),
        referenceImages: jobInput.referenceImages ?? [],
      });
    } catch (error) {
      return sendRouteError(reply, error);
    }
  });
}
