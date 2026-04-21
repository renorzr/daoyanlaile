import { env } from "../../config/env.js";
import type { ImageJobInput } from "../../types.js";
import type { ImageProvider, ProviderStatusResult, ProviderSubmitResult } from "../types.js";
import { pickNestedValue, requestKling } from "./client.js";
import { logModelResponse } from "../../utils/modelLog.js";

const KLING_IMAGE_GENERATION_PATH = "/v1/images/generations";

function mapStatus(value: unknown): ProviderStatusResult["status"] {
  const normalized = String(value ?? "").toLowerCase();

  if (["done", "completed", "success", "succeeded"].includes(normalized)) {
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
    "data.task_result.images.0.url",
    "data.task_result.images[0].url",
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

  throw new Error("Kling text-to-image response does not contain a task id or result url");
}

function normalizeStatusResponse(data: unknown): ProviderStatusResult {
  const url = pickNestedValue(data, [
    "data.task_result.images.0.url",
    "data.task_result.images[0].url",
  ]);
  const error = pickNestedValue(data, ["data.task_status_msg", "message"]);

  return {
    status: mapStatus(pickNestedValue(data, ["data.task_status"])),
    url: typeof url === "string" ? url : undefined,
    error: typeof error === "string" ? error : undefined,
    raw: data,
  };
}

export class KlingImageProvider implements ImageProvider {
  async submit(input: ImageJobInput): Promise<ProviderSubmitResult> {
    const prompt = [input.scene, input.shotText, ...input.characters, ...input.props].filter(Boolean).join("，");
    const data = await requestKling(KLING_IMAGE_GENERATION_PATH, {
      method: "POST",
      body: {
        model_name: env.klingImageGenerationModel,
        prompt,
      },
    });

    logModelResponse(
      {
        provider: "kling",
        operation: "image-generate-submit",
        model: env.klingImageGenerationModel,
      },
      data,
    );

    return normalizeSubmitResponse(data);
  }

  async getStatus(taskId: string): Promise<ProviderStatusResult> {
    const data = await requestKling(`${KLING_IMAGE_GENERATION_PATH}/${taskId}`);
    logModelResponse(
      {
        provider: "kling",
        operation: "image-generate-status",
        model: env.klingImageGenerationModel,
      },
      data,
    );
    return normalizeStatusResponse(data);
  }
}
