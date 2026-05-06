import type { FastifyInstance } from "fastify";

import type { ImageJobInput } from "../types.js";

import { hydrateProjectState } from "../services/assetModel.js";
import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildImagePromptPreview } from "../services/imagePrompt.js";
import { buildShotImageJobInput } from "../services/shotGeneration.js";
import { enqueueImageTask, retryImageTask } from "../services/taskService.js";
import { createProjectAsset, getProjectState, moveShotImageAsset, updateProjectAsset } from "../store/projectStore.js";
import { getTask } from "../store/taskStore.js";
import { createId } from "../utils/ids.js";

type GenerateImageBody = {
  shotId?: number;
  description?: string;
  referenceAssetIds?: string[];
};

type ImageQuery = {
  projectId?: string;
};

function extractDescriptionFromShotText(shotText: string) {
  const line = shotText
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.startsWith("画面描述："));
  return line ? line.slice("画面描述：".length).trim() : "";
}

function collectProjectAssets(projectId: string) {
  const project = getProjectState(projectId);
  return [
    ...(project.environments ?? []).flatMap((environment) => [...(environment.panoramaImages ?? []), ...(environment.referenceImages ?? [])]),
    ...project.characters.flatMap((character) => character.referenceImages ?? []),
    ...project.props.flatMap((prop) => prop.referenceImages ?? []),
    ...project.shots.flatMap((shot) => [...(shot.images ?? []), ...(shot.videos ?? [])]),
  ];
}

export async function registerImageRoutes(app: FastifyInstance) {
  function normalizePreviewInput(body: GenerateImageBody = {}) {
    const shotId = Number(body.shotId);
    const description = typeof body.description === "string" ? body.description : "";
    const referenceAssetIds = Array.isArray(body.referenceAssetIds) ? body.referenceAssetIds.map(String) : [];

    if (!Number.isFinite(shotId)) {
      return undefined;
    }

    return {
      shotId,
      description,
      referenceAssetIds,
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
          error: "shotId is required",
        });
      }

      try {
      const jobInput = await buildShotImageJobInput(projectId, input.shotId, input.description, input.referenceAssetIds);
        const result = await createPendingGenerationTask({
          projectId,
          entityType: "shot",
          entityId: input.shotId,
          assetType: "shot_reference",
          asset: {
            status: "pending",
            progress: 0,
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
      return reply.code(400).send({ error: "shotId is required" });
    }

    try {
      const jobInput = await buildShotImageJobInput(request.query.projectId, input.shotId, input.description, input.referenceAssetIds);
      return reply.send({
        prompt: buildImagePromptPreview(jobInput),
        referenceImages: jobInput.referenceImages ?? [],
      });
    } catch (error) {
      return sendRouteError(reply, error);
    }
  });

  app.get<{ Querystring: ImageQuery; Params: { shotId: string; assetId: string } }>(
    "/api/shots/:shotId/images/:assetId/regenerate-config",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const shotId = Number(request.params.shotId);
      const assetId = String(request.params.assetId ?? "");
      if (!Number.isFinite(shotId) || !assetId) {
        return reply.code(400).send({ error: "shotId and assetId are required" });
      }

      const project = getProjectState(projectId);
      const shot = project.shots.find((item) => item.id === shotId);
      const asset = shot?.images.find((item) => item.id === assetId);
      if (!shot || !asset?.taskId) {
        return reply.code(404).send({ error: "Image asset not found" });
      }

      const task = getTask(projectId, asset.taskId);
      if (!task || task.type !== "image") {
        return reply.code(404).send({ error: "找不到这张图的原始生成参数" });
      }

      const shotText = typeof task.input?.shotText === "string" ? task.input.shotText : "";
      const description = extractDescriptionFromShotText(shotText);
      if (!description) {
        return reply.code(400).send({ error: "该图片不支持重新生成" });
      }

      const referenceImages = Array.isArray(task.input?.referenceImages) ? task.input.referenceImages : [];
      const allAssets = collectProjectAssets(projectId);
      const referenceAssetIds = referenceImages
        .map((image) => {
          const storageKey = typeof image?.storageKey === "string" ? image.storageKey : "";
          return storageKey ? allAssets.find((assetItem) => assetItem.storageKey === storageKey)?.id : undefined;
        })
        .filter((value): value is string => typeof value === "string");

      return reply.send({ description, referenceAssetIds });
    },
  );

  app.post<{ Querystring: ImageQuery; Params: { shotId: string; assetId: string } }>(
    "/api/shots/:shotId/images/:assetId/retry-generate",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const shotId = Number(request.params.shotId);
      const assetId = String(request.params.assetId ?? "");
      if (!Number.isFinite(shotId) || !assetId) {
        return reply.code(400).send({ error: "shotId and assetId are required" });
      }

      const project = getProjectState(projectId);
      const shot = project.shots.find((item) => item.id === shotId);
      const asset = shot?.images.find((item) => item.id === assetId);
      if (!shot || !asset?.taskId || asset.status !== "failed") {
        return reply.code(404).send({ error: "Failed image asset not found" });
      }

      const task = getTask(projectId, asset.taskId);
      if (!task || task.type !== "image") {
        return reply.code(404).send({ error: "找不到这张图的原始生成任务" });
      }

      try {
        const nextProject = updateProjectAsset(projectId, assetId, {
          status: "pending",
          progress: 0,
          storageKey: undefined,
          taskId: undefined,
        });
        if (!nextProject) {
          return reply.code(404).send({ error: "Image asset not found" });
        }

        await retryImageTask(projectId, task.input as ImageJobInput, assetId);
        return reply.send(await hydrateProjectState(getProjectState(projectId)));
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  app.post<{ Querystring: ImageQuery; Params: { shotId: string; assetId: string }; Body: { targetShotId?: number } }>(
    "/api/shots/:shotId/images/:assetId/move",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const sourceShotId = Number(request.params.shotId);
      const assetId = String(request.params.assetId ?? "");
      const targetShotId = Number(request.body?.targetShotId);
      if (!Number.isFinite(sourceShotId) || !assetId || !Number.isFinite(targetShotId)) {
        return reply.code(400).send({ error: "shotId, assetId and targetShotId are required" });
      }

      if (sourceShotId === targetShotId) {
        return reply.code(400).send({ error: "targetShotId must differ from source shot" });
      }

      try {
        return reply.send(await hydrateProjectState(moveShotImageAsset(projectId, sourceShotId, targetShotId, assetId)));
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  app.post<{ Querystring: ImageQuery; Params: { shotId: string }; Body: { assetId?: string } }>(
    "/api/shots/:shotId/copy-environment-image",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const shotId = Number(request.params.shotId);
      const assetId = String(request.body?.assetId ?? "");
      if (!Number.isFinite(shotId) || !assetId) {
        return reply.code(400).send({ error: "shotId and assetId are required" });
      }

      const project = getProjectState(projectId);
      const shot = project.shots.find((item) => item.id === shotId);
      if (!shot) {
        return reply.code(404).send({ error: "Shot not found" });
      }

      const scene = project.scenes.find((item) => item.id === shot.sceneId);
      const environment = (project.environments ?? []).find((item) => item.id === scene?.environmentId);
      const sourceAsset = environment?.referenceImages?.find((item) => item.id === assetId && item.status === "done" && item.storageKey);
      if (!sourceAsset?.storageKey) {
        return reply.code(404).send({ error: "Environment background image not found" });
      }

      const nextProject = createProjectAsset(projectId, "shot", shotId, "shot_reference", {
        id: createId(),
        storageKey: sourceAsset.storageKey,
        status: "done",
        progress: 1,
      });
      return reply.send(await hydrateProjectState(nextProject));
    },
  );
}
