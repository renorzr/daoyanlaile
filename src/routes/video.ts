import type { FastifyInstance } from "fastify";

import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildVideoPrompt } from "../services/videoPrompt.js";
import { buildShotVideoJobInput } from "../services/shotGeneration.js";
import { enqueueVideoTask } from "../services/taskService.js";

type GenerateVideoBody = {
  shotId?: number;
};

type VideoQuery = {
  projectId?: string;
};

export async function registerVideoRoutes(app: FastifyInstance) {
  function normalizePreviewInput(body: GenerateVideoBody = {}) {
    const shotId = Number(body.shotId);

    if (!Number.isFinite(shotId)) {
      return undefined;
    }

    return {
      shotId,
    };
  }

  function sendRouteError(reply: { code: (statusCode: number) => { send: (body: { error: string }) => unknown } }, error: unknown) {
    const message = error instanceof Error ? error.message : "Invalid request";
    const statusCode = message.endsWith("not found") ? 404 : 400;
    return reply.code(statusCode).send({ error: message });
  }

  app.post<{ Querystring: VideoQuery; Body: GenerateVideoBody }>("/api/generate-video", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizePreviewInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({
        error: "shotId is required",
      });
    }

    try {
      const jobInput = await buildShotVideoJobInput(projectId, input.shotId);
      const result = await createPendingGenerationTask({
        projectId,
        entityType: "shot",
        entityId: input.shotId,
        assetType: "generated_video",
        asset: {
          status: "pending",
          progress: 0,
        },
        enqueue: (assetId) => enqueueVideoTask(projectId, jobInput, assetId),
      });
      return reply.code(202).send(result);
    } catch (error) {
      return sendRouteError(reply, error);
    }
  });

  app.post<{ Querystring: VideoQuery; Body: GenerateVideoBody }>("/api/preview-video-prompt", async (request, reply) => {
    if (!request.query.projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizePreviewInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({ error: "shotId is required" });
    }

    try {
      const jobInput = await buildShotVideoJobInput(request.query.projectId, input.shotId);
      const referenceImages = (jobInput.imageList ?? []).filter((item) => item.role === "reference");
      const firstFrame = (jobInput.imageList ?? []).find((item) => item.role === "first_frame");
      const lastFrame = (jobInput.imageList ?? []).find((item) => item.role === "end_frame");

      return reply.send({
        prompt: buildVideoPrompt(jobInput),
        styleGuide: jobInput.styleGuide ?? "",
        mode: jobInput.mode ?? "std",
        duration: jobInput.duration ?? "5",
        aspectRatio: jobInput.aspectRatio ?? "16:9",
        sound: jobInput.sound ?? "off",
        referenceImages,
        firstFrame,
        lastFrame,
      });
    } catch (error) {
      return sendRouteError(reply, error);
    }
  });
}
