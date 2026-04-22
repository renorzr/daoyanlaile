import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

process.env.NODE_ENV = "test";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? "test-openai-key";
process.env.OPENAI_IMAGE_API_KEY = process.env.OPENAI_IMAGE_API_KEY ?? "test-openai-image-key";
process.env.OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL ?? "test-image-model";
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY ?? "test-gemini-key";
process.env.KLING_ACCESS_KEY = process.env.KLING_ACCESS_KEY ?? "test-kling-ak";
process.env.KLING_SECRET_KEY = process.env.KLING_SECRET_KEY ?? "test-kling-sk";
process.env.S3_ENDPOINT = process.env.S3_ENDPOINT ?? "https://example.com";
process.env.S3_REGION = process.env.S3_REGION ?? "test-region";
process.env.S3_BUCKET = process.env.S3_BUCKET ?? "test-bucket";
process.env.S3_ACCESS_KEY_ID = process.env.S3_ACCESS_KEY_ID ?? "test-access-key";
process.env.S3_SECRET_ACCESS_KEY = process.env.S3_SECRET_ACCESS_KEY ?? "test-secret-key";
process.env.S3_PUBLIC_BASE_URL = process.env.S3_PUBLIC_BASE_URL ?? "https://example.com/test-bucket";

const originalCwd = process.cwd();
const workspace = mkdtempSync(path.join(tmpdir(), "daoyanlaile-test-"));
process.chdir(workspace);

const serverModule = await import(pathToFileURL(path.join(originalCwd, "src/server.ts")).href);
const projectsIndexModule = await import(pathToFileURL(path.join(originalCwd, "src/db/projectsIndex.ts")).href);
const projectStoreModule = await import(pathToFileURL(path.join(originalCwd, "src/store/projectStore.ts")).href);
const taskStoreModule = await import(pathToFileURL(path.join(originalCwd, "src/store/taskStore.ts")).href);
const taskServiceModule = await import(pathToFileURL(path.join(originalCwd, "src/services/taskService.ts")).href);

const { buildServer } = serverModule as { buildServer: () => Promise<any> };
const { createProject } = projectsIndexModule as { createProject: (code: string, name: string) => { id: string } };
const { setProjectState, getProjectState, createProjectAsset } = projectStoreModule as {
  setProjectState: (projectId: string, project: any) => void;
  getProjectState: (projectId: string) => any;
  createProjectAsset: (projectId: string, entityType: string, entityId: number, assetType: string, asset: any) => any;
};
const { createTask } = taskStoreModule as { createTask: (params: { id: string; projectId: string; type: "image" | "video" | "script"; input: Record<string, unknown>; assetId?: string }) => void };
const { setTaskRunning, setTaskDone, setTaskFailed } = taskServiceModule as {
  setTaskRunning: (projectId: string, taskId: string, progress?: number) => void;
  setTaskDone: (projectId: string, taskId: string, output?: Record<string, unknown>) => void;
  setTaskFailed: (projectId: string, taskId: string, error: string) => void;
};

const app = await buildServer();

before(async () => {});

after(async () => {
  await app.close();
  process.chdir(originalCwd);
  setImmediate(() => process.exit(0));
});

describe("editor routes", () => {
  it("creates project and updates normalized project data through APIs", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/projects",
      payload: { code: "demo-a", name: "Demo A" },
    });
    assert.equal(created.statusCode, 201);
    const project = created.json();
    assert.equal(project.code, "demo-a");

    setProjectState(project.id, {
      scriptText: "",
      styleGuide: "",
      characters: [{ id: 1, name: "阿木", desc: "少年", propIds: [], referenceImages: [], selectedReferenceImageId: undefined }],
      scenes: [{ id: 1, name: "山林", desc: "山林场景", environmentDesc: "山林环境", characterIds: [1], propIds: [], referenceImages: [], selectedReferenceImageId: undefined }],
      props: [{ id: 1, name: "剑", desc: "青铜剑", referenceImages: [], selectedReferenceImageId: undefined }],
      shots: [],
    });

    const metaRes = await app.inject({
      method: "PATCH",
      url: `/api/project/meta?projectId=${project.id}`,
      payload: { styleGuide: "国风水彩" },
    });
    assert.equal(metaRes.statusCode, 200);
    assert.equal(metaRes.json().styleGuide, "国风水彩");

    const sceneRes = await app.inject({
      method: "PATCH",
      url: `/api/scenes/1?projectId=${project.id}`,
      payload: { environmentDesc: "晨雾山林" },
    });
    assert.equal(sceneRes.statusCode, 200);
    assert.equal(sceneRes.json().scenes[0].environmentDesc, "晨雾山林");

    const shotCreateRes = await app.inject({
      method: "POST",
      url: `/api/shots?projectId=${project.id}`,
      payload: { sceneId: 1 },
    });
    assert.equal(shotCreateRes.statusCode, 200);
    const createdProject = shotCreateRes.json();
    assert.equal(createdProject.shots.length, 1);
    assert.equal(createdProject.shots[0].sceneId, 1);

    const shotUpdateRes = await app.inject({
      method: "PATCH",
      url: `/api/shots/${createdProject.shots[0].id}?projectId=${project.id}`,
      payload: { description: "阿木拔剑" },
    });
    assert.equal(shotUpdateRes.statusCode, 200);
    assert.equal(shotUpdateRes.json().shots[0].description, "阿木拔剑");

    const shotCharRes = await app.inject({
      method: "PUT",
      url: `/api/shots/${createdProject.shots[0].id}/characters?projectId=${project.id}`,
      payload: { characterIds: [1] },
    });
    assert.equal(shotCharRes.statusCode, 200);
    assert.deepEqual(shotCharRes.json().shots[0].characterIds, [1]);

    const secondShotRes = await app.inject({
      method: "POST",
      url: `/api/shots?projectId=${project.id}`,
      payload: { sceneId: 1 },
    });
    const secondProject = secondShotRes.json();
    const secondShotId = secondProject.shots.find((shot: any) => shot.order === 2).id;

    const moveUpRes = await app.inject({
      method: "POST",
      url: `/api/shots/${secondShotId}/move-up?projectId=${project.id}`,
    });
    assert.equal(moveUpRes.statusCode, 200);
    const orderedShots = moveUpRes.json().shots
      .filter((shot: any) => shot.sceneId === 1)
      .sort((a: any, b: any) => a.order - b.order);
    assert.equal(orderedShots[0].id, secondShotId);

    const projectReadRes = await app.inject({
      method: "GET",
      url: `/api/project?projectId=${project.id}`,
    });
    assert.equal(projectReadRes.statusCode, 200);
    const hydrated = projectReadRes.json();
    assert.equal(hydrated.styleGuide, "国风水彩");
    assert.equal(hydrated.scenes[0].environmentDesc, "晨雾山林");
    assert.equal(hydrated.shots.length, 2);
  });

  it("builds image and video previews from persisted shot state", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/projects",
      payload: { code: "demo-b", name: "Demo B" },
    });
    assert.equal(created.statusCode, 201);
    const project = created.json();

    setProjectState(project.id, {
      scriptText: "",
      styleGuide: "国风写意",
      characters: [
        {
          id: 1,
          name: "阿木",
          desc: "黑衣少年剑客",
          propIds: [2],
          referenceImages: [{ id: "character-ref", storageKey: "assets/character-ref.png", status: "done", progress: 1 }],
          selectedReferenceImageId: "character-ref",
        },
      ],
      scenes: [
        {
          id: 1,
          name: "山林",
          desc: "山林场景",
          environmentDesc: "晨雾弥漫的山林空地",
          characterIds: [1],
          propIds: [1, 2],
          referenceImages: [{ id: "scene-ref", storageKey: "assets/scene-ref.png", status: "done", progress: 1 }],
          selectedReferenceImageId: "scene-ref",
        },
      ],
      props: [
        {
          id: 1,
          name: "青铜剑",
          desc: "一柄旧青铜剑",
          referenceImages: [{ id: "prop-ref-1", storageKey: "assets/prop-ref-1.png", status: "done", progress: 1 }],
          selectedReferenceImageId: "prop-ref-1",
        },
        {
          id: 2,
          name: "灰布条",
          desc: "一条褪色灰布条",
          referenceImages: [{ id: "prop-ref-2", storageKey: "assets/prop-ref-2.png", status: "done", progress: 1 }],
          selectedReferenceImageId: "prop-ref-2",
        },
      ],
      shots: [
        {
          id: 1,
          order: 1,
          description: "阿木站在空地中央，抬手拔剑",
          dialogue: "",
          camera: "缓慢推进",
          referenceFrameDescription: "阿木在晨雾中拔剑的定格画面",
          firstFrameDescription: "",
          lastFrameDescription: "阿木拔剑完成，剑尖指向前方",
          sceneId: 1,
          characterIds: [1],
          propIds: [1],
          images: [
            { id: "shot-ref", storageKey: "assets/shot-ref.png", status: "done", progress: 1, shotImageType: "reference" },
            { id: "shot-last", storageKey: "assets/shot-last.png", status: "done", progress: 1, shotImageType: "last_frame" },
          ],
          videos: [],
          selectedReferenceImageId: "shot-ref",
          selectedVideoId: undefined,
          selectedFirstFrameImageId: undefined,
          selectedLastFrameImageId: "shot-last",
          videoMode: "pro",
          videoDuration: "7",
          videoAspectRatio: "9:16",
          videoSound: "on",
          videoPrompt: "让<<<image_4>>>中的人物拔剑后看向镜头",
        },
        {
          id: 2,
          order: 2,
          description: "没有参考图的分镜",
          dialogue: "",
          camera: "固定镜头",
          referenceFrameDescription: "没有参考图",
          firstFrameDescription: "",
          lastFrameDescription: "",
          sceneId: 1,
          characterIds: [1],
          propIds: [1],
          images: [],
          videos: [],
          selectedReferenceImageId: undefined,
          selectedVideoId: undefined,
          selectedFirstFrameImageId: undefined,
          selectedLastFrameImageId: undefined,
          videoMode: "std",
          videoDuration: "5",
          videoAspectRatio: "16:9",
          videoSound: "off",
          videoPrompt: "测试视频提示词",
        },
      ],
    });

    const imagePreviewRes = await app.inject({
      method: "POST",
      url: `/api/preview-image-prompt?projectId=${project.id}`,
      payload: { shotId: 1, shotImageType: "reference" },
    });
    assert.equal(imagePreviewRes.statusCode, 200);
    const imagePreview = imagePreviewRes.json();
    assert.match(imagePreview.prompt, /场景环境：晨雾弥漫的山林空地/);
    assert.match(imagePreview.prompt, /道具：一柄旧青铜剑/);
    assert.doesNotMatch(imagePreview.prompt, /一条褪色灰布条/);

    const videoPreviewRes = await app.inject({
      method: "POST",
      url: `/api/preview-video-prompt?projectId=${project.id}`,
      payload: { shotId: 1 },
    });
    assert.equal(videoPreviewRes.statusCode, 200);
    const videoPreview = videoPreviewRes.json();
    assert.equal(videoPreview.mode, "pro");
    assert.equal(videoPreview.duration, "7");
    assert.equal(videoPreview.aspectRatio, "9:16");
    assert.equal(videoPreview.sound, "on");
    assert.equal(videoPreview.referenceImages.length, 4);
    assert.deepEqual(
      videoPreview.referenceImages.map((item: any) => item.name),
      ["山林", "阿木", "青铜剑", "分镜参考图"],
    );
    assert.equal(videoPreview.firstFrame, undefined);
    assert.equal(videoPreview.lastFrame, undefined);
    assert.match(videoPreview.prompt, /<<<image_4>>> 对应 分镜参考图/);

    const missingReferenceRes = await app.inject({
      method: "POST",
      url: `/api/preview-video-prompt?projectId=${project.id}`,
      payload: { shotId: 2 },
    });
    assert.equal(missingReferenceRes.statusCode, 400);
    assert.equal(missingReferenceRes.json().error, "生成视频前，必须先应用该分镜的参考图。");
  });

  it("persists linked asset state from backend task lifecycle", () => {
    const project = createProject("demo-c", "Demo C");

    setProjectState(project.id, {
      scriptText: "",
      styleGuide: "",
      characters: [],
      scenes: [],
      props: [],
      shots: [
        {
          id: 1,
          order: 1,
          description: "",
          dialogue: "",
          camera: "",
          referenceFrameDescription: "",
          firstFrameDescription: "",
          lastFrameDescription: "",
          sceneId: 1,
          characterIds: [],
          propIds: [],
          images: [
            { id: "image-asset", status: "pending", progress: 0, shotImageType: "reference" },
          ],
          videos: [
            { id: "video-asset", status: "pending", progress: 0 },
          ],
          selectedReferenceImageId: undefined,
          selectedVideoId: undefined,
          selectedFirstFrameImageId: undefined,
          selectedLastFrameImageId: undefined,
          videoMode: "std",
          videoDuration: "5",
          videoAspectRatio: "16:9",
          videoSound: "off",
          videoPrompt: "",
        },
      ],
    });

    createTask({ id: "task-image", projectId: project.id, type: "image", input: {}, assetId: "image-asset" });
    setTaskRunning(project.id, "task-image", 0.25);
    setTaskDone(project.id, "task-image", { storageKey: "assets/done-image.png" });

    createTask({ id: "task-video", projectId: project.id, type: "video", input: {}, assetId: "video-asset" });
    setTaskRunning(project.id, "task-video", 0.5);
    setTaskFailed(project.id, "task-video", "boom");

    const nextProject = getProjectState(project.id);
    const imageAsset = nextProject.shots[0].images.find((asset: any) => asset.id === "image-asset");
    const videoAsset = nextProject.shots[0].videos.find((asset: any) => asset.id === "video-asset");

    assert.equal(imageAsset.taskId, "task-image");
    assert.equal(imageAsset.status, "done");
    assert.equal(imageAsset.progress, 1);
    assert.equal(imageAsset.storageKey, "assets/done-image.png");

    assert.equal(videoAsset.taskId, "task-video");
    assert.equal(videoAsset.status, "failed");
    assert.equal(videoAsset.progress, 1);
  });

  it("creates pending assets in backend state before task execution", () => {
    const project = createProject("demo-d", "Demo D");

    setProjectState(project.id, {
      scriptText: "",
      styleGuide: "",
      characters: [{ id: 1, name: "阿木", desc: "少年", propIds: [], referenceImages: [], selectedReferenceImageId: undefined }],
      scenes: [{ id: 1, name: "山林", desc: "山林", environmentDesc: "山林", characterIds: [], propIds: [], referenceImages: [], selectedReferenceImageId: undefined }],
      props: [],
      shots: [
        {
          id: 1,
          order: 1,
          description: "阿木站立",
          dialogue: "",
          camera: "",
          referenceFrameDescription: "阿木站立",
          firstFrameDescription: "",
          lastFrameDescription: "",
          sceneId: 1,
          characterIds: [],
          propIds: [],
          images: [],
          videos: [],
          selectedReferenceImageId: undefined,
          selectedVideoId: undefined,
          selectedFirstFrameImageId: undefined,
          selectedLastFrameImageId: undefined,
          videoMode: "std",
          videoDuration: "5",
          videoAspectRatio: "16:9",
          videoSound: "off",
          videoPrompt: "",
        },
      ],
    });

    createProjectAsset(project.id, "shot", 1, "shot_reference", {
      id: "pending-shot-image",
      status: "pending",
      progress: 0,
      shotImageType: "reference",
    });
    createProjectAsset(project.id, "character", 1, "reference", {
      id: "pending-character-ref",
      status: "pending",
      progress: 0,
      kind: "reference",
    });

    const nextProject = getProjectState(project.id);
    assert.equal(nextProject.shots[0].images[0].id, "pending-shot-image");
    assert.equal(nextProject.shots[0].images[0].status, "pending");
    assert.equal(nextProject.characters[0].referenceImages[0].id, "pending-character-ref");
    assert.equal(nextProject.characters[0].referenceImages[0].status, "pending");
  });

  it("auto-selects newly completed entity reference when no selection exists", () => {
    const project = createProject("demo-e", "Demo E");

    setProjectState(project.id, {
      scriptText: "",
      styleGuide: "",
      characters: [
        {
          id: 1,
          name: "阿木",
          desc: "少年",
          propIds: [],
          referenceImages: [
            { id: "character-ref", status: "pending", progress: 0, kind: "reference" },
          ],
          selectedReferenceImageId: undefined,
        },
      ],
      scenes: [],
      props: [],
      shots: [],
    });

    createTask({ id: "task-character-ref", projectId: project.id, type: "image", input: {}, assetId: "character-ref" });
    setTaskDone(project.id, "task-character-ref", { storageKey: "assets/character-ref.png" });

    const nextProject = getProjectState(project.id);
    assert.equal(nextProject.characters[0].selectedReferenceImageId, "character-ref");
    assert.equal(nextProject.characters[0].referenceImages[0].storageKey, "assets/character-ref.png");
  });

  it("does not override existing selected entity reference on later completions", () => {
    const project = createProject("demo-f", "Demo F");

    setProjectState(project.id, {
      scriptText: "",
      styleGuide: "",
      characters: [
        {
          id: 1,
          name: "阿木",
          desc: "少年",
          propIds: [],
          referenceImages: [
            { id: "existing-ref", status: "done", progress: 1, kind: "reference", storageKey: "assets/existing-ref.png" },
            { id: "new-ref", status: "pending", progress: 0, kind: "reference" },
          ],
          selectedReferenceImageId: "existing-ref",
        },
      ],
      scenes: [],
      props: [],
      shots: [],
    });

    createTask({ id: "task-new-ref", projectId: project.id, type: "image", input: {}, assetId: "new-ref" });
    setTaskDone(project.id, "task-new-ref", { storageKey: "assets/new-ref.png" });

    const nextProject = getProjectState(project.id);
    assert.equal(nextProject.characters[0].selectedReferenceImageId, "existing-ref");
    assert.equal(nextProject.characters[0].referenceImages[1].storageKey, "assets/new-ref.png");
  });
});
