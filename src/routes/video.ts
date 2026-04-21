import type { FastifyInstance } from "fastify";

import { touchProject } from "../db/projectsIndex.js";
import { buildVideoPrompt } from "../services/videoPrompt.js";
import { enqueueVideoTask } from "../services/taskService.js";

type GenerateVideoBody = {
  prompt?: string;
  styleGuide?: string;
  mode?: "std" | "pro";
  duration?: string;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  sound?: "on" | "off";
  imageList?: Array<{
    imageUrl?: string;
    role?: "reference" | "first_frame" | "end_frame";
    name?: string;
  }>;
};

type VideoQuery = {
  projectId?: string;
};

export async function registerVideoRoutes(app: FastifyInstance) {
  function normalizeInput(body: GenerateVideoBody = {}) {
    const { prompt, styleGuide, mode, duration, aspectRatio, sound, imageList } = body;

    if (!prompt) {
      return undefined;
    }

    return {
      prompt,
      styleGuide,
      mode,
      duration,
      aspectRatio,
      sound,
      imageList: Array.isArray(imageList)
        ? imageList
            .filter((item) => item?.imageUrl && item?.role)
            .map((item) => ({
              imageUrl: String(item.imageUrl),
              role: item.role as "reference" | "first_frame" | "end_frame",
              name: item.name ? String(item.name) : undefined,
            }))
        : undefined,
    };
  }

  app.post<{ Querystring: VideoQuery; Body: GenerateVideoBody }>("/api/generate-video", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizeInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({
        error: "prompt is required",
      });
    }

    touchProject(projectId);
    const taskId = await enqueueVideoTask(projectId, input);
    return reply.code(202).send({ taskId });
  });

  app.post<{ Querystring: VideoQuery; Body: GenerateVideoBody }>("/api/preview-video-prompt", async (request, reply) => {
    if (!request.query.projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }
    const input = normalizeInput(request.body ?? {});

    if (!input) {
      return reply.code(400).send({ error: "prompt is required" });
    }

    const referenceImages = (input.imageList ?? []).filter((item) => item.role === "reference");
    const firstFrame = (input.imageList ?? []).find((item) => item.role === "first_frame");
    const lastFrame = (input.imageList ?? []).find((item) => item.role === "end_frame");

    return reply.send({
      prompt: buildVideoPrompt(input),
      styleGuide: input.styleGuide ?? "",
      mode: input.mode ?? "std",
      duration: input.duration ?? "5",
      aspectRatio: input.aspectRatio ?? "16:9",
      sound: input.sound ?? "off",
      referenceImages,
      firstFrame,
      lastFrame,
    });
  });
}
