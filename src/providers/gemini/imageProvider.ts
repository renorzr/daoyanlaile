import { GoogleGenAI } from "@google/genai";

import { assertProviderEnv, env } from "../../config/env.js";
import type { ImageJobInput } from "../../types.js";
import type { ImageProvider, ProviderStatusResult, ProviderSubmitResult } from "../types.js";
import { saveBase64ImageAsset } from "../../utils/assetStorage.js";
import { loadImageInlineData } from "../../utils/imageInput.js";
import { logModelResponse } from "../../utils/modelLog.js";
import { buildImagePrompt } from "../../services/imagePrompt.js";

function createClient() {
  assertProviderEnv("GEMINI_API_KEY", env.geminiApiKey);

  return new GoogleGenAI({
    apiKey: env.geminiApiKey,
    httpOptions: env.geminiBaseUrl
      ? {
          baseUrl: env.geminiBaseUrl,
          headers: {
            Authorization: `Bearer ${env.geminiApiKey}`,
          },
        }
      : undefined,
  });
}

export class GeminiImageProvider implements ImageProvider {
  async submit(input: ImageJobInput): Promise<ProviderSubmitResult> {
    assertProviderEnv("PROJECT_CODE", input.projectCode);
    const client = createClient();
    const referenceParts = await Promise.all(
      (input.referenceImages ?? []).map(async (image) => {
        const inlineData = await loadImageInlineData(image.imageUrl, image.mimeType);
        return {
          inlineData,
        };
      }),
    );

    const response = await client.models.generateContent({
      model: env.geminiImageModel,
      contents: [{ text: buildImagePrompt(input) }, ...referenceParts],
      config: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: {
          aspectRatio: env.geminiImageAspectRatio,
          imageSize: env.geminiImageSize,
        },
      } as never,
    });

    logModelResponse(
      {
        provider: "gemini",
        operation: "image-generate",
        model: env.geminiImageModel,
      },
      response,
    );

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((part) => part.inlineData?.data);
    const base64Data = imagePart?.inlineData?.data;

    if (!base64Data) {
      const responseShape = JSON.stringify(response).slice(0, 500);
      throw new Error(`Gemini image generation returned no image data. response=${responseShape}`);
    }

    const mimeType = imagePart?.inlineData?.mimeType ?? "image/png";
    const saved = await saveBase64ImageAsset(`data:${mimeType};base64,${base64Data}`, input.projectCode as string);

    return {
      mode: "immediate",
      url: saved.publicUrl,
      storageKey: saved.storageKey,
      raw: response,
    };
  }

  async getStatus(_taskId: string): Promise<ProviderStatusResult> {
    throw new Error("Gemini image generation does not support async task polling");
  }
}
