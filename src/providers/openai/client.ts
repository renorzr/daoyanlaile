import OpenAI from "openai";

import { assertProviderEnv, env } from "../../config/env.js";

assertProviderEnv("OPENAI_API_KEY", env.openaiApiKey);

export const openaiClient = new OpenAI({
  apiKey: env.openaiApiKey,
  baseURL: env.openaiBaseUrl,
});
