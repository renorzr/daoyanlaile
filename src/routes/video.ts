import type { FastifyInstance } from "fastify";

import { createPendingGenerationTask } from "../services/generationTask.js";
import { buildVideoPrompt } from "../services/videoPrompt.js";
import { buildShotVideoJobInput } from "../services/shotGeneration.js";
import { enqueueVideoAudioTask, enqueueVideoTask } from "../services/taskService.js";
import { getProjectState } from "../store/projectStore.js";

type GenerateVideoBody = {
  shotId?: number;
  videoPrompt?: string;
  firstFrameAssetId?: string;
  lastFrameAssetId?: string;
  videoMode?: "std" | "pro";
  videoDuration?: string;
  videoAspectRatio?: "16:9" | "9:16" | "1:1";
  videoSound?: "on" | "off";
};

type GenerateVideoAudioBody = {
  shotId?: number;
  videoAssetId?: string;
  soundEffectPrompt?: string;
};

type VideoQuery = {
  projectId?: string;
};

export async function registerVideoRoutes(app: FastifyInstance) {
  function normalizePreviewInput(body: GenerateVideoBody = {}) {
    const shotId = Number(body.shotId);
    const videoPrompt = typeof body.videoPrompt === "string" ? body.videoPrompt : undefined;
    const firstFrameAssetId = typeof body.firstFrameAssetId === "string" ? body.firstFrameAssetId : undefined;
    const lastFrameAssetId = typeof body.lastFrameAssetId === "string" ? body.lastFrameAssetId : undefined;
    const videoMode = body.videoMode === "std" || body.videoMode === "pro" ? body.videoMode : undefined;
    const videoDuration = typeof body.videoDuration === "string" ? body.videoDuration : undefined;
    const videoAspectRatio = body.videoAspectRatio === "16:9" || body.videoAspectRatio === "9:16" || body.videoAspectRatio === "1:1" ? body.videoAspectRatio : undefined;
    const videoSound = body.videoSound === "on" || body.videoSound === "off" ? body.videoSound : undefined;

    if (!Number.isFinite(shotId)) {
      return undefined;
    }

    return {
      shotId,
      videoPrompt,
      firstFrameAssetId,
      lastFrameAssetId,
      videoMode,
      videoDuration,
      videoAspectRatio,
      videoSound,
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
      const jobInput = await buildShotVideoJobInput(projectId, input.shotId, {
        videoPrompt: input.videoPrompt,
        firstFrameAssetId: input.firstFrameAssetId,
        lastFrameAssetId: input.lastFrameAssetId,
        videoMode: input.videoMode,
        videoDuration: input.videoDuration,
        videoAspectRatio: input.videoAspectRatio,
        videoSound: input.videoSound,
      });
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

  app.post<{ Querystring: VideoQuery; Body: GenerateVideoAudioBody }>("/api/generate-video-audio", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const shotId = Number(request.body?.shotId);
    const videoAssetId = String(request.body?.videoAssetId ?? "").trim();
    const soundEffectPrompt = typeof request.body?.soundEffectPrompt === "string" ? request.body.soundEffectPrompt : "";

    if (!Number.isFinite(shotId)) {
      return reply.code(400).send({ error: "shotId is required" });
    }

    if (!videoAssetId) {
      return reply.code(400).send({ error: "videoAssetId is required" });
    }

    const project = getProjectState(projectId);
    const shot = project.shots.find((item) => item.id === shotId);
    const sourceVideo = shot?.videos.find((item) => item.id === videoAssetId);
    if (!shot) {
      return reply.code(404).send({ error: "Shot not found" });
    }

    if (!sourceVideo || sourceVideo.status !== "done" || !sourceVideo.storageKey) {
      return reply.code(400).send({ error: "请先选择一个已生成完成的视频候选再生成音效。" });
    }

    try {
      const result = await createPendingGenerationTask({
        projectId,
        entityType: "shot",
        entityId: shotId,
        assetType: "generated_video",
        asset: {
          hasAudio: true,
          status: "pending",
          progress: 0,
        },
        enqueue: (assetId) =>
          enqueueVideoAudioTask(
            projectId,
            {
              shotId,
              videoAssetId,
              soundEffectPrompt,
            },
            assetId,
          ),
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
      const jobInput = await buildShotVideoJobInput(request.query.projectId, input.shotId, {
        videoPrompt: input.videoPrompt,
        firstFrameAssetId: input.firstFrameAssetId,
        lastFrameAssetId: input.lastFrameAssetId,
        videoMode: input.videoMode,
        videoDuration: input.videoDuration,
        videoAspectRatio: input.videoAspectRatio,
        videoSound: input.videoSound,
      });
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
