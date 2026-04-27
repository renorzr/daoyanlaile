import type { Job } from "bullmq";
import { Worker } from "bullmq";
import type { Redis } from "ioredis";

import { setTaskDone, setTaskFailed, setTaskProgress, setTaskRunning } from "../../services/taskService.js";
import { generateVideoAudioAsset } from "../../services/videoAudioService.js";
import type { VideoAudioJobInput } from "../../types.js";

type VideoAudioJobData = {
  taskId: string;
  projectId: string;
  input: VideoAudioJobInput;
};

export function startVideoAudioWorker(connection: Redis) {
  const worker = new Worker<VideoAudioJobData>(
    "videoAudioQueue",
    async (job: Job<VideoAudioJobData>) => {
      setTaskRunning(job.data.projectId, job.data.taskId, 0.05);

      const result = await generateVideoAudioAsset(job.data.projectId, job.data.taskId, job.data.input, (progress) => {
        setTaskProgress(job.data.projectId, job.data.taskId, progress);
      });

      setTaskDone(job.data.projectId, job.data.taskId, result);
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
