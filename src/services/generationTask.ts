import type { Asset } from "../types.js";

import { touchProject } from "../db/projectsIndex.js";
import { createProjectAsset, updateProjectAsset } from "../store/projectStore.js";
import { createId } from "../utils/ids.js";

type CreatePendingGenerationTaskParams = {
  projectId: string;
  entityType: "environment" | "character" | "scene" | "prop" | "shot";
  entityId: number;
  assetType: "reference" | "environment_panorama" | "environment_background" | "shot_reference" | "shot_first_frame" | "shot_last_frame" | "generated_video";
  asset: Omit<Asset, "id">;
  enqueue: (assetId: string) => Promise<string>;
};

export async function createPendingGenerationTask(params: CreatePendingGenerationTaskParams) {
  let assetId: string | undefined;

  try {
    touchProject(params.projectId);
    assetId = createId();
    const asset: Asset = {
      id: assetId,
      ...params.asset,
    };

    createProjectAsset(params.projectId, params.entityType, params.entityId, params.assetType, asset);
    const taskId = await params.enqueue(assetId);
    return { taskId, asset };
  } catch (error) {
    if (assetId) {
      updateProjectAsset(params.projectId, assetId, { status: "failed", progress: 1 });
    }
    throw error;
  }
}
