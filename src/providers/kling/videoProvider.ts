import { env } from "../../config/env.js";
import type { VideoJobInput } from "../../types.js";
import type { ProviderStatusResult, ProviderSubmitResult, VideoProvider } from "../types.js";
import { pickNestedValue, requestKling } from "./client.js";
import { logModelResponse } from "../../utils/modelLog.js";
import { buildVideoPrompt } from "../../services/videoPrompt.js";

const KLING_OMNI_VIDEO_PATH = "/v1/videos/omni-video";

function mapStatus(value: unknown): ProviderStatusResult["status"] {
  const normalized = String(value ?? "").toLowerCase();

  if (["done", "completed", "success", "succeed", "succeeded"].includes(normalized)) {
    return "done";
  }

  if (["failed", "error", "cancelled", "canceled"].includes(normalized)) {
    return "failed";
  }

  if (["running", "processing", "in_progress", "progress"].includes(normalized)) {
    return "running";
  }

  return "queued";
}

function normalizeSubmitResponse(data: unknown): ProviderSubmitResult {
  const immediateUrl = pickNestedValue(data, [
    "data.task_result.videos.0.url",
    "data.task_result.videos[0].url",
  ]);
  if (typeof immediateUrl === "string" && immediateUrl) {
    return { mode: "immediate", url: immediateUrl, raw: data };
  }

  const taskId = pickNestedValue(data, ["data.task_id"]);
  if (typeof taskId === "string" && taskId) {
    return {
      mode: "async",
      taskId,
      status: mapStatus(pickNestedValue(data, ["data.task_status"])),
      raw: data,
    };
  }

  throw new Error("Kling OmniVideo response does not contain a task id or result url");
}

function normalizeStatusResponse(data: unknown): ProviderStatusResult {
  const url = pickNestedValue(data, [
    "data.task_result.videos.0.url",
    "data.task_result.videos[0].url",
  ]);
  const error = pickNestedValue(data, ["data.task_status_msg", "message"]);

  return {
    status: mapStatus(pickNestedValue(data, ["data.task_status"])),
    url: typeof url === "string" ? url : undefined,
    error: typeof error === "string" ? error : undefined,
    raw: data,
  };
}

export class KlingVideoProvider implements VideoProvider {
  async submit(input: VideoJobInput): Promise<ProviderSubmitResult> {
    const prompt = buildVideoPrompt(input);

    const data = await requestKling(KLING_OMNI_VIDEO_PATH, {
      method: "POST",
      body: {
        model_name: env.klingOmniVideoModel,
        prompt,
        mode: input.mode ?? "pro",
        duration: input.duration ?? "5",
        aspect_ratio: input.aspectRatio ?? "16:9",
        sound: input.sound ?? "off",
        image_list: (input.imageList ?? []).map((item) =>
          item.role === "reference"
            ? {
                image_url: item.imageUrl,
              }
            : {
                image_url: item.imageUrl,
                type: item.role,
              },
        ),
        watermark_info: {
          enabled: false,
        },
      },
    });

    logModelResponse(
      {
        provider: "kling",
        operation: "omni-video-submit",
        model: env.klingOmniVideoModel,
      },
      data,
    );

    return normalizeSubmitResponse(data);
  }

  async getStatus(taskId: string): Promise<ProviderStatusResult> {
    const data = await requestKling(`${KLING_OMNI_VIDEO_PATH}/${taskId}`);
    logModelResponse(
      {
        provider: "kling",
        operation: "omni-video-status",
        model: env.klingOmniVideoModel,
      },
      data,
    );
    return normalizeStatusResponse(data);
  }
}
