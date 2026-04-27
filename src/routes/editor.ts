import type { FastifyInstance } from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";

import { touchProject } from "../db/projectsIndex.js";
import { hydrateProjectState } from "../services/assetModel.js";
import { signAssetUrl } from "../utils/objectStorage.js";
import { createProjectShot, getProjectState, setProjectState } from "../store/projectStore.js";
import type { Asset, ProjectState } from "../types.js";

type EditorQuery = { projectId?: string };

type EditorRequest = FastifyRequest;
type EditorReply = FastifyReply;
type EditorApply = (project: ProjectState, request: EditorRequest, reply: EditorReply) => ProjectState | undefined;
type ShotImageType = "reference" | "first_frame" | "last_frame";

function cloneProject(project: ProjectState): ProjectState {
  return {
    ...project,
    environments: (project.environments ?? []).map((item) => ({
      ...item,
      panoramaImages: [...(item.panoramaImages ?? [])],
      referenceImages: [...(item.referenceImages ?? [])],
    })),
    characters: project.characters.map((item) => ({ ...item, referenceImages: [...(item.referenceImages ?? [])] })),
    scenes: project.scenes.map((item) => ({ ...item })),
    props: project.props.map((item) => ({ ...item, referenceImages: [...(item.referenceImages ?? [])] })),
    shots: project.shots.map((item) => ({ ...item, images: [...(item.images ?? [])], videos: [...(item.videos ?? [])] })),
  };
}

function getAssetCollection(project: ProjectState, entityType: string, entityId: number, assetType: string) {
  if (entityType === "character") {
    return project.characters.find((item) => item.id === entityId)?.referenceImages;
  }
  if (entityType === "environment") {
    const environment = project.environments.find((item) => item.id === entityId);
    return assetType === "environment_panorama" ? environment?.panoramaImages : environment?.referenceImages;
  }
  if (entityType === "prop") {
    return project.props.find((item) => item.id === entityId)?.referenceImages;
  }
  if (entityType === "shot") {
    const shot = project.shots.find((item) => item.id === entityId);
    return assetType === "generated_video" ? shot?.videos : shot?.images;
  }
  return undefined;
}

function updateAssetInProject(project: ProjectState, assetId: string, updater: (asset: Asset) => Asset) {
  const nextProject = cloneProject(project);
  const collections = [
    ...(nextProject.environments ?? []).map((item) => item.panoramaImages ?? []),
    ...(nextProject.environments ?? []).map((item) => item.referenceImages ?? []),
    ...nextProject.characters.map((item) => item.referenceImages ?? []),
    ...nextProject.props.map((item) => item.referenceImages ?? []),
    ...nextProject.shots.map((item) => item.images ?? []),
    ...nextProject.shots.map((item) => item.videos ?? []),
  ];

  for (const list of collections) {
    const index = list.findIndex((asset) => asset.id === assetId);
    if (index >= 0) {
      list[index] = updater(list[index]);
      return nextProject;
    }
  }

  return nextProject;
}

function removeAssetFromProject(project: ProjectState, assetId: string) {
  const nextProject = cloneProject(project);
  nextProject.characters.forEach((item) => {
    item.referenceImages = (item.referenceImages ?? []).filter((asset) => asset.id !== assetId);
    if (item.selectedReferenceImageId === assetId) item.selectedReferenceImageId = undefined;
  });
  (nextProject.environments ?? []).forEach((item) => {
    item.panoramaImages = (item.panoramaImages ?? []).filter((asset) => asset.id !== assetId);
    item.referenceImages = (item.referenceImages ?? []).filter((asset) => asset.id !== assetId);
    if (item.selectedPanoramaImageId === assetId) item.selectedPanoramaImageId = undefined;
    if (item.selectedReferenceImageId === assetId) item.selectedReferenceImageId = undefined;
  });
  nextProject.props.forEach((item) => {
    item.referenceImages = (item.referenceImages ?? []).filter((asset) => asset.id !== assetId);
    if (item.selectedReferenceImageId === assetId) item.selectedReferenceImageId = undefined;
  });
  nextProject.shots.forEach((shot) => {
    shot.images = (shot.images ?? []).filter((asset) => asset.id !== assetId);
    shot.videos = (shot.videos ?? []).filter((asset) => asset.id !== assetId);
    if (shot.selectedReferenceImageId === assetId) shot.selectedReferenceImageId = undefined;
    if (shot.selectedFirstFrameImageId === assetId) shot.selectedFirstFrameImageId = undefined;
    if (shot.selectedLastFrameImageId === assetId) shot.selectedLastFrameImageId = undefined;
    if (shot.selectedVideoId === assetId) shot.selectedVideoId = undefined;
  });
  return nextProject;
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

function moveShotImageType(project: ProjectState, shotId: number, assetId: string, targetType: ShotImageType, reply: EditorReply) {
  const shot = project.shots.find((item) => item.id === shotId);
  if (!shot) {
    reply.code(404).send({ error: "Shot not found" });
    return undefined;
  }

  const asset = (shot.images ?? []).find((item) => item.id === assetId);
  if (!asset) {
    reply.code(400).send({ error: "assetId is required" });
    return undefined;
  }

  if (asset.status !== "done") {
    reply.code(400).send({ error: "只能应用已完成的图片" });
    return undefined;
  }

  const nextProject = cloneProject(project);
  return {
    ...nextProject,
    shots: nextProject.shots.map((item) => {
      if (item.id !== shotId) {
        return item;
      }

      return {
        ...item,
        images: (item.images ?? []).map((image) => (image.id === assetId ? { ...image, shotImageType: targetType } : image)),
        selectedReferenceImageId: targetType === "reference" ? assetId : item.selectedReferenceImageId === assetId ? undefined : item.selectedReferenceImageId,
        selectedFirstFrameImageId: targetType === "first_frame" ? assetId : item.selectedFirstFrameImageId === assetId ? undefined : item.selectedFirstFrameImageId,
        selectedLastFrameImageId: targetType === "last_frame" ? assetId : item.selectedLastFrameImageId === assetId ? undefined : item.selectedLastFrameImageId,
      };
    }),
  };
}

function withProject(apply: EditorApply) {
  return async (request: EditorRequest, reply: EditorReply) => {
    const projectId = (request.query as { projectId?: string }).projectId;
    if (!projectId) {
      reply.code(400).send({ error: "projectId is required" });
      return;
    }

    const project = getProjectState(projectId);
    const nextProject = apply(project, request, reply);
    if (!nextProject) {
      return;
    }

    touchProject(projectId);
    return reply.send(await hydrateProjectState(setProjectState(projectId, nextProject)));
  };
}

export async function registerEditorRoutes(app: FastifyInstance) {
  app.patch<{ Querystring: EditorQuery; Body: { scriptText?: string; styleGuide?: string } }>(
    "/api/project/meta",
    withProject((project, request, reply) => {
      const patch = request.body ?? {};
      const body = request.body as { scriptText?: string; styleGuide?: string } | undefined;
      if (typeof body?.scriptText !== "string" && typeof body?.styleGuide !== "string") {
        reply.code(400).send({ error: "scriptText or styleGuide is required" });
        return undefined;
      }
      return {
        ...project,
        scriptText: typeof body?.scriptText === "string" ? body.scriptText : project.scriptText,
        styleGuide: typeof body?.styleGuide === "string" ? body.styleGuide : project.styleGuide,
      };
    }),
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/scenes/:id",
    withProject((project, request, reply) => {
      const sceneId = Number((request.params as { id: string }).id);
      const scene = project.scenes.find((item) => item.id === sceneId);
      if (!scene) {
          reply.code(404).send({ error: "Scene not found" });
          return undefined;
      }
      return {
        ...project,
        scenes: project.scenes.map((item) =>
          item.id === sceneId ? { ...item, ...(request.body as Record<string, unknown>), id: item.id } : item,
        ),
      };
    }),
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/environments/:id",
    withProject((project, request, reply) => {
      const environmentId = Number((request.params as { id: string }).id);
      const environment = (project.environments ?? []).find((item) => item.id === environmentId);
      if (!environment) {
        reply.code(404).send({ error: "Environment not found" });
        return undefined;
      }
      return {
        ...project,
        environments: (project.environments ?? []).map((item) =>
          item.id === environmentId ? { ...item, ...(request.body as Record<string, unknown>), id: item.id } : item,
        ),
      };
    }),
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/characters/:id",
    withProject((project, request, reply) => {
      const characterId = Number((request.params as { id: string }).id);
      const character = project.characters.find((item) => item.id === characterId);
      if (!character) {
          reply.code(404).send({ error: "Character not found" });
          return undefined;
      }
      return {
        ...project,
        characters: project.characters.map((item) =>
          item.id === characterId ? { ...item, ...(request.body as Record<string, unknown>), id: item.id } : item,
        ),
      };
    }),
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/props/:id",
    withProject((project, request, reply) => {
      const propId = Number((request.params as { id: string }).id);
      const prop = project.props.find((item) => item.id === propId);
      if (!prop) {
          reply.code(404).send({ error: "Prop not found" });
          return undefined;
      }
      return {
        ...project,
        props: project.props.map((item) => (item.id === propId ? { ...item, ...(request.body as Record<string, unknown>), id: item.id } : item)),
      };
    }),
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { characterIds?: number[] } }>(
    "/api/scenes/:id/characters",
    withProject((project, request, reply) => {
      const sceneId = Number((request.params as { id: string }).id);
      const body = request.body as { characterIds?: number[] } | undefined;
      if (!project.scenes.some((scene) => scene.id === sceneId)) {
          reply.code(404).send({ error: "Scene not found" });
          return undefined;
      }
      return {
        ...project,
        scenes: project.scenes.map((scene) => (scene.id === sceneId ? { ...scene, characterIds: body?.characterIds ?? [] } : scene)),
      };
    }),
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { propIds?: number[] } }>(
    "/api/scenes/:id/props",
    withProject((project, request, reply) => {
      const sceneId = Number((request.params as { id: string }).id);
      const body = request.body as { propIds?: number[] } | undefined;
      if (!project.scenes.some((scene) => scene.id === sceneId)) {
          reply.code(404).send({ error: "Scene not found" });
          return undefined;
      }
      return {
        ...project,
        scenes: project.scenes.map((scene) => (scene.id === sceneId ? { ...scene, propIds: body?.propIds ?? [] } : scene)),
      };
    }),
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { propIds?: number[] } }>(
    "/api/characters/:id/props",
    withProject((project, request, reply) => {
      const characterId = Number((request.params as { id: string }).id);
      const body = request.body as { propIds?: number[] } | undefined;
      if (!project.characters.some((character) => character.id === characterId)) {
          reply.code(404).send({ error: "Character not found" });
          return undefined;
      }
      return {
        ...project,
        characters: project.characters.map((character) =>
          character.id === characterId ? { ...character, propIds: body?.propIds ?? [] } : character,
        ),
      };
    }),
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
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      if (!project.shots.some((shot) => shot.id === shotId)) {
          reply.code(404).send({ error: "Shot not found" });
          return undefined;
      }
      return {
        ...project,
        shots: project.shots.map((shot) => (shot.id === shotId ? { ...shot, ...(request.body as Record<string, unknown>), id: shot.id, order: shot.order } : shot)),
      };
    }),
  );

  app.delete<{ Querystring: EditorQuery; Params: { id: string } }>(
    "/api/shots/:id",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const target = project.shots.find((shot) => shot.id === shotId);
      if (!target) {
          reply.code(404).send({ error: "Shot not found" });
          return undefined;
      }
      const nextShots = project.shots.filter((shot) => shot.id !== shotId);
      const sceneShots = nextShots
        .filter((shot) => shot.sceneId === target.sceneId)
        .sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id))
        .map((shot, index) => ({ ...shot, order: index + 1 }));
      const sceneMap = new Map(sceneShots.map((shot) => [shot.id, shot]));
      return {
        ...project,
        shots: nextShots.map((shot) => sceneMap.get(shot.id) ?? shot),
      };
    }),
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { characterIds?: number[] } }>(
    "/api/shots/:id/characters",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { characterIds?: number[] } | undefined;
      if (!project.shots.some((shot) => shot.id === shotId)) {
          reply.code(404).send({ error: "Shot not found" });
          return undefined;
      }
      return {
        ...project,
        shots: project.shots.map((shot) => (shot.id === shotId ? { ...shot, characterIds: body?.characterIds ?? [] } : shot)),
      };
    }),
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { propIds?: number[] } }>(
    "/api/shots/:id/props",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { propIds?: number[] } | undefined;
      if (!project.shots.some((shot) => shot.id === shotId)) {
          reply.code(404).send({ error: "Shot not found" });
          return undefined;
      }
      return {
        ...project,
        shots: project.shots.map((shot) => (shot.id === shotId ? { ...shot, propIds: body?.propIds ?? [] } : shot)),
      };
    }),
  );

  app.put<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetIds?: string[] } }>(
    "/api/shots/:id/environment-images",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { assetIds?: string[] } | undefined;
      const shot = project.shots.find((item) => item.id === shotId);
      if (!shot) {
        reply.code(404).send({ error: "Shot not found" });
        return undefined;
      }

      const scene = project.scenes.find((item) => item.id === shot.sceneId);
      const environment = (project.environments ?? []).find((item) => item.id === scene?.environmentId);
      const validAssetIds = new Set((environment?.referenceImages ?? []).map((asset) => asset.id));
      const nextAssetIds = (body?.assetIds ?? []).filter((assetId) => validAssetIds.has(assetId)).slice(0, 1);

      return {
        ...project,
        shots: project.shots.map((item) => (item.id === shotId ? { ...item, environmentImageIds: nextAssetIds } : item)),
      };
    }),
  );

  const moveShot = (direction: "up" | "down") =>
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const target = project.shots.find((shot) => shot.id === shotId);
      if (!target) {
        reply.code(404).send({ error: "Shot not found" });
        return undefined;
      }
      const sceneShots = project.shots
        .filter((shot) => shot.sceneId === target.sceneId)
        .sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id));
      const index = sceneShots.findIndex((shot) => shot.id === shotId);
      const swapIndex = direction === "up" ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= sceneShots.length) {
        return project;
      }
      const other = sceneShots[swapIndex];
      return {
        ...project,
        shots: project.shots.map((shot) => {
          if (shot.id === target.id) return { ...shot, order: other.order };
          if (shot.id === other.id) return { ...shot, order: target.order };
          return shot;
        }),
      };
    });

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
    withProject((project, request, reply) => {
      const body = request.body as { entityType?: string; entityId?: number; assetType?: string; asset?: Record<string, unknown> } | undefined;
      const entityType = String(body?.entityType ?? "");
      const entityId = Number(body?.entityId);
      const assetType = String(body?.assetType ?? "");
      const asset = body?.asset;
      if (!entityType || !Number.isFinite(entityId) || !assetType || !asset || typeof asset !== "object") {
        reply.code(400).send({ error: "entityType, entityId, assetType, asset are required" });
        return undefined;
      }

      const nextProject = cloneProject(project);
      const collection = getAssetCollection(nextProject, entityType, entityId, assetType);
      if (!collection) {
        reply.code(404).send({ error: "Asset collection not found" });
        return undefined;
      }
      collection.push(asset as Asset);
      return nextProject;
    }),
  );

  app.patch<{ Querystring: EditorQuery; Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/assets/:id",
    withProject((project, request) => updateAssetInProject(project, (request.params as { id: string }).id, (asset) => ({ ...asset, ...(request.body as Record<string, unknown>) }))),
  );

  app.delete<{ Querystring: EditorQuery; Params: { id: string } }>(
    "/api/assets/:id",
    withProject((project, request) => removeAssetFromProject(project, (request.params as { id: string }).id)),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/environments/:id/select-panorama",
    withProject((project, request, reply) => {
      const environmentId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      const environment = (project.environments ?? []).find((item) => item.id === environmentId);
      if (!environment) {
        reply.code(404).send({ error: "Environment not found" });
        return undefined;
      }
      if (!assetId || !(environment.panoramaImages ?? []).some((asset) => asset.id === assetId)) {
        reply.code(400).send({ error: "assetId is required" });
        return undefined;
      }
      return {
        ...project,
        environments: (project.environments ?? []).map((item) =>
          item.id === environmentId ? { ...item, selectedPanoramaImageId: assetId } : item,
        ),
      };
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/environments/:id/select-reference",
    withProject((project, request, reply) => {
      const environmentId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      const environment = (project.environments ?? []).find((item) => item.id === environmentId);
      if (!environment) {
        reply.code(404).send({ error: "Environment not found" });
        return undefined;
      }
      if (!assetId || !(environment.referenceImages ?? []).some((asset) => asset.id === assetId)) {
        reply.code(400).send({ error: "assetId is required" });
        return undefined;
      }
      return {
        ...project,
        environments: (project.environments ?? []).map((item) =>
          item.id === environmentId ? { ...item, selectedReferenceImageId: assetId } : item,
        ),
      };
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/characters/:id/select-reference",
    withProject((project, request, reply) => {
      const characterId = Number((request.params as { id: string }).id);
      const body = request.body as { assetId?: string } | undefined;
      if (!project.characters.some((character) => character.id === characterId)) {
        reply.code(404).send({ error: "Character not found" });
        return undefined;
      }
      return {
        ...project,
        characters: project.characters.map((character) => (character.id === characterId ? { ...character, selectedReferenceImageId: body?.assetId } : character)),
      };
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/props/:id/select-reference",
    withProject((project, request, reply) => {
      const propId = Number((request.params as { id: string }).id);
      const body = request.body as { assetId?: string } | undefined;
      if (!project.props.some((prop) => prop.id === propId)) {
        reply.code(404).send({ error: "Prop not found" });
        return undefined;
      }
      return {
        ...project,
        props: project.props.map((prop) => (prop.id === propId ? { ...prop, selectedReferenceImageId: body?.assetId } : prop)),
      };
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-reference-image",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      if (!assetId) {
        reply.code(400).send({ error: "assetId is required" });
        return undefined;
      }
      return moveShotImageType(project, shotId, assetId, "reference", reply);
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-first-frame",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      if (!assetId) {
        reply.code(400).send({ error: "assetId is required" });
        return undefined;
      }
      return moveShotImageType(project, shotId, assetId, "first_frame", reply);
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-last-frame",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const assetId = (request.body as { assetId?: string } | undefined)?.assetId;
      if (!assetId) {
        reply.code(400).send({ error: "assetId is required" });
        return undefined;
      }
      return moveShotImageType(project, shotId, assetId, "last_frame", reply);
    }),
  );

  app.post<{ Querystring: EditorQuery; Params: { id: string }; Body: { assetId?: string } }>(
    "/api/shots/:id/select-video",
    withProject((project, request, reply) => {
      const shotId = Number((request.params as { id: string }).id);
      const body = request.body as { assetId?: string } | undefined;
      if (!project.shots.some((shot) => shot.id === shotId)) {
        reply.code(404).send({ error: "Shot not found" });
        return undefined;
      }
      return {
        ...project,
        shots: project.shots.map((shot) => (shot.id === shotId ? { ...shot, selectedVideoId: body?.assetId } : shot)),
      };
    }),
  );
}
