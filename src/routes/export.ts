import archiver, { type ArchiverError } from "archiver";
import type { FastifyInstance } from "fastify";

import { getProjectState } from "../store/projectStore.js";
import { downloadAssetBuffer } from "../utils/objectStorage.js";

type ExportQuery = {
  projectId?: string;
};

function sanitizeFilePart(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, "-").trim() || "未命名";
}

function padIndex(value: number) {
  return String(value).padStart(2, "0");
}

export async function registerExportRoutes(app: FastifyInstance) {
  app.get<{ Querystring: ExportQuery }>("/api/export/shot-videos.zip", async (request, reply) => {
    const projectId = request.query.projectId;
    if (!projectId) {
      return reply.code(400).send({ error: "projectId is required" });
    }

    const project = getProjectState(projectId);
    const sceneOrder = new Map(project.scenes.map((scene, index) => [scene.id, index + 1]));
    const entries = project.shots
      .map((shot) => {
        const asset = shot.videos.find((item) => item.id === shot.selectedVideoId && item.status === "done" && item.storageKey);
        if (!asset?.storageKey) {
          return undefined;
        }

        const scene = project.scenes.find((item) => item.id === shot.sceneId);
        const sceneIndex = scene ? sceneOrder.get(scene.id) ?? scene.id : 0;
        const extension = asset.storageKey.split(".").pop() || "mp4";
        const fileName = `${sanitizeFilePart(`场景${padIndex(sceneIndex)}-${scene?.name ?? `scene-${shot.sceneId}`}`)}-分镜${padIndex(shot.order)}.${extension}`;
        return {
          storageKey: asset.storageKey,
          fileName,
        };
      })
      .filter((item): item is { storageKey: string; fileName: string } => Boolean(item));

    if (entries.length === 0) {
      return reply.code(400).send({ error: "没有可导出的已选分镜视频" });
    }

    reply.header("Content-Type", "application/zip");
    reply.header("Content-Disposition", 'attachment; filename="shot-videos.zip"');

    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", (error: ArchiverError) => {
      throw error;
    });

    for (const entry of entries) {
      const asset = await downloadAssetBuffer(entry.storageKey);
      archive.append(asset.buffer, { name: entry.fileName });
    }

    void archive.finalize();
    return reply.send(archive);
  });
}
