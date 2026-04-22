import "dotenv/config";

function readString(name: string, fallback?: string) {
  const value = process.env[name] ?? fallback;

  if (typeof value !== "string") {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

function readOptionalString(name: string, fallback?: string) {
  const value = process.env[name] ?? fallback;
  return typeof value === "string" ? value : undefined;
}

function readNumber(name: string, fallback: number) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }

  const value = Number(raw);
  if (Number.isNaN(value)) {
    throw new Error(`Environment variable ${name} must be a number`);
  }

  return value;
}

function readBoolean(name: string, fallback: boolean) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }

  if (["true", "1", "yes", "on"].includes(raw.toLowerCase())) {
    return true;
  }

  if (["false", "0", "no", "off"].includes(raw.toLowerCase())) {
    return false;
  }

  throw new Error(`Environment variable ${name} must be a boolean`);
}

export const env = {
  port: readNumber("PORT", 3000),
  host: readString("HOST", "0.0.0.0"),
  redisUrl: readOptionalString("REDIS_URL"),
  redisHost: readString("REDIS_HOST", "127.0.0.1"),
  redisPort: readNumber("REDIS_PORT", 6379),
  openaiBaseUrl: readString("OPENAI_BASE_URL", "https://api.deepseek.com"),
  openaiApiKey: readOptionalString("OPENAI_API_KEY", ""),
  openaiModel: readString("OPENAI_MODEL", "deepseek-chat"),
  openaiImageBaseUrl: readOptionalString("OPENAI_IMAGE_BASE_URL", process.env.OPENAI_BASE_URL ?? "https://api.deepseek.com"),
  openaiImageApiKey: readOptionalString("OPENAI_IMAGE_API_KEY", process.env.OPENAI_API_KEY ?? ""),
  openaiImageModel: readOptionalString("OPENAI_IMAGE_MODEL", ""),
  openaiImageSize: readString("OPENAI_IMAGE_SIZE", "1024x1024"),
  imageProvider: readString("IMAGE_PROVIDER", "openai"),
  geminiApiKey: readOptionalString("GEMINI_API_KEY", ""),
  geminiBaseUrl: readOptionalString("GEMINI_BASE_URL"),
  geminiImageModel: readString("GEMINI_IMAGE_MODEL", "gemini-3.1-flash-image-preview"),
  geminiImageAspectRatio: readString("GEMINI_IMAGE_ASPECT_RATIO", "1:1"),
  geminiImageSize: readString("GEMINI_IMAGE_SIZE", "2K"),
  klingBaseUrl: readString("KLING_BASE_URL", "https://api.kling.ai"),
  klingAccessKey: readOptionalString("KLING_ACCESS_KEY", ""),
  klingSecretKey: readOptionalString("KLING_SECRET_KEY", ""),
  klingImageGenerationModel: readOptionalString("KLING_IMAGE_GENERATION_MODEL", ""),
  klingOmniVideoModel: readOptionalString("KLING_OMNI_VIDEO_MODEL", "kling-video-o1"),
  providerPollIntervalMs: readNumber("PROVIDER_POLL_INTERVAL_MS", 3000),
  providerPollTimeoutMs: readNumber("PROVIDER_POLL_TIMEOUT_MS", 300000),
  s3Endpoint: readOptionalString("S3_ENDPOINT", ""),
  s3Region: readOptionalString("S3_REGION", ""),
  s3Bucket: readOptionalString("S3_BUCKET", ""),
  s3AccessKeyId: readOptionalString("S3_ACCESS_KEY_ID", ""),
  s3SecretAccessKey: readOptionalString("S3_SECRET_ACCESS_KEY", ""),
  s3PublicBaseUrl: readOptionalString("S3_PUBLIC_BASE_URL", ""),
  s3ForcePathStyle: readBoolean("S3_FORCE_PATH_STYLE", false),
  s3Prefix: readString("S3_PREFIX", "short-drama"),
  s3SignedUrlExpiresSeconds: readNumber("S3_SIGNED_URL_EXPIRES_SECONDS", 86400),
};

export function assertProviderEnv(name: string, value: string | undefined) {
  if (!value) {
    throw new Error(`Missing required provider environment variable: ${name}`);
  }
}
