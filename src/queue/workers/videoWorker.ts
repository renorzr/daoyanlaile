import type { Job } from "bullmq";
import { Worker } from "bullmq";
import type { Redis } from "ioredis";

import { generateVideoAsset } from "../../services/videoService.js";
import { setTaskDone, setTaskFailed, setTaskProgress, setTaskRunning } from "../../services/taskService.js";
import type { VideoJobInput } from "../../types.js";

type VideoJobData = {
  taskId: string;
  projectId: string;
  input: VideoJobInput;
};

export function startVideoWorker(connection: Redis) {
  const worker = new Worker<VideoJobData>(
    "videoQueue",
    async (job: Job<VideoJobData>) => {
      setTaskRunning(job.data.projectId, job.data.taskId, 0.05);

      const result = await generateVideoAsset(job.data.projectId, job.data.taskId, job.data.input, (progress) => {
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
