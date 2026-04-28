import type { FastifyInstance } from "fastify";

import type { ImageJobInput } from "../types.js";
import { getProjectById } from "../db/projectsIndex.js";
import { hydrateProjectState } from "../services/assetModel.js";
import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildReferencePrompt, type ReferencePromptBody } from "../services/referencePrompt.js";
import { enqueueImageTask, retryImageTask } from "../services/taskService.js";
import { createProjectAsset, getProjectState, selectEntityReferenceAssetIfUnset, updateProjectAsset } from "../store/projectStore.js";
import { getTask } from "../store/taskStore.js";
import { createId } from "../utils/ids.js";
import { saveBase64ImageAsset } from "../utils/assetStorage.js";

type GenerateReferenceImageBody = ReferencePromptBody & { entityId?: number };
type CreateEnvironmentBackgroundBody = {
  imageBase64?: string;
  select?: boolean;
};
type ReferenceQuery = { projectId?: string };

function extractDescriptionFromPanoramaShotText(shotText: string) {
  const line = shotText
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.startsWith("环境描述："));
  return line ? line.slice("环境描述：".length).trim() : "";
}

function collectEnvironmentAssets(projectId: string) {
  const project = getProjectState(projectId);
  return (project.environments ?? []).flatMap((environment) => environment.referenceImages ?? []);
}

export async function registerReferenceRoutes(app: FastifyInstance) {
  app.post<{ Querystring: ReferenceQuery; Body: GenerateReferenceImageBody }>("/api/generate-reference-image", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const { entityId, entityType, name, desc, styleGuide, characters, props, environmentReferences } = request.body ?? {};

    if (!Number.isFinite(Number(entityId)) || !entityType || !name || !desc) {
      return reply.code(400).send({
        error: "entityId, entityType, name, desc are required",
      });
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, styleGuide, characters, props, environmentReferences });

    try {
      const result = await createPendingGenerationTask({
        projectId,
        entityType,
        entityId: Number(entityId),
        assetType: entityType === "environment" ? "environment_panorama" : "reference",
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
    const { entityType, name, desc, styleGuide, characters, props, environmentReferences } = request.body ?? {};

    if (!entityType || !name || !desc) {
      return reply.code(400).send({ error: "entityType, name, desc are required" });
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, styleGuide, characters, props, environmentReferences });
    return reply.send({ prompt: prompt.shotText, referenceImages: prompt.referenceImages ?? [] });
  });

  app.post<{ Querystring: ReferenceQuery; Params: { id: string }; Body: CreateEnvironmentBackgroundBody }>(
    "/api/environments/:id/background-images",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const environmentId = Number(request.params.id);
      const imageBase64 = request.body?.imageBase64?.trim();
      if (!Number.isFinite(environmentId) || !imageBase64) {
        return reply.code(400).send({ error: "imageBase64 is required" });
      }

      const projectMeta = getProjectById(projectId);
      if (!projectMeta) {
        return reply.code(404).send({ error: "Project not found" });
      }

      const project = getProjectState(projectId);
      if (!(project.environments ?? []).some((environment) => environment.id === environmentId)) {
        return reply.code(404).send({ error: "Environment not found" });
      }

      try {
        const saved = await saveBase64ImageAsset(imageBase64, projectMeta.code);
        const asset = {
          id: createId(),
          storageKey: saved.storageKey,
          status: "done" as const,
          progress: 1,
          kind: "reference" as const,
        };
        createProjectAsset(projectId, "environment", environmentId, "environment_background", asset);
        if (request.body?.select !== false) {
          selectEntityReferenceAssetIfUnset(projectId, asset.id);
        }
        return reply.code(201).send(await hydrateProjectState(getProjectState(projectId)));
      } catch (error) {
        return reply.code(400).send({ error: error instanceof Error ? error.message : "保存背景图失败" });
      }
    },
  );

  app.get<{ Querystring: ReferenceQuery; Params: { id: string; assetId: string } }>(
    "/api/environments/:id/panorama-images/:assetId/regenerate-config",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const environmentId = Number(request.params.id);
      const assetId = String(request.params.assetId ?? "");
      if (!Number.isFinite(environmentId) || !assetId) {
        return reply.code(400).send({ error: "environmentId and assetId are required" });
      }

      const project = getProjectState(projectId);
      const environment = (project.environments ?? []).find((item) => item.id === environmentId);
      const asset = environment?.panoramaImages?.find((item) => item.id === assetId);
      if (!environment || !asset?.taskId) {
        return reply.code(404).send({ error: "Panorama asset not found" });
      }

      const task = getTask(projectId, asset.taskId);
      if (!task || task.type !== "image") {
        return reply.code(404).send({ error: "找不到这张全景图的原始生成参数" });
      }

      const shotText = typeof task.input?.shotText === "string" ? task.input.shotText : "";
      const description = extractDescriptionFromPanoramaShotText(shotText);
      if (!description) {
        return reply.code(400).send({ error: "该全景图不支持重新生成" });
      }

      const referenceImages = Array.isArray(task.input?.referenceImages) ? task.input.referenceImages : [];
      const allAssets = collectEnvironmentAssets(projectId);
      const referenceAssetIds = referenceImages
        .map((image) => {
          const storageKey = typeof image?.storageKey === "string" ? image.storageKey : "";
          return storageKey ? allAssets.find((assetItem) => assetItem.storageKey === storageKey)?.id : undefined;
        })
        .filter((value): value is string => typeof value === "string");

      return reply.send({ description, referenceAssetIds });
    },
  );

  app.post<{ Querystring: ReferenceQuery; Params: { id: string; assetId: string } }>(
    "/api/environments/:id/panorama-images/:assetId/retry-generate",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const environmentId = Number(request.params.id);
      const assetId = String(request.params.assetId ?? "");
      if (!Number.isFinite(environmentId) || !assetId) {
        return reply.code(400).send({ error: "environmentId and assetId are required" });
      }

      const project = getProjectState(projectId);
      const environment = (project.environments ?? []).find((item) => item.id === environmentId);
      const asset = environment?.panoramaImages?.find((item) => item.id === assetId);
      if (!environment || !asset?.taskId || asset.status !== "failed") {
        return reply.code(404).send({ error: "Failed panorama asset not found" });
      }

      const task = getTask(projectId, asset.taskId);
      if (!task || task.type !== "image") {
        return reply.code(404).send({ error: "找不到这张全景图的原始生成任务" });
      }

      try {
        const nextProject = updateProjectAsset(projectId, assetId, {
          status: "pending",
          progress: 0,
          storageKey: undefined,
          taskId: undefined,
        });
        if (!nextProject) {
          return reply.code(404).send({ error: "Panorama asset not found" });
        }

        await retryImageTask(projectId, task.input as ImageJobInput, assetId);
        return reply.send(await hydrateProjectState(getProjectState(projectId)));
      } catch (error) {
        return reply.code(400).send({ error: error instanceof Error ? error.message : "重试生成失败" });
      }
    },
  );
}
