import { assertProviderEnv, env } from "../../config/env.js";
import type { ImageJobInput } from "../../types.js";
import type { ImageProvider, ProviderStatusResult, ProviderSubmitResult } from "../types.js";
import { openaiImageClient } from "./imageClient.js";
import { saveBase64ImageAsset, saveRemoteAsset } from "../../utils/assetStorage.js";
import { logModelResponse } from "../../utils/modelLog.js";
import { buildImagePrompt } from "../../services/imagePrompt.js";

export class OpenAIImageProvider implements ImageProvider {
  async submit(input: ImageJobInput): Promise<ProviderSubmitResult> {
    assertProviderEnv("OPENAI_IMAGE_MODEL", env.openaiImageModel);
    assertProviderEnv("PROJECT_CODE", input.projectCode);

    const prompt = buildImagePrompt(input);
    const response = await openaiImageClient.images.generate({
      model: env.openaiImageModel as string,
      prompt,
      size: env.openaiImageSize as "1024x1024",
    });

    logModelResponse(
      {
        provider: "openai",
        operation: "image-generate",
        model: env.openaiImageModel,
      },
      response,
    );

    const firstImage = response.data?.[0] as
      | {
          url?: string;
          b64_json?: string;
        }
      | undefined;

    const url = firstImage?.url;
    if (url) {
      const saved = await saveRemoteAsset(url, "images", input.projectCode as string);
      return {
        mode: "immediate",
        url: saved.publicUrl,
        storageKey: saved.storageKey,
        raw: response,
      };
    }

    const b64Json = firstImage?.b64_json;
    if (b64Json) {
      const saved = await saveBase64ImageAsset(b64Json, input.projectCode as string);
      return {
        mode: "immediate",
        url: saved.publicUrl,
        storageKey: saved.storageKey,
        raw: response,
      };
    }

    const responseShape = JSON.stringify(response).slice(0, 500);
    throw new Error(`OpenAI image generation returned neither url nor b64_json. response=${responseShape}`);
  }

  async getStatus(_taskId: string): Promise<ProviderStatusResult> {
    throw new Error("OpenAI image generation does not support async task polling");
  }
}
