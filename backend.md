你是一个资深后端工程师，请为一个“AI短剧生成系统”实现后端服务。

该系统的核心是：根据分镜（shot）生成图像和视频，并为前端提供可轮询的异步任务接口。

---

## 一、技术选型（必须遵守）

* Node.js + TypeScript
* 框架：Express 或 Fastify（推荐 Fastify）
* 异步任务队列：BullMQ（基于 Redis）
* 文件存储：本地（开发）+ 可扩展 S3
* 不需要数据库（先用内存存储）

---

## 二、核心目标

实现一个支持“异步 AI 生成任务”的后端系统：

* 图像生成（耗时任务）
* 视频生成（更耗时）
* 前端通过轮询获取结果
* 接口可直接对接 `ux.jsx` 改造后的 `StoryboardPage`

---

## 三、核心数据模型

```ts
type TaskStatus = 'pending' | 'running' | 'done' | 'failed'

type Task = {
  id: string
  type: 'image' | 'video'
  status: TaskStatus
  progress: number

  input: Record<string, unknown>
  output?: {
    url: string
  }
  error?: string

  createdAt: number
  updatedAt: number
}
```

要求：

* 任务必须可通过 `taskId` 查询
* 状态必须经历：`pending -> running -> done / failed`
* `progress` 取值范围为 `0 ~ 1`

---

## 四、前后端联调约束

前端资源模型为：

```ts
type Asset = {
  id: string
  taskId?: string
  url: string
  status: 'pending' | 'running' | 'done' | 'failed'
  progress: number
}
```

因此后端必须满足：

* `POST /api/generate-image` 和 `POST /api/generate-video` 只返回 `taskId`
* 不能同步返回最终图片或视频地址
* `GET /api/task/:id` 返回状态、进度和最终 `output.url`
* 接口响应格式稳定，便于前端轮询更新单个 asset

---

## 五、API 设计（必须实现）

### 1. 生成图片

`POST /api/generate-image`

请求：

```json
{
  "shotText": "男主站在路灯下",
  "scene": "夜晚城市街道，霓虹灯",
  "characters": ["黑发，冷峻，穿风衣"]
}
```

响应：

```json
{
  "taskId": "xxx"
}
```

### 2. 生成视频

`POST /api/generate-video`

请求：

```json
{
  "imageUrl": "...",
  "shotText": "...",
  "scene": "..."
}
```

响应：

```json
{
  "taskId": "xxx"
}
```

### 3. 查询任务状态

`GET /api/task/:id`

响应：

```json
{
  "id": "xxx",
  "type": "image",
  "status": "running",
  "progress": 0.6,
  "output": {
    "url": "..."
  },
  "error": "..."
}
```

行为要求：

* 未找到任务返回 `404`
* 失败任务返回 `status='failed'`，并附带 `error`

---

## 六、任务队列（核心）

使用 BullMQ：

* `imageQueue`
* `videoQueue`

需要同时提供：

* 队列创建逻辑
* Worker 启动逻辑
* 任务状态同步逻辑

---

## 七、Worker 行为（先做 mock）

### 图像生成 worker

模拟逻辑：

```ts
await sleep(2000)

return {
  url: `https://picsum.photos/seed/${random}/512`
}
```

建议进度：

* 入队后 `pending`
* worker 开始处理后 `running`
* 中间可更新为 `0.25 / 0.6 / 0.9`
* 完成后 `done`

### 视频生成 worker

模拟逻辑：

```ts
await sleep(4000)

return {
  url: "https://www.w3schools.com/html/mov_bbb.mp4"
}
```

建议进度：

* 入队后 `pending`
* worker 开始处理后 `running`
* 中间可更新为 `0.2 / 0.5 / 0.8`
* 完成后 `done`

---

## 八、关键要求（非常重要）

### 1. 必须是异步任务

不能：

```ts
return { url: '...' }
```

必须：

* 先返回 `taskId`
* 任务在后台处理
* 前端通过 `/api/task/:id` 获取结果

### 2. 状态可追踪

任务状态必须完整可查：

```text
pending -> running -> done / failed
```

### 3. append-only 设计

不要试图覆盖前端已有候选资源。后端只负责：

* 创建新的生成任务
* 返回该任务对应结果

前端会把每次结果作为新的候选 `Asset` 保存。

### 4. 可扩展为真实 AI

代码结构必须支持未来替换：

```ts
mock -> Stable Diffusion / MJ / 视频模型
```

因此：

* 业务路由层不要直接写 mock 逻辑
* 将生成实现抽到 service 层
* worker 中通过 service 调用生成能力

### 5. 支持前端本地开发联调

建议补充：

* CORS 配置
* 统一 JSON 响应
* 健康检查接口（可选）

---

## 九、目录结构（必须清晰）

```text
src/
  server.ts
  routes/
    image.ts
    video.ts
    task.ts
  queue/
    index.ts
    workers/
      imageWorker.ts
      videoWorker.ts
  services/
    imageService.ts
    videoService.ts
    taskService.ts
  store/
    taskStore.ts
  utils/
    sleep.ts
    ids.ts
```

说明：

* `taskStore.ts` 使用内存 Map 保存任务状态
* 后续若接数据库，只替换存储层即可

---

## 十、推荐实现流程

### 图片生成流程

1. 前端调用 `POST /api/generate-image`
2. 服务端创建 `Task`，状态为 `pending`
3. 将任务放入 `imageQueue`
4. 立即返回 `taskId`
5. Worker 消费任务并更新状态为 `running`
6. mock 生成完成后更新：

```json
{
  "status": "done",
  "progress": 1,
  "output": {
    "url": "..."
  }
}
```

### 视频生成流程

同上，只是队列与 service 不同。

---

## 十一、额外加分（可选）

* 支持 WebSocket 推送任务状态
* 支持批量生成
* 支持取消任务

这些都不是当前必需项，当前优先保证轮询链路可运行。

---

## 十二、输出要求

请输出：

1. 完整后端代码（可运行）
2. `package.json`
3. 启动方式说明

确保：

* `npm install` 后可直接运行
* API 可被前端调用
* 能与基于 `ux.jsx` 改造后的前端直接联调
