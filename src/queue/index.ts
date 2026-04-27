import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../config/env.js";

import { startImageWorker } from "./workers/imageWorker.js";
import { startVideoAudioWorker } from "./workers/videoAudioWorker.js";
import { startVideoWorker } from "./workers/videoWorker.js";

const redisUrl = env.redisUrl;

export const connection = redisUrl
  ? new Redis(redisUrl, { maxRetriesPerRequest: null })
  : new Redis({
      host: env.redisHost,
      port: env.redisPort,
      maxRetriesPerRequest: null,
    });

export const imageQueue = new Queue("imageQueue", { connection });
export const videoQueue = new Queue("videoQueue", { connection });
export const videoAudioQueue = new Queue("videoAudioQueue", { connection });

let workersStarted = false;

export function startWorkers() {
  if (workersStarted) {
    return;
  }

  startImageWorker(connection);
  startVideoWorker(connection);
  startVideoAudioWorker(connection);
  workersStarted = true;
}
