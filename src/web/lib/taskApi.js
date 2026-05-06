const API_BASE_URL = "/api";

function withProjectId(path, projectId) {
  if (!projectId) {
    throw new Error("projectId is required");
  }

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}projectId=${encodeURIComponent(projectId)}`;
}

async function request(path, options = {}) {
  const headers = {
    ...(options.headers || {}),
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers,
    ...options,
  });

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;

    try {
      const data = await response.json();
      if (typeof data?.error === "string") {
        message = data.error;
      }
    } catch {
      // Ignore JSON parsing errors and keep the default message.
    }

    throw new Error(message);
  }

  return response.json();
}

export function generateImage(projectId, payload) {
  return request(withProjectId("/generate-image", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function previewImagePrompt(projectId, payload) {
  return request(withProjectId("/preview-image-prompt", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getShotImageRegenerateConfig(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/images/${assetId}/regenerate-config`, projectId));
}

export function retryShotImage(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/images/${assetId}/retry-generate`, projectId), {
    method: "POST",
  });
}

export function moveShotImage(projectId, shotId, assetId, payload) {
  return request(withProjectId(`/shots/${shotId}/images/${assetId}/move`, projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function copyEnvironmentImageToShot(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/copy-environment-image`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function retryEnvironmentPanorama(projectId, environmentId, assetId) {
  return request(withProjectId(`/environments/${environmentId}/panorama-images/${assetId}/retry-generate`, projectId), {
    method: "POST",
  });
}

export function getEnvironmentPanoramaRegenerateConfig(projectId, environmentId, assetId) {
  return request(withProjectId(`/environments/${environmentId}/panorama-images/${assetId}/regenerate-config`, projectId));
}

export function generateVideo(projectId, payload) {
  return request(withProjectId("/generate-video", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateVideoAudio(projectId, payload) {
  return request(withProjectId("/generate-video-audio", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function previewVideoPrompt(projectId, payload) {
  return request(withProjectId("/preview-video-prompt", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateReferenceImage(projectId, payload) {
  return request(withProjectId("/generate-reference-image", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function previewReferencePrompt(projectId, payload) {
  return request(withProjectId("/preview-reference-prompt", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getTask(projectId, taskId) {
  return request(withProjectId(`/task/${taskId}`, projectId));
}

export function getProject(projectId) {
  return request(withProjectId("/project", projectId));
}

export function analyzeScript(projectId, payload) {
  return request(withProjectId("/analyze-script", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateSceneShots(projectId, payload) {
  return request(withProjectId("/generate-scene-shots", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getProjects() {
  return request("/projects");
}

export function createProject(payload) {
  return request("/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateProjectMeta(projectId, payload) {
  return request(withProjectId("/project/meta", projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updateScene(projectId, sceneId, payload) {
  return request(withProjectId(`/scenes/${sceneId}`, projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updateCharacter(projectId, characterId, payload) {
  return request(withProjectId(`/characters/${characterId}`, projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updateEnvironment(projectId, environmentId, payload) {
  return request(withProjectId(`/environments/${environmentId}`, projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updateProp(projectId, propId, payload) {
  return request(withProjectId(`/props/${propId}`, projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function setSceneCharacters(projectId, sceneId, characterIds) {
  return request(withProjectId(`/scenes/${sceneId}/characters`, projectId), {
    method: "PUT",
    body: JSON.stringify({ characterIds }),
  });
}

export function setSceneProps(projectId, sceneId, propIds) {
  return request(withProjectId(`/scenes/${sceneId}/props`, projectId), {
    method: "PUT",
    body: JSON.stringify({ propIds }),
  });
}

export function setCharacterProps(projectId, characterId, propIds) {
  return request(withProjectId(`/characters/${characterId}/props`, projectId), {
    method: "PUT",
    body: JSON.stringify({ propIds }),
  });
}

export function createShot(projectId, sceneId) {
  return request(withProjectId("/shots", projectId), {
    method: "POST",
    body: JSON.stringify({ sceneId }),
  });
}

export function updateShot(projectId, shotId, payload) {
  return request(withProjectId(`/shots/${shotId}`, projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteShot(projectId, shotId) {
  return request(withProjectId(`/shots/${shotId}`, projectId), {
    method: "DELETE",
  });
}

export function setShotCharacters(projectId, shotId, characterIds) {
  return request(withProjectId(`/shots/${shotId}/characters`, projectId), {
    method: "PUT",
    body: JSON.stringify({ characterIds }),
  });
}

export function setShotProps(projectId, shotId, propIds) {
  return request(withProjectId(`/shots/${shotId}/props`, projectId), {
    method: "PUT",
    body: JSON.stringify({ propIds }),
  });
}

export function setShotEnvironmentImages(projectId, shotId, assetIds) {
  return request(withProjectId(`/shots/${shotId}/environment-images`, projectId), {
    method: "PUT",
    body: JSON.stringify({ assetIds }),
  });
}

export function moveShotUp(projectId, shotId) {
  return request(withProjectId(`/shots/${shotId}/move-up`, projectId), {
    method: "POST",
  });
}

export function moveShotDown(projectId, shotId) {
  return request(withProjectId(`/shots/${shotId}/move-down`, projectId), {
    method: "POST",
  });
}

export function createAsset(projectId, payload) {
  return request(withProjectId("/assets", projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAsset(projectId, assetId, payload) {
  return request(withProjectId(`/assets/${assetId}`, projectId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAsset(projectId, assetId) {
  return request(withProjectId(`/assets/${assetId}`, projectId), {
    method: "DELETE",
  });
}

export function cropShotImage(projectId, shotId, payload) {
  return request(withProjectId(`/shots/${shotId}/crop-image`, projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function selectCharacterReference(projectId, characterId, assetId) {
  return request(withProjectId(`/characters/${characterId}/select-reference`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function selectEnvironmentReference(projectId, environmentId, assetId) {
  return request(withProjectId(`/environments/${environmentId}/select-reference`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function selectEnvironmentPanorama(projectId, environmentId, assetId) {
  return request(withProjectId(`/environments/${environmentId}/select-panorama`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function createEnvironmentBackgroundImage(projectId, environmentId, payload) {
  return request(withProjectId(`/environments/${environmentId}/background-images`, projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function selectPropReference(projectId, propId, assetId) {
  return request(withProjectId(`/props/${propId}/select-reference`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function selectShotReferenceImage(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/select-reference-image`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function selectShotFirstFrame(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/select-first-frame`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function selectShotLastFrame(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/select-last-frame`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export function selectShotVideo(projectId, shotId, assetId) {
  return request(withProjectId(`/shots/${shotId}/select-video`, projectId), {
    method: "POST",
    body: JSON.stringify({ assetId }),
  });
}

export async function pollTask(projectId, taskId, onUpdate, options = {}) {
  const intervalMs = options.intervalMs ?? 1000;
  const maxAttempts = options.maxAttempts ?? 600;
  let lastTask;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const task = await getTask(projectId, taskId);
    lastTask = task;
    onUpdate(task);

    if (task.status === "done" || task.status === "failed") {
      return { task, timedOut: false };
    }

    await new Promise((resolve) => {
      window.setTimeout(resolve, intervalMs);
    });
  }

  return { task: lastTask, timedOut: true };
}
