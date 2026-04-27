import type { VideoAudioJobInput } from "../../types.js";
import type { ProviderStatusResult, ProviderSubmitResult, VideoAudioProvider } from "../types.js";
import { logModelResponse } from "../../utils/modelLog.js";
import { pickNestedValue, requestKling } from "./client.js";

const KLING_VIDEO_TO_AUDIO_PATH = "/v1/audio/video-to-audio";

function mapStatus(value: unknown): ProviderStatusResult["status"] {
  const normalized = String(value ?? "").toLowerCase();

  if (["done", "completed", "success", "succeed", "succeeded"].includes(normalized)) {
    return "done";
  }

  if (["failed", "error", "cancelled", "canceled"].includes(normalized)) {
    return "failed";
  }

  if (["running", "processing", "in_progress", "progress", "submitted"].includes(normalized)) {
    return "running";
  }

  return "queued";
}

function normalizeSubmitResponse(data: unknown): ProviderSubmitResult {
  const taskId = pickNestedValue(data, ["data.task_id"]);
  if (typeof taskId === "string" && taskId) {
    return {
      mode: "async",
      taskId,
      status: mapStatus(pickNestedValue(data, ["data.task_status"])),
      raw: data,
    };
  }

  throw new Error("Kling video-to-audio response does not contain a task id");
}

function normalizeStatusResponse(data: unknown): ProviderStatusResult {
  const mp3Url = pickNestedValue(data, ["data.task_result.audios.0.url_mp3"]);
  const wavUrl = pickNestedValue(data, ["data.task_result.audios.0.url_wav"]);
  const error = pickNestedValue(data, ["data.task_status_msg", "message"]);

  return {
    status: mapStatus(pickNestedValue(data, ["data.task_status"])),
    audioUrl: typeof wavUrl === "string" && wavUrl ? wavUrl : typeof mp3Url === "string" ? mp3Url : undefined,
    error: typeof error === "string" ? error : undefined,
    raw: data,
  };
}

export class KlingVideoToAudioProvider implements VideoAudioProvider {
  async submit(input: VideoAudioJobInput & { videoUrl: string }): Promise<ProviderSubmitResult> {
    const data = await requestKling(KLING_VIDEO_TO_AUDIO_PATH, {
      method: "POST",
      body: {
        video_url: input.videoUrl,
        sound_effect_prompt: input.soundEffectPrompt?.trim() || undefined,
      },
    });

    logModelResponse(
      {
        provider: "kling",
        operation: "video-to-audio-submit",
      },
      data,
    );

    return normalizeSubmitResponse(data);
  }

  async getStatus(taskId: string): Promise<ProviderStatusResult> {
    const data = await requestKling(`${KLING_VIDEO_TO_AUDIO_PATH}/${taskId}`);
    logModelResponse(
      {
        provider: "kling",
        operation: "video-to-audio-status",
      },
      data,
    );
    return normalizeStatusResponse(data);
  }
}
