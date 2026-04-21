import { SignJWT } from "jose";

import { assertProviderEnv, env } from "../../config/env.js";

const TOKEN_TTL_SECONDS = 1800;
const TOKEN_NOT_BEFORE_OFFSET_SECONDS = 5;

export async function createKlingApiToken() {
  assertProviderEnv("KLING_ACCESS_KEY", env.klingAccessKey);
  assertProviderEnv("KLING_SECRET_KEY", env.klingSecretKey);

  const accessKey = env.klingAccessKey as string;
  const secretKey = env.klingSecretKey as string;

  const now = Math.floor(Date.now() / 1000);
  const secret = new TextEncoder().encode(secretKey);

  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(accessKey)
    .setNotBefore(now - TOKEN_NOT_BEFORE_OFFSET_SECONDS)
    .setExpirationTime(now + TOKEN_TTL_SECONDS)
    .sign(secret);
}
