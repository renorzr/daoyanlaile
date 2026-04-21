import { env } from "../config/env.js";
import { sleep } from "../utils/sleep.js";
import type { ProviderStatusResult } from "../providers/types.js";

export async function pollProviderTask(
  taskId: string,
  getStatus: (taskId: string) => Promise<ProviderStatusResult>,
  onUpdate: (status: ProviderStatusResult) => void,
) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < env.providerPollTimeoutMs) {
    const status = await getStatus(taskId);
    onUpdate(status);

    if (status.status === "done" || status.status === "failed") {
      return status;
    }

    await sleep(env.providerPollIntervalMs);
  }

  throw new Error("Provider task polling timed out");
}
