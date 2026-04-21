const API_BASE_URL = "/api";

function withProjectId(path, projectId) {
  if (!projectId) {
    throw new Error("projectId is required");
  }

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}projectId=${encodeURIComponent(projectId)}`;
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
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

export function generateVideo(projectId, payload) {
  return request(withProjectId("/generate-video", projectId), {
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

export function saveProject(projectId, payload) {
  return request(withProjectId("/project", projectId), {
    method: "PUT",
    body: JSON.stringify(payload),
  });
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

export async function pollTask(projectId, taskId, onUpdate, options = {}) {
  const intervalMs = options.intervalMs ?? 1000;
  const maxAttempts = options.maxAttempts ?? 120;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const task = await getTask(projectId, taskId);
    onUpdate(task);

    if (task.status === "done" || task.status === "failed") {
      return task;
    }

    await new Promise((resolve) => {
      window.setTimeout(resolve, intervalMs);
    });
  }

  throw new Error("Task polling timed out");
}
