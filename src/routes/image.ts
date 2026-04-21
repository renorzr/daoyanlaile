import type { FastifyInstance } from "fastify";

import { touchProject } from "../db/projectsIndex.js";
import { buildImagePromptPreview } from "../services/imagePrompt.js";
import { enqueueImageTask } from "../services/taskService.js";

type GenerateImageBody = {
  styleGuide?: string;
  shotText?: string;
  scene?: string;
  characters?: string[];
  props?: string[];
  referenceImages?: Array<{
    imageUrl?: string;
    mimeType?: string;
    role?: "scene" | "character" | "prop";
    name?: string;
    desc?: string;
  }>;
};

type ImageQuery = {
  projectId?: string;
};

export async function registerImageRoutes(app: FastifyInstance) {
  function normalizeInput(body: GenerateImageBody = {}) {
    const { styleGuide, shotText, scene, characters, props, referenceImages } = body;

    if (!shotText || !scene || !Array.isArray(characters) || !Array.isArray(props)) {
      return undefined;
    }

    return {
      styleGuide,
      shotText,
      scene,
      characters,
      props,
      referenceImages: Array.isArray(referenceImages)
        ? referenceImages
            .filter((item) => item?.imageUrl && item?.role)
            .map((item) => ({
              imageUrl: String(item?.imageUrl),
              mimeType: item?.mimeType ? String(item.mimeType) : undefined,
              role: item?.role as "scene" | "character" | "prop",
              name: item?.name ? String(item.name) : undefined,
              desc: item?.desc ? String(item.desc) : undefined,
            }))
        : undefined,
    };
  }

  app.post<{ Querystring: ImageQuery; Body: GenerateImageBody }>("/api/generate-image", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizeInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({
        error: "shotText, scene, characters, props are required",
      });
    }

    touchProject(projectId);
    const taskId = await enqueueImageTask(projectId, input);
    return reply.code(202).send({ taskId });
  });

  app.post<{ Querystring: ImageQuery; Body: GenerateImageBody }>("/api/preview-image-prompt", async (request, reply) => {
    if (!request.query.projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizeInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({ error: "shotText, scene, characters, props are required" });
    }

    return reply.send({ prompt: buildImagePromptPreview(input) });
  });
}
