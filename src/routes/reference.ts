import type { FastifyInstance } from "fastify";

import { getProjectById } from "../db/projectsIndex.js";
import { hydrateProjectState } from "../services/assetModel.js";
import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildReferencePrompt, type ReferencePromptBody } from "../services/referencePrompt.js";
import { enqueueImageTask } from "../services/taskService.js";
import { createProjectAsset, getProjectState, selectEntityReferenceAssetIfUnset } from "../store/projectStore.js";
import { createId } from "../utils/ids.js";
import { saveBase64ImageAsset } from "../utils/assetStorage.js";

type GenerateReferenceImageBody = ReferencePromptBody & { entityId?: number };
type CreateEnvironmentBackgroundBody = {
  imageBase64?: string;
  select?: boolean;
};
type ReferenceQuery = { projectId?: string };

export async function registerReferenceRoutes(app: FastifyInstance) {
  app.post<{ Querystring: ReferenceQuery; Body: GenerateReferenceImageBody }>("/api/generate-reference-image", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const { entityId, entityType, name, desc, styleGuide, characters, props } = request.body ?? {};

    if (!Number.isFinite(Number(entityId)) || !entityType || !name || !desc) {
      return reply.code(400).send({
        error: "entityId, entityType, name, desc are required",
      });
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, styleGuide, characters, props });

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
    const { entityType, name, desc, styleGuide, characters, props } = request.body ?? {};

    if (!entityType || !name || !desc) {
      return reply.code(400).send({ error: "entityType, name, desc are required" });
    }

    const prompt = buildReferencePrompt({ entityType, name, desc, styleGuide, characters, props });
    return reply.send({ prompt: prompt.shotText });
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
}
