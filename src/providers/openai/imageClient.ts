import OpenAI from "openai";

import { assertProviderEnv, env } from "../../config/env.js";

assertProviderEnv("OPENAI_IMAGE_API_KEY", env.openaiImageApiKey);
assertProviderEnv("OPENAI_IMAGE_BASE_URL", env.openaiImageBaseUrl);

export const openaiImageClient = new OpenAI({
  apiKey: env.openaiImageApiKey,
  baseURL: env.openaiImageBaseUrl,
});
