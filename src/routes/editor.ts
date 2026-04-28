import type { FastifyInstance } from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";

import { getProjectById, touchProject } from "../db/projectsIndex.js";
import { hydrateProjectState } from "../services/assetModel.js";
import { signAssetUrl } from "../utils/objectStorage.js";
import {
  createProjectAsset,
  createProjectShot,
  deleteProjectAsset,
  deleteShotById,
  getProjectState,
  moveShotOrder,
  refreshProjectState,
  replaceCharacterProps,
  replaceSceneCharacters,
  replaceSceneProps,
  replaceShotCharacters,
  replaceShotEnvironmentImages,
  replaceShotProps,
  selectCharacterReferenceAsset,
  selectEnvironmentPanoramaAsset,
  selectEnvironmentReferenceAsset,
  selectPropReferenceAsset,
  selectShotFrameAsset,
  selectShotVideoAsset,
  updateCharacterFields,
  updateEnvironmentFields,
  updateProjectAsset,
  updateProjectMetaFields,
  updatePropFields,
  updateSceneFields,
  updateShotFields,
} from "../store/projectStore.js";
import type { Asset, ProjectState } from "../types.js";
import { createId } from "../utils/ids.js";
import { saveBase64ImageAsset } from "../utils/assetStorage.js";

type EditorQuery = { projectId?: string };

type EditorRequest = FastifyRequest;
type EditorReply = FastifyReply;


function getAnyShotImageAsset(project: ProjectState, assetId: string) {
  for (const shot of project.shots) {
    const asset = (shot.images ?? []).find((item) => item.id === assetId);
    if (asset) {
      return asset;
    }
  }
  return undefined;
}

function getAssetById(project: ProjectState, assetId: string) {
  for (const environment of project.environments ?? []) {
    const panoramaAsset = (environment.panoramaImages ?? []).find((asset) => asset.id === assetId);
    if (panoramaAsset) {
      return panoramaAsset;
    }

    const backgroundAsset = (environment.referenceImages ?? []).find((asset) => asset.id === assetId);
    if (backgroundAsset) {
      return backgroundAsset;
    }
  }

  for (const character of project.characters) {
    const asset = (character.referenceImages ?? []).find((item) => item.id === assetId);
    if (asset) {
      return asset;
    }
  }

  for (const prop of project.props) {
    const asset = (prop.referenceImages ?? []).find((item) => item.id === assetId);
    if (asset) {
      return asset;
    }
  }

  for (const shot of project.shots) {
    const imageAsset = (shot.images ?? []).find((asset) => asset.id === assetId);
    if (imageAsset) {
      return imageAsset;
    }

    const videoAsset = (shot.videos ?? []).find((asset) => asset.id === assetId);
    if (videoAsset) {
      return videoAsset;
    }
  }

  return undefined;
}

export async function registerEditorRoutes(app: FastifyInstance) {
  app.patch<{ Querystring: EditorQuery; Body: { scriptText?: string; styleGuide?: string } }>(
    "/api/project/meta",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const body = request.body as { scriptText?: string; styleGuide?: string } | undefined;
      if (typeof body?.scriptText !== "string" && typeof body?.styleGuide !== "string") {
        return reply.code(400).send({ error: "scriptText or styleGuide is required" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(updateProjectMetaFields(projectId, body ?? {})));
    },
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/scenes/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const sceneId = Number((request.params as { id: string }).id);
      if (!getProjectState(projectId).scenes.some((item) => item.id === sceneId)) {
        return reply.code(404).send({ error: "Scene not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(updateSceneFields(projectId, sceneId, request.body as Record<string, unknown>)));
    },
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/environments/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const environmentId = Number((request.params as { id: string }).id);
      if (!(getProjectState(projectId).environments ?? []).some((item) => item.id === environmentId)) {
        return reply.code(404).send({ error: "Environment not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(updateEnvironmentFields(projectId, environmentId, request.body as Record<string, unknown>)));
    },
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/characters/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const characterId = Number((request.params as { id: string }).id);
      if (!getProjectState(projectId).characters.some((item) => item.id === characterId)) {
        return reply.code(404).send({ error: "Character not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(updateCharacterFields(projectId, characterId, request.body as Record<string, unknown>)));
    },
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/props/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const propId = Number((request.params as { id: string }).id);
      if (!getProjectState(projectId).props.some((item) => item.id === propId)) {
        return reply.code(404).send({ error: "Prop not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(updatePropFields(projectId, propId, request.body as Record<string, unknown>)));
    },
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { characterIds?: number[] } }>(
    "/api/scenes/:id/characters",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const sceneId = Number((request.params as { id: string }).id);
      const body = request.body as { characterIds?: number[] } | undefined;
      if (!getProjectState(projectId).scenes.some((scene) => scene.id === sceneId)) {
        return reply.code(404).send({ error: "Scene not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(replaceSceneCharacters(projectId, sceneId, body?.characterIds ?? [])));
    },
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { propIds?: number[] } }>(
    "/api/scenes/:id/props",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const sceneId = Number((request.params as { id: string }).id);
      const body = request.body as { propIds?: number[] } | undefined;
      if (!getProjectState(projectId).scenes.some((scene) => scene.id === sceneId)) {
        return reply.code(404).send({ error: "Scene not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(replaceSceneProps(projectId, sceneId, body?.propIds ?? [])));
    },
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { propIds?: number[] } }>(
    "/api/characters/:id/props",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const characterId = Number((request.params as { id: string }).id);
      const body = request.body as { propIds?: number[] } | undefined;
      if (!getProjectState(projectId).characters.some((character) => character.id === characterId)) {
        return reply.code(404).send({ error: "Character not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(replaceCharacterProps(projectId, characterId, body?.propIds ?? [])));
    },
  );

  app.post<{ Querystring: EditorQuery; Body: { sceneId?: number } }>("/api/shots", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const sceneId = Number((request.body as { sceneId?: number } | undefined)?.sceneId);
    if (!Number.isFinite(sceneId) || sceneId <= 0) {
      return reply.code(400).send({ error: "sceneId is required" });
    }

    try {
      touchProject(projectId);
      return reply.send(await hydrateProjectState(createProjectShot(projectId, sceneId)));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to create shot";
      return reply.code(message === "Scene not found" ? 404 : 400).send({ error: message });
    }
  });

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/shots/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      if (!getProjectState(projectId).shots.some((shot) => shot.id === shotId)) {
        return reply.code(404).send({ error: "Shot not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(updateShotFields(projectId, shotId, request.body as Record<string, unknown>)));
    },
  );

  app.delete<{ Querystring: EditorQuery; Params: { id: string } }>(
    "/api/shots/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      try {
        touchProject(projectId);
        return reply.send(await hydrateProjectState(deleteShotById(projectId, shotId)));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to delete shot";
        return reply.code(message === "Shot not found" ? 404 : 400).send({ error: message });
      }
    },
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { characterIds?: number[] } }>(
    "/api/shots/:id/characters",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { characterIds?: number[] } | undefined;
      if (!getProjectState(projectId).shots.some((shot) => shot.id === shotId)) {
        return reply.code(404).send({ error: "Shot not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(replaceShotCharacters(projectId, shotId, body?.characterIds ?? [])));
    },
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { propIds?: number[] } }>(
    "/api/shots/:id/props",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { propIds?: number[] } | undefined;
      if (!getProjectState(projectId).shots.some((shot) => shot.id === shotId)) {
        return reply.code(404).send({ error: "Shot not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(replaceShotProps(projectId, shotId, body?.propIds ?? [])));
    },
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetIds?: string[] } }>(
    "/api/shots/:id/environment-images",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { assetIds?: string[] } | undefined;
      const project = getProjectState(projectId);
      const shot = project.shots.find((item) => item.id === shotId);
      if (!shot) {
        return reply.code(404).send({ error: "Shot not found" });
      }

      const scene = project.scenes.find((item) => item.id === shot.sceneId);
      const environment = (project.environments ?? []).find((item) => item.id === scene?.environmentId);
      const validAssetIds = new Set((environment?.referenceImages ?? []).map((asset) => asset.id));
      const nextAssetIds = (body?.assetIds ?? []).filter((assetId) => validAssetIds.has(assetId)).slice(0, 1);

      touchProject(projectId);
      return reply.send(await hydrateProjectState(replaceShotEnvironmentImages(projectId, shotId, nextAssetIds)));
    },
  );

  const moveShot = (direction: "up" | "down") => async (request: EditorRequest, reply: EditorReply) => {
    const projectId = (request.query as { projectId?: string }).projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const shotId = Number((request.params as { id: string }).id);
    try {
      touchProject(projectId);
      return reply.send(await hydrateProjectState(moveShotOrder(projectId, shotId, direction)));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to move shot";
      return reply.code(message === "Shot not found" ? 404 : 400).send({ error: message });
    }
  };

  app.post<{ Querystring: EditorQuery; Params: { id: string } }>("/api/shots/:id/move-up", moveShot("up"));
  app.post<{ Querystring: EditorQuery; Params: { id: string } }>("/api/shots/:id/move-down", moveShot("down"));

  app.get<{ Querystring: EditorQuery; Params: { id: string } }>(
    "/api/assets/:id/content",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const project = getProjectState(projectId);
      const asset = getAssetById(project, String(request.params.id ?? ""));
      if (!asset?.storageKey) {
        return reply.code(404).send({ error: "Asset not found" });
      }

      const signedUrl = await signAssetUrl(asset.storageKey);
      const response = await fetch(signedUrl);
      if (!response.ok) {
        return reply.code(response.status).send({ error: "Failed to fetch asset content" });
      }

      const contentType = response.headers.get("content-type") ?? "application/octet-stream";
      const cacheControl = response.headers.get("cache-control") ?? "private, max-age=300";
      const buffer = Buffer.from(await response.arrayBuffer());
      reply.header("Content-Type", contentType);
      reply.header("Cache-Control", cacheControl);
      return reply.send(buffer);
    },
  );

  app.post<{ Querystring: EditorQuery; Body: { entityType?: string; entityId?: number; assetType?: string; asset?: Record<string, unknown> } }>(
    "/api/assets",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const body = request.body as { entityType?: string; entityId?: number; assetType?: string; asset?: Record<string, unknown> } | undefined;
      const entityType = String(body?.entityType ?? "");
      const entityId = Number(body?.entityId);
      const assetType = String(body?.assetType ?? "");
      const asset = body?.asset;
      if (!entityType || !Number.isFinite(entityId) || !assetType || !asset || typeof asset !== "object") {
        return reply.code(400).send({ error: "entityType, entityId, assetType, asset are required" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(createProjectAsset(projectId, entityType, entityId, assetType, asset as Asset)));
    },
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/assets/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      touchProject(projectId);
      const project = updateProjectAsset(projectId, (request.params as { id: string }).id, request.body as Record<string, unknown>);
      if (!project) {
        return reply.code(404).send({ error: "Asset not found" });
      }
      return reply.send(await hydrateProjectState(project));
    },
  );

  app.delete<{ Querystring: EditorQuery; Params: { id: string } }>(
    "/api/assets/:id",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(deleteProjectAsset(projectId, (request.params as { id: string }).id)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/environments/:id/select-panorama",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const environmentId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      const environment = (getProjectState(projectId).environments ?? []).find((item) => item.id === environmentId);
      if (!environment) {
        return reply.code(404).send({ error: "Environment not found" });
      }
      if (!assetId || !(environment.panoramaImages ?? []).some((asset) => asset.id === assetId)) {
        return reply.code(400).send({ error: "assetId is required" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectEnvironmentPanoramaAsset(projectId, environmentId, assetId)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/environments/:id/select-reference",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const environmentId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      const environment = (getProjectState(projectId).environments ?? []).find((item) => item.id === environmentId);
      if (!environment) {
        return reply.code(404).send({ error: "Environment not found" });
      }
      if (!assetId || !(environment.referenceImages ?? []).some((asset) => asset.id === assetId)) {
        return reply.code(400).send({ error: "assetId is required" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectEnvironmentReferenceAsset(projectId, environmentId, assetId)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/characters/:id/select-reference",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const characterId = Number((request.params as { id: string }).id);
      const body = request.body as { assetId?: string } | undefined;
      if (!getProjectState(projectId).characters.some((character) => character.id === characterId)) {
        return reply.code(404).send({ error: "Character not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectCharacterReferenceAsset(projectId, characterId, body?.assetId ?? null)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/props/:id/select-reference",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const propId = Number((request.params as { id: string }).id);
      const body = request.body as { assetId?: string } | undefined;
      if (!getProjectState(projectId).props.some((prop) => prop.id === propId)) {
        return reply.code(404).send({ error: "Prop not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectPropReferenceAsset(projectId, propId, body?.assetId ?? null)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-reference-image",
    async (_request, reply) => {
      reply.code(400).send({ error: "分镜图不再区分参考图，请直接在生成图片时选择引用图。" });
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-first-frame",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      if (!assetId) {
        return reply.code(400).send({ error: "assetId is required" });
      }
      const project = getProjectState(projectId);
      const asset = getAnyShotImageAsset(project, assetId);
      if (!asset) {
        return reply.code(400).send({ error: "assetId is required" });
      }
      if (asset.status !== "done") {
        return reply.code(400).send({ error: "只能应用已完成的图片" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectShotFrameAsset(projectId, shotId, "first", assetId)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-last-frame",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      if (!assetId) {
        return reply.code(400).send({ error: "assetId is required" });
      }
      const project = getProjectState(projectId);
      const asset = getAnyShotImageAsset(project, assetId);
      if (!asset) {
        return reply.code(400).send({ error: "assetId is required" });
      }
      if (asset.status !== "done") {
        return reply.code(400).send({ error: "只能应用已完成的图片" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectShotFrameAsset(projectId, shotId, "last", assetId)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-video",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { assetId?: string } | undefined;
      if (!getProjectState(projectId).shots.some((shot) => shot.id === shotId)) {
        return reply.code(404).send({ error: "Shot not found" });
      }
      touchProject(projectId);
      return reply.send(await hydrateProjectState(selectShotVideoAsset(projectId, shotId, body?.assetId ?? null)));
    },
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { sourceAssetId?: string; imageBase64?: string } }>(
    "/api/shots/:id/crop-image",
    async (request, reply) => {
      const projectId = request.query.projectId;
      if (!projectId) {
        return reply.code(400).send({ error: "projectId is required" });
      }

      const shotId = Number(request.params.id);
      const sourceAssetId = typeof request.body?.sourceAssetId === "string" ? request.body.sourceAssetId : "";
      const imageBase64 = typeof request.body?.imageBase64 === "string" ? request.body.imageBase64.trim() : "";
      if (!Number.isFinite(shotId) || !sourceAssetId || !imageBase64) {
        return reply.code(400).send({ error: "sourceAssetId and imageBase64 are required" });
      }

      const project = getProjectState(projectId);
      const shot = project.shots.find((item) => item.id === shotId);
      if (!shot) {
        return reply.code(404).send({ error: "Shot not found" });
      }

      if (!(shot.images ?? []).some((asset) => asset.id === sourceAssetId && asset.status === "done")) {
        return reply.code(400).send({ error: "sourceAssetId must belong to the current shot" });
      }

      const projectMeta = getProjectById(projectId);
      if (!projectMeta) {
        return reply.code(404).send({ error: "Project not found" });
      }

      try {
        const saved = await saveBase64ImageAsset(imageBase64, projectMeta.code);
        createProjectAsset(projectId, "shot", shotId, "shot_reference", {
          id: createId(),
          storageKey: saved.storageKey,
          status: "done",
          progress: 1,
        });
        return reply.code(201).send(await hydrateProjectState(getProjectState(projectId)));
      } catch (error) {
        return reply.code(400).send({ error: error instanceof Error ? error.message : "裁剪保存失败" });
      }
    },
  );
}
