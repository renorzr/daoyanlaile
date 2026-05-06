import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import path from "node:path";

import { startWorkers } from "./queue/index.js";
import { registerImageRoutes } from "./routes/image.js";
import { registerEditorRoutes } from "./routes/editor.js";
import { registerExportRoutes } from "./routes/export.js";
import { registerProjectRoutes } from "./routes/project.js";
import { registerProjectsRoutes } from "./routes/projects.js";
import { registerReferenceRoutes } from "./routes/reference.js";
import { registerScriptRoutes } from "./routes/script.js";
import { registerTaskRoutes } from "./routes/task.js";
import { registerVideoRoutes } from "./routes/video.js";
import { env } from "./config/env.js";

export async function buildServer() {
  const app = Fastify({ logger: true, bodyLimit: 20 * 1024 * 1024 });

  await app.register(cors, {
    origin: true,
  });

  app.get("/health", async () => {
    return {
      ok: true,
      service: "short-drama-generator",
    };
  });

  await registerImageRoutes(app);
  await registerEditorRoutes(app);
  await registerExportRoutes(app);
  await registerProjectsRoutes(app);
  await registerProjectRoutes(app);
  await registerReferenceRoutes(app);
  await registerVideoRoutes(app);
  await registerScriptRoutes(app);
  await registerTaskRoutes(app);

  const webRoot = path.join(process.cwd(), "dist-web");

  await app.register(fastifyStatic, {
    root: webRoot,
    prefix: "/",
    wildcard: false,
  });

  const assetsRoot = path.join(process.cwd(), "data", "assets");
  await app.register(fastifyStatic, {
    root: assetsRoot,
    prefix: "/assets/",
    decorateReply: false,
  });

  app.get("/*", async (request, reply) => {
    const requestPath = request.url.split("?")[0] ?? "/";

    if (requestPath.startsWith("/api/") || requestPath === "/health" || requestPath.startsWith("/assets/")) {
      return reply.code(404).send({ error: "Not found" });
    }

    return reply.sendFile("index.html");
  });

  return app;
}

async function start() {
  startWorkers();

  const app = await buildServer();
  const port = env.port;
  const host = env.host;

  try {
    await app.listen({ port, host });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== "test") {
  start();
}
