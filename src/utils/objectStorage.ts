import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { assertProviderEnv, env } from "../config/env.js";

let s3Client: S3Client | undefined;

function getS3Client() {
  assertProviderEnv("S3_ENDPOINT", env.s3Endpoint);
  assertProviderEnv("S3_REGION", env.s3Region);
  assertProviderEnv("S3_BUCKET", env.s3Bucket);
  assertProviderEnv("S3_ACCESS_KEY_ID", env.s3AccessKeyId);
  assertProviderEnv("S3_SECRET_ACCESS_KEY", env.s3SecretAccessKey);
  assertProviderEnv("S3_PUBLIC_BASE_URL", env.s3PublicBaseUrl);

  const endpoint = env.s3Endpoint as string;
  const region = env.s3Region as string;
  const accessKeyId = env.s3AccessKeyId as string;
  const secretAccessKey = env.s3SecretAccessKey as string;

  if (!s3Client) {
    s3Client = new S3Client({
      region,
      endpoint,
      forcePathStyle: env.s3ForcePathStyle,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return s3Client;
}

function normalizeBaseUrl(value: string) {
  return value.replace(/\/$/, "");
}

export async function uploadAssetBuffer(buffer: Buffer, key: string, contentType: string) {
  const client = getS3Client();

  await client.send(
    new PutObjectCommand({
      Bucket: env.s3Bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return {
    storageKey: key,
    publicUrl: `${normalizeBaseUrl(env.s3PublicBaseUrl ?? "")}/${key}`,
  };
}

export async function signAssetUrl(storageKey: string, expiresIn = env.s3SignedUrlExpiresSeconds) {
  const client = getS3Client();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: env.s3Bucket,
      Key: storageKey,
    }),
    { expiresIn },
  );
}

export async function downloadAssetBuffer(storageKey: string) {
  const client = getS3Client();
  const response = await client.send(
    new GetObjectCommand({
      Bucket: env.s3Bucket,
      Key: storageKey,
    }),
  );

  const body = response.Body;
  if (!body) {
    throw new Error(`Asset body is empty: ${storageKey}`);
  }

  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | Buffer | string>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return {
    buffer: Buffer.concat(chunks),
    contentType: response.ContentType ?? "application/octet-stream",
  };
}
