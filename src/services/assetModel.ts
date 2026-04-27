import type { Asset, ProjectState, Task } from "../types.js";
import { signAssetUrl } from "../utils/objectStorage.js";

function stripAssetUrl<T extends Asset>(asset: T): T {
  return {
    ...asset,
    url: undefined,
  };
}

async function hydrateAssetUrl<T extends Asset>(asset: T): Promise<T> {
  if (!asset.storageKey) {
    return asset;
  }

  return {
    ...asset,
    url: await signAssetUrl(asset.storageKey),
  };
}

export function sanitizeProjectState(project: ProjectState): ProjectState {
  return {
    ...project,
    environments: (project.environments ?? []).map((environment) => ({
      ...environment,
      panoramaImages: (environment.panoramaImages ?? []).map(stripAssetUrl),
      referenceImages: (environment.referenceImages ?? []).map(stripAssetUrl),
    })),
    characters: project.characters.map((character) => ({
      ...character,
      referenceImages: (character.referenceImages ?? []).map(stripAssetUrl),
    })),
    props: project.props.map((prop) => ({
      ...prop,
      referenceImages: (prop.referenceImages ?? []).map(stripAssetUrl),
    })),
    shots: project.shots.map((shot) => ({
      ...shot,
      images: (shot.images ?? []).map(stripAssetUrl),
      videos: (shot.videos ?? []).map(stripAssetUrl),
    })),
  };
}

export async function hydrateProjectState(project: ProjectState): Promise<ProjectState> {
  return {
    ...project,
    environments: await Promise.all(
      (project.environments ?? []).map(async (environment) => ({
        ...environment,
        panoramaImages: await Promise.all((environment.panoramaImages ?? []).map(hydrateAssetUrl)),
        referenceImages: await Promise.all((environment.referenceImages ?? []).map(hydrateAssetUrl)),
      })),
    ),
    characters: await Promise.all(
      project.characters.map(async (character) => ({
        ...character,
        referenceImages: await Promise.all((character.referenceImages ?? []).map(hydrateAssetUrl)),
      })),
    ),
    props: await Promise.all(
      project.props.map(async (prop) => ({
        ...prop,
        referenceImages: await Promise.all((prop.referenceImages ?? []).map(hydrateAssetUrl)),
      })),
    ),
    shots: await Promise.all(
      project.shots.map(async (shot) => ({
        ...shot,
        images: await Promise.all((shot.images ?? []).map(hydrateAssetUrl)),
        videos: await Promise.all((shot.videos ?? []).map(hydrateAssetUrl)),
      })),
    ),
  };
}

export async function hydrateTask(task: Task): Promise<Task> {
  const output = { ...(task.output ?? {}) };

  if (typeof output.storageKey === "string") {
    output.url = await signAssetUrl(output.storageKey);
  }

  if (typeof output.audioStorageKey === "string") {
    output.audioUrl = await signAssetUrl(output.audioStorageKey);
  }

  return {
    ...task,
    output,
  };
}
