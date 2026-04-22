import type { Job } from "bullmq";
import { Worker } from "bullmq";
import type { Redis } from "ioredis";

import { generateImageAsset } from "../../services/imageService.js";
import { setTaskDone, setTaskFailed, setTaskProgress, setTaskRunning } from "../../services/taskService.js";
import type { ImageJobInput } from "../../types.js";

type ImageJobData = {
  taskId: string;
  projectId: string;
  input: ImageJobInput;
};

export function startImageWorker(connection: Redis) {
  const worker = new Worker<ImageJobData>(
    "imageQueue",
    async (job: Job<ImageJobData>) => {
      setTaskRunning(job.data.projectId, job.data.taskId, 0.05);

      const result = await generateImageAsset(job.data.projectId, job.data.taskId, job.data.input, (progress) => {
        setTaskProgress(job.data.projectId, job.data.taskId, progress);
      });

      setTaskDone(job.data.projectId, job.data.taskId, { storageKey: result.storageKey });
      return result;
    },
    { connection },
  );

  worker.on("failed", (job, error) => {
    if (!job) {
      return;
    }

    setTaskFailed(job.data.projectId, job.data.taskId, error.message);
  });

  return worker;
}
