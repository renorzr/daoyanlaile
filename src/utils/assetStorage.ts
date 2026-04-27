import { env } from "../config/env.js";
import { uploadAssetBuffer } from "./objectStorage.js";

function parseBase64Payload(input: string) {
  const dataUriMatch = input.match(/^data:(.+);base64,(.+)$/);
  if (dataUriMatch) {
    return {
      mimeType: dataUriMatch[1],
      base64: dataUriMatch[2],
    };
  }

  return {
    mimeType: "image/png",
    base64: input,
  };
}

function extensionFromMime(mimeType: string) {
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) {
    return "mp3";
  }

  if (mimeType.includes("wav")) {
    return "wav";
  }

  if (mimeType.includes("aac")) {
    return "aac";
  }

  if (mimeType.includes("m4a")) {
    return "m4a";
  }

  if (mimeType.includes("mp4")) {
    return "mp4";
  }

  if (mimeType.includes("webm")) {
    return "webm";
  }

  if (mimeType.includes("quicktime") || mimeType.includes("mov")) {
    return "mov";
  }

  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) {
    return "jpg";
  }

  if (mimeType.includes("webp")) {
    return "webp";
  }

  return "png";
}

function buildStorageKey(kind: "images" | "videos" | "audios", extension: string, projectCode: string) {
  const prefix = env.s3Prefix.replace(/^\/+|\/+$/g, "");
  return `${prefix}/${projectCode}/${kind}/${kind.slice(0, -1)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
}

export async function saveBufferAsset(buffer: Buffer, mimeType: string, kind: "images" | "videos" | "audios", projectCode: string) {
  const extension = extensionFromMime(mimeType);
  const key = buildStorageKey(kind, extension, projectCode);
  return uploadAssetBuffer(buffer, key, mimeType);
}

export async function saveRemoteAsset(remoteUrl: string, kind: "images" | "videos" | "audios", projectCode: string, fallbackMimeType?: string) {
  const response = await fetch(remoteUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch remote asset: ${remoteUrl} (${response.status})`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const contentType =
    fallbackMimeType ?? response.headers.get("content-type") ?? (kind === "videos" ? "video/mp4" : kind === "audios" ? "audio/mpeg" : "image/png");
  return saveBufferAsset(buffer, contentType, kind, projectCode);
}

export async function saveBase64ImageAsset(base64Input: string, projectCode: string) {
  const { mimeType, base64 } = parseBase64Payload(base64Input);
  const buffer = Buffer.from(base64, "base64");
  return saveBufferAsset(buffer, mimeType, "images", projectCode);
}
