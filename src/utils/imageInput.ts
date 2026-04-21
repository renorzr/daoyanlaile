import { readFile } from "node:fs/promises";
import path from "node:path";

function extensionToMime(extension: string) {
  const normalized = extension.toLowerCase();

  if (normalized === ".jpg" || normalized === ".jpeg") {
    return "image/jpeg";
  }

  if (normalized === ".webp") {
    return "image/webp";
  }

  if (normalized === ".gif") {
    return "image/gif";
  }

  return "image/png";
}

function localPathFromPublicUrl(imageUrl: string) {
  if (!imageUrl.startsWith("/assets/")) {
    return undefined;
  }

  const relativePath = imageUrl.slice("/assets/".length);
  return path.join(process.cwd(), "data", "assets", relativePath);
}

export async function loadImageInlineData(imageUrl: string, mimeType?: string) {
  const localPath = localPathFromPublicUrl(imageUrl);

  if (localPath) {
    const buffer = await readFile(localPath);
    return {
      mimeType: mimeType ?? extensionToMime(path.extname(localPath)),
      data: buffer.toString("base64"),
    };
  }

  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch reference image: ${imageUrl} (${response.status})`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  return {
    mimeType: mimeType ?? response.headers.get("content-type") ?? extensionToMime(path.extname(new URL(imageUrl).pathname)),
    data: buffer.toString("base64"),
  };
}
